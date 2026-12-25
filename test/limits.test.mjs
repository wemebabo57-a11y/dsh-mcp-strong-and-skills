import test from 'node:test';
import assert from 'node:assert/strict';
import * as fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { resolveConfig } from '../src/config.mjs';
import { StrongEngine, budgetReport, toolsForConfig } from '../src/engine.mjs';
import { Workspace } from '../src/workspace.mjs';
import { snapshotConfig } from '../src/native-config.mjs';
import { runCodeTool } from '../src/code-tools.mjs';

async function fixture(t, files = {}) {
  const temporaryRoot = await fsp.realpath(os.tmpdir());
  const root = await fsp.mkdtemp(path.join(temporaryRoot, 'strong-limits-'));
  t.after(async () => {
    const resolved = await fsp.realpath(root);
    assert.equal(path.dirname(resolved), temporaryRoot);
    assert.equal(path.basename(resolved).startsWith('strong-limits-'), true);
    await fsp.rm(resolved, { recursive: true, force: true });
  });
  for (const [name, value] of Object.entries(files)) {
    const target = path.join(root, name);
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.writeFile(target, value);
  }
  return root;
}

test('profiles resolve to bounded limits and report them without an unlimited escape hatch', () => {
  const lean = resolveConfig({ profile: 'lean', toolSet: 'compact' });
  assert.equal(lean.maxOutputChars, 4000);
  assert.equal(lean.maxFiles, 400);
  assert.equal(lean.maxFileBytes, 262144);
  assert.equal(toolsForConfig(lean).length, 2);
  const report = budgetReport(lean);
  assert.equal(report.residentTools, 2);
  assert.equal(report.maxResultChars, 4000);
  assert.equal(report.maxFiles, 400);
  assert.equal(report.maxFileBytes, 262144);
  assert.equal(budgetReport({ maxFileBytes: 4096 }).maxFileBytes, 4096);
  assert.equal(budgetReport({ profile: 'balanced' }).maxResultChars, 6000);
  for (const invalid of [{ maxFiles: 1 }, { maxOutputChars: 1999 }, { maxFileBytes: 1023 }]) {
    assert.throws(() => resolveConfig(invalid), JSON.stringify(invalid));
  }
});

test('retired profile fields are inert without widening validation for other keys', () => {
  const options = { profile: 'lean', toolSet: 'compact', maxFileBytes: 4096 };
  const legacy = { ...options, weNeedToThinking: true, unlimitedTokens: true, bashTool: true, shellTool: true, shellBackend: 'git-bash', shellPath: 'C:/Git/bin/bash.exe', wslDistro: 'Ubuntu', desktopTool: true, webTool: false, planMode: true, maxSkillLoads: 8 };
  assert.deepEqual(resolveConfig(legacy), resolveConfig(options));
  const retired = { get() { assert.fail('Retired settings should not be read'); } };
  assert.deepEqual(snapshotConfig({ ...options, weNeedToThinking: retired, unlimitedTokens: retired, shellTool: retired, maxSkillLoads: retired }), resolveConfig(options));
  assert.throws(() => resolveConfig({ ...legacy, unknown: true }), /Unknown config: unknown/);
  assert.throws(() => resolveConfig({ ...legacy, maxOutputChars: 1999 }), /maxOutputChars/);
});

test('workspace reads clip long lines and checks cap requested limits', async (t) => {
  const longLine = 'A'.repeat(2000) + 'NEEDLE' + 'B'.repeat(2500);
  const lines = Array.from({ length: 250 }, (_, index) => index === 0 ? longLine : 'line ' + String(index + 1).repeat(3));
  const root = await fixture(t, {
    'large.txt': lines.join('\n'),
    'package.json': JSON.stringify({ scripts: Object.fromEntries(Array.from({ length: 60 }, (_, index) => ['task-' + String(index).padStart(2, '0'), 'node run.js ' + 'x'.repeat(400)])) })
  });
  const workspace = new Workspace(root, { maxOutputChars: 20000 });
  const read = await workspace.run({ action: 'read', path: 'large.txt' });
  assert.equal(read.lines.length, 80);
  assert.equal(read.lines[0].text.length, 1201);
  assert.equal(read.truncated, true);
  const capped = await workspace.run({ action: 'read', path: 'large.txt', limit: 250 });
  assert.equal(capped.lines.length, 200);
  assert.equal(capped.truncated, true);
  const checks = await workspace.run({ action: 'checks' });
  assert.equal(Object.keys(checks.packages[0].scripts).length, 60);
  assert.equal(checks.truncated, false);
  assert.equal(checks.packages[0].scripts['task-00'].length, 301);
  const cappedChecks = await workspace.run({ action: 'checks', limit: 5 });
  assert.equal(Object.keys(cappedChecks.packages[0].scripts).length, 5);
  assert.equal(cappedChecks.truncated, true);
});

test('code scans use fixed file, line and item budgets and reject oversized limits', async (t) => {
  const files = Object.fromEntries(Array.from({ length: 100 }, (_, index) => ['src/file' + String(index).padStart(3, '0') + '.js', 'export function fn' + index + '() {}\n']));
  files['z-long.js'] = Array.from({ length: 899 }, (_, index) => '// line ' + (index + 1)).join('\n') + '\nexport function late() {}\n';
  const root = await fixture(t, files);
  const workspace = new Workspace(root);
  const scan = await runCodeTool('strong_code', { action: 'symbols', path: '.' }, { workspace, signal: new AbortController().signal });
  assert.equal(scan.truncated, true);
  assert.ok(scan.items.length <= 32);
  assert.equal(scan.items.some(item => item.name === 'fn99' || item.name === 'late'), false);
  await assert.rejects(runCodeTool('strong_code', { action: 'symbols', limit: 501 }, { workspace }), { code: 'INVALID_ARGUMENTS' });
});

test('engine applies the configured output cap instead of an unlimited bypass', async (t) => {
  const source = Array.from({ length: 200 }, (_, index) => `export function generated${index}(value) { return value + ${index}; }`).join('\n') + '\n';
  const root = await fixture(t, { 'src/many.js': source });
  const result = await new StrongEngine(root, { maxOutputChars: 2000 }).call('strong_code', { action: 'symbols', path: 'src/many.js', limit: 80 });
  assert.equal(result.truncated, true);
  assert.ok(JSON.stringify(result).length <= 2000);
});
