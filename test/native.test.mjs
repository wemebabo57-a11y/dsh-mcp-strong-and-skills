import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { apply, inject, name, Config } from '../src/index.mjs';
import { StrongEngine, TOOLS, ALL_TOOLS, BASE_TOOLS, buildPolicy } from '../src/engine.mjs';
import { POLICY } from '../src/policy.mjs';
import { snapshotConfig } from '../src/native-config.mjs';
import { runBrowseTool, setClosedRootForTest, setPendingSessionForTest } from '../src/browse.mjs';

function host(ensure = async () => { throw new Error('Unexpected directory lookup'); }, defaultDirectory = process.cwd()) {
  const sections = [];
  let registry;
  let providerFactory;
  const effects = [];
  const ctx = {
    systemPrompt: { section: section => sections.push(section) },
    tools: { include: source => { registry = source; return () => { registry = undefined; }; } },
    skills: { registerProvider: create => { providerFactory = create; return () => { providerFactory = undefined; }; } },
    workingDirectory: { ensure, defaultDirectory },
    get: () => undefined,
    effect(start) { effects.push(start()); },
  };
  const visibleNames = scope => registry ? registry.getAll(scope).map(tool => tool.name) : [];
  const getTool = (toolName, scope) => registry?.get(toolName, scope);
  const dispose = async () => { for (const cleanup of effects.reverse()) await cleanup?.(); };
  return { ctx, sections, visibleNames, getTool, provider: () => providerFactory?.(), dispose };
}

function registerHost() {
  const sections = [];
  const registrations = new Map();
  const conditions = new Map();
  const ctx = {
    systemPrompt: { section: section => sections.push(section) },
    tools: { register: (definition, options) => {
      assert.equal(registrations.has(definition.name), false, 'Tool names must be unique');
      registrations.set(definition.name, definition);
      conditions.set(definition.name, options?.when);
      return () => registrations.delete(definition.name);
    } },
    workingDirectory: { ensure: async () => process.cwd(), defaultDirectory: process.cwd() },
    get: () => undefined,
  };
  return { ctx, sections, registrations, conditions };
}

async function temporaryWorkspace(t, marker) {
  const temporaryRoot = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(temporaryRoot, 'dsh-strong-native-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), temporaryRoot);
    assert.equal(path.basename(root).startsWith('dsh-strong-native-'), true);
    await fs.rm(root, { recursive: true, force: true });
  });
  await fs.writeFile(path.join(root, 'sample.mjs'), `export function ${marker}() { return 1; }\n`, 'utf8');
  return root;
}

test('native plugin registers a dynamic policy, native skill provider, and included tools', async () => {
  const { ctx, sections, visibleNames, getTool, provider } = host();
  apply(ctx);
  assert.equal(name, 'strong-skills');
  assert.deepEqual(inject, ['tools', 'systemPrompt', 'workingDirectory', 'skills']);
  assert.equal(sections.length, 1);
  assert.equal(sections[0].name, 'strong-skills:policy');
  assert.equal(sections[0].order, 650);
  assert.equal(sections[0].interpolate, false);
  assert.equal(typeof sections[0].text, 'function');
  assert.equal(sections[0].text(), buildPolicy());
  assert.equal(provider().name, 'strong-skills');
  assert.equal((await provider().list()).length, 14);
  assert.deepEqual(visibleNames(), ALL_TOOLS.map(tool => tool.name));
  for (const tool of ALL_TOOLS) {
    const definition = getTool(tool.name);
    assert.equal(definition.parameters.type, 'object');
    assert.equal(definition.output.schema.type, 'object');
    assert.equal(definition.isConcurrencySafe({}), true, tool.name);
    const canonical = { action: 'checks', truncated: false };
    const rendered = definition.output.render({}, canonical);
    assert.equal(rendered.length, 1);
    assert.equal(rendered[0].type, 'text');
    assert.deepEqual(JSON.parse(rendered[0].text), canonical);
    assert.equal(Object.hasOwn(canonical, 'content'), false, 'Rendering must not mutate the canonical value');
  }
});

test('native plugin disposal waits for pending browser launches and blocks the late session', async () => {
  const { ctx, dispose } = host();
  apply(ctx);
  let release;
  const pending = new Promise((resolve, reject) => { release = () => reject(new Error('launch cancelled')); });
  const cleanup = setPendingSessionForTest('native-plugin-dispose-root', pending);
  try {
    let finished = false;
    const closing = dispose().finally(() => { finished = true; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(finished, false);
    release();
    await closing;
    await assert.rejects(() => runBrowseTool({ action: 'snapshot' }, { root: 'native-plugin-dispose-root' }), error => error.code === 'BROWSER_NOT_OPEN');
  } finally {
    cleanup();
    setClosedRootForTest('native-plugin-dispose-root', false);
  }
});

test('one native registration follows live thinking settings and keeps the base policy when off', () => {
  const state = { enabled: true, level: 'balanced', clarification: 'more' };
  const options = {
    enhancedThinking: { get: () => state.enabled },
    thinkingLevel: { get: () => state.level },
    clarification: { get: () => state.clarification },
    toolSet: 'compact',
  };
  const { ctx, sections } = host();
  apply(ctx, options);
  const render = sections[0].text;
  const enabled = render();
  assert.ok(enabled.startsWith(POLICY));
  assert.ok(enabled.length > POLICY.length);
  state.level = 'deep';
  assert.notEqual(render(), enabled);
  state.enabled = false;
  assert.equal(render(), POLICY);
  state.clarification = 'few';
  assert.equal(render(), POLICY, 'The off switch also disables clarification additions');
  state.enabled = true;
  assert.equal(render(), buildPolicy({ toolSet: 'compact', thinkingLevel: 'deep', clarification: 'few' }));
  assert.equal(sections.length, 1, 'Live updates do not add duplicate sections');
});

test('section provider accepts an explicitly supplied model-selection context without mutation', () => {
  const { ctx, sections } = host();
  apply(ctx);
  const pro = Object.freeze({ provider: 'deepseek-official', model: 'deepseek-v4-pro', reasoningEffort: 'low' });
  const flash = Object.freeze({ provider: 'deepseek-official', model: 'deepseek-flash', reasoningEffort: 'max' });
  const render = sections[0].text;
  assert.match(render({ modelSelection: pro }), /Pro：/);
  assert.doesNotMatch(render({ modelSelection: pro }), /Flash：/);
  assert.match(render({ modelSelection: flash }), /Flash：/);
  assert.doesNotMatch(render({ modelSelection: flash }), /Pro：/);
  assert.doesNotMatch(render(), /Pro：|Flash：/);
  assert.deepEqual(pro, { provider: 'deepseek-official', model: 'deepseek-v4-pro', reasoningEffort: 'low' });
  assert.deepEqual(flash, { provider: 'deepseek-official', model: 'deepseek-flash', reasoningEffort: 'max' });
});

test('section provider follows saved switches with an explicit model-selection fixture', () => {
  const state = { claudeMode: false, expandMode: false, reviewMode: false, exploreMode: false, enhancedThinking: true };
  const options = Object.fromEntries(Object.keys(state).map(key => [key, { get: () => state[key] }]));
  const { ctx, sections } = host();
  apply(ctx, options);
  const render = sections[0].text;
  const first = Object.freeze({ model: 'gateway/DeepSeek-R1', reasoningEffort: 'low' });
  const other = Object.freeze({ provider: 'deepseek', model: 'different-model', reasoningEffort: 'max' });
  assert.equal(render({ modelSelection: first }), buildPolicy({}, { selection: first }));
  state.claudeMode = true;
  state.expandMode = true;
  state.reviewMode = true;
  state.exploreMode = true;
  assert.equal(render({ modelSelection: first }), buildPolicy(state, { selection: first }));
  assert.equal(render({ modelSelection: other }), buildPolicy(state, { selection: other }));
  assert.match(render({ modelSelection: other }), /审查模式/);
  assert.match(render({ modelSelection: other }), /探索模式/);
  state.enhancedThinking = false;
  assert.equal(render({ modelSelection: first }), buildPolicy({ enhancedThinking: false, claudeMode: true, expandMode: true, reviewMode: true, exploreMode: true }));
  state.claudeMode = false;
  state.expandMode = false;
  state.reviewMode = false;
  state.exploreMode = false;
  assert.equal(render({ modelSelection: first }), buildPolicy({ enhancedThinking: false }));
  assert.equal(sections.length, 1);
  assert.deepEqual(first, { model: 'gateway/DeepSeek-R1', reasoningEffort: 'low' });
  assert.deepEqual(other, { provider: 'deepseek', model: 'different-model', reasoningEffort: 'max' });
});

test('live compact tools disappear from discovery and reject execution until expanded again', async t => {
  const root = await temporaryWorkspace(t, 'dynamicTools');
  let toolSet = 'expanded';
  const { ctx, visibleNames, getTool } = host(undefined, root);
  apply(ctx, { toolSet: { get: () => toolSet } });
  const execution = { signal: new AbortController().signal };
  const code = getTool('strong_code');
  const review = getTool('strong_review');
  const args = { action: 'symbols', path: 'sample.mjs' };
  const first = await code.execute(args, execution);
  assert.ok(JSON.stringify(first).includes('dynamicTools'));
  toolSet = 'compact';
  assert.deepEqual(visibleNames(), BASE_TOOLS.map(tool => tool.name));
  assert.equal(getTool('strong_review'), undefined);
  await assert.rejects(review.execute({}, execution), /Unknown tool/);
  const base = await getTool('strong_context').execute({ action: 'checks' }, execution);
  assert.equal(base.action, 'checks');
  toolSet = 'expanded';
  assert.deepEqual(visibleNames(), TOOLS.map(tool => tool.name));
  assert.deepEqual(await getTool('strong_code').execute(args, execution), first);
});

test('live browser gating follows the route and the browseTool setting', async () => {
  const state = { browseTool: 'auto' };
  const { ctx, visibleNames, getTool } = host();
  ctx.get = key => key === 'llm' ? { resolveModelInfo: async (_provider, model) => ({ inputModalities: model.includes('vision') ? ['text', 'image'] : ['text'] }) } : undefined;
  apply(ctx, { browseTool: { get: () => state.browseTool } });
  const textScope = { model: { current: () => ({ provider: 'proxy', model: 'text-only' }) } };
  const visionScope = { model: { current: () => ({ provider: 'proxy', model: 'vision-model' }) } };
  assert.ok(visibleNames(textScope).includes('strong_browse'));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(visibleNames(textScope).includes('strong_browse'), false);
  assert.ok(visibleNames(visionScope).includes('strong_browse'));
  assert.equal(getTool('strong_browse', textScope), undefined);
  assert.ok(getTool('strong_browse', visionScope));
  state.browseTool = 'off';
  assert.equal(visibleNames(visionScope).includes('strong_browse'), false);
  state.browseTool = 'on';
  assert.ok(visibleNames(textScope).includes('strong_browse'));
});

test('extension modes stay live without changing compact tool discovery', async t => {
  const root = await temporaryWorkspace(t, 'extensionNative');
  const state = { expandMode: false, reviewMode: false, exploreMode: false };
  const { ctx, sections, visibleNames } = host(undefined, root);
  apply(ctx, { toolSet: 'compact', expandMode: { get: () => state.expandMode }, reviewMode: { get: () => state.reviewMode }, exploreMode: { get: () => state.exploreMode } });
  assert.deepEqual(visibleNames(), BASE_TOOLS.map(tool => tool.name));
  assert.doesNotMatch(sections[0].text(), /审查模式|探索模式/);
  state.expandMode = true;
  state.reviewMode = true;
  state.exploreMode = true;
  assert.deepEqual(visibleNames(), BASE_TOOLS.map(tool => tool.name));
  assert.match(sections[0].text(), /审查模式/);
  assert.match(sections[0].text(), /探索模式/);
  state.expandMode = false;
  assert.doesNotMatch(sections[0].text(), /审查模式|探索模式/);
  const schema = TOOLS.find(tool => tool.name === 'strong_context').inputSchema;
  assert.equal(schema.properties.limit.maximum, 200);
  assert.equal(TOOLS.some(tool => tool.name === 'strong_skill'), false);
});

test('native Standard Schema validates defaults and rejects invalid settings', async () => {
  const standard = Config['~standard'];
  assert.equal(standard.version, 1);
  const defaults = await standard.validate({});
  assert.equal(defaults.issues, undefined);
  const config = snapshotConfig(defaults.value);
  assert.equal(config.enhancedThinking, true);
  assert.equal(config.claudeMode, false);
  assert.equal(config.expandMode, false);
  assert.equal(config.reviewMode, false);
  assert.equal(config.exploreMode, false);
  assert.equal(config.thinkingLevel, 'balanced');
  assert.equal(config.clarification, 'more');
  assert.equal(config.modelPreset, 'auto');
  assert.equal(config.toolSet, 'expanded');
  assert.equal(config.browseTool, 'auto');
  assert.equal(config.ptcMode, 'auto');
  assert.equal(config.webAllowPrivate, false);
  assert.equal(config.browserPath, '');
  const retired = await standard.validate({ shellTool: 'true', desktopTool: 'true', webTool: 'yes', planMode: 1, maxSkillLoads: 8, bashTool: true });
  assert.equal(retired.issues, undefined);
  const filtered = snapshotConfig(retired.value);
  for (const key of ['shellTool', 'desktopTool', 'webTool', 'planMode', 'maxSkillLoads', 'bashTool']) assert.equal(Object.hasOwn(filtered, key), false, key);
  for (const invalid of [{ expandMode: 'true' }, { reviewMode: 0 }, { exploreMode: 'false' }, { enhancedThinking: 'false' }, { claudeMode: 'true' }, { thinkingLevel: 'unbounded' }, { toolSet: 'all' }, { modelPreset: 'deepseek-v4.1-flash-api' }, { browseTool: 'always' }, { ptcMode: 'always' }, { maxFiles: 1 }, { browserPath: 'x'.repeat(1001) }]) {
    const result = await standard.validate(invalid);
    assert.ok(result.issues?.length, JSON.stringify(invalid));
  }
});

test('each native call resolves the current caller directory and forwards agent and signal', async t => {
  const first = await temporaryWorkspace(t, 'firstMarker');
  const second = await temporaryWorkspace(t, 'secondMarker');
  const calls = [];
  let currentDirectory = first;
  const agent = { session: { header: { cwd: 'original-project-is-not-current-directory' } } };
  const firstControl = new AbortController();
  const secondControl = new AbortController();
  const { ctx, getTool } = host(async (receivedAgent, signal) => {
    calls.push({ agent: receivedAgent, signal });
    return currentDirectory;
  });
  apply(ctx);
  const tool = getTool('strong_code');
  const firstResult = await tool.execute({ action: 'symbols', path: 'sample.mjs' }, { agent, signal: firstControl.signal });
  currentDirectory = second;
  const secondResult = await tool.execute({ action: 'symbols', path: 'sample.mjs' }, { agent, signal: secondControl.signal });
  assert.ok(JSON.stringify(firstResult).includes('firstMarker'));
  assert.ok(JSON.stringify(secondResult).includes('secondMarker'));
  assert.deepEqual(calls, [{ agent, signal: firstControl.signal }, { agent, signal: secondControl.signal }]);
  assert.equal(Object.hasOwn(firstResult, 'content'), false, 'Execute returns JSON, not an MCP envelope');
});

test('calls without an agent use the configured default directory', async t => {
  const root = await temporaryWorkspace(t, 'defaultMarker');
  const { ctx, getTool } = host(undefined, root);
  apply(ctx);
  const result = await getTool('strong_code').execute({ action: 'symbols', path: 'sample.mjs' }, { signal: new AbortController().signal });
  assert.ok(JSON.stringify(result).includes('defaultMarker'));
});

test('native gateway validates model arguments instead of trusting raw tool schemas', async t => {
  const root = await temporaryWorkspace(t, 'safeMarker');
  const { ctx, getTool } = host(async () => root);
  apply(ctx);
  const execution = { agent: {}, signal: new AbortController().signal };
  const context = getTool('strong_context');
  const code = getTool('strong_code');
  for (const args of [null, [], {}, { action: 'map' }, { action: 'read', path: 'sample.mjs' }, { action: 'checks', unknown: true }]) {
    await assert.rejects(context.execute(args, execution));
  }
  await assert.rejects(code.execute({ action: 'symbols', limit: 501 }, execution));
  await assert.rejects(code.execute({ action: 'diagnostics' }, execution));
});

test('pre-cancelled calls do not resolve directories or start work', async () => {
  let lookups = 0;
  const { ctx, getTool } = host(async () => { lookups++; return process.cwd(); });
  apply(ctx);
  const control = new AbortController();
  const reason = new Error('Cancelled before dispatch');
  control.abort(reason);
  await assert.rejects(
    getTool('strong_code').execute({ action: 'symbols' }, { agent: {}, signal: control.signal }),
    error => error === reason,
  );
  assert.equal(lookups, 0);
});

test('cancellation propagates to a pending directory resolution', async () => {
  let entered;
  const enteredPromise = new Promise(resolve => { entered = resolve; });
  const control = new AbortController();
  const agent = {};
  const reason = new Error('Cancelled while resolving caller');
  const { ctx, getTool } = host((receivedAgent, signal) => {
    assert.equal(receivedAgent, agent);
    assert.equal(signal, control.signal);
    entered();
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  apply(ctx);
  const pending = getTool('strong_code').execute({ action: 'symbols' }, { agent, signal: control.signal });
  await enteredPromise;
  control.abort(reason);
  await assert.rejects(pending, error => error === reason);
});

test('directory provider failures propagate instead of falling back to the host cwd', async () => {
  const failure = new Error('Session workspace is unavailable');
  const { ctx, getTool } = host(async () => { throw failure; });
  apply(ctx);
  await assert.rejects(
    getTool('strong_code').execute({ action: 'symbols' }, { agent: {}, signal: new AbortController().signal }),
    error => error === failure,
  );
});

test('invalid native configuration fails before contributing prompts, tools, or skills', () => {
  for (const options of [null, [], { profile: 'unlimited' }, { unknown: true }, { enhancedThinking: { get: () => 'false' } }, { toolSet: { get: () => 'all' } }]) {
    const { ctx, sections, visibleNames, provider } = host();
    assert.throws(() => apply(ctx, options));
    assert.equal(sections.length, 0);
    assert.deepEqual(visibleNames(), []);
    assert.equal(provider(), undefined);
  }
});

test('older hosts without include() fall back to register() with live predicates', async () => {
  const { ctx, sections, registrations, conditions } = registerHost();
  apply(ctx, { toolSet: 'compact' });
  assert.equal(sections.length, 1);
  assert.deepEqual([...registrations.keys()], ALL_TOOLS.map(tool => tool.name));
  assert.equal(conditions.get('strong_context'), undefined);
  assert.equal(conditions.get('strong_code'), undefined);
  assert.equal(conditions.get('strong_review')(), false);
  assert.equal(await conditions.get('strong_browse')(), false);
});

test('screenshot attachment stays pure JSON while rendering an image block', async t => {
  const root = await temporaryWorkspace(t, 'screenshot');
  const png = path.join(root, 'shot.png');
  await fs.writeFile(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
  const original = StrongEngine.prototype.call;
  StrongEngine.prototype.call = async () => ({
    action: 'screenshot', url: 'https://example.com/', title: 'Example',
    screenshot: { path: png, mediaType: 'image/png', width: 1, height: 1, fullPage: false }, note: 'saved',
  });
  t.after(() => { StrongEngine.prototype.call = original; });
  const { ctx, getTool } = host(undefined, root);
  ctx.get = key => {
    if (key === 'llm') return { resolveModelInfo: async (_provider, model) => ({ inputModalities: model.includes('vision') ? ['text', 'image'] : ['text'] }) };
    if (key === 'attachments') return { saveImage: async () => ({ id: 'image-1' }) };
    return undefined;
  };
  apply(ctx);
  const execution = { signal: new AbortController().signal, modelSelection: { provider: 'test-vision', model: 'vision' } };
  const tool = getTool('strong_browse');
  const value = await tool.execute({ action: 'screenshot' }, execution);
  assert.equal(value.image.attached, true);
  assert.equal(Object.hasOwn(value, 'screenshot'), false);
  assert.equal(Object.hasOwn(value, '_imageBlocks'), false);
  for (const key of Object.getOwnPropertyNames(value)) {
    assert.equal(Object.getOwnPropertyDescriptor(value, key).enumerable, true, key);
  }
  assert.equal(JSON.stringify(value).includes('image-1'), false);
  const rendered = tool.output.render({}, value);
  assert.equal(rendered.length, 2);
  assert.equal(rendered[0].type, 'text');
  assert.deepEqual(JSON.parse(rendered[0].text), value);
  assert.deepEqual(rendered[1], { type: 'image', attachment: { id: 'image-1' } });

  const textOnly = await tool.execute({ action: 'screenshot' }, { signal: execution.signal, modelSelection: { provider: 'test-text', model: 'text-only' } });
  assert.equal(textOnly.image.attached, false);
  assert.equal(tool.output.render({}, textOnly).length, 1);
});
