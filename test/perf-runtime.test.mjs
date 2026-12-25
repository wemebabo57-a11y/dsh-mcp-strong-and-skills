import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { resolveConfig } from '../src/config.mjs';
import { BASE_TOOLS, StrongEngine, budgetReport, buildPolicy, toolsForConfig } from '../src/engine.mjs';
import { WAIT_SHORTCUTS, WaitGate } from '../src/browse.mjs';

// A config large enough that re-parsing it per call dominates the measurement:
// 50 project notes of 1200 characters plus 20 library entries (~64 KB).
const notes = 'x'.repeat(1200);
const knowledgeConfig = JSON.stringify({
  projects: Array.from({ length: 50 }, (_, index) => ({ root: 'F:/repo/p' + index, name: 'p' + index, notes })),
  libraries: Array.from({ length: 20 }, (_, index) => ({
    id: 'lib' + index, name: 'lib' + index, kind: 'github',
    location: 'https://github.com/owner/repo' + index, scope: 'global', ref: 'main',
  })),
});

const elapsed = (work, iterations) => {
  const started = performance.now();
  for (let index = 0; index < iterations; index += 1) work(index);
  return performance.now() - started;
};
const bestOf = (work, iterations, runs = 3) => Math.min(...Array.from({ length: runs }, () => elapsed(work, iterations)));

test('a frozen resolved config is reused instead of re-parsed on every call', () => {
  const options = { knowledgeConfig };
  const resolved = resolveConfig(options);
  toolsForConfig(resolved);
  buildPolicy(resolved);
  budgetReport(resolved);
  const iterations = 40;
  const parseCost = bestOf(() => resolveConfig(options), iterations);
  const toolsCost = bestOf(() => toolsForConfig(resolved), iterations);
  const policyCost = bestOf(() => buildPolicy(resolved), iterations);
  assert.ok(toolsCost * 5 < parseCost,
    'cached toolsForConfig took ' + toolsCost.toFixed(2) + 'ms for ' + iterations + ' calls, re-resolving took ' + parseCost.toFixed(2) + 'ms');
  assert.ok(policyCost * 3 < parseCost,
    'cached buildPolicy took ' + policyCost.toFixed(2) + 'ms for ' + iterations + ' calls, re-resolving took ' + parseCost.toFixed(2) + 'ms');
  assert.deepEqual(toolsForConfig(resolved), toolsForConfig(options));
  assert.equal(buildPolicy(resolved), buildPolicy(options));
  assert.deepEqual(budgetReport(resolved), budgetReport(options));
});

test('mutable options are still resolved on every call', () => {
  const options = { knowledgeConfig };
  const resolved = resolveConfig(options);
  const copy = { ...resolved };
  assert.deepEqual(toolsForConfig(copy), toolsForConfig(resolved));
  copy.browseTool = 'off';
  assert.ok(!toolsForConfig(copy).some(tool => tool.name === 'strong_browse'), 'an edited copy must lose strong_browse');
  copy.toolSet = 'compact';
  assert.deepEqual(toolsForConfig(copy), BASE_TOOLS);
  const live = { maxFiles: 20 };
  assert.deepEqual(toolsForConfig(live), toolsForConfig());
  live.toolSet = 'compact';
  assert.deepEqual(toolsForConfig(live), BASE_TOOLS);
  const before = buildPolicy(resolved);
  options.knowledgeConfig = '';
  assert.equal(buildPolicy(resolved), before, 'a resolved revision must not change when its source object does');
  assert.ok(buildPolicy(options).length < before.length, 'clearing the knowledge config must shrink the policy');
});

test('complete configs are still validated once per revision', () => {
  const resolved = resolveConfig({});
  assert.throws(() => toolsForConfig(Object.freeze({ ...resolved, maxFiles: 3 })), /maxFiles/);
  assert.throws(() => toolsForConfig(Object.freeze({ ...resolved, bogus: true })), /Unknown config/);
  assert.throws(() => toolsForConfig(Object.freeze({ toolSet: 'nope' })), /toolSet/);
  assert.throws(() => new StrongEngine('.', Object.freeze({ ...resolved, profile: 'nope' })), /profile/);
  // The knowledge JSON is memoized, not skipped, so a broken one still throws.
  assert.throws(() => toolsForConfig(Object.freeze({ ...resolved, knowledgeConfig: '{not json' })), /Invalid knowledge\/project JSON/);
});

test('the engine keeps the resolved revision it was built from', async () => {
  const resolved = resolveConfig({ knowledgeConfig });
  const engine = new StrongEngine('.', resolved);
  assert.equal(engine.config, resolved);
  assert.deepEqual(toolsForConfig(engine.config), toolsForConfig(resolved));
  await assert.rejects(engine.call('strong_missing', {}), /Unknown tool/);
  const compact = new StrongEngine('.', { toolSet: 'compact' });
  await assert.rejects(compact.call('strong_review', {}), /Unknown tool/);
});

test('a wait that runs alone still sleeps for its duration', async () => {
  const gate = new WaitGate();
  assert.equal(gate.active, false);
  const outcome = await gate.wait(120);
  assert.equal(outcome.interrupted, false);
  assert.ok(outcome.waitedMs >= 100, 'waited ' + outcome.waitedMs + 'ms');
  assert.ok(outcome.waitedMs < 2000, 'waited ' + outcome.waitedMs + 'ms');
  assert.equal(gate.active, false);
});

test('a queued snapshot or screenshot wakes an in-flight wait', async () => {
  const gate = new WaitGate();
  const waiting = gate.wait(5000);
  assert.equal(gate.active, true);
  const started = performance.now();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(gate.wake(), true);
  const outcome = await waiting;
  const elapsedMs = performance.now() - started;
  assert.equal(outcome.interrupted, true);
  assert.ok(outcome.waitedMs < 1000, 'interrupted wait reported ' + outcome.waitedMs + 'ms');
  assert.ok(elapsedMs < 1000, 'wake took ' + elapsedMs.toFixed(1) + 'ms');
  assert.equal(gate.active, false);
  assert.equal(gate.wake(), false);
  assert.deepEqual([...WAIT_SHORTCUTS], ['snapshot', 'view', 'screenshot']);
});

test('a newer wait replaces the pending one and zero waits resolve immediately', async () => {
  const gate = new WaitGate();
  const first = gate.wait(5000);
  const second = gate.wait(5000);
  assert.equal((await first).interrupted, true);
  gate.wake();
  assert.equal((await second).interrupted, true);
  assert.deepEqual(await gate.wait(0), { waitedMs: 0, interrupted: false });
});

test('aborting a wait rejects with the abort reason and clears the gate', async () => {
  const gate = new WaitGate();
  const controller = new AbortController();
  const waiting = gate.wait(5000, controller.signal);
  controller.abort(new Error('stop now'));
  await assert.rejects(waiting, /stop now/);
  assert.equal(gate.active, false);
  const plain = new AbortController();
  const second = gate.wait(5000, plain.signal);
  plain.abort();
  await assert.rejects(second, error => error.name === 'AbortError');
  assert.equal(gate.active, false);
  const pre = new AbortController();
  pre.abort();
  await assert.rejects(gate.wait(5000, pre.signal), error => error.name === 'AbortError');
});
