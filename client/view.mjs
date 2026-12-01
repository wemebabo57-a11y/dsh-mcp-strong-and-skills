/** Accessible native controls inherit the Harness theme and work without a UI dependency. */
import { clearFieldError, createKnowledgeEditor, KNOWLEDGE_EN, KNOWLEDGE_ZH, showFieldError } from './knowledge-view.mjs';
export const SETTINGS_CSS = `
.strong-settings{--ss-line:var(--dsw-alias-border-l2,#d5d8de);--ss-muted:var(--dsw-alias-label-secondary,#666);font:inherit;color:inherit;max-width:760px;padding:8px 0 28px}
.strong-settings *{box-sizing:border-box}.strong-settings h2{font:inherit;font-size:22px;font-weight:650;letter-spacing:-.03em;margin:0 0 8px}
.strong-settings h3{font:inherit;font-size:14px;font-weight:650;margin:0 0 12px}.strong-settings p{margin:4px 0;line-height:1.6}
.strong-settings__intro,.strong-settings__hint{color:var(--ss-muted);font-size:13px}.strong-settings__group{margin:24px 0 0;padding:0 0 24px;border-bottom:1px solid var(--ss-line)}
.strong-settings__row{display:grid;grid-template-columns:minmax(0,1fr) minmax(145px,220px);gap:18px;align-items:center;padding:12px 0}
.strong-settings__modes .strong-settings__row{grid-template-columns:minmax(0,1fr) auto}
.strong-settings__row label{display:block;font-size:14px;font-weight:550}.strong-settings__row select,.strong-settings__row input[type=number],.strong-settings__row input[type=text],.strong-settings textarea{font:inherit;color:inherit;background:transparent;border:1px solid var(--ss-line);border-radius:8px;min-height:38px;padding:8px 10px;width:100%}
.strong-settings__row option{color:var(--dsw-alias-label-primary,CanvasText);background:var(--dsw-alias-bg-layer-3,Canvas)}.strong-settings input[type=checkbox]{width:36px;height:22px;justify-self:end;accent-color:var(--dsw-alias-state-business-primary,#63764b);cursor:pointer}
.strong-settings input:focus-visible,.strong-settings select:focus-visible,.strong-settings textarea:focus-visible,.strong-settings button:focus-visible,.strong-settings summary:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#63764b);outline-offset:3px}
.strong-settings__row :disabled,.strong-settings textarea:disabled{opacity:.5;cursor:not-allowed}.strong-settings[aria-busy=true] .strong-settings__control,.strong-settings[aria-busy=true] .strong-knowledge{opacity:.65}.strong-settings__label{display:flex;flex-direction:column;gap:2px;min-width:0}.strong-settings__control{display:flex;flex-direction:column;gap:4px;min-width:0}.strong-settings__field-error{color:var(--dsw-alias-state-error-primary,#b42318);font-size:12.5px;margin:0}.strong-settings__field-error[hidden]{display:none}.strong-settings textarea{resize:vertical;min-height:78px;margin-top:10px}.strong-settings__footer{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-top:22px}
.strong-settings button{font:inherit;color:inherit;border:1px solid var(--ss-line);border-radius:8px;background:transparent;padding:8px 12px;cursor:pointer}.strong-settings button:disabled{opacity:.5;cursor:not-allowed}.strong-settings__status{min-height:24px;color:var(--ss-muted);font-size:13px}.strong-settings__error{color:var(--dsw-alias-state-error-primary,#b42318)}
.strong-settings details{margin-top:24px}.strong-settings summary{font-size:14px;font-weight:550;cursor:pointer}.strong-settings__notice{padding:12px 14px;background:color-mix(in srgb,currentColor 5%,transparent);border-radius:8px;margin-top:14px!important}
.strong-knowledge__field{margin:14px 0}.strong-knowledge label{display:block;font-size:13px;margin:0 0 6px}.strong-knowledge input,.strong-knowledge select{font:inherit;color:inherit;background:transparent;border:1px solid var(--ss-line);border-radius:8px;min-height:38px;padding:8px 10px;width:100%}.strong-knowledge button{margin:4px 8px 4px 0}.strong-knowledge summary{overflow-wrap:anywhere}.strong-knowledge textarea{margin-top:0}
@media(prefers-color-scheme:dark){.strong-settings{--ss-line:var(--dsw-alias-border-l2,#444);--ss-muted:var(--dsw-alias-label-secondary,#aaa)}}
@media(max-width:560px){.strong-settings__row{grid-template-columns:minmax(0,1fr) minmax(120px,42%);gap:12px}.strong-settings h2{font-size:20px}}
`;

export const EN = Object.freeze({
  ...KNOWLEDGE_EN,
  title: 'Strong Skills', intro: 'Every model gets stronger planning, verification, and clarification. DeepSeek strategies add specialized guidance.',
  persistence: 'Changes save to this Harness profile and apply to the next request.',
  loading: 'Loading saved preferences…', unavailable: 'Strong Skills settings are unavailable in this profile.',
  availabilityTitle: 'Check the Harness connection',
  availabilityHint: 'The Strong Skills browser interface is loaded. Its settings become editable when the Host exposes the strong-skills settings namespace.',
  availabilityProfile: 'Confirm that dsh-strong-skills is installed and enabled in the Harness profile serving this page. Another profile or Host can have different plugins.',
  availabilityVersion: 'Use a compatible Harness version (0.2.1-rc.3 or newer, below 0.3.0), then restart Harness and reload this page after installing or updating the plugin.',
  availabilityLogs: 'If the settings still do not load, check the Host plugin logs for a failed startup or rejected settings schema. This page will update automatically when the Host serves the settings.',
  readonly: 'This profile is read only. Saved preferences are shown below.',
  enhanced: 'Enhanced thinking', enhancedHint: 'Plan before acting, inspect uncertainty, and verify important results.',
  off: 'Enhanced thinking is off. Enable it to use the thinking and clarification preferences below.',
  thinking: 'Thinking level', thinkingHint: 'Controls the depth of Strong Skills planning and verification.',
  balanced: 'Balanced', deep: 'Deep', clarification: 'Clarification', clarificationHint: 'Choose how often Strong Skills asks about meaningful uncertainty.',
  auto: 'Automatic', more: 'Ask more', few: 'Ask less', model: 'Model strategy', modelHint: 'Universal enhancements for every model, with specialized DeepSeek guidance. The actual model stays selected.',
  pro: 'DeepSeek V4 Pro', flash: 'DeepSeek V4.1 Flash · 1017', generic: 'Universal',
  modelNote: 'Automatic uses specialized guidance for supported DeepSeek models and universal enhancements for all others. Choose the actual model and provider reasoning settings in Settings → Models. The Flash strategy follows the rolling deepseek-flash API model.',
  tools: 'Tool set', toolsHint: 'Expanded adds navigation and inspection tools; compact keeps the core tools.', compact: 'Compact', expanded: 'Expanded',
  network: 'Web, browser and desktop tools', networkHint: 'Compact mode omits them; expanded mode adds them. Browser screenshots are only shown to vision models; desktop control is opt-in and visible actions may be irreversible.',
  webTool: 'Web search tool', webToolHint: 'Adds strong_web: search returns a short JSON list of ids, titles, links, and snippets; open reads a page by id or URL without launching a browser.',
  webAllowPrivate: 'Allow private network access', webAllowPrivateHint: 'Off by default to block SSRF: strong_web rejects localhost, private, link-local, and cloud metadata addresses. Enable only when you intentionally need to read a local or intranet page.',
  browseTool: 'Browser tool', browseToolHint: 'Adds strong_browse: a real headless Chrome/Edge with no visible window. Vision models can see screenshots; text models should use strong_web.',
  browseAuto: 'Automatic (vision models only)', browseOn: 'Always on', browseOff: 'Off',
  ptcMode: 'PTC guidance', ptcModeHint: 'Adds short guidance for calling tools inside run_code: parallel reads, selected fields only, close the browser when done. Automatic detects run_code.',
  ptcOn: 'Always on', ptcOff: 'Off',
  browserPath: 'Browser executable (optional)', browserPathHint: 'Absolute path to chrome.exe, msedge.exe, or brave.exe. Leave empty to detect automatically.',
  desktopTool: 'Desktop control (Windows)', desktopToolHint: 'Requires the expanded tool set. Adds strong_desktop: global mouse and keyboard input, window control, program launch, and full-screen or window screenshots. Live desktop tests are handed to you by default. Actions may be irreversible.',
  desktopOn: 'strong_desktop is on: the model can control the live Windows desktop, including other applications. Review actions carefully; screenshots can contain anything visible on screen.',
  desktopCompact: 'Desktop control is hidden while the compact tool set is selected. Switch to expanded to enable it.',
  shell: 'Shell tool', shellHint: 'When on, the model runs every shell command through strong_shell (Git Bash, WSL Bash, POSIX Bash, PowerShell, cmd, or the plugin’s built-in Bash): faster, with structured stdout/stderr/exitCode. It takes over from the host bash/pwsh/terminal tool; the DSH default-shell setting itself is unchanged.',
  shellEnable: 'Enable strong_shell', shellEnableHint: 'Adds strong_shell and makes it the model’s shell tool: the working directory starts inside this project, and commands inherit the DSH sandbox policy — full access only when this session itself is danger-full-access; otherwise writes outside the workspace are rejected, and a missing sandbox provider fails closed.',
  shellBackend: 'Shell backend', shellBackendHint: 'Automatic prefers Git Bash on Windows, then WSL, PowerShell, and cmd, and falls back to the built-in Bash. macOS and Linux use Bash, then the built-in Bash.',
  shellPath: 'Executable path (optional)', shellPathHint: 'Absolute path to bash.exe, pwsh.exe, cmd.exe, or wsl.exe. Leave empty to detect automatically.',
  wslDistro: 'WSL distribution (optional)', wslDistroHint: 'Distribution name such as Ubuntu. Leave empty to use the default distribution.',
  shellOn: 'strong_shell is on: the model uses it for every shell command instead of the host shell tool. Commands inherit this session’s DSH sandbox policy.',
  shellAuto: 'Automatic', shellGitBash: 'Git Bash', shellBash: 'POSIX Bash', shellWsl: 'WSL Bash', shellPwsh: 'PowerShell', shellCmd: 'cmd.exe', shellBuiltin: 'Built-in Bash',
  modes: 'Working modes', modesHint: 'Optional guidance. Expanded mode enables three extra task modes; Claude mode works independently.',
  claudeMode: 'Claude mode', claudeModeHint: 'For every model: frontend inspiration from warm neutrals, clear hierarchy, whitespace, and restrained accents; task guidance follows goals, evidence, and verification. Your project’s brand comes first.',
  expandMode: 'Expanded mode', expandModeHint: 'Master switch for the three extra task modes below: plan, review, and explore. Off by default.',
  planMode: 'Plan mode', planModeHint: 'Lead with observable acceptance criteria and a plan of at most three steps before changing code.',
  reviewMode: 'Review mode', reviewModeHint: 'Self-review correctness, failure paths, and regressions before delivery, then verify with evidence.',
  exploreMode: 'Explore mode', exploreModeHint: 'Read conventions, implementation, callers, and public interfaces before editing; do not guess.',
  modesNote: 'These modes provide method guidance without switching models. Expanded mode is separate from the expanded tool set.',
  expandNote: 'Plan, review, and explore modes require expanded mode. Expanded mode is independent of the tool set above.',
  modesThinkingOff: 'Enhanced thinking is off. Claude frontend guidance remains active; Claude planning guidance is paused. Your mode preferences stay saved.',
  budget: 'Resource budget', profile: 'Profile', profileHint: 'Set the default amount of workspace context and tool output.', lean: 'Lean', thorough: 'Thorough',
  design: 'Design preferences', brand: 'Allow brand colors', brandHint: 'Use brand colors when a project needs them.', intent: 'Brand intent', intentHint: 'Optional design direction, up to 200 characters. Saved when you leave the field.',
  advanced: 'Advanced limits', advancedHint: 'Custom limits override profile defaults. Number edits save when you leave the field.',
  maxOutputChars: 'Output characters', maxFiles: 'Files per scan', maxFileBytes: 'Bytes per file', maxSkillLoads: 'Skill loads per call',
  invalidNumber: 'Enter a whole number between',
  reset: 'Use inherited settings',
  saved: 'Saved', saving: 'Saving…', refused: 'The change was refused. The saved profile values have been reloaded.', failed: 'Could not save. Check the connection and try again.',
});

export const ZH = Object.freeze({
  ...KNOWLEDGE_ZH,
  title: 'Strong Skills 编程增强', intro: '所有模型均可增强规划、验证与需求澄清；DeepSeek 策略额外提供专用指导。',
  persistence: '更改会保存到当前 Harness 配置，并在下一次请求时生效。',
  loading: '正在加载已保存的设置…', unavailable: '当前配置中没有可用的 Strong Skills 设置。', readonly: '当前配置为只读，以下为已保存的设置。',
  availabilityTitle: '检查 Harness 连接',
  availabilityHint: 'Strong Skills 浏览器界面已加载。Host 提供 strong-skills 设置命名空间后，即可编辑设置。',
  availabilityProfile: '请确认 dsh-strong-skills 已安装，并在当前页面所连接的 Harness 配置中启用。不同配置或 Host 的插件可能不同。',
  availabilityVersion: '请使用兼容的 Harness 版本（0.2.1-rc.3 及以上、低于 0.3.0）。安装或更新插件后，重启 Harness 并重新加载此页面。',
  availabilityLogs: '如果设置仍未加载，请检查 Host 插件日志中的启动失败或设置结构被拒绝信息。Host 提供设置后，此页面会自动更新。',
  enhanced: '增强思考', enhancedHint: '执行前规划，识别不确定性，并验证重要结果。', off: '增强思考已关闭。开启后可使用下方的思考与澄清偏好。',
  thinking: '思考等级', thinkingHint: '调整 Strong Skills 的规划与验证深度。', balanced: '均衡', deep: '深度',
  clarification: '澄清频率', clarificationHint: '遇到会影响结果的不确定性时，选择主动询问的频率。', auto: '自动', more: '多问一些', few: '少问一些',
  model: '模型策略', modelHint: '所有模型均有通用增强，DeepSeek 可选专用指导；不切换实际模型。', pro: 'DeepSeek V4 Pro', flash: 'DeepSeek V4.1 Flash · 1017', generic: '通用增强',
  modelNote: '「自动」为支持的 DeepSeek 模型应用专用指导，其他模型保留全部通用增强。实际模型及推理参数请在「设置 → 模型」中选择。Flash 策略对应滚动更新的 deepseek-flash API 模型。',
  tools: '工具集', toolsHint: '扩展模式增加导航与检查工具；精简模式保留核心工具。', compact: '精简', expanded: '扩展',
  network: '联网、浏览器与桌面', networkHint: '精简模式不加载这些工具，扩展模式才加入；浏览器截图只给视觉模型看。桌面操作需显式开启，发生在真实桌面上，可能不可逆。',
  webTool: '联网检索工具', webToolHint: '增加 strong_web：search 返回带 id、标题、网址和摘要的短 JSON；open 用 id 或网址读正文，不启动浏览器。',
  webAllowPrivate: '允许访问内网', webAllowPrivateHint: '默认关闭以防 SSRF：strong_web 会拒绝 localhost、内网、链路本地和云元数据地址。仅在确需读取本地或内网页面时开启。',
  browseTool: '浏览器工具', browseToolHint: '增加 strong_browse：真实的无头 Chrome/Edge，不显示窗口。视觉模型能直接看截图；文本模型请用 strong_web。',
  browseAuto: '自动（仅视觉模型）', browseOn: '始终开启', browseOff: '关闭',
  ptcMode: 'PTC 引导', ptcModeHint: '宿主在 run_code 里调用工具时附加简短指导：并行读取、只取需要的字段、用完关闭浏览器。「自动」会检测 run_code。',
  ptcOn: '始终开启', ptcOff: '关闭',
  browserPath: '浏览器路径（可选）', browserPathHint: 'chrome.exe、msedge.exe 或 brave.exe 的绝对路径；留空自动探测。',
  desktopTool: '桌面操作（Windows）', desktopToolHint: '需要扩展工具集。增加 strong_desktop：真实全局键鼠、窗口控制、启动程序和全屏或窗口截图。真机验收默认由你操作；部分桌面操作不可逆。',
  desktopOn: 'strong_desktop 已开启：AI 可以操作真实 Windows 桌面，包括其他软件。请逐项确认操作；截图可能包含屏幕上的任何内容。',
  desktopCompact: '精简工具集下不会加载桌面工具；切换到扩展工具集后才能启用。',
  shell: 'Shell 工具', shellHint: '开启后 AI 直接用 strong_shell 执行所有 shell 命令（Git Bash、WSL Bash、POSIX Bash、PowerShell、cmd 或插件自带内置 Bash）：更快、返回结构化 stdout/stderr/exitCode。工具选择上它会替代宿主 bash/pwsh/terminal；DSH 默认 shell 设置本身不变。',
  shellEnable: '启用 strong_shell', shellEnableHint: '增加 strong_shell 并作为 AI 的 shell 工具：工作目录从当前项目内开始，命令继承 DSH 沙箱策略——只有本会话本身是 danger-full-access 才全权，否则项目外写入会被拒绝，缺少可用沙箱时直接失败。',
  shellBackend: 'Shell 后端', shellBackendHint: '自动模式在 Windows 优先 Git Bash，其次 WSL、PowerShell、cmd，最后回退到内置 Bash；macOS 与 Linux 先用 Bash，再用内置 Bash。',
  shellPath: '可执行文件路径（可选）', shellPathHint: 'bash.exe、pwsh.exe、cmd.exe 或 wsl.exe 的绝对路径；留空自动探测。',
  wslDistro: 'WSL 发行版（可选）', wslDistroHint: '如 Ubuntu；留空使用默认发行版。',
  shellOn: 'strong_shell 已开启：AI 将直接用它执行所有 shell 命令，不再选用宿主原生命令工具。命令继承本会话的 DSH 沙箱策略。',
  shellAuto: '自动', shellGitBash: 'Git Bash', shellBash: 'POSIX Bash', shellWsl: 'WSL Bash', shellPwsh: 'PowerShell', shellCmd: 'cmd.exe', shellBuiltin: '内置 Bash',
  modes: '工作模式', modesHint: '按需开启。扩展模式可额外启用计划、审查、探索三个任务模式；Claude 模式独立生效。',
  claudeMode: 'Claude 模式', claudeModeHint: '适用于所有模型：前端参考暖中性色、清晰层级、留白与克制的强调色；解题从目标、证据到验证展开。优先尊重项目品牌。',
  expandMode: '扩展模式', expandModeHint: '下方三个任务模式的总开关：计划、审查、探索。默认关闭。',
  planMode: '计划模式', planModeHint: '动手前先给出可观察验收标准和至多三步计划。',
  reviewMode: '审查模式', reviewModeHint: '交付前自审正确性、失败路径与回归，并按证据验证。',
  exploreMode: '探索模式', exploreModeHint: '先读约定、实现、调用方与公开接口，不凭猜测改代码。',
  modesNote: '模式提供方法与解题引导，不切换模型；扩展模式与上方「扩展工具集」相互独立。',
  expandNote: '计划、审查、探索模式需先开启扩展模式；扩展模式与「扩展工具集」相互独立。',
  modesThinkingOff: '增强思考已关闭：Claude 前端指导仍生效，其规划引导暂停；模式偏好继续保存。',
  budget: '资源预算', profile: '资源档位', profileHint: '设置工作区上下文与工具输出的默认用量。', lean: '轻量', thorough: '详尽',
  design: '设计偏好', brand: '允许品牌色', brandHint: '项目需要时使用品牌色。', intent: '品牌意图', intentHint: '可选的设计方向，最多 200 字；离开输入框时保存。',
  advanced: '高级限制', advancedHint: '自定义限制优先于资源档位的默认值；离开数字输入框时保存。',
  maxOutputChars: '输出字符数', maxFiles: '每次扫描文件数', maxFileBytes: '单文件字节数', maxSkillLoads: '单次技能加载数',
  invalidNumber: '请输入介于以下范围的整数：',
  reset: '恢复继承设置', saved: '已保存', saving: '正在保存…',
  refused: '更改未被接受，已重新加载保存的配置。', failed: '保存失败，请检查连接后重试。',
});

/** The slot renderer supplies useStrongSettings from the controller's snapshot store. */
export function createSettingsSection(h) {
  const KnowledgeEditor = createKnowledgeEditor(h);
  return function StrongSettings(props) {
    const t = props.t ?? (key => EN[key] ?? key);
    if (props.view === 'summary') return t('intro');
    const state = props.useStrongSettings(snapshot => snapshot);
    const id = props.surfaceId ?? 'strong-skills-settings';
    const headingId = `${id}-heading`;
    if (state.status !== 'ready' || state.value === undefined) {
      return h('section', { className: 'strong-settings', 'aria-labelledby': headingId },
        h('h2', { id: headingId }, t('title')),
        h('p', { className: 'strong-settings__intro' }, t('intro')),
        h('p', { role: 'status', 'aria-live': 'polite' }, t(state.status === 'loading' ? 'loading' : 'unavailable')),
        h('div', { className: 'strong-settings__group' },
          h('h3', null, t('availabilityTitle')),
          h('p', { className: 'strong-settings__hint' }, t('availabilityHint')),
          h('p', { className: 'strong-settings__hint' }, t('availabilityProfile')),
          h('p', { className: 'strong-settings__hint' }, t('availabilityVersion')),
          h('p', { className: 'strong-settings__hint' }, t('availabilityLogs'))));
    }
    const value = state.value;
    // Saving must not disable controls: a disabled control loses keyboard focus
    // mid-edit. The section advertises aria-busy and a read-only style instead.
    const disabled = !state.writable;
    const busy = state.saving === true;
    const thinkingDisabled = disabled || value.enhancedThinking !== true;
    const fieldId = field => `${id}-${field}`;
    const hintId = field => `${fieldId(field)}-hint`;
    const errorId = field => `${fieldId(field)}-error`;
    // Only reference ids that actually exist: a hint is optional, and the
    // inline error node is rendered for text and number fields.
    const describedBy = (field, hint, error) => {
      const ids = [hint ? hintId(field) : '', error ? errorId(field) : ''].filter(Boolean);
      return ids.length ? { 'aria-describedby': ids.join(' ') } : {};
    };
    // A <p> inside <label> is invalid content and makes screen readers read the
    // hint twice, so the hint is a sibling of the label inside the same cell.
    function row(field, label, hint, control, error) {
      return h('div', { className: 'strong-settings__row', key: field },
        h('div', { className: 'strong-settings__label' },
          h('label', { htmlFor: fieldId(field) }, t(label)),
          hint ? h('p', { id: hintId(field), className: 'strong-settings__hint' }, t(hint)) : null),
        h('div', { className: 'strong-settings__control' }, control, error ?? null));
    }
    function select(field, label, hint, options, isDisabled = disabled) {
      return row(field, label, hint, h('select', {
        id: fieldId(field), value: value[field], disabled: isDisabled,
        ...describedBy(field, hint, false), onChange: event => { void props.set(field, event.currentTarget.value); },
      }, ...options.map(([choice, key]) => h('option', { key: choice, value: choice }, t(key)))));
    }
    function text(field, label, hint, maxLength, placeholder, isDisabled = disabled) {
      const id = errorId(field);
      return row(field, label, hint, h('input', {
        key: `${field}:${value[field] ?? ''}`, id: fieldId(field), type: 'text', maxLength, placeholder,
        defaultValue: value[field] ?? '', disabled: isDisabled, ...describedBy(field, hint, true),
        onInput: event => { clearFieldError(event.currentTarget, id); },
        onBlur: event => {
          const input = event.currentTarget;
          if (input.value !== (value[field] ?? '')) {
            void props.set(field, input.value).then(accepted => { if (!accepted) input.value = value[field] ?? ''; });
          }
        },
      }), h('p', { className: 'strong-settings__field-error', id, role: 'alert', hidden: true }, ''));
    }
    function toggle(field, label, hint, isDisabled = disabled) {
      return row(field, label, hint, h('input', {
        id: fieldId(field), type: 'checkbox', role: 'switch', checked: value[field] === true,
        disabled: isDisabled, ...describedBy(field, hint, false),
        onChange: event => { void props.set(field, event.currentTarget.checked); },
      }));
    }
    function limit(field, min, max) {
      const id = errorId(field);
      return row(field, field, null, h('input', {
        // The key adopts externally saved values while allowing an incomplete local edit until blur.
        key: `${field}:${value[field]}`, id: fieldId(field), type: 'number', min, max, step: 1,
        defaultValue: value[field], disabled, ...describedBy(field, null, true),
        onInput: event => { clearFieldError(event.currentTarget, id); },
        onBlur: event => {
          const input = event.currentTarget;
          if (input.value === String(value[field])) { clearFieldError(input, id); return; }
          const next = Number(input.value);
          // Keep the typed text and the message visible: clearing it on the spot
          // leaves the user without the reason the value was refused.
          if (input.value.trim() === '' || !Number.isInteger(next) || next < min || next > max || !input.checkValidity()) {
            showFieldError(input, id, `${t('invalidNumber')} ${min}–${max}`);
            return;
          }
          clearFieldError(input, id);
          void props.set(field, next).then(accepted => { if (!accepted) input.value = String(value[field]); });
        },
      }), h('p', { className: 'strong-settings__field-error', id, role: 'alert', hidden: true }, ''));
    }
    return h('section', { className: 'strong-settings', 'aria-labelledby': headingId, 'aria-busy': busy ? 'true' : 'false' },
      h('h2', { id: headingId }, t('title')),
      h('p', { className: 'strong-settings__intro' }, t('intro')),
      h('p', { className: 'strong-settings__hint' }, t('persistence')),
      !state.writable ? h('p', { className: 'strong-settings__notice', role: 'status' }, t('readonly')) : null,
      h('div', { className: 'strong-settings__group' },
        toggle('enhancedThinking', 'enhanced', 'enhancedHint'),
        !value.enhancedThinking ? h('p', { className: 'strong-settings__notice' }, t('off')) : null,
        select('thinkingLevel', 'thinking', 'thinkingHint', [['balanced', 'balanced'], ['deep', 'deep']], thinkingDisabled),
        select('clarification', 'clarification', 'clarificationHint', [['auto', 'auto'], ['more', 'more'], ['few', 'few']], thinkingDisabled),
        select('modelPreset', 'model', 'modelHint', [['auto', 'auto'], ['deepseek-v4-pro', 'pro'], ['deepseek-v4.1-flash-1017', 'flash'], ['generic', 'generic']]),
        h('p', { className: 'strong-settings__hint' }, t('modelNote')),
        select('toolSet', 'tools', 'toolsHint', [['compact', 'compact'], ['expanded', 'expanded']])),
      h('div', { className: 'strong-settings__group' },
        h('h3', null, t('network')),
        h('p', { className: 'strong-settings__hint' }, t('networkHint')),
        toggle('webTool', 'webTool', 'webToolHint'),
        toggle('webAllowPrivate', 'webAllowPrivate', 'webAllowPrivateHint'),
        select('browseTool', 'browseTool', 'browseToolHint', [['auto', 'browseAuto'], ['on', 'browseOn'], ['off', 'browseOff']]),
        select('ptcMode', 'ptcMode', 'ptcModeHint', [['auto', 'auto'], ['on', 'ptcOn'], ['off', 'ptcOff']]),
        text('browserPath', 'browserPath', 'browserPathHint', 1000, 'C:/Program Files/Google/Chrome/Application/chrome.exe'),
        toggle('desktopTool', 'desktopTool', 'desktopToolHint', disabled || value.toolSet === 'compact'),
        value.desktopTool && value.toolSet === 'expanded' ? h('p', { className: 'strong-settings__notice', role: 'status' }, t('desktopOn')) : null,
        value.toolSet === 'compact' ? h('p', { className: 'strong-settings__notice', role: 'status' }, t('desktopCompact')) : null),
      h('div', { className: 'strong-settings__group' },
        h('h3', null, t('shell')),
        h('p', { className: 'strong-settings__hint' }, t('shellHint')),
        toggle('shellTool', 'shellEnable', 'shellEnableHint'),
        select('shellBackend', 'shellBackend', 'shellBackendHint', [['auto', 'shellAuto'], ['git-bash', 'shellGitBash'], ['wsl', 'shellWsl'], ['bash', 'shellBash'], ['pwsh', 'shellPwsh'], ['cmd', 'shellCmd'], ['builtin', 'shellBuiltin']], disabled || !value.shellTool),
        text('shellPath', 'shellPath', 'shellPathHint', 1000, 'C:/Program Files/Git/bin/bash.exe', disabled || !value.shellTool),
        text('wslDistro', 'wslDistro', 'wslDistroHint', 100, 'Ubuntu', disabled || !value.shellTool),
        value.shellTool ? h('p', { className: 'strong-settings__notice', role: 'status' }, t('shellOn')) : null),
      h('div', { className: 'strong-settings__group strong-settings__modes' },
        h('h3', null, t('modes')),
        h('p', { className: 'strong-settings__hint' }, t('modesHint')),
        toggle('claudeMode', 'claudeMode', 'claudeModeHint'),
        toggle('expandMode', 'expandMode', 'expandModeHint'),
        toggle('planMode', 'planMode', 'planModeHint', disabled || !value.expandMode),
        toggle('reviewMode', 'reviewMode', 'reviewModeHint', disabled || !value.expandMode),
        toggle('exploreMode', 'exploreMode', 'exploreModeHint', disabled || !value.expandMode),
        h('p', { className: 'strong-settings__hint' }, t('modesNote')),
        !value.expandMode ? h('p', { className: 'strong-settings__notice', role: 'status' }, t('expandNote')) : null,
        !value.enhancedThinking && value.claudeMode
          ? h('p', { className: 'strong-settings__notice', role: 'status' }, t('modesThinkingOff')) : null),
      h('div', { className: 'strong-settings__group' },
        h('h3', null, t('budget')),
        select('profile', 'profile', 'profileHint', [['lean', 'lean'], ['balanced', 'balanced'], ['thorough', 'thorough']]),
        h('details', null, h('summary', null, t('advanced')),
          h('p', { className: 'strong-settings__hint' }, t('advancedHint')),
          limit('maxOutputChars', 2000, 20000), limit('maxFiles', 20, 5000),
          limit('maxFileBytes', 1024, 262144), limit('maxSkillLoads', 1, 2))),
      h('div', { className: 'strong-settings__group' }, h('h3', null, t('design')),
        toggle('allowBrandColors', 'brand', 'brandHint'),
        row('brandIntent', 'intent', 'intentHint', h('textarea', {
          key: `brandIntent:${value.brandIntent ?? ''}`, id: fieldId('brandIntent'),
          maxLength: 200, rows: 2, defaultValue: value.brandIntent ?? '', disabled,
          'aria-describedby': hintId('brandIntent'),
          onInput: event => { clearFieldError(event.currentTarget, errorId('brandIntent')); },
          onBlur: event => {
            const input = event.currentTarget;
            if (input.value !== (value.brandIntent ?? '')) {
              void props.set('brandIntent', input.value).then(accepted => { if (!accepted) input.value = value.brandIntent ?? ''; });
            }
          },
        }), h('p', { className: 'strong-settings__field-error', id: errorId('brandIntent'), role: 'alert', hidden: true }, ''))),
      // update() merges inside the controller's per-field queue; refresh() repaints
      // local outcomes that are not part of the saved snapshot.
      h(KnowledgeEditor, { text: value.knowledgeConfig ?? '', disabled, busy, set: props.set, update: props.update, refresh: props.refresh, t, surfaceId: id }),
      h('div', { className: 'strong-settings__footer' },
        // Reset restores inherited values; project cards and knowledge sources are not inherited state.
        h('button', { type: 'button', disabled, onClick: () => { void props.reset(); } }, t('reset')),
        h('div', { className: `strong-settings__status${state.error ? ' strong-settings__error' : ''}`, role: state.error ? 'alert' : 'status', 'aria-live': 'polite' },
          state.saving ? t('saving') : state.error ? (EN[state.error] ? t(state.error) : state.error) : state.notice ? t(state.notice) : '')));
  };
}
