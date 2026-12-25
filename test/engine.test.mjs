import test from 'node:test';
import assert from 'node:assert/strict';
import { boundResult, budgetReport, StrongEngine, BASE_TOOLS, TOOLS, toolsForConfig, buildPolicy } from '../src/engine.mjs';
import { resolveConfig } from '../src/config.mjs';
import { snapshotConfig } from '../src/native-config.mjs';
import { POLICY, estimateTokens } from '../src/policy.mjs';
import { parseArgs } from '../bin/strong.mjs';

test('bounded canonical results remain valid JSON and disclose truncation', () => {
  const large = { skills: [{ id: 'large', content: '中文😀'.repeat(10000) }], matches: Array.from({ length: 500 }, (_, line) => ({ line, text: 'x'.repeat(100) })) };
  const result = boundResult(large, 2000);
  assert.ok(JSON.stringify(result).length <= 2000);
  assert.equal(result.truncated, true);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  assert.equal(large.skills[0].content.length, 40000, 'caller value stays intact');
});

test('profiles enforce hard bounds without hidden model calls', () => {
  for (const profile of ['lean', 'balanced', 'thorough']) {
    const report = budgetReport({ profile });
    assert.equal(report.residentTools, TOOLS.length);
    assert.equal(report.residentSkillBodies, 0);
    assert.ok(report.approximateResidentTokens < 1200);
  }
  assert.equal(resolveConfig({ profile: undefined }).profile, 'balanced');
  for (const config of [{ profile: 'missing' }, { profile: null }, { profile: ['lean'] }, { maxFiles: Infinity }, { maxOutputChars: 0 }, { maxFileBytes: 99999999 }, { enhancedThinking: 'false' }, { thinkingLevel: 'unbounded' }, { clarification: 'always' }, { modelPreset: 'deepseek-flash-api' }, { toolSet: 'all' }, { token: 'secret' }, JSON.parse('{"__proto__":{}}')]) {
    assert.throws(() => resolveConfig(config));
  }
  assert.ok(new StrongEngine('.') instanceof StrongEngine); // No network or project reads during construction.
});

test('retired 0.4.x fields are accepted and ignored', () => {
  const baseline = resolveConfig();
  const retired = { weNeedToThinking: true, unlimitedTokens: true, bashTool: true, shellTool: true, shellBackend: 'git-bash', shellPath: 'C:/Git/bin/bash.exe', wslDistro: 'Ubuntu', desktopTool: true, webTool: false, planMode: true, maxSkillLoads: 1 };
  assert.deepEqual(resolveConfig(retired), baseline);
  const getter = { get() { assert.fail('Retired settings should not be read'); } };
  assert.deepEqual(snapshotConfig({ ...retired, shellTool: getter, maxSkillLoads: getter }), baseline);
  assert.throws(() => resolveConfig({ ...retired, unknown: true }), /Unknown config: unknown/);
});

test('expanded and compact budgets account for the active policy and schemas', async () => {
  const expanded = budgetReport();
  const compactOptions = { toolSet: 'compact', enhancedThinking: false };
  const compact = budgetReport(compactOptions);
  assert.deepEqual(toolsForConfig(), TOOLS);
  assert.deepEqual(toolsForConfig(compactOptions), BASE_TOOLS);
  assert.deepEqual(toolsForConfig({ browseTool: 'off' }), TOOLS.filter(tool => tool.name !== 'strong_browse'));
  assert.deepEqual(toolsForConfig({ browseTool: 'auto' }, { browseAvailable: false }), TOOLS.filter(tool => tool.name !== 'strong_browse'));
  assert.deepEqual(toolsForConfig({ browseTool: 'on' }, { browseAvailable: false }), TOOLS);
  assert.equal(compact.residentTools, 2);
  assert.equal(compact.policyChars, POLICY.length);
  assert.equal(buildPolicy(compactOptions), POLICY);
  assert.equal(compact.toolSchemaChars, JSON.stringify(BASE_TOOLS).length);
  assert.equal(expanded.toolSchemaChars, JSON.stringify(TOOLS).length);
  assert.ok(compact.approximateResidentTokens < expanded.approximateResidentTokens);
  assert.ok(expanded.approximateResidentTokens < 1200);
  const compactEngine = new StrongEngine('.', compactOptions);
  await assert.rejects(compactEngine.call('strong_review', {}), /Unknown tool/);
  await assert.rejects(compactEngine.call('strong_browse', { action: 'snapshot' }), /Unknown tool/);
  await assert.rejects(compactEngine.call('strong_context', { action: 'map' }), /Invalid action/);
});

test('host tools stay primary and only the plugin tools are routed', () => {
  const base = buildPolicy();
  assert.ok(base.startsWith(POLICY));
  assert.ok(POLICY.startsWith('宿主工具优先'));
  assert.match(POLICY, /命令用 bash\/pwsh/);
  assert.match(POLICY, /文件用 read\/edit\/glob\/grep/);
  assert.match(POLICY, /联网用 web_search\/web_fetch/);
  assert.match(POLICY, /技能用 skill/);
  assert.match(POLICY, /计划用 \/plan/);
  assert.match(POLICY, /桌面用 CUA/);
  assert.match(POLICY, /strong_context/);
  assert.match(POLICY, /strong_code/);
  assert.match(base, /差异审查用 strong_review/);
  assert.match(base, /真实网页用 strong_browse/);
  assert.doesNotMatch(base, /strong_shell|strong_web|strong_desktop|strong_task|strong_skill|strong_git/);
  assert.doesNotMatch(buildPolicy({ toolSet: 'compact' }), /strong_review|strong_browse/);
  assert.doesNotMatch(buildPolicy({ browseTool: 'off' }), /strong_browse/);
  assert.doesNotMatch(buildPolicy({ browseTool: 'auto' }, { browseAvailable: false }), /strong_browse/);
});

test('resident policy text stays inside the published token ceiling', () => {
  const expanded = budgetReport();
  assert.ok(expanded.policyChars <= 600, String(expanded.policyChars));
  assert.ok(estimateTokens(buildPolicy()) <= 480, String(estimateTokens(buildPolicy())));
  assert.ok(expanded.approximateResidentTokens <= 1200, String(expanded.approximateResidentTokens));
  assert.ok(budgetReport({ toolSet: 'compact', enhancedThinking: false }).approximateResidentTokens < 650);
  assert.ok(budgetReport({ browseTool: 'off' }).approximateResidentTokens < 1000);
});

test('fresh config snapshots update budgets and profile limits without retaining stale defaults', () => {
  const state = { profile: 'balanced', enhancedThinking: true, toolSet: 'expanded', maxFiles: undefined };
  const references = Object.fromEntries(Object.keys(state).map(key => [key, { get: () => state[key] }]));
  const initial = budgetReport(snapshotConfig(references));
  assert.equal(initial.maxResultChars, 6000);
  assert.equal(initial.maxFiles, 800);
  assert.equal(initial.residentTools, TOOLS.length);
  state.profile = 'lean';
  state.enhancedThinking = false;
  state.toolSet = 'compact';
  const lean = budgetReport(snapshotConfig(references));
  assert.equal(lean.maxResultChars, 4000);
  assert.equal(lean.maxFiles, 400);
  assert.equal(lean.residentTools, 2);
  assert.equal(lean.enhancedThinking, false);
  assert.ok(lean.approximateResidentTokens < initial.approximateResidentTokens);
  state.maxFiles = 123;
  state.profile = 'thorough';
  assert.equal(budgetReport(snapshotConfig(references)).maxFiles, 123);
  state.maxFiles = undefined;
  assert.equal(budgetReport(snapshotConfig(references)).maxFiles, 2000);
});

test('budget diagnostics identify policy profiles while preserving host reasoning choices', () => {
  const selection = Object.freeze({ provider: 'gateway', model: 'deepseek-flash', reasoningEffort: 'low' });
  const automatic = budgetReport({}, { selection });
  assert.equal(automatic.modelProfile.id, 'deepseek-v4.1-flash-1017');
  assert.equal(automatic.modelProfile.apiModel, 'deepseek-flash');
  assert.equal(automatic.nativeReasoning, 'host-controlled');
  const manual = budgetReport({ modelPreset: 'deepseek-v4-pro' }, { selection });
  assert.equal(manual.modelProfile.family, 'pro');
  assert.equal(manual.modelProfile.selectedModel, 'deepseek-flash');
  assert.equal(manual.modelProfile.detectedFrom, 'preset');
  assert.deepEqual(selection, { provider: 'gateway', model: 'deepseek-flash', reasoningEffort: 'low' });
});

test('CLI rejects missing values and duplicate options', () => {
  assert.deepEqual(parseArgs(['skill', '--id', 'debug']), { command: 'skill', options: { id: 'debug' } });
  assert.throws(() => parseArgs(['serve', '--root']));
  assert.throws(() => parseArgs(['serve', '--root', '.', '--root', 'src']));
});

test('browser is the only optional network tool and stays independently gated', () => {
  const names = list => list.map(tool => tool.name);
  assert.deepEqual(names(TOOLS), ['strong_context', 'strong_code', 'strong_review', 'strong_browse']);
  assert.equal(names(toolsForConfig({ toolSet: 'compact' })).includes('strong_browse'), false);
  assert.equal(names(toolsForConfig({ toolSet: 'compact', browseTool: 'on' })).includes('strong_browse'), false);
  assert.equal(names(toolsForConfig({ browseTool: 'off' })).includes('strong_browse'), false);
  assert.equal(names(toolsForConfig({ browseTool: 'auto' }, { browseAvailable: false })).includes('strong_browse'), false);
  assert.equal(names(toolsForConfig({ browseTool: 'auto' }, { browseAvailable: true })).includes('strong_browse'), true);
  assert.equal(names(toolsForConfig({ browseTool: 'on' }, { browseAvailable: false })).includes('strong_browse'), true);
  assert.equal(budgetReport({ browseTool: 'off' }).residentTools, TOOLS.length - 1);
  assert.match(buildPolicy({}), /strong_browse/);
  assert.doesNotMatch(buildPolicy({ browseTool: 'off' }), /strong_browse/);
  assert.doesNotMatch(buildPolicy({ browseTool: 'auto' }, { browseAvailable: false }), /strong_browse/);
  assert.throws(() => resolveConfig({ browseTool: 'always' }), /browseTool/);
  assert.throws(() => resolveConfig({ ptcMode: 'always' }), /ptcMode/);
  assert.throws(() => resolveConfig({ browserPath: 'x'.repeat(1001) }), /browserPath/);
});
