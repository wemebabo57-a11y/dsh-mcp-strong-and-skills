// Integration check against published DSH 0.3.0 modules, without a server,
// credentials, model inference, user profiles, or a bundled/imitated event
// dispatcher.
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { apply } from '../src/index.mjs';
import { ALL_TOOLS, BASE_TOOLS, buildPolicy } from '../src/engine.mjs';
import { createConfigSchema, snapshotConfig } from '../src/native-config.mjs';
import { POLICY_SECTION } from '../src/native-policy.mjs';
import { SKILL_CATALOG } from '../src/skills.mjs';
import { runBrowseTool, setClosedRootForTest, setPendingSessionForTest } from '../src/browse.mjs';

const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== '--runtime') throw new Error('Usage: node scripts/check-host.mjs --runtime <isolated DSH installation directory>');
const require = createRequire(pathToFileURL(join(resolve(args[1]), 'package.json')));
const host = name => import(pathToFileURL(require.resolve(name)).href);
const { Context } = await host('@deepseek-ai/cordis');
const { SystemPrompt, renderPrompt } = await host('@deepseek-ai/dsh-system-prompt');
const { ToolsService } = await host('@deepseek-ai/dsh-tools');
const { NativeToolRegistry } = await host('@deepseek-ai/dsh-tools/pipeline');
const { default: SkillRegistry } = await host('@deepseek-ai/dsh-skill');
const { createScope } = await host('@deepseek-ai/dsh-scope');
const { assembleContextFor } = await host('@deepseek-ai/dsh-agent');
const { default: z } = await host('@deepseek-ai/schemastery');

const ctx = new Context();
const systemPrompt = new SystemPrompt(ctx, { personaPrefix: { get: () => '' }, personaSuffix: { get: () => '' } });
systemPrompt.admission = { stateOf: () => undefined };
new ToolsService(ctx);
ctx.tools.setRoot(new NativeToolRegistry());
new SkillRegistry(ctx);
ctx.provide('workingDirectory', { defaultDirectory: process.cwd(), async ensure(agent) { return agent.testDirectory ?? process.cwd(); } });
ctx.provide('llm', { async resolveModelInfo(_provider, model) { return { inputModalities: model.includes('vision') ? ['text', 'image'] : ['text'] }; } });

const state = {
  expandMode: true, enhancedThinking: true, toolSet: 'expanded', knowledgeConfig: '',
  browseTool: 'auto', reviewMode: false, exploreMode: false, modelPreset: 'auto',
  thinkingLevel: 'balanced', clarification: 'more', claudeMode: false, webAllowPrivate: false,
  ptcMode: 'auto', browserPath: '', profile: 'balanced',
};
apply(ctx, Object.fromEntries(Object.keys(state).map(key => [key, { get: () => state[key] }])));

const checks = [];
const names = tools => tools.map(tool => tool.name);
const wait = () => new Promise(resolve => setTimeout(resolve, 20));

// Retired fields stay accepted for old profiles but never reactivate removed features.
const migrated = await createConfigSchema(z)['~standard'].validate({
  weNeedToThinking: true, unlimitedTokens: true, bashTool: true, shellTool: true,
  shellBackend: 'git-bash', shellPath: 'C:/Git/bin/bash.exe', wslDistro: 'Ubuntu',
  desktopTool: true, webTool: false, planMode: true, maxSkillLoads: 1, toolSet: 'compact',
});
assert.equal(migrated.issues, undefined);
const migratedConfig = snapshotConfig(migrated.value);
assert.equal(migratedConfig.toolSet, 'compact');
for (const key of ['weNeedToThinking', 'unlimitedTokens', 'bashTool', 'shellTool', 'shellBackend', 'shellPath', 'wslDistro', 'desktopTool', 'webTool', 'planMode', 'maxSkillLoads']) {
  assert.equal(Object.hasOwn(migratedConfig, key), false, key);
}
checks.push('published host schema accepts retired settings without activating them');

// Native skill provider: all bundled skills are discoverable and loadable.
const skills = await ctx.skills.list();
assert.deepEqual(skills.map(skill => skill.name).sort(), SKILL_CATALOG.map(skill => skill.id).sort());
assert.equal(skills.length, 14);
const debugSkill = await ctx.skills.get('debug');
assert.ok(debugSkill?.content?.length > 100);
assert.equal(debugSkill.provider, 'strong-skills');
assert.equal(debugSkill.source, 'bundled');
checks.push('native skill provider lists and loads all bundled skills');

// Real tool registry inclusion: compact/expanded and browser gating stay live.
const textSelection = { provider: 'proxy', model: 'text-only' };
const visionSelection = { provider: 'proxy', model: 'vision-model' };
function agent(id, selection, directory = process.cwd()) {
  const value = { id, options: { provider: 'initial', model: 'stale-options' }, model: { current: () => selection }, session: {}, testDirectory: directory };
  const scope = createScope(ctx, value);
  value.ctx = scope.ctx;
  return { agent: value, scope, selection };
}
const text = agent('strong-host-text', textSelection);
const vision = agent('strong-host-vision', visionSelection);
assert.deepEqual(names(ctx.tools.getAll()), names(ALL_TOOLS));
assert.deepEqual(names(ctx.tools.getAll(text.agent)), names(ALL_TOOLS));
await wait();
assert.deepEqual(names(ctx.tools.getAll(text.agent)), names([...BASE_TOOLS, ALL_TOOLS.find(tool => tool.name === 'strong_review')]));
assert.deepEqual(names(ctx.tools.getAll(vision.agent)), names(ALL_TOOLS));
assert.equal(ctx.tools.get('strong_browse', text.agent), undefined);
assert.ok(ctx.tools.get('strong_browse', vision.agent));
state.toolSet = 'compact';
assert.deepEqual(names(ctx.tools.getAll(text.agent)), names(BASE_TOOLS));
assert.equal(ctx.tools.get('strong_review', text.agent), undefined);
state.toolSet = 'expanded';
state.browseTool = 'on';
assert.ok(ctx.tools.get('strong_browse', text.agent));
state.browseTool = 'off';
assert.equal(ctx.tools.get('strong_browse', vision.agent), undefined);
state.browseTool = 'auto';
checks.push('real tool registry inclusion applies compact, expanded and browser visibility live');
state.browseTool = 'off';

// Prompt assembly: model selection, live config, and final rendered prompt.
const policyFor = (selection, extra = {}) => buildPolicy(state, { selection, ptcAvailable: false, browseAvailable: false, ...extra });
async function verifyPolicy(label, entry, selection, expected) {
  const assembly = await ctx.systemPrompt.assemble({ ...assembleContextFor(entry.agent), modelSelection: selection });
  const sections = assembly.sections.filter(section => section.name === POLICY_SECTION);
  assert.equal(sections.length, 1, label);
  assert.equal(sections[0].text, expected, label);
  assert.ok(renderPrompt(assembly).includes(sections[0].text), 'The final system prompt must contain the accepted policy');
  checks.push(label);
}
await verifyPolicy('DSH 0.3.0 model selection reaches the final prompt', text, textSelection, policyFor(textSelection));
const deepseek = { provider: 'proxy', model: 'deepseek-ai/DeepSeek-V4.1-Flash-1017' };
const deepseekAgent = agent('strong-host-deepseek', deepseek);
await verifyPolicy('DeepSeek strategy follows the selected route', deepseekAgent, deepseek, policyFor(deepseek));
assert.match(policyFor(deepseek), /Flash：/);
const fallbackAssembly = await ctx.systemPrompt.assemble(assembleContextFor(deepseekAgent.agent));
assert.equal(fallbackAssembly.sections.find(section => section.name === POLICY_SECTION).text, policyFor(deepseek));
checks.push('assembly without explicit modelSelection falls back to AgentModel.current()');
state.enhancedThinking = false;
await verifyPolicy('the live enhanced-thinking switch updates the policy', text, textSelection, policyFor(textSelection));
state.enhancedThinking = true;
state.expandMode = true;
state.reviewMode = true;
state.exploreMode = true;
const modePolicy = policyFor(textSelection);
assert.match(modePolicy, /审查模式/);
assert.match(modePolicy, /探索模式/);
await verifyPolicy('review and explore modes reach the final prompt', text, textSelection, modePolicy);
state.expandMode = false;
const collapsed = policyFor(textSelection);
assert.doesNotMatch(collapsed, /审查模式|探索模式/);
await verifyPolicy('the live mode switch removes extension guidance', text, textSelection, collapsed);
state.expandMode = true;
state.reviewMode = false;
state.exploreMode = false;
checks.push('live mode switches update the final prompt');

// Project cards and knowledge sources stay scoped to the current project.
const tempBase = await fs.realpath(os.tmpdir());
const rootA = await fs.mkdtemp(path.join(tempBase, 'strong-host-a-'));
const rootB = await fs.mkdtemp(path.join(tempBase, 'strong-host-b-'));
text.agent.testDirectory = rootA;
const other = agent('strong-host-other', textSelection, rootB);
const knowledge = { projects: [{ root: rootA, name: 'A', notes: 'PROJECT_A_CARD' }, { root: rootB, name: 'B', notes: 'PROJECT_B_CARD' }], libraries: [
  { id: 'common', name: 'Common', kind: 'local', location: process.cwd(), scope: 'global' },
  { id: 'only-a', name: 'A private', kind: 'local', location: process.cwd(), scope: rootA },
] };
state.knowledgeConfig = JSON.stringify(knowledge);
const aPrompt = renderPrompt(await ctx.systemPrompt.assemble({ ...assembleContextFor(text.agent), modelSelection: textSelection }));
const bPrompt = renderPrompt(await ctx.systemPrompt.assemble({ ...assembleContextFor(other.agent), modelSelection: textSelection }));
assert.match(aPrompt, /PROJECT_A_CARD/); assert.doesNotMatch(aPrompt, /PROJECT_B_CARD/);
assert.match(bPrompt, /PROJECT_B_CARD/); assert.doesNotMatch(bPrompt, /PROJECT_A_CARD/);
checks.push('project cards are injected into the real final prompt without cross-agent leakage');
const catalog = await ctx.tools.get('strong_context', text.agent).execute({ action: 'knowledge' }, { agent: text.agent, signal: new AbortController().signal });
assert.deepEqual(catalog.libraries.map(item => item.id), ['only-a', 'common']);
checks.push('native knowledge tool resolves the same current project as the prompt');
knowledge.projects[0].notes = 'UPDATED_PROJECT_CARD';
state.knowledgeConfig = JSON.stringify(knowledge);
assert.match(renderPrompt(await ctx.systemPrompt.assemble({ ...assembleContextFor(text.agent), modelSelection: textSelection })), /UPDATED_PROJECT_CARD/);
checks.push('live saved project-card edits reach the next assembly');
state.knowledgeConfig = '';

// Complete user-owned prompts retain precedence.
text.agent.ctx.systemPrompt.section({ name: 'complete-user-prompt', order: 1, text: 'An explicit complete prompt', complete: true });
const complete = await ctx.systemPrompt.assemble({ ...assembleContextFor(text.agent), modelSelection: textSelection });
assert.equal(renderPrompt(complete), 'An explicit complete prompt');
checks.push('complete user prompts retain host precedence');

// A real tool execution through the included registry.
const checksResult = await ctx.tools.get('strong_context', text.agent).execute({ action: 'checks' }, { agent: text.agent, signal: new AbortController().signal });
assert.equal(checksResult.action, 'checks');
assert.equal(checksResult.executed, false);
checks.push('included tools execute through the real registry');

for (const entry of [text, vision, deepseekAgent, other]) entry.scope.dispose();
await fs.rm(rootA, { recursive: true, force: true });
await fs.rm(rootB, { recursive: true, force: true });

// Plugin unload joins the owner fiber's async teardown and cleans pending browser launches.
let releasePending;
const pending = new Promise((resolve, reject) => { releasePending = () => reject(new Error('launch cancelled')); });
const cleanupPending = setPendingSessionForTest('host-plugin-dispose', pending);
let unloaded = false;
const unloading = ctx.fiber.dispose().finally(() => { unloaded = true; });
await new Promise(resolve => setImmediate(resolve));
assert.equal(unloaded, false);
releasePending();
await unloading;
await assert.rejects(
  () => runBrowseTool({ action: 'snapshot' }, { root: 'host-plugin-dispose' }),
  error => error.code === 'BROWSER_NOT_OPEN',
);
cleanupPending();
setClosedRootForTest('host-plugin-dispose', false);
checks.push('real plugin unload awaits pending browser cleanup and blocks the late session');
console.log(JSON.stringify({ hostVersion: require('@deepseek-ai/dsh-agent/package.json').version, checks, inferenceRequests: 0 }, null, 2));
