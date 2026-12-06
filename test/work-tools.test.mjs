import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { WORK_TOOLS, runWorkTool } from '../src/work-tools.mjs';

async function workspace(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-work-tools-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test('work tools stay small, read-only and free of extra permissions', () => {
  assert.deepEqual(WORK_TOOLS.map(tool => tool.name), ['strong_task', 'strong_git']);
  for (const tool of WORK_TOOLS) {
    assert.equal(tool.inputSchema.additionalProperties, false, tool.name);
    assert.ok(tool.description.length <= 60, tool.name + ' description must stay short');
  }
  const git = WORK_TOOLS.find(tool => tool.name === 'strong_git');
  // Read-only by construction: a model cannot reach a state-changing git action.
  assert.deepEqual(git.inputSchema.properties.action.enum, ['status', 'diff', 'log', 'show', 'blame']);
  assert.equal(git.inputSchema.properties.confirm, undefined);
  assert.equal(git.inputSchema.properties.message, undefined);
});

test('strong_task keeps one list per session and root', async t => {
  const root = await workspace(t);
  const other = await workspace(t);
  const sessionA = {};
  const sessionB = {};
  const set = await runWorkTool('strong_task', { action: 'set', tasks: [
    { content: '读入口', status: 'completed' },
    { content: '改实现' },
  ] }, { root, owner: sessionA });
  assert.equal(set.tasks.length, 2);
  assert.deepEqual(set.tasks[1], { content: '改实现', status: 'pending' });
  assert.deepEqual(set.counts, { pending: 1, in_progress: 0, completed: 1 });
  assert.equal((await runWorkTool('strong_task', { action: 'list' }, { root, owner: sessionA })).count, 2);
  // A second session on the same directory starts empty and cannot clear the first.
  assert.equal((await runWorkTool('strong_task', { action: 'list' }, { root, owner: sessionB })).count, 0);
  assert.equal((await runWorkTool('strong_task', { action: 'clear' }, { root, owner: sessionB })).removed, 0);
  assert.equal((await runWorkTool('strong_task', { action: 'list' }, { root, owner: sessionA })).count, 2);
  assert.equal((await runWorkTool('strong_task', { action: 'list' }, { root: other, owner: sessionA })).count, 0);
  const cleared = await runWorkTool('strong_task', { action: 'clear' }, { root, owner: sessionA });
  assert.equal(cleared.removed, 2);
  assert.equal((await runWorkTool('strong_task', { action: 'list' }, { root, owner: sessionA })).count, 0);
});

test('strong_task rejects invalid payloads instead of silently dropping items', async t => {
  const root = await workspace(t);
  await assert.rejects(() => runWorkTool('strong_task', { action: 'set', tasks: [{ content: '   ' }] }, { root }), /content must be a nonempty string/);
  await assert.rejects(() => runWorkTool('strong_task', { action: 'set', tasks: [{ content: 'x'.repeat(201) }] }, { root }), /max 200/);
  await assert.rejects(() => runWorkTool('strong_task', { action: 'set', tasks: [{ content: 'ok', status: 'done' }] }, { root }), /status must be one of/);
  await assert.rejects(() => runWorkTool('strong_task', { action: 'set', tasks: Array.from({ length: 51 }, (_, index) => ({ content: 't' + index })) }, { root }), /invalid|At most 50/);
  // An omitted list would wipe a plan the caller cannot see.
  await assert.rejects(() => runWorkTool('strong_task', { action: 'set' }, { root }), /tasks is required/);
  await assert.rejects(() => runWorkTool('strong_task', { action: 'nope' }, { root }), /Invalid|required|enum/);
});

test('strong_git reports a missing repository instead of pretending success', async t => {
  const root = await workspace(t);
  const status = await runWorkTool('strong_git', { action: 'status' }, { root });
  assert.notEqual(status.exitCode, 0, 'a directory outside a repository must fail visibly');
  assert.match(status.stderr, /not a git repository|fatal/i);
});

test('strong_git offers no write action and fails visibly outside a repository', async t => {
  const root = await workspace(t);
  // Outside a repository every read is a visible failure, never a silent empty result.
  const log = await runWorkTool('strong_git', { action: 'log' }, { root });
  assert.notEqual(log.exitCode, 0);
  // Write actions are not part of the schema at all, so they cannot be reached even with extra arguments.
  for (const action of ['commit', 'add', 'stash']) {
    await assert.rejects(() => runWorkTool('strong_git', { action, message: 'x', path: 'a.txt' }, { root }), /Invalid action|Unknown argument|Invalid/, action);
  }
});

test('strong_git rejects flags and traversal in path arguments', async t => {
  const root = await workspace(t);
  for (const value of ['-rf', '../outside', 'C:/windows', '/etc/passwd']) {
    await assert.rejects(() => runWorkTool('strong_git', { action: 'blame', path: value }, { root }), /path/, value);
  }
  await assert.rejects(() => runWorkTool('strong_git', { action: 'blame' }, { root }), /path/);
  await assert.rejects(() => runWorkTool('strong_git', { action: 'log', limit: 0 }, { root }), /invalid|limit/);
});

test('strong_git treats show as a revision and accepts dots inside file names', async t => {
  const root = await workspace(t);
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: 'pipe' });
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  await fs.mkdir(path.join(root, 'docs'));
  await fs.writeFile(path.join(root, 'docs', 'a..b.md'), 'content\n');
  git('add', '.');
  git('commit', '-qm', 'add docs');

  const diff = await runWorkTool('strong_git', { action: 'diff', path: 'docs/a..b.md' }, { root });
  assert.equal(diff.exitCode, 0, diff.stderr);
  const log = await runWorkTool('strong_git', { action: 'log', path: 'docs/a..b.md' }, { root });
  assert.equal(log.exitCode, 0, log.stderr);
  assert.match(log.stdout, /add docs/);

  const show = await runWorkTool('strong_git', { action: 'show', path: 'HEAD' }, { root });
  assert.equal(show.exitCode, 0, show.stderr);
  assert.match(show.stdout, /add docs/);
  const showStat = await runWorkTool('strong_git', { action: 'show', path: 'HEAD', limit: 1 }, { root });
  assert.equal(showStat.exitCode, 0, showStat.stderr);
  await assert.rejects(() => runWorkTool('strong_git', { action: 'show', path: 'docs/a..b.md' }, { root }), /path/);
});
