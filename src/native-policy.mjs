import { buildPolicy } from './engine.mjs';

export const POLICY_SECTION = 'strong-skills:policy';

/** Resolve the route accepted by this assembly, never the previous request header. */
export function selectionForAssembly(assembly, context = {}) {
  // DSH 0.3.0 passes the step's captured selection to both the section provider
  // and the assembly waterfall. Older hosts only publish it on the Agent model.
  if (context.modelSelection !== undefined) return context.modelSelection;
  const current = context.agent?.model?.current?.();
  if (current !== undefined) return current;
  if (context.agent && typeof assembly.variables?.model === 'string') {
    return { model: assembly.variables.model, provider: assembly.variables.provider };
  }
  // Entry points without an interactive selection use the AgentOptions route.
  return context.agent?.options;
}

function ptcAvailable(ctx) {
  try { return Boolean(ctx.tools && typeof ctx.tools.get === 'function' && ctx.tools.get('run_code')); } catch { return false; }
}

/** Rebuild only our section after the host has resolved the current step's route. */
export function installNativePolicy(ctx, currentConfig, options = {}) {
  const browseState = selection => typeof options.browseAvailable === 'function' ? options.browseAvailable(selection) : undefined;
  ctx.systemPrompt.section({ name: POLICY_SECTION, order: 650,
    text: (context = {}) => {
      const selection = context.modelSelection !== undefined ? context.modelSelection : (context.agent?.model?.current?.() ?? context.agent?.options);
      return buildPolicy(currentConfig(), {
        selection,
        ptcAvailable: ptcAvailable(ctx),
        browseAvailable: selection ? browseState(selection) : undefined,
      });
    }, interpolate: false });
  if (typeof ctx.on !== 'function') return;
  ctx.on('system-prompt/assemble', async (_assembly, context, next) => {
    const assembly = await next();
    if (!assembly.sections.some(section => section.name === POLICY_SECTION)) return assembly;
    const config = currentConfig();
    let root;
    if (config.knowledgeConfig.trim()) {
      root = context?.agent
        ? await ctx.workingDirectory.ensure(context.agent, context.signal)
        : ctx.workingDirectory.defaultDirectory;
    }
    const selection = selectionForAssembly(assembly, context);
    const text = buildPolicy(config, { selection, root, ptcAvailable: ptcAvailable(ctx), browseAvailable: selection ? browseState(selection) : undefined });
    return { ...assembly, sections: assembly.sections.map(section => section.name === POLICY_SECTION ? { ...section, text } : section) };
  }, { prepend: true });
}
