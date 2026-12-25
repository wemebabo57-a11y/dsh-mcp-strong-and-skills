import { isRetiredKey, resolveConfig } from './config.mjs';

// Host-only peer. The standalone CLI/MCP core does not import Schemastery.
export function createConfigSchema(z) {
  const choices = (values, fallback, description) => z.union(values.map(value => z.const(value))).default(fallback).description(description).volatile();
  const integer = (min, max, description) => z.number().min(min).max(max).step(1).description(description).volatile();
  const retired = description => z.any().description(description).volatile();
  return z.object({
    profile: choices(['lean', 'balanced', 'thorough'], 'balanced', '上下文预算档位'),
    enhancedThinking: z.boolean().default(true).description('增强思考：方案、边界检查与必要澄清').volatile(),
    claudeMode: z.boolean().default(false).description('Claude 模式：前端视觉参考与结构化解题；思考部分受增强思考总开关控制').volatile(),
    expandMode: z.boolean().default(false).description('扩展模式：开启后可分别启用审查、探索两个增益模式').volatile(),
    reviewMode: z.boolean().default(false).description('审查模式（需开启扩展模式）：交付前自审正确性、失败路径与回归，并按证据验证').volatile(),
    exploreMode: z.boolean().default(false).description('探索模式（需开启扩展模式）：先读约定、实现、调用方与公开接口，不凭猜测改代码').volatile(),
    thinkingLevel: choices(['balanced', 'deep'], 'balanced', '增强程度；不改写模型 API reasoning effort'),
    clarification: choices(['auto', 'more', 'few'], 'more', '关键信息不明时的澄清偏好'),
    modelPreset: choices(['auto', 'deepseek-v4-pro', 'deepseek-v4.1-flash-1017', 'generic'], 'auto', '模型指导预设；不切换实际模型'),
    toolSet: choices(['compact', 'expanded'], 'expanded', '工具集合：基础 2 个（strong_context/strong_code）或扩展 3 个（+strong_review）；strong_browse 另计'),
    webAllowPrivate: z.boolean().default(false).description('允许 strong_browse 访问 localhost/内网；默认关闭以防 SSRF').volatile(),
    browseTool: choices(['auto', 'on', 'off'], 'auto', 'strong_browse 真实无头浏览器：auto 只给视觉模型注册并返回截图，off 关闭，on 强制开启'),
    ptcMode: choices(['auto', 'on', 'off'], 'auto', 'PTC 模式提示：auto 只在宿主提供 run_code 时附加'),
    browserPath: z.string().max(1000).default('').description('可选：Chrome/Edge/Brave 可执行文件绝对路径；留空自动发现').volatile(),
    allowBrandColors: z.boolean().default(false).description('尊重指定品牌的蓝紫配色').volatile(),
    brandIntent: z.string().max(200).default('').description('已有品牌或用户配色要求').volatile(),
    knowledgeConfig: z.string().max(65536).default('').description('公共/项目知识来源与项目设定；通过插件专用面板编辑').volatile(),
    maxOutputChars: integer(2000, 20000, '单次结果字符上限'),
    maxFiles: integer(20, 5000, '最多扫描文件；留空跟随预算档位'),
    maxFileBytes: integer(1024, 262144, '单个文件字节上限'),
    // Removed in 0.5.0. Keep the keys in the schema so old profiles still load;
    // snapshotConfig drops them before resolveConfig validates the active set.
    weNeedToThinking: retired('已移除的旧配置字段；接受但忽略'),
    unlimitedTokens: retired('已移除的旧配置字段；接受但忽略'),
    bashTool: retired('已移除的旧配置字段；接受但忽略'),
    shellTool: retired('已移除的旧配置字段；接受但忽略'),
    shellBackend: retired('已移除的旧配置字段；接受但忽略'),
    shellPath: retired('已移除的旧配置字段；接受但忽略'),
    wslDistro: retired('已移除的旧配置字段；接受但忽略'),
    desktopTool: retired('已移除的旧配置字段；接受但忽略'),
    webTool: retired('已移除的旧配置字段；接受但忽略'),
    planMode: retired('已移除的旧配置字段；接受但忽略'),
    maxSkillLoads: retired('已移除的旧配置字段；接受但忽略'),
  });
}

export function snapshotConfig(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) return resolveConfig(options);
  const plain = {};
  for (const key of Object.keys(options)) {
    if (isRetiredKey(key)) continue;
    const reference = options[key];
    const value = reference && typeof reference === 'object' && typeof reference.get === 'function' ? reference.get() : reference;
    if (value !== undefined) Object.defineProperty(plain, key, { value, enumerable: true });
  }
  return resolveConfig(plain);
}

export async function loadNativeConfigSchema() {
  try {
    const { default: z } = await import('@deepseek-ai/schemastery');
    if (typeof z.boolean().volatile !== 'function') throw new Error('Strong Skills settings require a DSH release with volatile Config support.');
    return createConfigSchema(z);
  } catch (error) {
    // Dependency-free contract tests / consumers without a Harness host. A real
    // Harness supplies the optional peer through its shared module resolver.
    if (error.code !== 'ERR_MODULE_NOT_FOUND' || !error.message.includes('@deepseek-ai/schemastery')) throw error;
    return { '~standard': { version: 1, vendor: 'dsh-strong-skills', validate(value) {
      try { return { value: resolveConfig(value) }; } catch (cause) { return { issues: [{ message: cause.message }] }; }
    } } };
  }
}
