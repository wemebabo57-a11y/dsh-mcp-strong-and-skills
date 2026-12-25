import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { WorkspaceError } from './workspace.mjs';

// Tests replace this seam; production resolves through the system resolver.
let lookupTransport = null;

export function setLookupTransport(fn) {
  lookupTransport = typeof fn === 'function' ? fn : null;
}

async function lookupAddresses(host) {
  if (lookupTransport) return lookupTransport(host);
  return dnsLookup(host, { all: true, verbatim: true });
}

function privateIpv4(value) {
  const parts = value.split('.').map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
    // 192.0.0.0/24 and 192.0.2.0/24 (documentation) are covered by b === 0.
    || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

function privateIpv6(value) {
  const address = value.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (address === '::' || address === '::1') return true;
  // NAT64 well-known prefix 64:ff9b::/96 (and the local-use 64:ff9b:1::/48)
  // embed an IPv4 address that can be private.
  if (address.startsWith('64:ff9b:')) return true;
  // IPv4-compatible IPv6 (::/96) can encode loopback or private IPv4.
  if (address.startsWith('::')) return true;
  const compatible = /^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (compatible) return privateIpv4(compatible[1]);
  const mapped = /^::ffff:(?:([0-9a-f]{1,4}):([0-9a-f]{1,4})|(\d+\.\d+\.\d+\.\d+))$/.exec(address);
  if (mapped) {
    if (mapped[3]) return privateIpv4(mapped[3]);
    return privateIpv4([mapped[1], mapped[2]].map(part => parseInt(part, 16)).flatMap(number => [number >> 8, number & 255]).join('.'));
  }
  return address.startsWith('fc') || address.startsWith('fd') || /^fe[89ab]/.test(address) || address.startsWith('ff');
}

export async function assertPublicUrl(url, allowPrivate) {
  return resolvePublicAddress(url, allowPrivate);
}

// Resolve once, validate every returned address, and return the exact address the
// caller must connect to. A second resolution inside the browser allowed an
// attacker to answer public first and private second (DNS rebinding).
async function resolvePublicAddress(url, allowPrivate) {
  if (allowPrivate) return null;
  const parsed = url instanceof URL ? url : new URL(url);
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host === 'metadata.google.internal') {
    throw new WorkspaceError('WEB_BLOCKED_URL', '默认拒绝本机、内网和元数据地址：' + parsed.hostname);
  }
  const bare = host.replace(/^\[|\]$/g, '');
  const version = isIP(bare);
  if (version === 4 && privateIpv4(bare)) throw new WorkspaceError('WEB_BLOCKED_URL', '默认拒绝内网地址：' + parsed.hostname);
  if (version === 6 && privateIpv6(bare)) throw new WorkspaceError('WEB_BLOCKED_URL', '默认拒绝内网地址：' + parsed.hostname);
  if (version) return { address: bare, family: version };
  let addresses;
  try {
    addresses = await lookupAddresses(host);
  } catch (error) {
    // Fail closed: a resolver failure must not silently downgrade to an
    // unchecked hostname lookup inside the browser.
    throw new WorkspaceError('WEB_HTTP_FAILED', '无法解析域名：' + parsed.hostname + (error?.code ? ' (' + error.code + ')' : ''));
  }
  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new WorkspaceError('WEB_HTTP_FAILED', '域名没有可用地址：' + parsed.hostname);
  }
  for (const item of addresses) {
    if ((item.family === 4 && privateIpv4(item.address)) || (item.family === 6 && privateIpv6(item.address))) {
      throw new WorkspaceError('WEB_BLOCKED_URL', '默认拒绝解析到内网的地址：' + parsed.hostname);
    }
  }
  return { address: addresses[0].address, family: addresses[0].family };
}
