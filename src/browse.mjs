import { spawn, spawnSync } from 'node:child_process';
import * as fs from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { WorkspaceError } from './workspace.mjs';
import { assertPublicUrl } from './net-policy.mjs';

const IDLE_MS = 3 * 60 * 1000;
const NAV_TIMEOUT = 20000;
const VIEWPORT = { width: 1280, height: 900 };

export const BROWSE_TOOL = Object.freeze({
  name: 'strong_browse',
  description: '无窗口浏览器：真实鼠标键盘、截图与 DOM；只取文本用宿主 web_fetch。',
  inputSchema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['open', 'snapshot', 'view', 'screenshot', 'click', 'hover', 'drag', 'mouse', 'type', 'press', 'scroll', 'wait', 'close'] },
      url: { type: 'string', maxLength: 2000 },
      selector: { type: 'string', maxLength: 500 },
      text: { type: 'string', maxLength: 2000 },
      index: { type: 'integer', minimum: 1 },
      key: { type: 'string', maxLength: 20 },
      x: { type: 'number' },
      y: { type: 'number' },
      toX: { type: 'number' },
      toY: { type: 'number' },
      button: { type: 'string', enum: ['left', 'right', 'middle'] },
      clickCount: { type: 'integer', maximum: 3 },
      ms: { type: 'integer', maximum: 30000 },
      fullPage: { type: 'boolean' },
      maxChars: { type: 'integer', maximum: 20000 },
      quality: { type: 'integer', minimum: 30, maximum: 95 },
    },
    required: ['action'],
    additionalProperties: false,
  },
});

const sessions = new Map();
const pendingSessions = new Map();
const children = new Set();
let lifecycleEpoch = 0;
// Roots closed by an explicit close action; actions on them must fail instead
// of silently relaunching a blank session. open is exempt: reopening a URL is
// the documented recovery path, so it clears the marker instead of failing.
const closedRoots = new Set();

// Test seam: simulate an explicit close without launching a real browser.
export function setClosedRootForTest(key, closed = true) {
  if (closed) closedRoots.add(key);
  else closedRoots.delete(key);
}

// Test seam for the launch/close lifecycle; production callers use sessionFor.
export function setPendingSessionForTest(key, promise) {
  pendingSessions.set(key, promise);
  return () => {
    if (pendingSessions.get(key) === promise) pendingSessions.delete(key);
  };
}

function browserCandidates() {
  const env = process.env;
  const custom = String(env.DSH_STRONG_BROWSER_PATH ?? '').trim();
  const candidates = custom ? [custom] : [];
  if (process.platform === 'win32') {
    for (const base of [env['ProgramFiles'], env['ProgramFiles(x86)'], env.LOCALAPPDATA]) {
      if (!base) continue;
      candidates.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      candidates.push(path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
      candidates.push(path.join(base, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'));
      candidates.push(path.join(base, 'Chromium', 'Application', 'chrome.exe'));
    }
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
    candidates.push('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
    candidates.push('/Applications/Brave Browser.app/Contents/MacOS/Brave Browser');
    candidates.push('/Applications/Chromium.app/Contents/MacOS/Chromium');
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge');
  }
  return candidates;
}

export function findBrowser() {
  for (const candidate of browserCandidates()) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return '';
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function removeProfile(profile) {
  return fs.rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }).catch(() => {});
}

function killBrowserProcess(child) {
  if (!child || !Number.isInteger(child.pid)) return;
  if (process.platform === 'win32') {
    const systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
    spawnSync(path.join(systemRoot, 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore', windowsHide: true, timeout: 5000,
    });
  }
  try { child.kill('SIGKILL'); } catch {}
}

function abortReason(signal) {
  return signal?.reason instanceof Error ? signal.reason : new WorkspaceError('ABORTED', 'Operation cancelled.');
}

// Read-only actions that do not need an in-flight wait to run out first.
export const WAIT_SHORTCUTS = Object.freeze(['snapshot', 'view', 'screenshot']);

/**
 * One interruptible sleep per browser session. A queued snapshot, screenshot or
 * close wakes the waiter instead of sitting behind the full 30 s a model asked
 * for; a wait that runs alone still sleeps for its whole duration.
 */
export class WaitGate {
  constructor() {
    this.pending = null;
    this.revision = 0;
  }

  get active() {
    return Boolean(this.pending);
  }

  wake() {
    const waiter = this.pending;
    if (!waiter) return false;
    this.revision += 1;
    waiter.finish(true);
    return true;
  }

  wait(ms, signal) {
    const requested = Math.max(0, Number(ms) || 0);
    if (signal?.aborted) return Promise.reject(abortReason(signal));
    if (!requested) return Promise.resolve({ waitedMs: 0, interrupted: false });
    this.wake();
    const seen = this.revision;
    const started = Date.now();
    return new Promise((resolve, reject) => {
      let onAbort = null;
      const waiter = {
        timer: null,
        finish: (interrupted, error) => {
          if (this.pending !== waiter) return;
          this.pending = null;
          clearTimeout(waiter.timer);
          if (onAbort) signal?.removeEventListener('abort', onAbort);
          if (error) reject(error);
          else resolve({ waitedMs: Date.now() - started, interrupted });
        },
      };
      onAbort = () => waiter.finish(false, abortReason(signal));
      this.pending = waiter;
      waiter.timer = setTimeout(() => waiter.finish(false), requested);
      signal?.addEventListener('abort', onAbort, { once: true });
      if (signal?.aborted) waiter.finish(false, abortReason(signal));
      else if (this.revision !== seen) waiter.finish(true);
    });
  }
}

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.seq = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
    socket.addEventListener('message', event => {
      let payload;
      try { payload = JSON.parse(String(event.data)); } catch { return; }
      if (!payload.id) {
        const handlers = this.listeners.get(payload.method);
        if (handlers) for (const handler of handlers) { try { handler(payload.params, payload.sessionId); } catch { /* listener error is non-fatal */ } }
        return;
      }
      const entry = this.pending.get(payload.id);
      if (!entry) return;
      this.pending.delete(payload.id);
      if (payload.error) entry.reject(new WorkspaceError('BROWSER_CDP_FAILED', payload.error.message || 'CDP 调用失败'));
      else entry.resolve(payload.result);
    });
    socket.addEventListener('close', () => this.closeAll());
    socket.addEventListener('error', () => this.closeAll());
  }

  on(method, handler) {
    const list = this.listeners.get(method) ?? [];
    list.push(handler);
    this.listeners.set(method, list);
    return () => {
      const next = (this.listeners.get(method) ?? []).filter(item => item !== handler);
      if (next.length) this.listeners.set(method, next); else this.listeners.delete(method);
    };
  }

  static connect(url) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const timer = setTimeout(() => { try { socket.close(); } catch {} reject(new WorkspaceError('BROWSER_TIMEOUT', '连接浏览器调试端口超时。')); }, 10000);
      socket.addEventListener('open', () => { clearTimeout(timer); resolve(new Cdp(socket)); }, { once: true });
      socket.addEventListener('error', () => { clearTimeout(timer); reject(new WorkspaceError('BROWSER_CDP_FAILED', '无法连接浏览器调试端口。')); }, { once: true });
    });
  }

  // sessionId addresses a flattened child target; without it the command goes
  // to the root session this socket was opened on.
  send(method, params = {}, sessionId = null) {
    if (this.closed) return Promise.reject(new WorkspaceError('BROWSER_CLOSED', '浏览器会话已关闭。'));
    this.seq += 1;
    const id = this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const message = sessionId ? { id, method, params, sessionId } : { id, method, params };
      try { this.socket.send(JSON.stringify(message)); }
      catch (error) { this.pending.delete(id); reject(new WorkspaceError('BROWSER_CDP_FAILED', error.message)); }
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new WorkspaceError('BROWSER_TIMEOUT', method + ' 超时')); }
      }, NAV_TIMEOUT).unref?.();
    });
  }

  closeAll() {
    this.closed = true;
    for (const entry of this.pending.values()) entry.reject(new WorkspaceError('BROWSER_CLOSED', '浏览器连接已断开。'));
    this.pending.clear();
  }

  close() {
    try { this.socket.close(); } catch {}
    this.closeAll();
  }
}

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new WorkspaceError('BROWSER_LAUNCH_FAILED', '浏览器调试端口无响应：' + response.status);
  return response.json();
}

async function launch(executable, { proxyPort = 0 } = {}) {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-strong-browse-'));
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--disable-extensions',
    '--hide-scrollbars',
    '--mute-audio',
    '--window-size=' + VIEWPORT.width + ',' + VIEWPORT.height,
    // Everything the renderer connects to goes through the policy proxy, which
    // pins the validated address; the bypass list keeps loopback inside it.
    ...(proxyPort ? ['--proxy-server=http://127.0.0.1:' + proxyPort, '--proxy-bypass-list=<-loopback>'] : []),
    'about:blank',
  ];
  const child = spawn(executable, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: false });
  children.add(child);
  try {
    let buffer = '';
    let port = 0;
    const wsUrl = await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error); else resolve(value);
      };
      const timer = setTimeout(() => finish(new WorkspaceError('BROWSER_TIMEOUT', '浏览器启动超时。')), 20000);
      const onData = chunk => {
        buffer += String(chunk);
        const match = /DevTools listening on (ws:\/\/[^\s]+)/.exec(buffer);
        if (!match) return;
        const parsed = /:(\d+)\//.exec(match[1]);
        port = parsed ? Number(parsed[1]) : 0;
        finish(null, match[1]);
      };
      child.stderr.on('data', onData);
      child.stdout.on('data', onData);
      child.once('error', error => finish(new WorkspaceError('BROWSER_LAUNCH_FAILED', '无法启动浏览器：' + error.message)));
      child.once('close', code => finish(new WorkspaceError('BROWSER_LAUNCH_FAILED', '浏览器提前退出（' + code + '）。')));
    });
    return { child, profile, port, wsUrl };
  } catch (error) {
    killBrowserProcess(child);
    children.delete(child);
    await delay(80);
    await removeProfile(profile);
    throw error;
  }
}

function pageTarget(list) {
  const pages = list.filter(item => item.type === 'page' && item.webSocketDebuggerUrl);
  return pages[0] ?? null;
}

// Every HTTP(S) request the browser makes — navigation, redirect, subresource,
// fetch() from page scripts — is paused here and checked against the same
// public-address policy as the host web tools. Without this, open() bypassed SSRF
// protection entirely and a public page could still reach metadata endpoints.
async function guardBrowserRequest(cdp, params, session, sessionId = null) {
  const requestId = params?.requestId;
  const raw = params?.request?.url;
  if (!requestId || typeof raw !== 'string') return;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      await cdp.send('Fetch.continueRequest', { requestId }, sessionId);
      return;
    }
    await assertPublicUrl(url, session.allowPrivate === true);
    await cdp.send('Fetch.continueRequest', { requestId }, sessionId);
  } catch {
    // Policy denials and DNS failures both fail closed.
    await cdp.send('Fetch.failRequest', { requestId, errorReason: 'AccessDenied' }, sessionId).catch(() => {});
  }
}

const FETCH_PATTERNS = Object.freeze([
  { urlPattern: 'http://*', requestStage: 'Request' },
  { urlPattern: 'https://*', requestStage: 'Request' },
]);

// The Fetch domain only pauses http(s): a page script can still open a
// WebSocket to a local service, and a hostname re-resolved by Chrome escapes the
// address the guard validated. Both are connection-level problems, so the
// browser is pointed at a loopback proxy that applies the same policy to every
// connection (absolute-URI requests, CONNECT tunnels and ws upgrades) and pins
// the address it resolved.
function hostPortTarget(authority, fallbackPort) {
  const text = String(authority ?? '').trim();
  if (!text) throw new WorkspaceError('WEB_BLOCKED_URL', '代理收到空的连接目标。');
  const bracketed = /^\[([^\]]+)\](?::(\d+))?$/.exec(text);
  if (bracketed) return { host: bracketed[1], port: Number(bracketed[2] ?? fallbackPort) };
  const split = /^([^:]+)(?::(\d+))?$/.exec(text);
  if (!split) throw new WorkspaceError('WEB_BLOCKED_URL', '无法解析连接目标：' + text);
  return { host: split[1], port: Number(split[2] ?? fallbackPort) };
}

async function assertAllowedTarget(url, allowPrivate) {
  try {
    return await assertPublicUrl(url, allowPrivate);
  } catch (error) {
    if (error instanceof WorkspaceError) throw error;
    throw new WorkspaceError('WEB_BLOCKED_URL', '无法校验连接目标：' + (error?.message ?? 'unknown'));
  }
}

function pinOptions(pinned) {
  if (!pinned) return {};
  return {
    lookup: (name, options, callback) => {
      if (options && options.all) callback(null, [{ address: pinned.address, family: pinned.family }]);
      else callback(null, pinned.address, pinned.family);
    },
  };
}

async function startPolicyProxy(session) {
  let closed = false;
  const connections = new Set();
  const upstreams = new Set();
  const track = (set, socket) => {
    set.add(socket);
    socket.once('close', () => set.delete(socket));
    return socket;
  };
  const deny = (socket, code = 403) => {
    try { socket.end('HTTP/1.1 ' + code + ' Blocked\r\nConnection: close\r\n\r\n'); } catch { /* already gone */ }
  };
  const server = http.createServer((req, res) => {
    void (async () => {
      let url;
      try { url = new URL(req.url); }
      catch { res.writeHead(400); res.end('bad proxy target'); return; }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') { res.writeHead(403); res.end('blocked'); return; }
      let pinned = null;
      try { pinned = await assertAllowedTarget(url, session.allowPrivate); }
      catch { res.writeHead(403); res.end('blocked'); return; }
      if (closed) { res.destroy(); return; }
      const transport = url.protocol === 'https:' ? https : http;
      const upstream = track(upstreams, transport.request({
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ''),
        port: url.port || undefined,
        path: url.pathname + url.search,
        method: req.method,
        headers: { ...req.headers, host: url.host },
        ...pinOptions(pinned),
      }, response => {
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(res);
      }));
      upstream.on('error', () => { try { res.writeHead(502); res.end('upstream error'); } catch { /* headers sent */ } });
      req.pipe(upstream);
    })();
  });
  server.on('connection', socket => track(connections, socket));
  server.on('connect', (req, socket) => {
    void (async () => {
      socket.on('error', () => {});
      let target;
      let pinned = null;
      try {
        target = hostPortTarget(req.url, 443);
        const url = new URL('https://' + (target.host.includes(':') ? '[' + target.host + ']' : target.host) + ':' + target.port + '/');
        pinned = await assertAllowedTarget(url, session.allowPrivate);
      } catch { deny(socket); return; }
      if (closed) { deny(socket); return; }
      const upstream = track(upstreams, net.connect({ host: target.host, port: target.port, ...pinOptions(pinned) }));
      upstream.on('error', () => deny(socket, 502));
      upstream.on('connect', () => {
        try { socket.write('HTTP/1.1 200 Connection Established\r\n\r\n'); } catch { /* gone */ }
        upstream.pipe(socket); socket.pipe(upstream);
      });
      socket.on('close', () => upstream.destroy());
    })();
  });
  // Plain ws:// upgrade: the handshake arrives as an absolute-URI GET and has to
  // be relayed byte for byte after the same policy check.
  server.on('upgrade', (req, socket) => {
    void (async () => {
      socket.on('error', () => {});
      let url;
      try { url = new URL(req.url); } catch { deny(socket, 400); return; }
      if (url.protocol !== 'http:' && url.protocol !== 'ws:') { deny(socket); return; }
      let pinned = null;
      try { pinned = await assertAllowedTarget(new URL('http:' + url.host + url.pathname + url.search), session.allowPrivate); }
      catch { deny(socket); return; }
      if (closed) { deny(socket); return; }
      const upstream = track(upstreams, net.connect({ host: url.hostname.replace(/^\[|\]$/g, ''), port: Number(url.port || 80), ...pinOptions(pinned) }));
      upstream.on('error', () => deny(socket, 502));
      upstream.on('connect', () => {
        const headers = Object.entries(req.headers).map(([key, value]) => key + ': ' + value).join('\r\n');
        upstream.write(req.method + ' ' + url.pathname + url.search + ' HTTP/1.1\r\n' + headers + '\r\n\r\n');
        upstream.pipe(socket); socket.pipe(upstream);
      });
      socket.on('close', () => upstream.destroy());
    })();
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    port: server.address().port,
    close: () => {
      if (closed) return;
      closed = true;
      try { server.close(); } catch { /* already closed */ }
      server.closeAllConnections?.();
      for (const upstream of upstreams) upstream.destroy();
      for (const socket of connections) socket.destroy();
    },
  };
}

// A popup (target=_blank) or an out-of-process iframe runs in its own CDP
// session, where the page-level Fetch domain is not enabled. Every attached
// target is paused, guarded and resumed here so it cannot escape the policy.
async function guardAttachedTarget(browser, params, session) {
  const sessionId = params?.sessionId;
  if (!sessionId) return;
  try {
    // The page this session drives already has Fetch enabled on its own
    // connection; enabling it twice would double-report every request.
    if (params?.targetInfo?.targetId !== session.mainTargetId) {
      await browser.send('Fetch.enable', { patterns: FETCH_PATTERNS }, sessionId);
    }
  } catch {
    // A target that refuses the guard stays paused and is never resumed.
    return;
  }
  await browser.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
}

async function browserGuard(port, session) {
  let info = null;
  try { info = await fetchJson('http://127.0.0.1:' + port + '/json/version'); } catch { return null; }
  if (typeof info?.webSocketDebuggerUrl !== 'string') return null;
  const browser = await Cdp.connect(info.webSocketDebuggerUrl);
  browser.on('Target.attachedToTarget', params => { void guardAttachedTarget(browser, params, session); });
  // Paused requests for an attached target are reported to the connection that
  // enabled Fetch — this one — so they must be resumed here. Without this the
  // popup stays paused forever and never loads, even when the address is allowed.
  browser.on('Fetch.requestPaused', (params, sessionId) => { void guardBrowserRequest(browser, params, session, sessionId); });
  await browser.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  return browser;
}

async function startSession(executable, options = {}, cancelled = () => false) {
  // The proxy outlives no session: it is created first so the browser starts
  // pointed at it, and is closed with the session (or on a failed start).
  const policy = { allowPrivate: options.webAllowPrivate === true };
  const proxy = await startPolicyProxy(policy);
  if (cancelled()) {
    proxy.close();
    throw new WorkspaceError('BROWSER_CLOSED', '浏览器会话已在启动期间关闭。');
  }
  let launched;
  try {
    launched = await launch(executable, { proxyPort: proxy.port });
  } catch (error) {
    proxy.close();
    throw error;
  }
  try {
    if (cancelled()) throw new WorkspaceError('BROWSER_CLOSED', '浏览器会话已在启动期间关闭。');
    let target = pageTarget(await fetchJson('http://127.0.0.1:' + launched.port + '/json/list'));
    if (!target) {
      await delay(200);
      target = pageTarget(await fetchJson('http://127.0.0.1:' + launched.port + '/json/list'));
    }
    if (!target) throw new WorkspaceError('BROWSER_LAUNCH_FAILED', '浏览器没有可用页面。');
    if (cancelled()) throw new WorkspaceError('BROWSER_CLOSED', '浏览器会话已在启动期间关闭。');
    const cdp = await Cdp.connect(target.webSocketDebuggerUrl);
    if (cancelled()) {
      cdp.close();
      throw new WorkspaceError('BROWSER_CLOSED', '浏览器会话已在启动期间关闭。');
    }
    await cdp.send('Page.enable').catch(() => {});
    await cdp.send('Runtime.enable').catch(() => {});
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: 1, mobile: false }).catch(() => {});
    const session = { executable, cdp, ...launched, proxy, policy, queue: Promise.resolve(), gate: new WaitGate(), pending: 0, lastUsed: Date.now(), shotSeq: 0, shotDir: path.join(launched.profile, 'shots'), allowPrivate: options.webAllowPrivate === true, mainTargetId: target.id, guard: null };
    cdp.on('Fetch.requestPaused', (params, sessionId) => { void guardBrowserRequest(cdp, params, session, sessionId); });
    // Do not silently continue when the guard cannot be installed.
    await cdp.send('Fetch.enable', { patterns: FETCH_PATTERNS });
    // Popups and out-of-process iframes run in their own CDP session, where the
    // page-level Fetch domain is not enabled. A browser-scoped attach keeps them
    // paused until the same guard is installed, so they cannot escape the policy.
    session.guard = await browserGuard(launched.port, session);
    return session;
  } catch (error) {
    proxy.close();
    killBrowserProcess(launched.child);
    children.delete(launched.child);
    await removeProfile(launched.profile);
    throw error;
  }
}

async function closeSession(session) {
  if (session.closing) return session.closing;
  session.gate?.wake();
  session.closing = (async () => {
    session.guard?.close();
    session.proxy?.close();
    session.cdp.close();
    killBrowserProcess(session.child);
    children.delete(session.child);
    await delay(80);
    await removeProfile(session.profile);
  })();
  return session.closing;
}

async function closeQueued(session) {
  const work = session.queue.then(() => closeSession(session));
  session.queue = work.catch(() => {});
  return work;
}

async function sessionFor(root, options) {
  const existing = sessions.get(root);
  if (existing && !existing.cdp.closed) {
    existing.lastUsed = Date.now();
    existing.allowPrivate = options.webAllowPrivate === true;
    if (existing.policy) existing.policy.allowPrivate = existing.allowPrivate;
    return existing;
  }
  if (existing) sessions.delete(root);
  const pending = pendingSessions.get(root);
  if (pending) {
    const session = await pending;
    if (closedRoots.has(root)) {
      await closeSession(session).catch(() => {});
      throw new WorkspaceError('BROWSER_CLOSED', '浏览器会话已在启动期间关闭。');
    }
    return session;
  }
  const promise = (async () => {
    const executable = options.browserPath || findBrowser();
    if (!executable) throw new WorkspaceError('BROWSER_NOT_FOUND', '没有找到 Chrome、Edge 或 Brave。请安装其中之一，或在设置里填写浏览器路径。');
    const session = await startSession(executable, options, () => closedRoots.has(root));
    if (closedRoots.has(root)) {
      await closeSession(session).catch(() => {});
      throw new WorkspaceError('BROWSER_CLOSED', '浏览器会话已在启动期间关闭。');
    }
    session.timer = setInterval(() => {
      if (session.pending > 0 || Date.now() - session.lastUsed < IDLE_MS) return;
      clearInterval(session.timer);
      sessions.delete(root);
      closeSession(session).catch(() => {});
    }, 30000);
    session.timer.unref?.();
    sessions.set(root, session);
    return session;
  })();
  pendingSessions.set(root, promise);
  try {
    return await promise;
  } finally {
    pendingSessions.delete(root);
  }
}

async function evaluate(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new WorkspaceError('BROWSER_SCRIPT_FAILED', result.exceptionDetails.text || '页面脚本出错');
  return result.result?.value;
}

const PAGE_STATE = '(() => ({ url: location.href, title: document.title, text: (document.body ? document.body.innerText : "").replace(/\\n{3,}/g, "\\n\\n") }))()';

async function waitReady(cdp) {
  const started = Date.now();
  while (Date.now() - started < NAV_TIMEOUT) {
    const state = await evaluate(cdp, 'document.readyState').catch(() => '');
    if (state === 'complete') { await delay(150); return; }
    await delay(200);
  }
}

function clip(text, maxChars) {
  const value = String(text ?? '');
  return { text: value.slice(0, maxChars), truncated: value.length > maxChars };
}

async function shot(cdp, session, fullPage = false, { format = 'png', quality = null } = {}) {
  const type = format === 'jpeg' ? 'jpeg' : 'png';
  const params = { format: type, captureBeyondViewport: Boolean(fullPage) };
  if (type === 'jpeg' && Number.isFinite(quality)) params.quality = Math.min(Math.max(Math.round(quality), 1), 100);
  const result = await cdp.send('Page.captureScreenshot', params);
  await fs.mkdir(session.shotDir, { recursive: true });
  session.shotSeq += 1;
  const file = path.join(session.shotDir, 'shot-' + session.shotSeq + (type === 'jpeg' ? '.jpg' : '.png'));
  await fs.writeFile(file, Buffer.from(result.data, 'base64'));
  let width = VIEWPORT.width;
  let height = VIEWPORT.height;
  if (fullPage) {
    const metrics = await cdp.send('Page.getLayoutMetrics').catch(() => null);
    const size = metrics?.cssContentSize;
    if (size) { width = Math.round(size.width); height = Math.round(size.height); }
  }
  return { path: file, mediaType: type === 'jpeg' ? 'image/jpeg' : 'image/png', width, height, fullPage: Boolean(fullPage) };
}

const KEY_CODES = { Enter: 13, Tab: 9, Escape: 27, Backspace: 8, Delete: 46, PageUp: 33, PageDown: 34, Home: 36, End: 35, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 };
const MODIFIER_CODES = { ctrl: 2, control: 2, alt: 1, option: 1, shift: 8, meta: 4, cmd: 4, command: 4, win: 4 };

// "Ctrl+A" / "Ctrl+Enter" / "Shift+a" → CDP key parameters: modifier mask,
// virtual key code and the character a printable key inserts. Named keys come
// from KEY_CODES; single letters and digits map to US-layout virtual keys.
export function parseKey(spec) {
  const raw = String(spec ?? '').trim();
  if (!raw) throw new WorkspaceError('INVALID_ARGUMENTS', 'press 需要 key，例如 Enter、Ctrl+A、Ctrl+Enter。');
  const tokens = raw.split('+').map((part) => part.trim());
  if (tokens.some((part) => !part)) throw new WorkspaceError('INVALID_ARGUMENTS', '无法识别按键：' + raw);
  const name = tokens[tokens.length - 1];
  let mask = 0;
  for (const token of tokens.slice(0, -1)) {
    const code = MODIFIER_CODES[token.toLowerCase()];
    if (!code) throw new WorkspaceError('INVALID_ARGUMENTS', '不支持的修饰键：只支持 Ctrl/Alt/Shift/Meta，例如 Ctrl+A、Ctrl+Enter。');
    mask |= code;
  }
  const canonical = name.length === 1 ? name : name.charAt(0).toUpperCase() + name.slice(1);
  const special = KEY_CODES[canonical];
  if (special) return { key: canonical, code: special, mask, text: undefined };
  if (/^[a-zA-Z]$/.test(name)) {
    const key = (mask & MODIFIER_CODES.shift) ? name.toUpperCase() : name.toLowerCase();
    return { key, code: key.toUpperCase().charCodeAt(0), mask, text: (mask & (MODIFIER_CODES.ctrl | MODIFIER_CODES.alt | MODIFIER_CODES.meta)) ? undefined : key };
  }
  if (/^[0-9]$/.test(name)) {
    return { key: name, code: 48 + Number(name), mask, text: (mask & (MODIFIER_CODES.ctrl | MODIFIER_CODES.alt | MODIFIER_CODES.meta)) ? undefined : name };
  }
  throw new WorkspaceError('INVALID_ARGUMENTS', '不支持的按键：' + name + '。支持 Enter/Tab/Escape/Backspace/Delete/PageUp/PageDown/Home/End/Arrow*、单个字母或数字，可加 Ctrl/Alt/Shift/Meta。');
}

async function pressKey(cdp, parsed) {
  const down = { type: 'keyDown', key: parsed.key, windowsVirtualKeyCode: parsed.code, nativeVirtualKeyCode: parsed.code, modifiers: parsed.mask };
  if (parsed.text) down.text = parsed.text;
  await cdp.send('Input.dispatchKeyEvent', down);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: parsed.key, windowsVirtualKeyCode: parsed.code, nativeVirtualKeyCode: parsed.code, modifiers: parsed.mask });
}

const TEXT_TARGETS = 'a,button,input,textarea,select,[role=button],[role=menuitem],[role=option],[role=tab],[role=link],[contenteditable=true],li,div,span,label,p,h1,h2,h3,h4,h5,h6';

// Resolve a selector or visible text to one element. Both modes prefer visible
// matches (the first hidden duplicate must not win, e.g. an input cloned
// off-screen), support a 1-based index into the ordered matches, and the text
// search also covers plain li/div/span menus, not only buttons.
function findExpression(selector, text, index) {
  const nth = Math.max(1, Math.floor(Number(index) || 1)) - 1;
  const locate = selector
    ? 'const matches = [...document.querySelectorAll(' + JSON.stringify(selector) + ')];'
    : 'const needle = ' + JSON.stringify(text ?? '') + ';'
      + ' const matches = [...document.querySelectorAll("' + TEXT_TARGETS + '")].slice(0, 800)'
      + ' .map(el => ({ el, label: (el.innerText || el.value || el.getAttribute("aria-label") || "").trim() }))'
      + ' .filter(item => item.label && item.label.includes(needle))'
      + ' .sort((a, b) => { const at = a.label === needle ? 0 : a.label.length; const bt = b.label === needle ? 0 : b.label.length; return at - bt; })'
      + ' .map(item => item.el);';
  return '(function () { ' + locate
    + ' const visible = matches.filter(el => { const r = el.getBoundingClientRect(); return r && r.width > 0 && r.height > 0; });'
    + ' const ordered = visible.length ? visible : matches;'
    + ' return ordered.length > ' + nth + ' ? ordered[' + nth + '] : null; })()';
}

export function selectorExpression(selector, text, mode, index) {
  const find = findExpression(selector, text, index);
  if (mode === 'click') return '(el => { if (!el) return false; el.click(); return true; })(' + find + ')';
  return '(el => { if (!el) return false; el.focus(); if (el.select) el.select(); return true; })(' + find + ')';
}

// Resolve an element to viewport CSS pixels so clicks go through the same
// hit-testing as a real pointer instead of el.click() (which bypasses overlays
// and does not fire pointer/mouse coordinates).
function targetExpression(selector, text, index) {
  const find = findExpression(selector, text, index);
  return '(() => { const el = ' + find + '; if (!el) return { found: false };'
    + ' el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });'
    + ' const r = el.getBoundingClientRect();'
    + ' if (!r || r.width < 1 || r.height < 1) return { found: true, visible: false, tag: (el.tagName || "").toLowerCase() };'
    + ' const label = (el.innerText || el.value || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").trim().slice(0, 100);'
    + ' return { found: true, visible: true, x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height, tag: (el.tagName || "").toLowerCase(), label };'
    + ' })()';
}

async function elementPoint(cdp, selector, text, index) {
  const target = await evaluate(cdp, targetExpression(selector, text, index));
  if (!target?.found) throw new WorkspaceError('BROWSER_TARGET_MISSING', '没找到目标元素，请给出 selector 或可见文字。');
  if (!target.visible) throw new WorkspaceError('BROWSER_TARGET_MISSING', '目标元素不可见（宽高为 0）。');
  if (target.x < 0 || target.y < 0 || target.x > VIEWPORT.width || target.y > VIEWPORT.height) {
    throw new WorkspaceError('BROWSER_TARGET_MISSING', '目标元素不在可视区域内。');
  }
  await delay(60);
  return target;
}

const BUTTON_MASK = { left: 1, right: 2, middle: 4 };

async function mouseClick(cdp, point, { button = 'left', clickCount = 1 } = {}) {
  const mask = BUTTON_MASK[button] ?? 1;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y, button: 'none', buttons: 0 });
  for (let index = 1; index <= clickCount; index++) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button, buttons: mask, clickCount: index });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button, buttons: 0, clickCount: index });
    if (index < clickCount) await delay(40);
  }
}

async function mouseDrag(cdp, from, to, button = 'left') {
  const mask = BUTTON_MASK[button] ?? 1;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y, button: 'none', buttons: 0 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button, buttons: mask, clickCount: 1 });
  const steps = 12;
  for (let index = 1; index <= steps; index++) {
    const x = from.x + ((to.x - from.x) * index) / steps;
    const y = from.y + ((to.y - from.y) * index) / steps;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button, buttons: mask });
    await delay(10);
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button, buttons: 0, clickCount: 1 });
}

const INTERACTIVE_LIMIT = 40;
// Counts every visible interactive element but returns only the first
// INTERACTIVE_LIMIT, so callers can tell "the page has more" from "this is
// everything" and scroll instead of guessing at invisible elements.
const INTERACTIVE_STATE = '(() => { const elements = []; let total = 0; const nodes = [...document.querySelectorAll("a,button,input,textarea,select,[role=button],[contenteditable=true]")];'
  + ' for (const el of nodes) { const r = el.getBoundingClientRect(); if (!r || r.width < 1 || r.height < 1) continue;'
  + ' total += 1;'
  + ' if (elements.length < ' + INTERACTIVE_LIMIT + ') elements.push({ tag: (el.tagName || "").toLowerCase(), text: (el.innerText || el.value || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").trim().slice(0, 80),'
  + ' id: el.id || undefined, name: el.name || undefined, type: el.type || undefined, href: el.href || undefined, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }); }'
  + ' return { elements, total }; })()';

// Without a selector, type into the element that currently has focus (the one
// a previous click left focused); with a selector, focus that element first.
const EDITABLE_FOCUS = '(() => { const el = document.activeElement; if (!el || el === document.body) return false;'
  + ' const tag = (el.tagName || "").toLowerCase();'
  + ' return tag === "input" || tag === "textarea" || el.isContentEditable === true; })()';

async function typeText(cdp, selector, index, text) {
  if (selector) {
    const found = await evaluate(cdp, selectorExpression(selector, '', 'focus', index));
    if (!found) throw new WorkspaceError('BROWSER_TARGET_MISSING', '没找到输入框：请给出 selector，或先用 click 聚焦输入框。');
  } else if (!(await evaluate(cdp, EDITABLE_FOCUS))) {
    throw new WorkspaceError('BROWSER_TARGET_MISSING', '当前焦点不是输入框：请先 click 输入框，或用 selector 指定目标。');
  }
  const value = String(text ?? '');
  try {
    await cdp.send('Input.insertText', { text: value });
  } catch {
    await evaluate(cdp, '(el => { if (!el) return false; const setter = Object.getOwnPropertyDescriptor(el.__proto__, "value")?.set; if (setter) setter.call(el, ' + JSON.stringify(value) + '); else el.value = ' + JSON.stringify(value) + '; el.dispatchEvent(new Event("input", { bubbles: true })); return true; })(document.activeElement)');
  }
  await evaluate(cdp, '(() => { const el = document.activeElement; if (el) el.dispatchEvent(new Event("change", { bubbles: true })); return true; })()').catch(() => {});
  return true;
}

async function runAction(session, args, signal) {
  const action = args.action;
  const maxChars = Math.min(Math.max(Number(args.maxChars ?? 4000) || 4000, 500), 20000);
  const quality = Math.min(Math.max(Math.round(Number(args.quality ?? 82) || 82), 30), 95);
  if (action === 'close') {
    return { action, closed: true };
  }
  if (action === 'open') {
    const url = String(args.url ?? '').trim();
    // Format and SSRF checks already ran in runBrowseTool before the session
    // existed; the Fetch guard below still covers redirects and page requests.
    const navigation = await session.cdp.send('Page.navigate', { url });
    if (navigation?.errorText) throw new WorkspaceError('BROWSER_NAVIGATION_FAILED', '导航失败：' + navigation.errorText);
    await waitReady(session.cdp);
    const state = await evaluate(session.cdp, PAGE_STATE);
    const body = clip(state.text, maxChars);
    return { action, url: state.url, title: state.title, text: body.text, truncated: body.truncated };
  }
  if (action === 'snapshot') {
    const state = await evaluate(session.cdp, PAGE_STATE);
    const interactive = await evaluate(session.cdp, INTERACTIVE_STATE).catch(() => ({ elements: [], total: 0 }));
    const elements = interactive.elements;
    const elementTotal = interactive.total;
    const body = clip(state.text, maxChars);
    return { action, url: state.url, title: state.title, text: body.text, truncated: body.truncated, elements, elementTotal,
      ...(elementTotal > elements.length ? { elementsTruncated: true, elementNote: '可交互元素只列出前 ' + elements.length + ' 个（共 ' + elementTotal + ' 个）；请滚动后重试 snapshot。' } : {}) };
  }
  if (action === 'view') {
    const state = await evaluate(session.cdp, PAGE_STATE);
    const interactive = await evaluate(session.cdp, INTERACTIVE_STATE).catch(() => ({ elements: [], total: 0 }));
    const elements = interactive.elements;
    const elementTotal = interactive.total;
    const image = await shot(session.cdp, session, args.fullPage === true, { format: 'jpeg', quality });
    const body = clip(state.text, maxChars);
    return { action, url: state.url, title: state.title, text: body.text, truncated: body.truncated, elements, elementTotal,
      ...(elementTotal > elements.length ? { elementsTruncated: true, elementNote: '可交互元素只列出前 ' + elements.length + ' 个（共 ' + elementTotal + ' 个）；请滚动后重试。' } : {}),
      screenshot: image, note: '已返回页面截图：' + image.path };
  }
  if (action === 'screenshot') {
    const state = await evaluate(session.cdp, PAGE_STATE);
    const image = await shot(session.cdp, session, args.fullPage === true, { format: 'jpeg', quality });
    return { action, url: state.url, title: state.title, screenshot: image, note: '截图已保存：' + image.path };
  }
  if (action === 'click') {
    const point = await elementPoint(session.cdp, args.selector, args.text, args.index);
    await mouseClick(session.cdp, point, { button: args.button ?? 'left', clickCount: args.clickCount ?? 1 });
    await delay(300);
    await waitReady(session.cdp).catch(() => {});
    const state = await evaluate(session.cdp, PAGE_STATE);
    const body = clip(state.text, maxChars);
    return { action, url: state.url, title: state.title, text: body.text, truncated: body.truncated, clicked: { tag: point.tag, label: point.label, x: point.x, y: point.y } };
  }
  if (action === 'hover') {
    const point = await elementPoint(session.cdp, args.selector, args.text, args.index);
    await session.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y, button: 'none', buttons: 0 });
    await delay(200);
    const state = await evaluate(session.cdp, PAGE_STATE);
    const body = clip(state.text, maxChars);
    return { action, url: state.url, title: state.title, text: body.text, truncated: body.truncated, hovered: { tag: point.tag, label: point.label, x: point.x, y: point.y } };
  }
  if (action === 'drag') {
    const from = await elementPoint(session.cdp, args.selector, args.text, args.index);
    const toX = Number(args.toX);
    const toY = Number(args.toY);
    await mouseDrag(session.cdp, from, { x: toX, y: toY }, args.button ?? 'left');
    await delay(200);
    const state = await evaluate(session.cdp, PAGE_STATE);
    const body = clip(state.text, maxChars);
    return { action, url: state.url, title: state.title, text: body.text, truncated: body.truncated, dragged: { from: { x: from.x, y: from.y, tag: from.tag }, to: { x: toX, y: toY } } };
  }
  if (action === 'mouse') {
    let point;
    if (args.selector || args.text) point = await elementPoint(session.cdp, args.selector, args.text, args.index);
    else {
      const x = Number(args.x);
      const y = Number(args.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new WorkspaceError('INVALID_ARGUMENTS', 'mouse 需要 x、y 或 selector/text。');
      if (x < 0 || y < 0 || x > VIEWPORT.width || y > VIEWPORT.height) {
        // Chrome silently drops clicks outside the viewport; failing here beats
        // reporting a "successful" click that changed nothing.
        throw new WorkspaceError('INVALID_ARGUMENTS', '坐标 ' + x + ',' + y + ' 超出当前视口 ' + VIEWPORT.width + 'x' + VIEWPORT.height + '；请先滚动（action=scroll）或改用 selector/text 定位。');
      }
      point = { x, y, tag: 'coordinate', label: '' };
    }
    await mouseClick(session.cdp, point, { button: args.button ?? 'left', clickCount: args.clickCount ?? 1 });
    await delay(200);
    // Coordinate clicks return the clicked point only: the full page body is
    // fetched separately via snapshot/view, not paid for on every mouse move.
    return { action, clicked: { tag: point.tag, label: point.label, x: point.x, y: point.y }, note: '坐标点击不返回页面正文；需要内容用 snapshot 或 view。' };
  }
  if (action === 'type') {
    await typeText(session.cdp, args.selector, args.index, args.text);
    return { action, typed: String(args.text ?? '').length };
  }
  if (action === 'press') {
    await pressKey(session.cdp, parseKey(args.key ?? 'Enter'));
    await delay(200);
    const state = await evaluate(session.cdp, PAGE_STATE);
    const body = clip(state.text, maxChars);
    return { action, url: state.url, title: state.title, text: body.text, truncated: body.truncated };
  }
  if (action === 'scroll') {
    const offset = Number.isFinite(Number(args.y ?? 600)) ? Number(args.y ?? 600) : 600;
    const x = Number.isFinite(Number(args.x)) ? Number(args.x) : VIEWPORT.width / 2;
    const y = VIEWPORT.height / 2;
    // A real wheel event scrolls nested scroll containers and fires the same
    // listeners as user input; window.scrollBy() did neither.
    await session.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: offset });
    await delay(150);
    const position = await evaluate(session.cdp, 'window.scrollY');
    return { action, scrollY: position };
  }
  if (action === 'wait') {
    const requested = Math.min(Math.max(Number(args.ms ?? 1000) || 0, 0), 30000);
    const outcome = await session.gate.wait(requested, signal);
    return { action, waitedMs: outcome.waitedMs, ...(outcome.interrupted ? { interrupted: true } : {}) };
  }
  throw new WorkspaceError('INVALID_ARGUMENTS', '不支持的 action：' + action);
}

export async function runBrowseTool(args = {}, { root = '', config = {}, signal } = {}) {
  signal?.throwIfAborted();
  const epoch = lifecycleEpoch;
  const action = args.action;
  if (!action) throw new WorkspaceError('INVALID_ARGUMENTS', '需要 action。');
  // Without a selector or text the element lookup matches the first candidate,
  // so a forgotten argument would silently click an arbitrary control (possibly
  // a delete or submit link) and still report success. Validate before any
  // browser start so a bad call costs nothing.
  if ((action === 'click' || action === 'hover' || action === 'drag') && !args.selector && !String(args.text ?? '').trim()) {
    throw new WorkspaceError('INVALID_ARGUMENTS', action + ' 需要 selector 或 text 指定目标元素（可先用 snapshot 的 elements 取得）。');
  }
  if (action === 'drag') {
    const toX = Number(args.toX);
    const toY = Number(args.toY);
    if (!Number.isFinite(toX) || !Number.isFinite(toY)) throw new WorkspaceError('INVALID_ARGUMENTS', 'drag 需要 toX 和 toY（目标坐标，可先用 snapshot 的 elements 取得）。');
    if (toX < 0 || toY < 0 || toX > VIEWPORT.width || toY > VIEWPORT.height) {
      throw new WorkspaceError('INVALID_ARGUMENTS', '坐标 ' + toX + ',' + toY + ' 超出当前视口 ' + VIEWPORT.width + 'x' + VIEWPORT.height + '；请先滚动（action=scroll）或改用 selector/text 定位。');
    }
  }
  const key = typeof root === 'string' && root ? root : '(default)';
  if (action === 'close') {
    const launched = pendingSessions.get(key);
    if (launched) await launched.catch(() => {});
    const session = sessions.get(key);
    if (!session) return { action, closed: true, note: '当前没有运行中的浏览器。' };
    sessions.delete(key);
    clearInterval(session.timer);
    session.gate.wake();
    await closeQueued(session);
    // Remember the explicit close: later actions fail instead of silently
    // relaunching a blank session; the caller has to open a URL again.
    closedRoots.add(key);
    return { action, closed: true };
  }
  if (action === 'open') {
    // Validate the URL and the SSRF policy before any launch so a bad open
    // cannot spend a browser start; the session Fetch guard still covers
    // redirects and page-issued requests.
    const url = String(args.url ?? '').trim();
    if (!/^https?:\/\//i.test(url)) throw new WorkspaceError('INVALID_ARGUMENTS', 'open 需要 http(s) 网址。');
    let parsed;
    try { parsed = new URL(url); }
    catch { throw new WorkspaceError('INVALID_ARGUMENTS', 'open 的网址无法解析：' + clip(url, 200)); }
    await assertPublicUrl(parsed, config?.webAllowPrivate === true);
    if (epoch !== lifecycleEpoch) throw new WorkspaceError('BROWSER_CLOSED', '浏览器会话已全局关闭。');
    // An explicit close must be undoable by reopening the URL.
    closedRoots.delete(key);
  } else if (closedRoots.has(key)) {
    throw new WorkspaceError('BROWSER_NOT_OPEN', '浏览器已用 close 关闭；请先用 action=open 重新打开网址。');
  }
  const session = await sessionFor(key, config);
  session.lastUsed = Date.now();
  session.pending += 1;
  // A read-only snapshot or screenshot does not need the page to sit still, so
  // cut an in-flight wait short instead of queueing up to 30 s behind it.
  if (WAIT_SHORTCUTS.includes(action)) session.gate.wake();
  const work = session.queue.then(async () => {
    signal?.throwIfAborted();
    const result = await runAction(session, args, signal);
    session.lastUsed = Date.now();
    return result;
  });
  session.queue = work.catch(() => {});
  try {
    return await work;
  } catch (error) {
    session.lastUsed = Date.now();
    throw error;
  } finally {
    session.pending = Math.max(0, session.pending - 1);
  }
}

export async function closeAllBrowsers() {
  lifecycleEpoch += 1;
  const pending = [...pendingSessions.entries()];
  for (const [key] of pending) closedRoots.add(key);
  await Promise.allSettled(pending.map(([, promise]) => promise));
  for (const [key, session] of sessions) {
    sessions.delete(key);
    closedRoots.add(key);
    clearInterval(session.timer);
    await closeQueued(session).catch(() => {});
  }
}

process.once('exit', () => {
  for (const child of children) killBrowserProcess(child);
});
