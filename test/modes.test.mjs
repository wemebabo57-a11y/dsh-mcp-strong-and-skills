import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPolicy, budgetReport, toolsForConfig } from '../src/engine.mjs';
import { buildEnhancementPolicy } from '../src/thinking.mjs';
import { EXTRA_MODES, EXTRA_MODE_KEYS, buildExtendedModePolicy, buildDesignModePolicy, buildThinkingModePolicy, getModeState } from '../src/modes.mjs';
import { resolveConfig } from '../src/config.mjs';
import { estimateTokens } from '../src/policy.mjs';

const enabled = Object.freeze({ expandMode: true, planMode: true, reviewMode: true, exploreMode: true });
const allModes = ['claudeMode', 'expandMode', 'planMode', 'reviewMode', 'exploreMode'];

test('extension modes default off and leave the previous policy and tool surfaces unchanged', () => {
  const defaults = resolveConfig();
  for (const key of allModes) assert.equal(defaults[key], false, key);
  assert.equal(buildDesignModePolicy(defaults), '');
  assert.equal(buildThinkingModePolicy(defaults, { modelId: 'deepseek-flash' }), '');
  assert.equal(buildExtendedModePolicy(defaults), '');
  assert.equal(buildPolicy(), buildPolicy({ claudeMode: false, expandMode: false, planMode: false, reviewMode: false, exploreMode: false }));
  assert.deepEqual(toolsForConfig(enabled), toolsForConfig());
  assert.equal(EXTRA_MODE_KEYS.length, 3);
  for (const key of allModes) {
    for (const value of ['true', 1, null, {}]) assert.throws(() => resolveConfig({ [key]: value }), new RegExp(key));
  }
});

test('individual extra modes only activate behind the extension master switch', () => {
  for (const mode of EXTRA_MODES) {
    const off = getModeState({ [mode.key]: true });
    assert.equal(off.expand.active, false, mode.key);
    assert.equal(off.expand.modes[mode.key].requested, true, mode.key);
    assert.equal(off.expand.modes[mode.key].active, false, mode.key);
    assert.equal(buildExtendedModePolicy({ [mode.key]: true }), '', mode.key);
    const on = getModeState({ expandMode: true, [mode.key]: true });
    assert.equal(on.expand.active, true, mode.key);
    assert.equal(on.expand.modes[mode.key].active, true, mode.key);
    const policy = buildExtendedModePolicy({ expandMode: true, [mode.key]: true });
    assert.ok(policy.length > 0, mode.key);
    assert.ok(mode.policy.includes(policy), mode.key);
    for (const other of EXTRA_MODES.filter(item => item.key !== mode.key)) {
      assert.equal(on.expand.modes[other.key].active, false, other.key);
      assert.equal(policy.includes(other.policy), false, other.key);
    }
  }
});

test('plan, review and explore modes compose in a stable order and keep Claude modes independent', () => {
  const state = getModeState({ ...enabled, claudeMode: true }, { modelId: 'glm-5.3' });
  for (const key of EXTRA_MODE_KEYS) assert.equal(state.expand.modes[key].active, true, key);
  const block = buildExtendedModePolicy({ ...enabled, claudeMode: true });
  const positions = EXTRA_MODES.map(mode => block.indexOf(mode.policy));
  assert.ok(positions.every(position => position >= 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  for (const mode of EXTRA_MODES) assert.equal(block.split(mode.policy).length, 2, mode.key);
  const policy = buildPolicy({ ...enabled, claudeMode: true }, { modelId: 'glm-5.3' });
  assert.match(policy, /计划模式/);
  assert.match(policy, /审查模式/);
  assert.match(policy, /探索模式/);
  assert.match(policy, /界面参考（前端任务）/);
  assert.match(policy, /工作方法：/);
  assert.ok(estimateTokens(block) <= 500);
});

test('extension modes survive enhanced thinking off while Claude thinking guidance pauses', () => {
  const config = { ...enabled, claudeMode: true, enhancedThinking: false };
  assert.equal(buildEnhancementPolicy(config, { modelId: 'deepseek-flash' }), '');
  assert.equal(buildThinkingModePolicy(config, { modelId: 'deepseek-flash' }), '');
  assert.ok(buildExtendedModePolicy(config).includes('计划模式'));
  assert.ok(buildDesignModePolicy(config).includes('界面参考（前端任务）'));
  const policy = buildPolicy(config, { modelId: 'deepseek-flash' });
  assert.match(policy, /计划模式/);
  assert.match(policy, /界面参考（前端任务）/);
  assert.doesNotMatch(policy, /工作方法：/);
});

test('mode composition is stateless and diagnostics distinguish requested from applied guidance', () => {
  const first = buildPolicy(enabled, { modelId: 'deepseek-flash' });
  const second = buildPolicy(enabled, { modelId: 'glm-5.3' });
  assert.equal(buildPolicy(enabled, { modelId: 'deepseek-flash' }), first);
  const report = budgetReport(enabled, { modelId: 'deepseek-flash' });
  assert.equal(report.modes.expand.active, true);
  assert.equal(report.modes.expand.modes.planMode.active, true);
  assert.equal(report.modes.expand.modes.reviewMode.active, true);
  assert.equal(report.modes.expand.modes.exploreMode.active, true);
  assert.equal(budgetReport({ planMode: true }).modes.expand.modes.planMode.active, false);
  assert.equal(budgetReport({}).modes.expand.active, false);
  assert.equal(report.nativeReasoning, 'host-controlled');
  assert.equal(report.residentSkillBodies, 0);
  assert.ok(Object.isFrozen(getModeState(enabled, { modelId: 'glm-5.3' }).expand));
  assert.ok(Object.isFrozen(getModeState(enabled, { modelId: 'glm-5.3' }).expand.modes.planMode));
  assert.notEqual(first, second);
  assert.match(first, /Flash：/);
  assert.doesNotMatch(second, /Pro：|Flash：/);
});

test('extension mode blocks are bounded and never duplicate', () => {
  for (const modelId of ['other-model', 'deepseek-v4-pro', 'deepseek-flash']) {
    for (const toolSet of ['compact', 'expanded']) {
      for (const enhancedThinking of [true, false]) {
        const config = { toolSet, enhancedThinking };
        const baseline = buildPolicy(config, { modelId });
        const active = buildPolicy({ ...config, ...enabled }, { modelId });
        assert.ok(estimateTokens(active) - estimateTokens(baseline) <= 700);
        for (const mode of EXTRA_MODES) {
          const block = buildExtendedModePolicy({ ...config, ...enabled });
          assert.ok(block.includes(mode.policy));
          assert.equal(active.split(mode.policy).length, 2, mode.key + ' appears exactly once');
        }
      }
    }
  }
});
