import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, BASE_TOOLS, budgetReport, buildPolicy } from '../src/engine.mjs';
import { createSkillProvider, loadSkill, selectSkills, SKILL_CATALOG } from '../src/skills.mjs';
import { POLICY } from '../src/policy.mjs';

test('catalog and unmatched queries expose metadata without loading skill bodies', async () => {
  for (const args of [{}, { query: '' }, { query: '   ' }, { query: 'aardvark telescope porcelain' }]) {
    const result = await selectSkills(args);
    assert.deepEqual(result.skills, SKILL_CATALOG);
    assert.equal(result.skills.length, SKILL_CATALOG.length);
    for (const skill of result.skills) {
      assert.deepEqual(Object.keys(skill).sort(), ['description', 'id']);
      assert.equal(Object.hasOwn(skill, 'content'), false);
    }
  }
  assert.equal((await selectSkills({ query: 'aardvark telescope porcelain' })).matched, false);
});

test('explicit ids load exactly one complete skill and preserve its identity', async () => {
  for (const { id, description } of SKILL_CATALOG) {
    const result = await selectSkills({ id });
    assert.equal(result.skills.length, 1);
    const [skill] = result.skills;
    assert.equal(skill.id, id);
    assert.equal(skill.description, description);
    assert.equal(typeof skill.content, 'string');
    assert.ok(skill.content.length > 80);
    assert.equal(skill.content.startsWith('---'), false, 'Frontmatter is not sent as body text');
    assert.deepEqual(skill, await loadSkill(id));
  }
});

const routingCases = [
  ['实现新增功能接口并交付', 'code-delivery'],
  ['调试报错崩溃，排查异常根因', 'debug'],
  ['拆分重构和迁移现有模块', 'refactor'],
  ['测试回归覆盖边界', 'testing'],
  ['重新设计前端界面配色与无障碍', 'frontend-design'],
  ['安全漏洞鉴权权限注入', 'security-review'],
  ['测量性能瓶颈、内存与延迟', 'performance'],
  ['调研官方文档资料和版本兼容', 'research'],
  ['用浏览器打开网页截图并点击按钮', 'browser-automation'],
  ['执行 shell 命令注意超时和引号', 'shell-safety'],
  ['桌面窗口鼠标键盘操作软件', 'desktop-automation'],
  ['git 提交前检查工作区并解决合并冲突', 'git-workflow'],
  ['设计接口契约与错误码并保持向后兼容', 'api-design'],
  ['迁移表结构并回填历史数据', 'data-migration'],
  ['IMPLEMENT a new API feature', 'code-delivery'],
  ['Debug a crash and fix the error', 'debug'],
  ['Refactor a module for migration', 'refactor'],
  ['Regression test coverage', 'testing'],
  ['Frontend CSS layout design accessibility', 'frontend-design'],
  ['Security auth vulnerability injection', 'security-review'],
  ['Performance latency memory benchmark', 'performance'],
  ['Research documentation version compatibility', 'research'],
  ['Browser screenshot and click a webpage button', 'browser-automation'],
  ['Shell command timeout quoting sandbox', 'shell-safety'],
  ['Desktop mouse keyboard window application', 'desktop-automation'],
  ['Git commit branch merge conflict and release tag', 'git-workflow'],
  ['Design a REST API contract and error codes', 'api-design'],
  ['Schema migration backfill with dual write rollback', 'data-migration'],
];

test('Chinese and English task queries route to the most relevant skill', async t => {
  for (const [query, expected] of routingCases) {
    await t.test(query, async () => {
      const result = await selectSkills({ query });
      assert.equal(result.skills.length, 1, 'Default routing loads one body');
      assert.equal(result.skills[0].id, expected);
      assert.ok(result.skills[0].content.length > 80);
      for (const alternative of result.alternatives ?? []) assert.equal(Object.hasOwn(alternative, 'content'), false);
    });
  }
});

test('ranking selects top skills and caps at two', async () => {
  const query = 'debug crash error regression testing performance';
  const one = await selectSkills({ query });
  assert.equal(one.skills.length, 1);
  assert.equal(one.appliedLimit, 1);
  assert.equal(Object.hasOwn(one.alternatives[0], 'content'), false);
  const two = await selectSkills({ query, limit: 2 });
  assert.equal(two.skills.length, 2);
  assert.equal(two.appliedLimit, 2);
  for (const limit of [0, -1, 3, 20, 1.5, '2', null]) {
    await assert.rejects(selectSkills({ query, limit }), /limit must be an integer from 1 to 2/);
  }
});

test('English keywords respect word boundaries and accept simple suffixes', async () => {
  for (const query of ['prefix', 'buildkite', 'authenticationish', 'fixedness', 'testament']) {
    const result = await selectSkills({ query });
    assert.equal(result.matched, false, query);
    assert.equal(result.skills.every(skill => !Object.hasOwn(skill, 'content')), true);
  }
  assert.equal((await selectSkills({ query: 'fixing crashes' })).skills[0].id, 'debug');
});

test('skill selection rejects invalid ids, traversal, mixed selectors and unknown arguments', async () => {
  for (const id of ['unknown', '../debug', '..\\debug', '../../README.md', '/etc/passwd', 'C:\\secrets', '__proto__']) {
    await assert.rejects(selectSkills({ id }), /Unknown skill/);
  }
  for (const args of [null, [], 'debug', { id: 4 }, { query: 7 }, { query: 'x'.repeat(501) }, { unknown: true }]) {
    await assert.rejects(selectSkills(args));
  }
  await assert.rejects(selectSkills({ id: 'debug', query: 'error' }), /id or query/);
  await assert.rejects(loadSkill('../debug'), /Unknown skill/);
});

test('raw argument validation rejects keys inherited from Object.prototype', async () => {
  for (const key of ['toString', 'constructor', '__proto__']) {
    const args = JSON.parse(`{"${key}":true}`);
    await assert.rejects(selectSkills(args), /Unknown argument/);
  }
});

test('cancelled skill calls never return a successful body', async () => {
  const control = new AbortController();
  const reason = new Error('Skill cancelled');
  control.abort(reason);
  await assert.rejects(selectSkills({ id: 'debug' }, {}, control.signal), error => error === reason);
  await assert.rejects(loadSkill('debug', control.signal), error => error === reason);
});

test('native skill provider exposes all bundled skills with resource metadata', async () => {
  const provider = createSkillProvider();
  assert.equal(provider.name, 'strong-skills');
  const candidates = await provider.list();
  assert.equal(candidates.length, SKILL_CATALOG.length);
  for (const candidate of candidates) {
    assert.equal(candidate.provider, 'strong-skills');
    assert.equal(candidate.source, 'bundled');
    assert.equal(candidate.rank, 600);
    assert.equal(candidate.invocation.modelInvocable, true);
    assert.equal(candidate.invocation.userInvocable, true);
    assert.equal(candidate.resourceBase.kind, 'directory');
    assert.ok(candidate.path.endsWith('SKILL.md'));
    const loaded = await provider.get(candidate);
    assert.equal(loaded.name, candidate.name);
    assert.ok(loaded.content.length > 80);
    assert.equal(loaded.content.startsWith('---'), false);
  }
});

test('resident budget contains only the selected tool schemas and zero complete skill bodies', async () => {
  const budget = budgetReport();
  assert.equal(budget.residentTools, TOOLS.length);
  assert.equal(budget.residentSkillBodies, 0);
  const policy = buildPolicy();
  assert.equal(budget.policyChars, policy.length);
  assert.equal(budget.toolSchemaChars, JSON.stringify(TOOLS).length);
  assert.ok(budget.toolSchemaChars < 5000, 'Gateway schemas should remain compact');
  assert.ok(budget.approximateResidentTokens < 1200, 'Resident instructions should not grow into a skill dump');
  const compact = budgetReport({ toolSet: 'compact', enhancedThinking: false });
  assert.equal(compact.residentTools, BASE_TOOLS.length);
  assert.equal(compact.policyChars, POLICY.length);
  assert.equal(compact.toolSchemaChars, JSON.stringify(BASE_TOOLS).length);
  for (const { id } of SKILL_CATALOG) {
    const { content } = await loadSkill(id);
    assert.equal(policy.includes(content), false);
    assert.equal(JSON.stringify(TOOLS).includes(content), false);
  }
});
