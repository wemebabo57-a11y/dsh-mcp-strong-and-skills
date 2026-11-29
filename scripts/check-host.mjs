// Integration check against published DSH modules, without a server, credentials,
// model inference, user profiles, or a bundled/imitated event dispatcher.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { apply } from '../src/index.mjs';
import { ALL_TOOLS, buildPolicy } from '../src/engine.mjs';
import { createConfigSchema, snapshotConfig } from '../src/native-config.mjs';
import { POLICY_SECTION } from '../src/native-policy.mjs';
import path from 'node:path';

const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== '--runtime') throw new Error('Usage: node scripts/check-host.mjs --runtime <isolated DSH installation directory>');
const require = createRequire(pathToFileURL(join(resolve(args[1]), 'package.json')));
const host = name => import(pathToFileURL(require.resolve(name)).href);
const { Context } = await host('@deepseek-ai/cordis');
const { SystemPrompt, renderPrompt } = await host('@deepseek-ai/dsh-system-prompt');
const { createScope } = await host('@deepseek-ai/dsh-scope');
const { assembleContextFor, installModelSelection } = await host('@deepseek-ai/dsh-agent');
const { default: z } = await host('@deepseek-ai/schemastery');
const ctx = new Context();
new SystemPrompt(ctx, {});
const tools = [];
ctx.provide('tools', { register(tool) { tools.push(tool); } });
ctx.provide('workingDirectory', { defaultDirectory: process.cwd(), async ensure(agent) { return agent.testDirectory ?? process.cwd(); } });
const state = { expandMode: true, planMode: true, enhancedThinking: true, desktopTool: false, toolSet: 'expanded', knowledgeConfig: '' };
apply(ctx, Object.fromEntries(Object.keys(state).map(key => [key, { get: () => state[key] }])));
const scopes = [], disposers = [];
function agent(id, selected, staleModel = 'other') {
  const agent = { id, options: { provider: 'initial', model: staleModel } };
  const scope = createScope(ctx, agent);
  agent.ctx = scope.ctx;
  scopes.push(scope);
  const selection = { current: selected };
  disposers.push(installModelSelection(agent.ctx, selection));
  return { agent, selection };
}
const checks = [];
const migrated = await createConfigSchema(z)['~standard'].validate({ weNeedToThinking: true, unlimitedTokens: true, toolSet: 'compact' });
assert.equal(migrated.issues, undefined);
const migratedConfig = snapshotConfig(migrated.value);
assert.equal(migratedConfig.toolSet, 'compact');
assert.equal(migratedConfig.maxSkillLoads, 2);
assert.equal(Object.hasOwn(migratedConfig, 'weNeedToThinking'), false);
assert.equal(Object.hasOwn(migratedConfig, 'unlimitedTokens'), false);
checks.push('published host schema accepts retired mode settings without activating them');
async function verify(label, entry, expectedSelection, active) {
  const context = assembleContextFor(entry.agent);
  const assembly = await ctx.systemPrompt.assemble(context);
  const policies = assembly.sections.filter(section => section.name === POLICY_SECTION);
  assert.equal(policies.length, 1);
  assert.equal(policies[0].text, buildPolicy(state, { selection: expectedSelection }), label);
  assert.equal(policies[0].text.includes('计划模式：'), active, label);
  assert.doesNotMatch(policies[0].text, /协作目标引导|无限 token 模式/, label);
  assert.ok(renderPrompt(assembly).includes(policies[0].text), 'The final system prompt must contain the accepted policy');
  assert.equal(assembly.variables.model, expectedSelection.model);
  checks.push(label);
}
try {
  const deepseek = { provider: 'proxy', model: 'deepseek-ai/DeepSeek-V4.1-Flash-1017' };
  const other = { provider: 'deepseek-official', model: 'unrelated-model' };
  const first = agent('strong-host-first', deepseek);
  const second = agent('strong-host-second', other, 'deepseek-stale-options');
  await verify('rc.3-compatible model variables and plan mode reach the final prompt', first, deepseek, true);
  await verify('another agent receives plan guidance without inheriting a model selection', second, other, true);
  first.selection.current = other;
  await verify('plan guidance survives a model selection change', first, other, true);
  first.selection.current = deepseek;
  state.enhancedThinking = false;
  await verify('the live enhanced-thinking switch keeps extension guidance', first, deepseek, true);
  state.enhancedThinking = true;
  const extendedAssembly = await ctx.systemPrompt.assemble(assembleContextFor(first.agent));
  assert.match(extendedAssembly.sections.find(section => section.name === POLICY_SECTION).text, /计划模式/);
  checks.push('extension mode policy is present in the final prompt');
  state.expandMode = false;
  await verify('the live mode switch removes the guidance', first, deepseek, false);
  state.expandMode = true;
  await verify('reenabling uses the current route', first, deepseek, true);
  const currentPrompt = async () => renderPrompt(await ctx.systemPrompt.assemble(assembleContextFor(first.agent)));
  assert.doesNotMatch(await currentPrompt(), /strong_desktop|真实桌面测试/);
  state.desktopTool = true;
  state.enhancedThinking = false;
  const desktopPrompt = await currentPrompt();
  assert.match(desktopPrompt, /strong_desktop：真实桌面测试默认交用户/);
  assert.match(desktopPrompt, /仅当用户明确要求 AI 自测，或说明要睡觉、离开或无人值守时才代测/);
  state.toolSet = 'compact';
  assert.doesNotMatch(await currentPrompt(), /strong_desktop|真实桌面测试/);
  state.desktopTool = false;
  state.toolSet = 'expanded';
  state.enhancedThinking = true;
  checks.push('human-first live desktop policy is gated by desktop and expanded tool settings');
  const rootA = path.resolve('project-a'), rootB = path.resolve('project-b');
  first.agent.testDirectory = rootA;
  second.agent.testDirectory = rootB;
  const knowledge = { projects: [{ root: rootA, name: 'A', notes: 'PROJECT_A_CARD' }, { root: rootB, name: 'B', notes: 'PROJECT_B_CARD' }], libraries: [
    { id: 'common', name: 'Common', kind: 'local', location: process.cwd(), scope: 'global' },
    { id: 'only-a', name: 'A private', kind: 'local', location: process.cwd(), scope: rootA },
  ] };
  state.knowledgeConfig = JSON.stringify(knowledge);
  const aPrompt = renderPrompt(await ctx.systemPrompt.assemble(assembleContextFor(first.agent)));
  const bPrompt = renderPrompt(await ctx.systemPrompt.assemble(assembleContextFor(second.agent)));
  assert.match(aPrompt, /PROJECT_A_CARD/); assert.doesNotMatch(aPrompt, /PROJECT_B_CARD/);
  assert.match(bPrompt, /PROJECT_B_CARD/); assert.doesNotMatch(bPrompt, /PROJECT_A_CARD/);
  checks.push('project cards are injected into the real final prompt without cross-agent leakage');
  const catalog = await tools.find(tool => tool.name === 'strong_context').execute({ action: 'knowledge' }, { agent: first.agent, signal: new AbortController().signal });
  assert.deepEqual(catalog.libraries.map(item => item.id), ['only-a', 'common']);
  checks.push('native knowledge tool resolves the same current project as the prompt');
  knowledge.projects[0].notes = 'UPDATED_PROJECT_CARD';
  state.knowledgeConfig = JSON.stringify(knowledge);
  assert.match(renderPrompt(await ctx.systemPrompt.assemble(assembleContextFor(first.agent))), /UPDATED_PROJECT_CARD/);
  checks.push('live saved project-card edits reach the next assembly');
  state.knowledgeConfig = '';
  first.agent.ctx.systemPrompt.section({ name: 'complete-user-prompt', order: 1, text: 'An explicit complete prompt', complete: true });
  const complete = await ctx.systemPrompt.assemble(assembleContextFor(first.agent));
  assert.equal(renderPrompt(complete), 'An explicit complete prompt', 'The plugin must respect a complete user-owned prompt');
  checks.push('complete user prompts retain host precedence');
  assert.deepEqual(tools.map(tool => tool.name), ALL_TOOLS.map(tool => tool.name));
  checks.push('native registration covers the canonical tool list');
  console.log(JSON.stringify({ hostVersion: require('@deepseek-ai/dsh-agent/package.json').version, checks, inferenceRequests: 0 }, null, 2));
} finally {
  for (const dispose of disposers.reverse()) dispose();
  for (const scope of scopes.reverse()) scope.dispose();
}
