# 通用增强与 DeepSeek 专用策略

所有模型共享工具、按需技能和增强编码流程。模型策略是在这些能力之上增加有针对性的工作方法，不是模型白名单，也不限制其他模型。

| 层 | 行为 |
| --- | --- |
| 通用增强 | 先读约定、相关实现、调用方与公开契约；复杂任务按依赖排序并定义可观察验收标准；最小完整改动覆盖错误、边界、并发与兼容；完成后自审并按证据验证 |
| V4 Pro | 跨模块改动先看依赖图与兼容性，比较最多两个方案，结合实际差异检查风险 |
| V4.1 Flash 1017 | 先以符号、导入和诊断工具确认精确位置，再做可验证的小步修改；截断时缩小范围，失败时根据证据调整 |

每套专用策略都会检查工具集；精简模式不会要求调用被关闭的扩展工具。没有匹配到支持的 API 别名或明确版本名称时，自动使用通用增强。自托管或代理的其他自定义名称可以手动选择模型策略。识别 `DeepSeek-V4.1-Flash-1017`、`DeepSeek-V4-Pro-0813` 及其 `deepseek-ai/` 前缀形式，不区分大小写。

## 模型名称与原生推理

截至 2026-10-25，官方公开 API 使用 `deepseek-v4-pro` 与 `deepseek-flash`；Flash 别名对应 V4.1-Flash-1017，Pro 对应 V4-Pro-0813。别名随服务商更新，插件无法固定远端权重。本地策略 ID `deepseek-v4.1-flash-1017` 只用于选择指导文本，绝不替换 API 请求的模型名。[官方模型与定价](https://api-docs.deepseek.com/quick_start/pricing/)、[更新记录](https://api-docs.deepseek.com/updates/)。

DeepSeek 的 API thinking 与 reasoning effort 由宿主模型设置控制。插件不接管或私自修改模型、provider、temperature 或 reasoning effort。[官方 thinking 指南](https://api-docs.deepseek.com/guides/thinking_mode/)、[DSH 模型选择契约](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/core/agent/src/runtime-types.ts)。

## 增强开关

`enhancedThinking: false` 删除插件额外的规划、自审、澄清与模型专用指导。基础工具和技能依然可用；模型本身的 API thinking 设置保持宿主管理。

`clarification` 支持 `auto`、`more`、`few`。即使选择多问，也只在缺少会改变实现的决策时合并询问 1–3 个问题；不会对每个小改动例行提问，或要求用户重复已提供的信息。

`thinkingLevel: deep` 增加一次有上限的反例检查，发现具体问题才扩大调查。插件不要求展示内部推理，不在后台发送模型请求，也不承诺未经测量的能力或基准提升。

## 工作模式与扩展模式

工作模式开关彼此独立，但扩展模式的两个子模式只在总开关开启时生效。它们都只追加提示词，不切换模型、不修改 API 的 thinking/reasoning effort，也不改变工具面或预算。计划模式已移除，需要计划时使用宿主 `/plan`。

| 配置 | 生效条件 | 追加指导 |
| --- | --- | --- |
| `claudeMode` | 开启，所有模型可用 | 前端参考清晰层级、留白、温暖中性色和克制强调色；用户与品牌优先。增强思考开启时，还引导明确目标、依据证据分解行动并验证 |
| `expandMode` | 扩展模式总开关，默认关闭 | 只启用两个子模式；本身不追加工作方法，也不改变工具面与预算 |
| `reviewMode` | `expandMode` 与自身都开启 | 按正确性、失败路径、边界与并发、安全、兼容性、性能、可维护性逐项检查；结论带文件与行号、触发条件与影响，区分确定 bug / 风险 / 建议 |
| `exploreMode` | `expandMode` 与自身都开启 | 先列 2–3 个可证伪假设，用最小证据逐一验证；记录已验证/已排除/仍未知，根因前不改代码，修复后补回归 |

### 扩展模式

扩展模式解决的是“工作方法不够聚焦”，而不是“预算不够大”。两个子模式可以同时开启，按审查 → 探索的固定顺序拼接，各自最多出现一次；总开关关闭时，子模式即使保存为开启也不会进入提示词。

- **审查模式**适合提交前、合并前或接手他人改动。它按正确性、失败路径、边界与并发、安全、兼容性、性能、可维护性逐项检查，每条结论给文件与行号、触发条件和影响，并区分确定 bug、风险与建议。只修复已确认的问题，不借审查扩大重构。
- **探索模式**适合不熟悉的代码库和根因不明的故障。先列 2–3 个可证伪假设，用符号、调用链、日志或复现逐一验证；记录已验证事实、已排除项与仍未知项，找到根因前不改代码，修复后补一条回归验证。

`getModeState()` 同时返回 `requested` 与 `active`；`budgetReport().modes.expand` 暴露同样的状态，便于区分“用户保存了开关”和“本次请求实际注入”。这是提示词层面的工作方法引导，不能保证模型一定遵守，也不声称改变模型权重。

### 预算

上下文增量采用字符启发式估算，不是 tokenizer 或计费统计：

- 默认均衡扩展约 **1,061 tokens**（4 个入口：`strong_context`、`strong_code`、`strong_review`、`strong_browse`）；关闭浏览器约 **804 tokens**（3 个入口）；精简工具 + 关闭增强思考约 **495 tokens**（2 个入口）。
- Claude 模式约增加 **125 tokens**（总计约 **1,186**）。扩展模式审查+探索全开约 **1,266 tokens**。
- `deepseek-v4.1-flash-1017` 均衡扩展配置约 **1,115 tokens**，`deepseek-v4-pro` 约 **1,114 tokens**。
- 精简工具 + 关闭增强思考 + 扩展模式约 **700 tokens**；扩展模式不会取消普通输出、读取或技能上限。

模式默认关闭，因此普通默认预算不受影响。`budgetReport` 会区分“请求开启”和“实际生效”，并报告当前真实的 `maxResultChars`、`maxFiles`、`maxFileBytes`；不再存在 `"unlimited"` 结果，也没有 `maxSkillLoads` 配置。

### 模型选择与 MCP

DSH 0.3.0 在 `systemPrompt.assemble` 时把本步骤捕获的 `modelSelection` 同时传给 section provider 与 assembly waterfall；插件优先使用它，其次读取 `agent.model.current()`，再回退到 `assembly.variables` 与 `agent.options`，不会回退到上一次请求头。每次重新计算，不保留上一个模型。

扩展模式不依赖模型名称，因此独立 stdio MCP 服务也可以通过 `--expand on --review-mode on --explore on` 启用；`--model` 仍只选择 Pro/Flash 专用策略。旧参数 `--we-need-to`、`--unlimited`、`--plan` 已移除。

`scripts/check-host.mjs` 使用真实 DSH 0.3.0-rc.5 组件验证该路径；检查通过只证明提示词包含引导，不证明一定改变推理句式或提高代码质量。
