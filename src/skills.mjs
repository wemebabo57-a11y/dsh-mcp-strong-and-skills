import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROUTES = [
  ['code-delivery', '实现功能、API 与完整代码交付', ['实现', '开发', '新增', '功能', '接口', '交付', 'implement', 'feature', 'api', 'build']],
  ['debug', '定位错误、根因与回归修复', ['调试', '报错', '错误', '崩溃', '修复', '异常', '排查', 'debug', 'bug', 'fix', 'crash', 'error']],
  ['refactor', '保持行为的重构与迁移', ['重构', '迁移', '拆分', '解耦', 'refactor', 'migrate', 'migration']],
  ['testing', '测试策略、回归与边界验证', ['测试', '回归', '覆盖', 'test', 'coverage', 'regression']],
  ['frontend-design', '界面风格、布局、交互与可访问性', ['前端', '界面', '页面', '视觉', '配色', '美化', '设计', '蓝色', '无障碍', 'ui', 'ux', 'frontend', 'css', 'design', 'accessibility', 'layout']],
  ['security-review', '按需审查输入、权限与敏感数据边界', ['安全', '漏洞', '鉴权', '权限', '注入', 'security', 'auth', 'vulnerability', 'injection']],
  ['performance', '测量瓶颈、性能与资源消耗', ['性能', '优化', '瓶颈', '内存', '延迟', '慢', 'performance', 'optimize', 'latency', 'memory', 'benchmark']],
  ['research', '官方资料、版本兼容与技术选型', ['资料', '文档', '研究', '选型', '兼容', '版本', '调研', 'research', 'docs', 'documentation', 'compatibility', 'version']],
  ['browser-automation', '真实浏览器页面查看、截图、鼠标与键盘操作', ['浏览器', '网页', '截图', '点击', '鼠标', '拖拽', '表单', '自动化', 'browser', 'webpage', 'screenshot', 'click', 'mouse', 'drag', 'form', 'automation', 'chromium']],
  ['shell-safety', '命令执行的最小权限、引用、超时与路径边界', ['shell', 'bash', '命令', '终端', '超时', '引号', '沙箱', '进程', 'command', 'terminal', 'timeout', 'quoting', 'sandbox', 'spawn']],
  ['desktop-automation', '桌面与软件的真实鼠标、键盘、窗口和截图操作', ['桌面', '窗口', '软件', '应用', '全局', '鼠标', '键盘', '屏幕', '截屏', 'desktop', 'window', 'application', 'global', 'mouse', 'keyboard', 'screen', 'monitor']],
  ['git-workflow', '提交粒度、分支、合并冲突与发布标签', ['git', '提交', '分支', '合并', '冲突', '版本', '标签', 'commit', 'branch', 'merge', 'conflict', 'rebase', 'tag', 'changelog']],
  ['api-design', '接口契约、错误语义与向后兼容演进', ['api', '接口', '契约', '错误码', '幂等', 'rest', 'graphql', 'endpoint', '契约设计']],
  ['data-migration', '表结构与生产数据的可回滚迁移、双写与回填', ['迁移', '表结构', '回填', '双写', '数据迁移', 'schema', 'migration', 'backfill', 'dual-write', 'rollback']],
];

export const SKILL_CATALOG = Object.freeze(ROUTES.map(([id, description]) => Object.freeze({ id, description })));

const PROVIDER_NAME = 'strong-skills';
const BUNDLED_RANK = 600;

function skillFile(id) {
  return fileURLToPath(new URL(`../skills/${id}/SKILL.md`, import.meta.url));
}

function keywordMatch(query, keyword) {
  if (/^[a-z]+$/.test(keyword)) return new RegExp(`(?:^|[^a-z])${keyword}(?:s|ing|ed)?(?:$|[^a-z])`, 'i').test(query);
  return query.includes(keyword);
}

export async function loadSkill(id, signal) {
  signal?.throwIfAborted();
  if (!SKILL_CATALOG.some(skill => skill.id === id)) throw new Error(`Unknown skill: ${id}`);
  const file = new URL(`../skills/${id}/SKILL.md`, import.meta.url);
  const source = await readFile(file, { encoding: 'utf8', signal });
  const match = /^---\r?\nname: ([a-z0-9-]+)\r?\ndescription: ([^\r\n]+)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!match || match[1] !== id) throw new Error(`Invalid skill file: ${id}`);
  return { id, description: SKILL_CATALOG.find(skill => skill.id === id).description, content: match[3].trim() };
}

/** Native DSH skill provider: the plugin's skills appear in the host `skill` catalog. */
export function createSkillProvider() {
  return {
    name: PROVIDER_NAME,
    async list(options = {}) {
      options.signal?.throwIfAborted();
      return SKILL_CATALOG.map(skill => {
        const file = skillFile(skill.id);
        return {
          name: skill.id,
          description: skill.description,
          invocation: { modelInvocable: true, userInvocable: true },
          source: 'bundled',
          provider: PROVIDER_NAME,
          rank: BUNDLED_RANK,
          locator: { id: skill.id },
          path: file,
          resourceBase: { kind: 'directory', path: path.dirname(file) },
        };
      });
    },
    async get(candidate, options = {}) {
      options.signal?.throwIfAborted();
      const id = candidate?.locator?.id ?? candidate?.name;
      const skill = await loadSkill(id, options.signal);
      const file = skillFile(id);
      return {
        name: id,
        description: skill.description,
        invocation: { modelInvocable: true, userInvocable: true },
        source: 'bundled',
        provider: PROVIDER_NAME,
        content: skill.content,
        path: file,
        resourceBase: { kind: 'directory', path: path.dirname(file) },
      };
    },
  };
}

/** CLI helper: list the catalog or load one/two matching skills. */
export async function selectSkills(args = {}, config = {}, signal) {
  signal?.throwIfAborted();
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Skill arguments must be an object');
  for (const key of Object.keys(args)) if (!['id', 'query', 'limit'].includes(key)) throw new Error(`Unknown argument: ${key}`);
  if (args.id !== undefined && args.query !== undefined) throw new Error('Supply id or query, not both');
  if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 2)) throw new Error('limit must be an integer from 1 to 2');
  if (args.id !== undefined) {
    if (typeof args.id !== 'string') throw new Error('Invalid id');
    return { skills: [await loadSkill(args.id, signal)], appliedLimit: 1 };
  }
  if (args.query !== undefined && (typeof args.query !== 'string' || args.query.length > 500)) throw new Error('query must be a string up to 500 characters');
  if (!args.query?.trim()) return { skills: SKILL_CATALOG, hint: 'Supply id or a task query to load only relevant bodies.' };
  const query = args.query.toLowerCase();
  const ranked = ROUTES.map(([id, description, keywords], order) => ({ id, description, order,
    score: (query.includes(id) ? 5 : 0) + keywords.filter(word => keywordMatch(query, word)).length,
  })).filter(skill => skill.score > 0).sort((a, b) => b.score - a.score || a.order - b.order);
  if (!ranked.length) return { skills: SKILL_CATALOG, matched: false, hint: 'No confident keyword match; select an id from the catalog.' };
  const appliedLimit = args.limit ?? 1;
  const selected = ranked.slice(0, appliedLimit);
  const skills = await Promise.all(selected.map(skill => loadSkill(skill.id, signal)));
  return { skills, appliedLimit, alternatives: ranked.slice(selected.length, selected.length + 3).map(({ id, description }) => ({ id, description })) };
}
