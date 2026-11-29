import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isRiskyRegex } from '../src/shell/regex-safety.mjs';
import { runShell } from '../src/shell/index.mjs';

const RISKY = ['(a|aa)+$', '(a|a)+', '(a|ab)*c', '((a|aa))+', '(a|)+', '(a+)+', '(?:a*)*', '(x(a|aa)y)*', 'a**'];
const SAFE = ['(a|b)+', '(foo|bar)+', '(ab|ba)+', '(ab|ac)+', '(http|https)://', '(^|a)+', '(ab)+', 'a+', '(alpha|beta)+', '(?<![0-9A-Za-z_])(?:alpha|beta)(?![0-9A-Za-z_])'];

for (const pattern of RISKY) {
  test('regex safety rejects ' + pattern, () => {
    assert.equal(isRiskyRegex(pattern), true);
  });
}

for (const pattern of SAFE) {
  test('regex safety allows ' + pattern, () => {
    assert.equal(isRiskyRegex(pattern), false);
  });
}

function makeRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-regex-'));
}

async function run(command, root) {
  return runShell({ command, root, stdin: '' });
}

test('select loop is rejected at parse time with exit 2', async () => {
  const root = makeRoot();
  try {
    const result = await run('select x in a b; do echo $x; done', root);
    assert.equal(result.exitCode, 2);
    assert.match(result.stderr, /暂不支持 select 循环/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('coproc is rejected at parse time with exit 2', async () => {
  const root = makeRoot();
  try {
    const result = await run('coproc ls', root);
    assert.equal(result.exitCode, 2);
    assert.match(result.stderr, /暂不支持 coproc/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('quoted select stays a plain word', async () => {
  const root = makeRoot();
  try {
    const result = await run('echo "select is a word"', root);
    assert.equal(result.exitCode, 0);
    assert.equal(result.stdout, 'select is a word\n');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('[[ =~ ]] warns and is false for a rejected regex', async () => {
  const root = makeRoot();
  try {
    const result = await run('[[ aa =~ "(a|aa)+" ]]', root);
    assert.equal(result.exitCode, 1);
    assert.match(result.stderr, /正则被安全策略拒绝/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('[[ =~ ]] still matches with an allowed alternation', async () => {
  const root = makeRoot();
  try {
    const result = await run('[[ aaab =~ "(a|b)+" ]]', root);
    assert.equal(result.exitCode, 0);
    assert.equal(result.stderr, '');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('grep rejects a catastrophic alternation with exit 2', async () => {
  const root = makeRoot();
  try {
    const result = await run("printf aaa | grep -E '(a|aa)+$'", root);
    assert.equal(result.exitCode, 2);
    assert.match(result.stderr, /grep: Invalid regular expression/);
    const ok = await run("printf aaa | grep -E '(a|b)+'", root);
    assert.equal(ok.exitCode, 0);
    assert.equal(ok.stdout, 'aaa\n');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
