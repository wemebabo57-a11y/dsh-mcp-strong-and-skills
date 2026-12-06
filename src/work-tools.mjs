import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { WorkspaceError, runGit } from './workspace.mjs';
import { validateArguments } from './validation.mjs';

// Extra tools are part of the expanded tool set only, so their schemas must stay
// small: the resident budget is a product feature, not a suggestion. Neither tool
// widens permissions: Git stays read-only, and the task list never leaves this
// process, so a model can plan without gaining a way to change the repository.
const STATUSES = ['pending', 'in_progress', 'completed'];
const READ_ACTIONS = new Set(['status', 'diff', 'log', 'show', 'blame']);
const GIT_TIMEOUT_MS = 15000;

export const WORK_TOOLS = Object.freeze([
  {
    name: 'strong_task',
    description: '任务清单：set 覆盖、list 查看、clear 清空；仅内存。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['set', 'list', 'clear'] },
        tasks: { type: 'array', maxItems: 50 },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
  {
    name: 'strong_git',
    description: '只读 git：status/diff/log/show/blame（show 的 path 是提交，默认 HEAD）。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: [...READ_ACTIONS] },
        path: { type: 'string', maxLength: 1000 },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Only applies to log.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
]);

// Keyed by owner identity as well as root: two sessions opened on the same
// directory must not read, overwrite or clear each other's list.
const tasksByScope = new Map();
const scopeIds = new WeakMap();
let nextScopeId = 0;

function scopeKey(root, owner) {
  if (!owner || typeof owner !== 'object') return root + '\u0000shared';
  let id = scopeIds.get(owner);
  if (id === undefined) {
    id = ++nextScopeId;
    scopeIds.set(owner, id);
  }
  return root + '\u0000' + id;
}

function invalid(message) {
  return new WorkspaceError('INVALID_ARGUMENTS', message);
}

function validate(name, args) {
  const tool = WORK_TOOLS.find((item) => item.name === name);
  if (!tool) throw new WorkspaceError('INVALID_TOOL', 'Unknown work tool.');
  try { validateArguments(tool.inputSchema, args); }
  catch (error) { throw invalid(String(error.message)); }
}

function runTask(root, args, owner) {
  const key = scopeKey(root, owner);
  if (args.action === 'list') {
    const tasks = tasksByScope.get(key) ?? [];
    return { action: 'list', tasks, count: tasks.length, hint: tasks.length ? undefined : 'No tasks; call action=set first.' };
  }
  if (args.action === 'clear') {
    const removed = tasksByScope.get(key)?.length ?? 0;
    tasksByScope.delete(key);
    return { action: 'clear', removed };
  }
  // An omitted list would silently wipe a plan the model cannot see, so require it.
  if (!Array.isArray(args.tasks)) throw invalid('tasks is required for set; pass [] to clear the list.');
  const tasks = args.tasks.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw invalid('tasks[' + index + '] must be an object.');
    if (typeof item.content !== 'string' || !item.content.trim()) throw invalid('tasks[' + index + '].content must be a nonempty string.');
    if (item.content.length > 200) throw invalid('tasks[' + index + '].content is too long (max 200).');
    if (item.status !== undefined && !STATUSES.includes(item.status)) throw invalid('tasks[' + index + '].status must be one of ' + STATUSES.join(', ') + '.');
    return { content: item.content.trim(), status: item.status ?? 'pending' };
  });
  if (tasks.length > 50) throw invalid('At most 50 tasks are supported.');
  tasksByScope.set(key, tasks);
  const counts = { pending: 0, in_progress: 0, completed: 0 };
  for (const task of tasks) counts[task.status] += 1;
  return { action: 'set', tasks, counts };
}

// A path is handed to Git as an argument, so it must never look like a flag and
// must stay inside the workspace; Git would otherwise read another tree.
function safePath(value, { required = false } = {}) {
  if (value === undefined || value === '') {
    if (required) throw invalid('path is required for this action.');
    return null;
  }
  if (/[\u0000]/.test(value)) throw invalid('path must not contain a NUL byte.');
  if (value.startsWith('-')) throw invalid('path must not start with "-"; pass a workspace-relative path.');
  if (value.split(/[\\/]+/).some(segment => segment === '..')) throw invalid('path must not contain ".." segments.');
  if (/^[a-zA-Z]:|^[\\/]/.test(value)) throw invalid('path must be relative to the workspace root.');
  return value;
}

function safeRev(value) {
  if (value === undefined || value === '') return 'HEAD';
  if (typeof value !== 'string' || /[\u0000\r\n]/.test(value)) throw invalid('path must be a single-line commit-ish.');
  if (value.startsWith('-')) throw invalid('path must not start with "-".');
  if (value.includes('..')) throw invalid('path must not contain "..".');
  if (/^[a-zA-Z]:|^[\\/]/.test(value)) throw invalid('path must be a commit-ish, not a filesystem path.');
  return value;
}

function gitArgs(action, args) {
  if (!READ_ACTIONS.has(action)) throw invalid('Unsupported git action: ' + action);
  const file = action === 'show' ? null : safePath(args.path);
  const limit = args.limit ?? 20;
  switch (action) {
    case 'status': return ['status', '--short', '--branch'];
    case 'diff': return ['diff', '--no-color', ...(file ? ['--', file] : [])];
    case 'log': return ['log', '--oneline', '-n', String(limit), ...(file ? ['--', file] : [])];
    // show's path argument is a commit-ish, never a file filter.
    case 'show': return ['show', '--stat', '--no-color', safeRev(args.path)];
    default: return ['blame', '--no-color', '--', safePath(args.path, { required: true })];
  }
}

async function runGitTool(root, args, { signal }) {
  const argv = gitArgs(args.action, args);
  const result = await runGit(root, argv, { signal, timeoutMs: GIT_TIMEOUT_MS, maxBytes: 256 * 1024 });
  return {
    action: args.action,
    command: 'git ' + argv.slice(0, 2).join(' '),
    exitCode: result.code,
    stdout: result.stdout,
    stderr: result.stderr,
    truncated: result.truncated,
    ...(result.timedOut ? { timedOut: true, hint: 'git timed out; narrow the path or action.' } : {}),
  };
}

export async function runWorkTool(name, args = {}, { root, signal, owner = null } = {}) {
  signal?.throwIfAborted();
  validate(name, args);
  const value = name === 'strong_task' ? runTask(root, args, owner) : await runGitTool(root, args, { signal });
  signal?.throwIfAborted();
  return value;
}
