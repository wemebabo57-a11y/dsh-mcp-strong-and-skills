import { getSelectedModel } from './models.mjs';

// These are optional behavioral references, not claims about another model's internals.
const CLAUDE_DESIGN = '界面参考（前端任务）：暖白底、深墨字、少量陶土色；组件围绕主任务，补键盘操作、窄屏和加载/错误状态，深色界面保对比度。用户品牌和要求优先，不复制品牌标识。';
const CLAUDE_THINKING = '工作方法：用可观察结果组织思路，分开事实与假设，先找最能区分对错的证据，复杂改动按依赖拆开，用结论和验证证据收尾。';

export const EXTRA_MODES = Object.freeze([
  { key: 'planMode', policy: '计划模式：动手前先给出可执行计划——目标与验收标准、现状与关键事实、改动清单（文件/接口/数据）、验证步骤、主要风险；未知项先查证。信息足够时不要停在计划上，按计划继续实现并随进展更新计划。' },
  { key: 'reviewMode', policy: '审查模式：把改动当作待审代码，按正确性、失败路径、边界与并发、安全、兼容性、性能、可维护性逐项检查；每条结论给出文件与行号、触发条件和影响，区分“确定 bug / 风险 / 建议”。只修复已确认的问题，不借审查扩大重构，最后说明验证证据与未覆盖项。' },
  { key: 'exploreMode', policy: '探索模式：用于不熟悉的代码库或不明根因。先列 2–3 个可证伪假设，用最小证据（符号、调用链、日志、复现）逐一验证；独立探查可并行，记录“已验证事实 / 已排除 / 仍未知”。找到根因前不改代码，修复后补一条回归验证。' },
]);
export const EXTRA_MODE_KEYS = Object.freeze(EXTRA_MODES.map(mode => mode.key));

/** Read-only, per-request diagnostics. Extra modes only activate under expandMode. */
export function getModeState(config = {}, { selection, modelId } = {}) {
  const selectedModel = getSelectedModel(selection ?? modelId);
  const enhanced = config.enhancedThinking !== false;
  const claudeRequested = config.claudeMode === true;
  const expand = config.expandMode === true;
  const extra = {};
  for (const mode of EXTRA_MODES) {
    const requested = config[mode.key] === true;
    extra[mode.key] = Object.freeze({ requested, active: expand && requested });
  }
  return Object.freeze({
    claude: Object.freeze({ requested: claudeRequested, designActive: claudeRequested, thinkingActive: claudeRequested && enhanced }),
    expand: Object.freeze({ requested: expand, active: expand, modes: Object.freeze(extra), selectedModel }),
  });
}

/** Design guidance is independent of the enhanced-thinking master switch. */
export function buildDesignModePolicy(config = {}) {
  return config.claudeMode === true ? CLAUDE_DESIGN : '';
}

/** Claude planning guidance follows the enhanced-thinking master switch. */
export function buildThinkingModePolicy(config = {}, context = {}) {
  return getModeState(config, context).claude.thinkingActive ? CLAUDE_THINKING : '';
}

/** Extra work modes: collective switch plus individually selected behaviours. */
export function buildExtendedModePolicy(config = {}) {
  const state = getModeState(config);
  if (!state.expand.active) return '';
  return EXTRA_MODES.filter(mode => state.expand.modes[mode.key].active).map(mode => mode.policy).join('\n');
}
