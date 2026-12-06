<div align="center">

# dsh-strong-skills

**方法按需到场，上下文按任务展开。**<br>
On-demand skills. Bounded by default. Deeper when you ask.

[![Node.js ≥24.9](https://img.shields.io/badge/Node.js-%E2%89%A524.9-6d7950?style=flat-square)](https://nodejs.org/)
[![CI](https://github.com/wemebabo57-a11y/dsh-mcp-strong-and-skills/actions/workflows/ci.yml/badge.svg)](https://github.com/wemebabo57-a11y/dsh-mcp-strong-and-skills/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-cb603f?style=flat-square)](LICENSE)
[![Runtime dependencies: 0](https://img.shields.io/badge/runtime_dependencies-0-242720?style=flat-square)](package.json)

[快速开始](#快速开始) · [插件设置](#插件设置) · [工作模式](#工作模式) · [能力一览](#能力一览) · [MCP 接入](#mcp-接入) · [上下文预算](#上下文预算)

</div>

![14 个按需技能、8 个默认工具入口、接入沙箱的 Shell、可选真实桌面操作、轻量上下文](docs/assets/hero.svg)

面向 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的编码增强插件。**所有模型共享通用增强，DeepSeek V4 Pro 与 V4.1 Flash 1017 再获得专用工作策略；需要更深的工作方法时，可开启扩展模式，再选计划、审查或探索。** 内置 14 个按需技能、8 个默认工具入口（含任务清单、只读 git、联网搜索与真实后台浏览器）、可选的 Shell 工具（Windows 沙箱下自动使用插件内置 Bash；非受限时优先 Git Bash，也可选 WSL、PowerShell 7、cmd 或内置 Bash）、可选的 Windows 桌面工具（全局真实鼠标/键盘、窗口与全屏或指定窗口截图）、可关闭的增强思考，以及独立的 stdio MCP 服务。

**0.4.5 正式版收口描述符语义与参数边界：** `exec 3>f` 现在立即创建或截断目标，同一脚本里后续写入对 `cat`、`read` 可见；`exec 3<f` 的多次读取共享游标，引用未打开的描述符会明确报 `N: Bad file descriptor` 并非零退出。预览版的 16 项 P0/P1 修复、3 个新技能与 `strong_task`/`strong_git` 一并进入正式版；`strong_web` 的 `limit`/`maxChars`、`strong_git` 的 `..` 路径与 `show` 提交参数补齐边界，浏览器工具在 `auto` 且不可用时不再注册。常驻估算 **1,493 tokens**（8 个入口；比 0.4.4-1130 的 1,515 更低）。

**0.4.5 验证：** 526 项自动测试、`node scripts/check.mjs`、`node scripts/build-ui.mjs --check` 与 180/180 Shell 差分通过；浏览器的私网拦截与放行沿用预览版的真实 Edge 验证，本次未重跑，未调用模型，未做真实键鼠验收。详见[0.4.5 发行说明](docs/releases/0.4.5.md)。

**0.4.4-1130 补丁版修复一批静默失败：** Shell 的灾难性回溯正则可绕过 5 秒截止（40 字符卡 43 秒、48 字符卡 159 秒），输出截断会把失败命令的退出码改写成 0，`strong_browse` 关闭后无法重开，`open` 把 `?source=`/`?ref=` 当追踪参数而串页，工作区多行查询静默 0 命中；同时修正正文裸 `<` 丢字、`<base href>` 相对链接、非 web 协议重定向、Windows GBK 错误乱码与 MCP 大图静默丢弃。工具面、配置字段与默认入口数不变，升级不需要迁移 profile。

**0.4.4-1130 验证：** 502 项自动测试、`node scripts/check.mjs` 与 `node scripts/build-ui.mjs --check` 通过；未调用模型，未做真机键鼠验收。详见[0.4.4-1130 发行说明](docs/releases/0.4.4-1130.md)与[兼容性记录](docs/compatibility.md)。

**0.4.4 正式版移除「we need to 思维」和「无限 token 模式」，新增扩展模式（计划 / 审查 / 探索），并优化内置 Shell、联网搜索、桌面截图与常驻提示词：** 扩展模式是独立总开关，开启后才能分别启用三个子模式；子模式只追加工作方法，不改变工具面、预算、沙箱或模型参数。内置 `find` 支持 `-exec ... {} \;` 与 `-exec ... {} +`（受限沙箱只运行支持的同步内置命令和 coreutils）；搜索解析不再依赖 HTML 属性顺序，正文保留段落；桌面默认由用户执行真机验收，窗口截图失败不会改截屏幕，浏览器 `view`/`screenshot` 可调 JPEG 质量。旧 profile 中的 `weNeedToThinking`/`unlimitedTokens` 会被忽略，CLI 也不再接受 `--we-need-to`/`--unlimited`。

**0.4.4 验证：** Windows 上 468 项自动测试通过，另用真实 DSH 0.2.1-rc.3 组件通过 14 项契约检查，验证真机测试规则的注入和开关隔离；不发模型请求，不操作桌面键鼠。详见[0.4.4 发行说明](docs/releases/0.4.4.md)与[兼容性记录](docs/compatibility.md)。

**0.4.4-preview.1 完成安全审计收尾，并把浏览器与桌面变成可真实操作的工具：** 修复审查发现的 14 项越权、数据丢失、正则挂起与命令注入问题，补齐 Shell/coreutils 的低危语义缺口；`strong_browse` 新增 `view`（正文、最多 40 个可交互元素及坐标、JPEG 截图），`click`/`hover`/`drag`/`mouse` 改为 CDP 真实鼠标事件，`scroll` 使用真实滚轮，并在导航前与每个页面请求前执行同一套 SSRF 检查；新增默认关闭的 `strong_desktop`（Windows 全局真实鼠标/键盘、窗口枚举与切换、全屏截图），只在扩展工具且显式开启时注册。MCP 会把浏览器与桌面截图作为 image content 返回，客户端支持图片时模型可直接查看页面或桌面。按需技能由 8 个增至 11 个。

**0.4.4-preview.1 验证：** 456 项自动化测试、`node scripts/check.mjs` 与 `node scripts/build-ui.mjs --check` 通过；真实浏览器复验私网拦截、`view` 截图与元素坐标、selector 点击与按坐标的真实鼠标点击；真实 Windows 桌面用受控双输入框 WinForms 窗口复验窗口枚举、`activate`、按坐标点击聚焦、Unicode 输入、`Ctrl+A` 组合键与截图，标题依次变为 `DSH Desktop Fixture: hello` 与 `DSH Desktop Fixture: world`。详见[0.4.4-preview.1 发行说明](docs/releases/0.4.4-preview.1.md)与[兼容性记录](docs/compatibility.md)。

**0.4.3 正式版把 Shell 接入 DSH 沙箱并设为默认执行路径，同时补齐安全与语义边界：** 开启「Shell 工具」后，AI 直接使用 `strong_shell`，宿主原生 bash/pwsh 调用会被拦截并收到改用提示（Shell 关闭或工具不可见时不拦截）。命令跟随当前会话的沙箱策略：只读与工作区写入模式由 DSH 沙箱运行器约束，只有 `danger-full-access` 才全权执行，缺少沙箱服务时失败关闭。外部程序统一走异步、可超时、可取消的沙箱启动路径，不再有同步 `spawnSync` 绕过；内置 Bash 使用最小环境白名单，只读模式拒绝越权写入，`rm -rf /` 与破坏项目根的操作被拒绝。每路输出上限 64 KiB 并保留开头与末尾，非 UTF-8 输出按 GBK 回退解码。Windows ACL 沙箱无法启动 Git Bash 时，`auto` 自动改用内置 Bash；固定 `git-bash` 返回明确错误。`strong_web` 搜索为多引擎并发竞速，实测中位耗时从 11.1 秒降到 0.25 秒。常驻提示词进一步降至默认 6 个入口约 1,318 tokens、开启 Shell 后 7 个入口约 1,654 tokens。

**0.4.3 重写内置 Bash 并完成全链路性能优化：** 内置 Bash 不再是单行分词器，而是带词法、语法、展开、执行分层的纯 JS 解释器，支持函数、条件循环、数组、`[[ ]]`、heredoc、管道重定向、`pipefail` 与 EXIT trap，并内置 48 个常用 coreutils 及 `sed`、`awk`；与 Git Bash 5.2 的 172 项差分用例全部一致。性能方面：输出预算裁剪约 **500×**，工作区 `search` 提升 **4–57×**，运行时配置解析 **27–121×**，流式尾部收集最高 **447×**，网页打开与搜索缓存命中 **12–23×**。正式版还修复了引号参数模式、数组展开、heredoc、globstar、符号链接删除与重命名、`sed -i` 多文件提前退出、UTF-8 边界、缓存取消与灾难性正则回溯等正确性问题。完整数据、验证与已知边界见[更新记录](CHANGELOG.md)与[0.4.3 发行说明](docs/releases/0.4.3.md)。

**工作模式在 0.4.4 重新收敛：** 常驻提示词先读约定、实现、调用方和公开接口，再选最小完整改动，并按证据验证；复杂任务写清可观察验收标准，独立查询并行，交付说明验证与限制。扩展模式提供计划、审查、探索三种按需方法，不再用“取消全部预算”换取完整度。旧 profile 的 `weNeedToThinking`/`unlimitedTokens` 字段会被忽略，设置页与 CLI 改用 `expandMode` 和三个子模式开关。

模型继续使用宿主当前 profile 启用的编辑、终端、联网、浏览器与子代理工具。本插件在本地加载技能、检索文件，不在后台发起模型请求。

> **0.4.3 正式版验证：** 447 项自动化测试与静态预算门禁通过；新增覆盖沙箱包装与失败关闭、Windows 沙箱下的后端回退、Electron 运行器环境、64 KiB 首尾保留、后台命令收尾、GBK 解码、原生 shell 路由拦截、搜索并发竞速、内置 Bash 的 172 项 Git Bash 差分用例，以及预算/工作区/代码工具/运行时/网页缓存五组性能回归。真实网络复测 5 个查询，中位耗时从 11.1 秒降到 0.25 秒。另在 DSH 0.2.1-rc.3 无头会话中用真实模型复验四次短指令：未被点名工具时，模型自行选择 `strong_shell`，后端为内置 Bash，沙箱模式 `workspace-write`、`enforced: true`，命令输出正确；固定 `pwsh` 时经 Windows PowerShell 5.1 在沙箱内返回正确输出；固定 `git-bash` 时返回明确的不可用错误并拒绝在沙箱外执行，模型没有尝试绕过。复验未用于生成项目代码。详见[知识库说明](docs/knowledge.md)与[兼容性记录](docs/compatibility.md)。

## 项目设定与知识库

在「设置 → Strong Skills 编程增强 → 项目设定与知识库」先添加项目，填写绝对根目录和最多 1200 字的设定卡片，再导入本地路径或公开 GitHub 仓库，选择公共或项目范围。当前工作目录决定模型能用哪份设定及专属库。

![真实 DSH 中的项目设定与公共/专属知识来源](docs/assets/knowledge-settings.png)

保存的是来源登记，首次工具调用才访问资料。默认只列目录，检索小量带来源、路径、行号的命中，再定向读片段；知识结果始终最多 6000 字符，扩展模式也不会绕过该预算。卡片占用少量常驻上下文，源码变化后请更新。[教程与 CLI/MCP 配置](docs/knowledge.md)。

0.4.4-1130 的静默失败修复见[补丁版发行说明](docs/releases/0.4.4-1130.md)；0.4.4-preview.1 的安全审计、浏览器真实交互与桌面自动化见[更新记录](CHANGELOG.md)和[预览版发行说明](docs/releases/0.4.4-preview.1.md)；0.4.3 的安全、Shell 语义、提示词与性能变更见[0.4.3 发行说明](docs/releases/0.4.3.md)，历史预览版保留在更新记录中。也可按下文直接从仓库安装。

## 快速开始

需要 **Node.js 24.9+**；原生插件要求 **DSH 0.2.1-rc.3 或同一兼容版本范围内的更新版本**。CLI/MCP 无第三方运行依赖；原生设置复用宿主提供的 Schemastery 配置库。客户端分发文件已提交，安装时无需构建。旧宿主应先升级，以获得 volatile Config 与当前客户端插槽。

### 直接从 GitHub 安装（推荐）

确保 `dsh` 和 `pnpm` 都在 PATH 中（可先运行 `dsh --help` 与 `pnpm --version` 检查），即可直接从本仓库拉取并安装，无需先手动克隆：

```sh
# 下载仓库，并把插件加入 web profile
dsh plugin --profile web add github:wemebabo57-a11y/dsh-mcp-strong-and-skills

# 检查配置中出现 strong-skills / dsh-strong-skills
dsh --profile web --dump-config

# 启动；已有 DSH 进程请先退出再重新启动
dsh --profile web
```

这是 [DSH 官方支持的 GitHub 安装方式](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md#installing-from-github-the-build-script-catch)。DSH 会下载源码、安装包并加载其 `dsh.bundle` 配置；本项目入口是可直接运行的 `.mjs`，不需要编译。仓库名是 `dsh-mcp-strong-and-skills`，安装后的包名是 **`dsh-strong-skills`**。

使用其他 profile 时，将以上三条命令中的 `web` 一起替换为实际名称。插件安装在 profile 中，不需要在每个代码项目里重复安装。从旧版升级时，重新执行 GitHub 安装命令并重启相同 profile。

需要固定版本时，可在仓库来源后追加发布标签或提交 SHA：

```sh
dsh plugin --profile web add github:wemebabo57-a11y/dsh-mcp-strong-and-skills#0.4.4-preview.1
```

卸载时使用包名，然后重启对应 profile：

```sh
dsh plugin --profile web remove dsh-strong-skills
```

### 本地体验与源码安装

想先检查源码、体验 CLI 或参与开发时，可以手动克隆后安装本地目录：

```sh
git clone https://github.com/wemebabo57-a11y/dsh-mcp-strong-and-skills.git
cd dsh-mcp-strong-and-skills

# 先在本地体验技能与仓库检索
node bin/strong.mjs skill --query "排查登录报错并修复"
node bin/strong.mjs inspect --root . --action map --limit 30

# 将本地插件安装到 web profile，然后检查并启动
dsh plugin --profile web add .
dsh --profile web --dump-config
dsh --profile web
```

原生模式会在每次调用时解析 **DSH 当前会话的工作目录**，适合多项目使用与目录切换。

若想先用临时覆盖配置试用，在仓库目录执行：

```sh
node bin/strong.mjs config --mode native --root . > strong.native.patch.yml
dsh --profile web --patch /absolute/path/to/strong.native.patch.yml
```

将 `/absolute/path/to/…` 替换为本机绝对路径；Windows 可用 `C:/path/to/…`。生成配置只创建本地 patch，不改 DSH 用户配置。已安装原生插件时，不要再叠加同一原生 patch。原生模式中的 `--root` 仅验证目录，不固定会话目录。

## 插件设置

原生插件启用后，打开 **设置 → Strong Skills 编程增强**（英文界面显示 Strong Skills）。也可从 **插件 → dsh-strong-skills** 查看同一配置面板。更改通过 DSH 的 ConfigForms 保存至当前 profile，并在下一次请求/工具调用时读取；不使用浏览器本地存储代替宿主设置。表单保留只读、保存中、写入被拒绝和连接失败状态。

独立设置入口在浏览器客户端加载后立即注册，不等待宿主设置表单就绪。表单暂不可用时显示诊断提示，恢复后自动显示控件。

![真实 DSH 中的 Strong Skills 独立设置页](docs/assets/settings.png)

### 桌面端没有看到设置入口

桌面应用通常使用 **desktop profile**，终端示例中的 **web profile** 是另一个配置。安装到 web 不会替桌面应用安装插件。请在桌面侧栏的「插件」页面，确认 `dsh-strong-skills` 已安装并启用，然后通过「添加插件」重新安装当前来源：

```text
github:wemebabo57-a11y/dsh-mcp-strong-and-skills#main
```

安装完成后，完全退出并重新打开桌面应用，再打开「设置」，查找「Strong Skills 编程增强」。Desktop profile 由 Electron 应用管理，请从桌面端安装/更新。仅通过外部 MCP 客户端接入时，使用的是独立服务，不会给 DSH 桌面程序安装原生设置页。

| 设置 | 默认值 | 效果 |
| --- | --- | --- |
| 增强思考 | 开启 | 所有模型获得契约核对、依赖排序、最小完整改动、自审与按证据验证指导 |
| Claude 模式 | 关闭 | 所有模型可用；为前端任务提供简洁、温暖的设计方向；增强思考开启时再提供目标、证据与验证驱动的任务指导 |
| 扩展模式 | 关闭 | 新增的总开关；开启后显示并可启用计划、审查、探索三个子模式。本身不改变工具面、预算或模型参数 |
| 计划模式 | 关闭 | 需先开启扩展模式。动手前给出目标与验收、关键事实、文件/接口/数据改动清单、验证步骤与风险；信息足够时继续实现并更新计划 |
| 审查模式 | 关闭 | 需先开启扩展模式。按正确性、失败路径、并发、安全、兼容、性能与可维护性逐项审查；结论带文件/行号、触发条件与影响 |
| 探索模式 | 关闭 | 需先开启扩展模式。先列 2–3 个可证伪假设，用最小证据逐一验证，记录已验证/已排除/仍未知；根因前不改代码 |
| 思考等级 | 均衡 | 深度模式增加一次有上限的反例检查，避免无限自审；不改变模型自身的 reasoning effort |
| 澄清频率 | 多问一些 | 缺少会影响实现的关键信息时，合并询问 1–3 个问题；简单任务继续执行 |
| 模型策略 | 自动 | 识别 DeepSeek API 别名及明确支持的版本名称使用专用策略；其他模型使用完整通用增强 |
| 工具集 | 扩展 | 默认 8 个入口；精简模式只保留 `strong_skill` 与 `strong_context`；Shell 与桌面工具各自另计，扩展模式不会改变工具集 |
| 联网工具 | 开启 | 扩展模式下注册 `strong_web`：先返回 JSON 搜索结果，再按 `id` 或网址读正文；不启动浏览器 |
| 浏览器工具 | 自动 | `auto` 只给视觉模型注册 `strong_browse` 并返回截图；`on` 强制开启；`off` 关闭。使用本机 Chrome、Edge、Brave 或 Chromium |
| 允许访问内网 | 关闭 | 允许 `strong_web` 访问 localhost、内网、链路本地与云元数据地址；默认关闭以降低 SSRF 风险，仅在确需读取本地或内网页时开启 |
| PTC 指导 | 自动 | 宿主提供 `run_code` 时注入 PTC 用法；`on` 强制、`off` 关闭 |
| 桌面工具 | 关闭 | 仅扩展工具集下可以开启 `strong_desktop`：Windows 真实鼠标/键盘、窗口管理、全屏或指定窗口截图。真实桌面测试默认交给用户，AI 只审查代码并给出测试步骤；仅在用户明确要求 AI 代测，或说明要睡觉、离开或无人值守时才操作 |
| 浏览器路径 | 空 | 可选：指定浏览器可执行文件的绝对路径；留空自动发现 |
| Shell 工具 | 关闭 | 开启后注册第 7 个工具 `strong_shell`，并让 AI 直接用它执行所有 shell 命令；开启期间宿主原生 bash/pwsh 调用会被拦截并提示改用 `strong_shell`（Shell 关闭或工具不可见时不拦截）。不替换 DSH 默认 shell 设置本身 |
| Shell 后端 | 自动 | `auto` 在 Windows 未受限时依次尝试 Git Bash → WSL → PowerShell 7 → cmd，最后落到内置 Bash；在 DSH 受限令牌沙箱下跳过无法启动的 Git Bash，直接用内置 Bash。POSIX 先找 `bash`，再落到内置 Bash。也可固定为 `git-bash`、`wsl`、`bash`、`pwsh`、`cmd` 或 `builtin`；固定后 AI 不再询问或改用其他后端 |
| Shell 路径 | 空 | 可选：指定 shell 可执行文件的绝对路径；留空自动发现。必须与所选后端匹配，`builtin` 不需要路径 |
| WSL 发行版 | 空 | 可选：指定 WSL 发行版名称；留空使用默认发行版。仅对 `wsl` 后端生效 |
| 资源档位 | 均衡 | 控制扫描与输出上限；所有工作模式（含扩展模式）都受该档位与高级限制约束 |

**关闭“增强思考”会移除插件额外的通用规划、自审、模型专用指导与澄清策略**，同时暂停 Claude 模式的任务处理指导。Claude 模式的前端设计偏好仍保留；**扩展模式与其三个子模式仍按各自开关工作**。插件的增强开关不改写服务商原生的 thinking / reasoning effort 参数；实际模型与 API 推理强度仍由 DSH 的模型设置决定。

## 工作模式

### Claude 模式

面向所有模型。做前端任务时，参考清晰的信息层级、充足留白、温暖中性色与克制的强调色，兼顾真实内容、交互状态和可访问性；已有品牌及用户指定风格优先。任务处理方面，先明确目标与限制，再根据证据分解行动、检查结果并简洁汇报。这是公开可观察的工作方式与视觉偏好引导，不切换到 Claude，也不声称复现 Claude 的内部推理。

### 扩展模式

扩展模式是 0.4.4 新增的总开关，默认关闭。开启后可分别启用三个子模式；子模式只追加工作方法，不改变工具集、输出预算、沙箱或模型参数。

| 子模式 | 适合 | 追加的工作方法 |
| --- | --- | --- |
| 计划模式 | 多文件改动、接口调整、需求不够具体 | 动手前列目标与验收、现状与关键事实、文件/接口/数据改动清单、验证步骤与主要风险；信息足够时不要停在计划上，按计划实现并随进展更新 |
| 审查模式 | 提交前、合并前、接手他人改动 | 按正确性、失败路径、边界与并发、安全、兼容性、性能、可维护性逐项检查；每条结论给文件与行号、触发条件和影响，区分确定 bug / 风险 / 建议；只修复已确认问题 |
| 探索模式 | 不熟悉的代码库、根因不明的故障 | 先列 2–3 个可证伪假设，用符号、调用链、日志或复现逐一验证；记录已验证事实、已排除项与仍未知项；找到根因前不改代码，修复后补一条回归验证 |

三个子模式可以同时开启，按计划 → 审查 → 探索的固定顺序拼接，各自最多出现一次。`budgetReport` 的 `modes.expand` 同时报告总开关和每个子模式的 `requested`/`active`；总开关关闭时，即使子模式保存为开启，`active` 也为 `false`。

扩展模式不会让普通读取与输出重新变成“无限”：结果仍受 profile、`maxOutputChars`、`maxFiles`、`maxFileBytes` 与 `maxSkillLoads` 约束，工具面仍由工具集与 Shell/桌面开关决定。

## 能力一览

### 14 个按需技能

| 技能 | 帮助模型完成什么 |
| --- | --- |
| `code-delivery` | 理解现有实现、检查接口，按验收依据交付功能 |
| `debug` | 复现问题、缩小范围、定位根因，验证回归修复 |
| `refactor` | 保护已有行为，控制迁移范围与兼容性 |
| `testing` | 按风险选择测试，覆盖可观察行为与失败路径 |
| `frontend-design` | 根据内容确定布局、配色、交互和可访问性 |
| `security-review` | 按任务需要检查输入、权限与数据边界 |
| `performance` | 测量瓶颈，以前后证据评估优化 |
| `research` | 查阅官方文档，核对版本与技术适配 |
| `git-workflow` | 拆分可审查的提交，保护共享历史，把版本号、CHANGELOG 与 tag 一起发布 |
| `api-design` | 先定契约与错误语义，再实现向后兼容的演进 |
| `data-migration` | 用 expand-and-contract 分步迁移数据，保留回填、双读与回滚路径 |
| `browser-automation` | 打开真实页面、查看截图与元素坐标、用鼠标和键盘操作并验证结果 |
| `shell-safety` | 选择 Shell 后端，处理超时、引号、路径与沙箱边界 |
| `desktop-automation` | 默认把真实桌面测试交给用户；定位窗口与坐标后安全地执行全局鼠标、键盘和截图操作 |

`strong_skill` 无参数时只列目录；`id` 精确读取技能，`query` 通过本地关键词匹配，默认只读最相关的一个。显式传 `limit: 2` 可读取两个，但最多受 `maxSkillLoads`（默认 2）限制。无匹配时返回简短目录，交由模型选择；已加载的正文保留在会话历史中。

前端技能优先尊重用户要求与现有品牌。新界面默认避免深蓝底、蓝紫渐变、无意义光晕和重复的大标题卡片，鼓励根据内容选择视觉方向。这些是指令与启发式建议，不能保证模型每次都遵守。

### 8 个默认工具入口 + 可选 Shell / 桌面工具

默认工具面为 8 个。显式开启「Shell 工具」或「桌面工具」时，各自追加一个入口：只开 Shell 为 9 个，只开桌面为 9 个，两者都开为 10 个；精简工具集下仍是 2 个默认入口。开启 Shell 后它是 AI 的默认 shell 路径，开启桌面后模型可直接操作本机桌面。

| 工具 | 调用方式 | 返回内容 |
| --- | --- | --- |
| `strong_skill` | `id` / `query` / 无参数 | 指定技能、相关技能或简短目录 |
| `strong_context` | `action: "map"` | 限量文件列表与文件类型计数 |
| ↳ | `action: "search"` | 字面关键词匹配的文件、行号与片段 |
| ↳ | `action: "read"` | 指定文件从 `start` 行开始的片段 |
| ↳ | `action: "diff"` | Git 工作树中未暂存的跟踪文件差异 |
| ↳ | `action: "checks"` | 已有项目脚本与验证配置，供模型选择执行 |
| ↳ | `action: "style"` | 常见默认配色与渐变的启发式建议，附文件位置 |
| `strong_code` | `action: "symbols"` | 有行号的声明、类、函数与导出索引 |
| ↳ | `action: "imports"` | 有界的静态 JS/TS 导入图与外部包摘要 |
| ↳ | `action: "diagnostics"` + `text` | 解析构建/检查报错，并补充安全可读的源码位置 |
| `strong_review` | 可选 `path` | 实际 diff 的风险位置、相关测试与已有检查建议 |
| `strong_task` | `action: "set"` / `"list"` / `"clear"` | 覆盖、查看或清空本会话的任务清单（最多 50 条，按会话隔离，仅内存） |
| `strong_git` | `status` / `diff` / `log` / `show` / `blame` | 只读 git 输出；不提供 add/commit/stash，写操作仍由宿主工具完成 |
| `strong_web` | `action: "search"` | JSON 结果列表：稳定 `id`、标题、网址、域名与摘要 |
| ↳ | `action: "open"` + 结果 `id` 或 `target` 网址 | 页面标题、描述、正文片段与前 40 条链接 |
| `strong_browse` | `action: "open"` | 在真实无头浏览器中打开页面，返回标题、网址与正文 |
| ↳ | `action: "view"` / `"snapshot"` | 返回正文、最多 40 个可交互元素的标签、文字与坐标；`view` 另附 JPEG 截图 |
| ↳ | `action: "screenshot"` | JPEG 路径与尺寸；模型支持图片输入时以 image content 直接附上图片 |
| ↳ | `click` / `hover` / `drag` / `mouse` / `type` / `press` / `scroll` / `wait` | 用真实鼠标事件按选择器或坐标操作，随后用 `view`/`snapshot` 验证 |
| ↳ | `action: "close"` | 关闭当前项目的浏览器会话 |
| `strong_desktop` | `action: "screenshot"` / `"windows"` / `"cursor"` | 全屏或按 `target`/`hwnd` 截取的 JPEG（含屏幕原点 `x`/`y`）、可见窗口列表或鼠标坐标 |
| ↳ | `move` / `click` / `drag` / `scroll` | 真实鼠标移动、左/右/中键点击、拖拽与滚轮 |
| ↳ | `type` / `press` | Unicode 文本输入与组合键 |
| ↳ | `activate` / `minimize` / `maximize` / `restore` / `close` | 按 `target` 标题或进程名、或 `hwnd` 操作窗口 |
| ↳ | `launch` + `path` / `args`；`wait` | 启动本机程序；`wait` 等待指定毫秒。桌面工具仅在 Windows 可用 |
| `strong_shell` | `command` + 可选 `cwd` / `timeoutMs` | 执行非交互式 shell 命令，返回退出码、stdout/stderr、耗时与超时/截断状态（仅在开启时可用） |

`strong_web` 只访问 http(s) 地址，单页最多 2 MB、15 秒超时，只提取 HTML/XML/文本，不执行页面脚本，也不处理登录与下载；需要 JavaScript 渲染后的页面时改用 `strong_browse`。两者默认都拒绝 loopback、私网与云元数据地址；只有显式开启 `webAllowPrivate` 才放行。`strong_browse` 在发起导航、每个页面请求（含新窗口、子页面与 WebSocket 连接）前复检地址，并用临时用户目录启动本机浏览器，不继承日常浏览器的登录状态与扩展，空闲 3 分钟自动关闭。

`strong_desktop` 是独立的 Windows 桌面工具，默认关闭，且只在扩展工具集中注册。开启后它通过常驻 PowerShell 主机调用 Win32 `SendInput` 与 `SetCursorPos`，发送全局真实鼠标/键盘事件，枚举并前置、最小化、最大化、还原或关闭窗口，读取全屏或指定窗口的 JPEG 截图。仅当 `target` 和 `hwnd` 均省略时才截全屏；指定窗口找不到或捕获失败直接报错。点击坐标是物理像素，使用截图像素位置加返回的 `x`/`y` 原点（可为负）；输入进入当前前台窗口，可能点击、输入或关闭用户正在使用的软件，不可逆操作应先确认。它不经过浏览器隔离，也不受 `webAllowPrivate` 约束；截图像素与窗口标题属于外部不可信数据。真实桌面测试默认交给用户：AI 只审查代码并给出可复现步骤，不操作键鼠。仅在用户明确要求 AI 代测，或说明要睡觉、离开或无人值守时，AI 才代测；默认等用户确认验收再发布。用户明确要求发布时，注明未验证项，发布指示不等于授权代测。

`strong_shell` 的可用后端：`auto`、`git-bash`、`wsl`、`bash`、`pwsh`、`cmd`、`builtin`。命令直接启动所选可执行文件，不经过 `shell:true` 二次转义；工作目录从项目内开始。**原生插件中**它继承当前会话的 DSH 沙箱策略：只读与工作区写入模式通过宿主沙箱运行器限制文件访问，只有会话本身是 `danger-full-access` 才以当前用户权限全权执行；需要限制但主机没有可用沙箱服务时，调用失败关闭而不是降级。**独立 MCP 服务没有 DSH 会话沙箱**，显式开启 Shell 后以当前用户权限运行，详见 [MCP 接入](#mcp-接入)。stdout/stderr 各最多 64 KiB，超出时保留开头与末尾；默认超时 60 秒（可设 1–120 秒），取消时终止子进程树。开启该工具后，宿主原生 bash/pwsh 调用会被拒绝并收到改用提示。

`builtin` 是插件内的 JavaScript POSIX 子集，不要求系统已安装 Bash：支持引号、变量、`$()`、管道、`&&`、`||`、重定向与通配符，内置常用文件与文本命令，其他程序按 PATH 直接启动。它拒绝内置命令的目录穿越，并按同一沙箱策略包装外部程序；但不是完整 Bash，也不是额外的操作系统隔离层。

原生工具的参数示例：

```json
{"query": "排查登录报错并修复", "limit": 1}
```

上面的参数传给 `strong_skill`；下面的参数传给 `strong_context`：

```json
{"action": "search", "path": "src", "query": "StrongEngine", "limit": 10}
```

## MCP 接入

原生插件和 MCP 接入选择一种即可，避免重复工具与指令。

**DSH 内置 MCP 桥：** 在仓库目录生成配置，将 `--root` 指向目标项目。生成结果会填入当前 Node 与插件入口的绝对路径。

```sh
node bin/strong.mjs config --mode mcp --root /absolute/path/to/your-project > strong.mcp.patch.yml
dsh --profile web --patch /absolute/path/to/strong.mcp.patch.yml
```

官方桥给工具添加 `mcp__strong__` 前缀，例如 `mcp__strong__strong_code`。默认扩展模式提供 8 个工具；传入 `--shell on` 或 `--desktop on` 后各自为 9 个，两者同时开启为 10 个；也可用 `--web off`、`--browse off` 减去联网与浏览器入口。详见 [DSH MCP 桥文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/mcp/mcp-client/README.md)。

**其他 MCP 客户端：** 参考[完整配置示例](examples/mcp-client.json)，将以下路径替换为本机绝对路径：

```json
{
  "mcpServers": {
    "strong": {
      "command": "node",
      "args": ["/absolute/path/to/dsh-mcp-strong-and-skills/bin/strong.mjs",
               "serve", "--root", "/absolute/path/to/your-project", "--profile", "lean"]
    }
  }
}
```

完成协议初始化后，客户端可发送以下 `tools/call` 请求：

```json
{
  "jsonrpc": "2.0", "id": 1, "method": "tools/call",
  "params": {"name": "strong_skill", "arguments": {"id": "debug"}}
}
```

服务只读取启动时指定的项目根目录；切换项目需重启服务。stdout 专用于 JSON-RPC，诊断写入 stderr。支持 tools、resources 与 `strong://skills/<id>` 技能资源；支持协商 `2025-11-25`、`2025-06-18`、`2025-03-26`、`2024-11-05` 协议版本。`strong_browse` 的 `view` 与 `strong_desktop` 的 `screenshot` 在客户端支持图片时返回文本结果加一条 image content，模型可直接查看页面或桌面截图；图片超过 620 KiB 时只返回文本路径。

**Shell 边界：** 独立 MCP 服务没有 DSH 会话沙箱。只有显式传入 `--shell on` 才会注册 `strong_shell`，此时命令以当前用户权限运行；初始化提示词会明确标注这一点，并建议需要沙箱时改用原生插件。默认关闭。

**桌面边界：** 只有显式传入 `--desktop on` 才会注册 `strong_desktop`。独立 MCP 服务与原生插件一样，桌面操作以当前用户权限直接作用于本机，不经 DSH 会话沙箱；默认关闭，Windows 以外不可用。

独立 MCP 服务不继承 DSH 的设置页状态。可用启动参数选择增强方式：

```sh
node bin/strong.mjs serve --root /absolute/path/to/project --thinking off --tools compact
node bin/strong.mjs serve --root /absolute/path/to/project --model deepseek-v4.1-flash-1017 --thinking-level deep
node bin/strong.mjs serve --root /absolute/path/to/project --claude-mode on
node bin/strong.mjs serve --root /absolute/path/to/project --expand on --plan on --review-mode on --explore on
node bin/strong.mjs serve --root /absolute/path/to/project --shell on --shell-backend git-bash
node bin/strong.mjs serve --root /absolute/path/to/project --shell on --shell-backend builtin
node bin/strong.mjs serve --root /absolute/path/to/project --web off --browse off
node bin/strong.mjs serve --root /absolute/path/to/project --desktop on
```

生成原生或 MCP 配置时均可使用 `--claude-mode on`、`--expand on`、`--plan on`、`--review-mode on` 与 `--explore on`；三个子模式只有在 `--expand on` 时才生效。Shell 工具使用 `--shell on|off`、`--shell-backend`、`--shell-path` 与 `--wsl-distro`；联网与浏览器使用 `--web on|off`、`--web-private on|off`、`--browse auto|on|off`、`--ptc auto|on|off` 与 `--browser-path`；桌面工具使用 `--desktop on|off`。`--model` 只选择 Pro/Flash 专用工作策略。

## 上下文预算

默认扩展工具与均衡增强约 **1,493 tokens**（8 个入口；比 0.4.4-1130 的 1,515 更低，新增的两个工具靠压缩既有描述抵消，显式参数边界使估算增加 31）；切换为精简工具并关闭增强思考约 **502 tokens**（2 个入口）。所有普通模式都**不预载技能正文**，不会后台调用模型或运行隐藏的多轮评审；联网与浏览器工具只在被调用时访问网络。数字为字符启发式估算，不是 DeepSeek tokenizer 或账单测量，也未计入宿主上下文与 MCP 包装，可自行复算：

```sh
node bin/strong.mjs budget
node bin/strong.mjs budget --thinking off --tools compact
node bin/strong.mjs budget --claude-mode on
node bin/strong.mjs budget --expand on --plan on --review-mode on --explore on
```

在默认配置上，Claude 模式约 **1,618 tokens**；扩展模式三个子模式全开约 **1,787**。Shell 约 **1,811**，桌面约 **2,050**，两者同时开启约 **2,368**。关闭增强思考的精简工具集加 Shell 约 **820**，只加计划模式约 **591**。Flash 专用策略约 **1,547**，Pro 约 **1,546**。CLI `budget` 报告实际生效的工作模式，以及 `maxResultChars`、`maxFiles`、`maxFileBytes`、`maxSkillLoads` 上限。

| Profile（普通模式） | 单次结果字符上限 | 最多扫描文件 | 每次最多加载技能 |
| --- | ---: | ---: | ---: |
| `lean` | 4,000 | 400 | 1 |
| `balanced`（默认） | 6,000 | 800 | 2 |
| `thorough` | 12,000 | 2,000 | 2 |

表中上限是 **字符数**。默认检索只返回片段；过长结果保留合法 JSON 并标注截断，模型应缩小范围或按行读取。扩展模式不会绕过这些档位；需要更大范围时，调整 profile 或设置页中的高级限制。

原生插件配置还支持 `maxOutputChars`（2,000–20,000）、`maxFiles`（20–5,000）、`maxFileBytes`（1,024–262,144）、`maxSkillLoads`（1–2），均可在设置页的高级限制中修改，运行时不会因工作模式自动覆盖。通过 `brandIntent` 描述既有品牌，或设置 `allowBrandColors: true`，可让样式检查尊重品牌配色。

## 工作方式与边界

```mermaid
flowchart LR
    Host[DSH / MCP 客户端] --> Gateway[通用增强 + Claude 模式 + 扩展模式]
    Gateway --> Skills[strong_skill · 按需加载技能]
    Gateway --> Context[strong_context · 限量读取仓库]
    Gateway --> Code[strong_code / strong_review]
    Gateway --> Web[strong_web / strong_browse]
    Gateway -.可选.-> Shell[strong_shell · 沙箱内内置 Bash / 其余 Git Bash、WSL、pwsh、cmd]
    Gateway -.可选.-> Desktop[strong_desktop · 全局鼠标键盘 / 窗口 / 全屏截图]
    Skills --> Model[模型结合宿主工具完成任务]
    Context --> Model
    Code --> Model
    Web --> Model
    Shell -.-> Model
    Desktop -.-> Model
```

- 默认四个仓库工具只读，不执行项目脚本或任意命令。`checks` 返回的建议由模型结合任务与宿主权限决定是否执行。`strong_web` 只抓取网页文本，`strong_browse` 会启动本机无头浏览器并访问目标网址；两者都只在被调用时联网。只有用户显式开启「Shell 工具」后，才会注册 `strong_shell`，并作为 AI 的默认 shell 执行路径。`strong_desktop` 同样默认关闭，开启后能真实操作本机桌面和软件，风险高于只读工具。
- **原生插件中**，`strong_shell` 与内置 Bash 都跟随当前会话的 DSH 沙箱策略：只读/工作区写入模式通过宿主沙箱运行器限制越权文件访问，`danger-full-access` 才全权执行；缺少沙箱服务时失败关闭。工作目录从项目内开始，实际可访问范围由沙箱模式决定。独立 MCP 服务没有 DSH 会话沙箱，显式 `--shell on` 时以当前用户权限运行。内置 Bash 已重写为纯 JS 的高保真解释器：词法/语法/展开/执行分层，支持函数、条件与循环、数组、`[[ ]]`、heredoc、管道与重定向、`set -o pipefail`、EXIT trap，并内置 48 个常用 coreutils 及 `sed`、`awk`；与 Git Bash 5.2 的 172 项差分用例全部一致。它仍不是完整 Bash（无作业控制、进程替换与少数高级扩展），会拒绝内置命令的目录穿越，并按同一策略包装外部程序；它不是额外的隔离层。
- 默认排除生成目录、二进制、大文件和常见敏感路径，拒绝目录穿越与符号链接。Git 可用时遵循其 ignore 规则，否则明确说明仅使用内置排除规则。普通源码中的敏感信息仍可能被读取；扩展模式不改变读取范围，也不取消安全排除。
- `diff` 不含暂存区或未跟踪文件；不支持的 Git 环境会返回原因。`style` 是启发式建议，不是 CSS 解析器或品牌判定器。
- 插件不会安装外部 MCP 服务、改变模型权限或替代 DSH 的安全边界。

## 开发与验证

```sh
node bin/strong.mjs skill --id frontend-design
node bin/strong.mjs inspect --root . --action read --path package.json --start 1 --limit 20
node bin/strong.mjs inspect --root . --action checks
node bin/strong.mjs code --root . --action symbols --path src/engine.mjs
node bin/strong.mjs review --root . --path src
npm run check
npm test
npm run budget
```

测试覆盖中英文技能路由、原生宿主契约模拟、真实 stdio 子进程往返、路径边界、取消、输出上限、扩展模式开关与组合、Shell 沙箱包装与失败关闭、首尾保留截断、后台命令收尾、GBK 解码、原生 shell 路由拦截、Shell 后端/超时/环境过滤、内置 Bash、`find -exec`、联网搜索并发与缓存、搜索解析的属性/元信息顺序与段落保留、浏览器开关/PTC 策略与设置/CLI/MCP 往返，以及桌面工具 schema、参数校验、窗口截图参数、开关隔离与取消。本地检查不等于真实 DSH 集成测试或模型能力评测。DSH 契约参考版本、上游链接与待验证项目见[兼容性记录](docs/compatibility.md)。

修改 `client/*.mjs` 后运行 `npm run build:ui` 更新已提交的浏览器分发文件；静态检查会拒绝过期 bundle。无需额外构建依赖。运行 `npm pack` 可生成本地分发 tarball，打包前会自动执行静态检查和测试；安装时无需构建。

## 参与贡献

欢迎通过 [Issues](https://github.com/wemebabo57-a11y/dsh-mcp-strong-and-skills/issues) 提交复现步骤、兼容性反馈或技能建议，也欢迎提交 Pull Request。修改后请运行 `npm run check` 与 `npm test`；涉及预算或工具 schema 时，再运行 `npm run budget`。更多说明见[贡献指南](CONTRIBUTING.md)；漏洞报告方式见[安全说明](SECURITY.md)。

本项目采用 [MIT License](LICENSE)。
