import { readdir, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SKILL_CATALOG, loadSkill } from '../src/skills.mjs';
import { TOOLS, budgetReport } from '../src/engine.mjs';

const TOOL_COUNT = TOOLS.length;

const root = new URL('../', import.meta.url);
const nodeEnv = { ...process.env, ELECTRON_RUN_AS_NODE: '1', NO_COLOR: '1' };
for (const directory of ['src', 'bin', 'client', 'scripts', 'test']) {
  for (const file of await readdir(new URL(`${directory}/`, root), { recursive: true })) {
    if (!/\.[cm]?js$/.test(file)) continue;
    const result = spawnSync(process.execPath, ['--check', fileURLToPath(new URL(`${directory}/${file}`, root))], { encoding: 'utf8', env: nodeEnv });
    if (result.status !== 0) throw new Error(result.stderr || `Syntax check failed: ${file}`);
  }
}
for (const skill of SKILL_CATALOG) {
  const loaded = await loadSkill(skill.id);
  if (loaded.content.length < 100 || loaded.content.length > 1800) throw new Error(`Skill body exceeds concise-content bounds: ${skill.id}`);
}
const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
if (pkg.dependencies && Object.keys(pkg.dependencies).length) throw new Error('Runtime must remain dependency-free');
const budget = budgetReport();
if (budget.approximateResidentTokens > 1600 || budget.residentTools !== TOOL_COUNT) throw new Error('Resident context budget exceeded');
const compact = budgetReport({ toolSet: 'compact', enhancedThinking: false });
if (compact.residentTools !== 2 || compact.approximateResidentTokens > 650) throw new Error('Compact mode budget exceeded');
const extended = budgetReport({ profile: 'lean', toolSet: 'compact', enhancedThinking: false, expandMode: true, planMode: true });
if (extended.residentTools !== 2 || extended.maxResultChars !== 4000 || extended.maxFiles !== 400 || extended.maxSkillLoads !== 1 || !extended.modes.expand.active || !extended.modes.expand.modes.planMode.active) throw new Error('Extension mode must not bypass compact budgets');
const shell = budgetReport({ shellTool: true, shellBackend: 'git-bash' });
if (shell.residentTools !== TOOL_COUNT + 1 || shell.approximateResidentTokens > 1900) throw new Error('Optional shell budget is unexpected');
const ui = spawnSync(process.execPath, [fileURLToPath(new URL('scripts/build-ui.mjs', root)), '--check'], { encoding: 'utf8', env: nodeEnv });
if (ui.status !== 0) throw new Error(ui.stderr || ui.stdout || 'Client bundle check failed');
process.stdout.write(JSON.stringify({ syntax: 'ok', skills: SKILL_CATALOG.length, budget }, null, 2) + '\n');
