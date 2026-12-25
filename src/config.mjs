import { parseKnowledgeConfig } from './knowledge-config.mjs';

export const PROFILES = Object.freeze({
  lean: { maxOutputChars: 4000, maxFiles: 400 },
  balanced: { maxOutputChars: 6000, maxFiles: 800 },
  thorough: { maxOutputChars: 12000, maxFiles: 2000 },
});

// Old profiles may retain these fields after upgrade. They never reactivate a
// removed feature, and they are accepted without type validation so a profile
// written by an older release still loads.
const RETIRED_KEYS = new Set([
  'weNeedToThinking', 'unlimitedTokens',
  'bashTool', 'shellTool', 'shellBackend', 'shellPath', 'wslDistro',
  'desktopTool', 'webTool', 'planMode', 'maxSkillLoads',
]);

export function isRetiredModeKey(key) {
  return RETIRED_KEYS.has(key);
}

export function isRetiredKey(key) {
  return RETIRED_KEYS.has(key);
}

/** Absolute safety caps; profiles and user settings stay below these. */
export function resolveConfig(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Config must be an object');
  const allowed = new Set(['profile', 'maxOutputChars', 'maxFiles', 'maxFileBytes', 'brandIntent', 'allowBrandColors', 'enhancedThinking', 'thinkingLevel', 'clarification', 'modelPreset', 'toolSet', 'claudeMode', 'expandMode', 'reviewMode', 'exploreMode', 'knowledgeConfig', 'webAllowPrivate', 'browseTool', 'ptcMode', 'browserPath']);
  const keys = Object.keys(input);
  for (const key of keys) if (!allowed.has(key) && !isRetiredKey(key)) throw new Error(`Unknown config: ${key}`);
  if (keys.some(isRetiredKey)) input = Object.fromEntries(keys.filter(key => !isRetiredKey(key)).map(key => [key, input[key]]));
  const profile = input.profile === undefined ? 'balanced' : input.profile;
  if (typeof profile !== 'string' || !Object.hasOwn(PROFILES, profile)) throw new Error('profile must be lean, balanced, or thorough');
  const config = { ...PROFILES[profile], maxFileBytes: 262144, enhancedThinking: true, thinkingLevel: 'balanced', clarification: 'more', modelPreset: 'auto', toolSet: 'expanded', claudeMode: false, expandMode: false, reviewMode: false, exploreMode: false, knowledgeConfig: '', webAllowPrivate: false, browseTool: 'auto', ptcMode: 'auto', browserPath: '', ...input, profile };
  parseKnowledgeConfig(config.knowledgeConfig);
  for (const [key, values] of Object.entries({ thinkingLevel: ['balanced', 'deep'], clarification: ['auto', 'more', 'few'], modelPreset: ['auto', 'deepseek-v4-pro', 'deepseek-v4.1-flash-1017', 'generic'], toolSet: ['compact', 'expanded'], browseTool: ['auto', 'on', 'off'], ptcMode: ['auto', 'on', 'off'] })) {
    if (typeof config[key] !== 'string' || !values.includes(config[key])) throw new Error(`Invalid ${key}`);
  }
  for (const key of ['enhancedThinking', 'claudeMode', 'expandMode', 'reviewMode', 'exploreMode', 'webAllowPrivate']) {
    if (typeof config[key] !== 'boolean') throw new Error(`${key} must be boolean`);
  }
  if (typeof config.browserPath !== 'string' || config.browserPath.length > 1000 || /[\0\r\n]/.test(config.browserPath)) throw new Error('browserPath must be a single-line string up to 1000 characters');
  for (const [key, min, max] of [['maxOutputChars', 2000, 20000], ['maxFiles', 20, 5000], ['maxFileBytes', 1024, 262144]]) {
    if (!Number.isInteger(config[key]) || config[key] < min || config[key] > max) throw new Error(`${key} must be an integer in [${min}, ${max}]`);
  }
  if (config.brandIntent !== undefined && (typeof config.brandIntent !== 'string' || config.brandIntent.length > 200)) throw new Error('brandIntent must be a string up to 200 characters');
  if (config.allowBrandColors !== undefined && typeof config.allowBrandColors !== 'boolean') throw new Error('allowBrandColors must be boolean');
  return Object.freeze(config);
}
