import * as fs from 'node:fs/promises';
import path from 'node:path';
import { StrongEngine, ALL_TOOLS, BASE_TOOLS, toolsForConfig } from './engine.mjs';
import { snapshotConfig, loadNativeConfigSchema } from './native-config.mjs';
import { registerSettingsHost } from './settings-host.mjs';
import { installNativePolicy } from './native-policy.mjs';
import { portableSchema } from './schema-portable.mjs';
import { createSkillProvider } from './skills.mjs';
import { closeAllBrowsers } from './browse.mjs';

export const name = 'strong-skills';
export const inject = ['tools', 'systemPrompt', 'workingDirectory', 'skills'];
export const Config = await loadNativeConfigSchema();

const VISION_TTL = 5 * 60 * 1000;
const visionRoutes = new Map();
const screenshotBlocks = new WeakMap();

/** Accepts either a tool-activation context or a tool execution handle. */
function routeOf(context) {
  if (context?.modelSelection?.provider) return { provider: context.modelSelection.provider, model: context.modelSelection.model };
  const current = context?.agent?.model?.current?.();
  if (current?.provider) return { provider: current.provider, model: current.model };
  const header = context?.agent?.session?.requestHeader?.()?.config;
  const options = context?.agent?.options ?? {};
  return { provider: header?.provider ?? options.provider, model: header?.model ?? options.model };
}

/** Cached route capability; undefined means not resolved yet, not false. */
function visionState(selection) {
  const provider = selection?.provider;
  const model = selection?.model;
  if (!provider || !model) return undefined;
  const entry = visionRoutes.get(provider + '\u0000' + model);
  if (!entry || entry.expires <= Date.now()) return undefined;
  return Boolean(entry.value);
}

/** Cache per route with TTL: activation runs on every step and must stay cheap. */
async function visionCapable(ctx, context) {
  const { provider, model } = routeOf(context);
  if (!provider || !model) return false;
  const key = provider + '\u0000' + model;
  const cached = visionRoutes.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  if (cached) visionRoutes.delete(key);
  try {
    const llm = ctx.get('llm');
    const info = await llm.resolveModelInfo(provider, model, context?.signal);
    const vision = Array.isArray(info?.inputModalities) && info.inputModalities.includes('image');
    if (visionRoutes.size >= 64) {
      const oldest = visionRoutes.keys().next().value;
      if (oldest !== undefined) visionRoutes.delete(oldest);
    }
    visionRoutes.set(key, { value: vision, expires: Date.now() + VISION_TTL });
    return vision;
  } catch {
    return false;
  }
}

/** Turn a saved screenshot into an image block only when the current route accepts images. */
async function attachScreenshot(ctx, execution, value) {
  const image = value && typeof value === 'object' ? value.screenshot : null;
  if (!image?.path) return { value, blocks: [] };
  const copy = { ...value };
  delete copy.screenshot;
  const blocks = [];
  let attached = false;
  if (await visionCapable(ctx, execution)) {
    try {
      const attachments = ctx.get('attachments');
      const data = await fs.readFile(image.path);
      const ref = await attachments.saveImage({ data, mediaType: image.mediaType ?? 'image/png', name: path.basename(image.path) });
      blocks.push({ type: 'image', attachment: ref });
      attached = true;
    } catch {
      attached = false;
    }
  }
  copy.image = { path: image.path, width: image.width, height: image.height, attached };
  if (!attached) copy.imageHint = '当前模型不接受图片输入，只返回截图路径；可换视觉模型，或改用宿主 web_fetch 读取文本。';
  return { value: copy, blocks };
}

function expanded(config) { return config.toolSet === 'expanded'; }

function browseAvailableFor(ctx, scope, config) {
  if (config.browseTool === 'on') return true;
  if (config.browseTool !== 'auto') return false;
  if (!scope) return true;
  const selection = routeOf({ agent: scope });
  if (!selection?.provider || !selection?.model) return true;
  const state = visionState(selection);
  if (state === undefined) {
    // Tool listing is synchronous, so resolve the route in the background and
    // keep the browser visible for this first query; later queries use the cache.
    void visionCapable(ctx, { agent: scope });
    return true;
  }
  return state;
}

function createDefinitions(ctx, currentConfig) {
  const definitions = new Map();
  for (const tool of ALL_TOOLS) {
    definitions.set(tool.name, {
      name: tool.name, description: tool.description, parameters: portableSchema(tool.inputSchema),
      output: { schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }, ...(value && typeof value === 'object' ? screenshotBlocks.get(value) ?? [] : [])] },
      isConcurrencySafe: () => true,
      async execute(args, execution) {
        execution.signal.throwIfAborted();
        const root = execution.agent
          ? await ctx.workingDirectory.ensure(execution.agent, execution.signal)
          : ctx.workingDirectory.defaultDirectory;
        let value = await new StrongEngine(root, currentConfig()).call(tool.name, args, { signal: execution.signal });
        if (tool.name === 'strong_browse') {
          const attached = await attachScreenshot(ctx, execution, value);
          value = attached.value;
          if (attached.blocks.length) screenshotBlocks.set(value, attached.blocks);
        }
        return value;
      },
    });
  }
  return definitions;
}

function registrationOptions(ctx, tool, currentConfig) {
  if (BASE_TOOLS.some(base => base.name === tool.name)) return undefined;
  if (tool.name === 'strong_review') return { when: () => expanded(currentConfig()) };
  if (tool.name === 'strong_browse') return { when: async context => {
    const config = currentConfig();
    if (!expanded(config) || config.browseTool === 'off') return false;
    if (config.browseTool === 'on') return true;
    // Auto keeps the browser off text-only routes; they use the host web tools.
    const selection = context?.modelSelection ?? context?.agent?.model?.current?.();
    if (!selection?.provider || !selection?.model) return true;
    return visionCapable(ctx, context);
  } };
  return { when: () => expanded(currentConfig()) };
}

export function apply(ctx, options = {}) {
  snapshotConfig(options); // Fail invalid composition before contributing anything.
  const currentConfig = () => snapshotConfig(options);
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => closeAllBrowsers(), 'strong-skills: browser lifecycle');
  }
  registerSettingsHost(ctx);
  installNativePolicy(ctx, currentConfig, { browseAvailable: selection => {
    const config = currentConfig();
    if (config.browseTool === 'on') return true;
    if (config.browseTool !== 'auto') return false;
    const state = visionState(selection);
    if (state === undefined && selection?.provider && selection?.model) {
      void visionCapable(ctx, { modelSelection: selection });
      return true;
    }
    return state;
  } });
  if (ctx.skills && typeof ctx.skills.registerProvider === 'function') {
    ctx.skills.registerProvider(createSkillProvider);
  }
  const definitions = createDefinitions(ctx, currentConfig);
  if (typeof ctx.tools.include === 'function') {
    // DSH 0.3.0 resolves included registries on every query, so compact mode,
    // the expanded review tool and the browser gate stay live without
    // re-registering tools when a volatile setting changes.
    const registry = {
      get(name, scope) {
        const config = currentConfig();
        const available = new Set(toolsForConfig(config, { browseAvailable: browseAvailableFor(ctx, scope, config) }).map(tool => tool.name));
        return available.has(name) ? definitions.get(name) : undefined;
      },
      getAll(scope) {
        const config = currentConfig();
        const available = new Set(toolsForConfig(config, { browseAvailable: browseAvailableFor(ctx, scope, config) }).map(tool => tool.name));
        return ALL_TOOLS.filter(tool => available.has(tool.name)).map(tool => definitions.get(tool.name));
      },
    };
    ctx.tools.include(registry);
    return;
  }
  // Compatibility for older hosts and test doubles that only implement register().
  for (const tool of ALL_TOOLS) {
    ctx.tools.register(definitions.get(tool.name), registrationOptions(ctx, tool, currentConfig));
  }
}
