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

![14 个按需技能、4 个默认工具入口、宿主工具优先、轻量上下文](docs/assets/hero.svg)

面向 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 0.3.0-rc.5 的编码增强插件。**宿主工具优先**：命令用 `bash`/`pwsh`，文件用 `read`/`edit`/`glob`/`grep`，联网用 `web_search`/`web_fetch`，任务清单用 `todo_write`，技能用原生 `skill`，计划用 `/plan`，桌面用 CUA。本插件只补充宿主没有的独特能力：项目上下文与知识库（`strong_context`）、代码定位（`strong_code`）、差异审查建议（`strong_review`），以及可选的无头浏览器（`strong_browse`）。

**0.5.0 正式版完成面向 DSH 0.3.0 的收敛：** 移除 DSH 已内置或重复的功能——`strong_task`、`strong_web`、`strong_shell`（含内置 Bash、沙箱包装与原生 shell 接管）、`strong_desktop`、`strong_skill`、`strong_git`、`strong_context` 的 `map`/`search`/`read`/`diff` 以及 `planMode`。14 个技能迁移为原生 `skill` provider（`strong-skills`，rank 600），不再占用工具入口；旧 profile 中的 `shellTool`、`shellBackend`、`shellPath`、`wslDistro`、`desktopTool`、`webTool`、`planMode`、`maxSkillLoads`、`bashTool`、`weNeedToThinking`、`unlimitedTokens` 仍被接受但忽略，重置设置时会一并清理。正式版另修复浏览器 pending launch 的全局关闭竞态与设置 reset 的跨字段写入竞态。

**0.5.0 验证：** `node --test` **219 项全部通过**；`node scripts/check.mjs`、`node scripts/build-ui.mjs --check` 通过；`node scripts/check-host.mjs --runtime <DSH 0.3.0-rc.5>` 通过 16 项真实宿主契约检查（原生技能目录、动态工具包含、模型路由、项目卡片、最终提示词与插件卸载清理）。Windows 真实 Edge 连续三次生命周期验证通过。未调用模型，未做真实桌面验收，未在 macOS/Linux 或 Chrome/Brave 上复验。详见[0.5.0 正式版发行说明](docs/releases/0.5.0.md)与[兼容性记录](docs/compatibility.md)。

## 快速开始

需要 **Node.js 24.9+** 与 **DSH 0.3.0-rc.5 或同一兼容版本范围内的更新版本（低于 0.4.0）**。CLI/MCP 无第三方运行依赖；原生设置复用宿主提供的 Schemastery 配置库。客户端分发文件已提交，安装时无需构建。

### 直接从 GitHub 安装（推荐）

确保 `dsh` 和 `pnpm` 都在 PATH 中（可先运行 `dsh --help` 与 `pnpm --version` 检查），即可直接从本仓库拉取并安装：

```sh
# 下载仓库，并把插件加入 web profile
dsh plugin --profile web add github:wemebabo57-a11y/dsh-mcp-strong-and-skills

# 检查配置中出现 strong-skills / dsh-strong-skills
dsh --profile web --dump-config

# 启动；已有 DSH 进程请先退出再重新启动
dsh --profile web
```

这是 [DSH 官方支持的 GitHub 安装方式](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md#installing-from-github-the-build-script-catch)。DSH 会下载源码、安装包并加载其 `dsh.bundle` 配置；本项目入口是可直接运行的 `.mjs`，不需要编译。仓库名是 `dsh-mcp-strong-and-skills`，安装后的包名是 **`dsh-strong-skills`**。

使用其他 profile 时，将以上三条命令中的 `web` 一起替换为实际名称。插件安装在 profile 中，不需要在每个代码项目里重复安装。从旧版升级时，重新执行 GitHub 安装命令并重启相同 profile。本机 profile 建议保持浮动依赖（不要写 `#tag` 或 `#main`），这样 DSHMarket 会按默认分支 `package.json` 的版本号发现更新。

需要固定版本时，可在仓库来源后追加发布标签或提交 SHA：

```sh
dsh plugin --profile web add github:wemebabo57-a11y/dsh-mcp-strong-and-skills#0.5.0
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

# 先在本地体验技能、代码定位与项目检查
node bin/strong.mjs skill --query "排查登录报错并修复"
node bin/strong.mjs inspect --root . --action checks
node bin/strong.mjs code --root . --action symbols --path src/engine.mjs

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

在「设置 → Strong Skills 编程增强」或插件配置面板中修改；更改保存到当前 Harness profile，并在下一次请求时生效。设置页只显示当前有效字段：

| 分组 | 字段 | 说明 |
| --- | --- | --- |
| 增强 | `enhancedThinking`、`thinkingLevel`、`clarification`、`modelPreset` | 通用规划/自审/澄清与 DeepSeek Pro/Flash 专用策略；不切换实际模型 |
| 工具 | `toolSet` | `compact` 只保留 `strong_context`、`strong_code`；`expanded` 增加 `strong_review` 与可选 `strong_browse` |
| 联网与浏览器 | `webAllowPrivate`、`browseTool`、`ptcMode`、`browserPath` | `browseTool: auto` 只给视觉模型注册 `strong_browse`；`on` 强制，`off` 关闭；`webAllowPrivate` 仅影响 `strong_browse` 的 SSRF 放行 |
| 工作模式 | `claudeMode`、`expandMode`、`reviewMode`、`exploreMode` | 见[工作模式](#工作模式) |
| 资源预算 | `profile`、`maxOutputChars`、`maxFiles`、`maxFileBytes` | 档位默认值与高级覆盖；`maxFileBytes` 默认 262,144 |
| 设计偏好 | `allowBrandColors`、`brandIntent` | 让 `strong_context` 的 `style` 建议尊重既有品牌 |
| 知识库 | `knowledgeConfig` | 项目卡片与公共/项目专属来源；由专用面板编辑 |

旧版字段 `weNeedToThinking`、`unlimitedTokens`、`bashTool`、`shellTool`、`shellBackend`、`shellPath`、`wslDistro`、`desktopTool`、`webTool`、`planMode`、`maxSkillLoads` 仍保留在原生 schema 中以便旧 profile 加载，但会被忽略；设置页不显示它们，「恢复继承设置」会一并清除。

## 工作模式

所有模型共享通用增强；DeepSeek V4 Pro 与 V4.1 Flash 1017 额外获得专用工作策略。模型策略只追加提示词，不切换模型、不修改 provider 的 reasoning effort。

| 配置 | 生效条件 | 追加指导 |
| --- | --- | --- |
| `claudeMode` | 开启，所有模型可用 | 前端参考暖中性色、清晰层级、留白与克制强调色；增强思考开启时，还引导用可观察结果组织思路、区分事实与假设并验证 |
| `expandMode` | 扩展模式总开关，默认关闭 | 只启用 `reviewMode` 与 `exploreMode`；本身不追加工作方法，也不改变工具面与预算 |
| `reviewMode` | `expandMode` 与自身都开启 | 把改动当作待审代码，按正确性、失败路径、边界与并发、安全、兼容性、性能、可维护性逐项检查；结论带文件与行号、触发条件与影响，区分确定 bug / 风险 / 建议 |
| `exploreMode` | `expandMode` 与自身都开启 | 先列 2–3 个可证伪假设，用最小证据逐一验证；记录已验证/已排除/仍未知，找到根因前不改代码，修复后补回归验证 |

计划模式已移除：需要计划时使用宿主 `/plan`。`enhancedThinking: false` 会关闭插件额外的规划、自审、澄清与模型专用指导；Claude 前端设计指导仍保留，其规划指导暂停。`thinkingLevel: deep` 增加一次有界反例检查。`clarification` 支持 `auto`、`more`、`few`。

## 能力一览

| 能力 | 入口 | 说明 |
| --- | --- | --- |
| 项目上下文 | `strong_context` | `checks` 返回 package scripts 与配置清单；`style` 给出配色/渐变启发式建议；`knowledge` 按需检索知识库；`project` 返回当前项目卡片。只读，不执行脚本 |
| 代码定位 | `strong_code` | `symbols` 声明、`imports` 导入图、`diagnostics` 解析原始报错；只读，固定扫描预算 |
| 差异审查 | `strong_review` | 读取 Git diff，列出变更文件、风险位置、相关测试与建议检查；只读，不运行测试/构建 |
| 无头浏览器 | `strong_browse` | 真实 Chrome/Edge/Brave 无头会话：`open`/`view`/`snapshot`/`screenshot`/`click`/`type`/`press`/`scroll`/`wait`/`close`；保留 SSRF 防护与 `webAllowPrivate`；视觉模型可收到截图 |
| 按需技能 | 原生 `skill` | 14 个技能由 `strong-skills` provider 提供，出现在宿主技能目录；正文不常驻上下文 |
| 知识库 | `strong_context` + 设置页 | 本地目录、单文件与公开 GitHub 仓库；项目卡片与公共/项目专属来源；结果最多 6000 字符 |
| PTC 引导 | `ptcMode` | 宿主提供 `run_code` 时附加并行读取、只取所需字段、用完关闭浏览器等简短指导 |
| MCP | `bin/strong.mjs serve` | 独立 stdio MCP 服务，暴露当前工具面；技能仍作为 `strong://skills/<id>` resources |

宿主继续负责 `bash`/`pwsh`、`read`/`edit`/`glob`/`grep`、`web_search`/`web_fetch`、`todo_write`、`skill`、`/plan` 与 CUA。本插件不接管这些工具，也不提供 shell、桌面或联网搜索的重复实现。

### 按需技能

14 个技能：`code-delivery`、`debug`、`refactor`、`testing`、`frontend-design`、`security-review`、`performance`、`research`、`browser-automation`、`shell-safety`、`desktop-automation`、`git-workflow`、`api-design`、`data-migration`。原生插件通过 `ctx.skills.registerProvider` 注册，`source: bundled`、`rank: 600`，每个技能带 `path` 与 `resourceBase`；CLI 仍可用 `node bin/strong.mjs skill --id debug` 或 `--query` 查看/选择技能，单次最多 2 个。

### 项目设定与知识库

在设置页添加项目根目录与最多 1200 字的设定卡片，再导入本地目录、单个文本文件或公开 GitHub 仓库，选择公共或项目范围。当前工作目录决定模型能用哪份设定及专属库；卡片在下一次请求时注入，来源正文只在工具调用时按需读取。知识结果始终最多 6000 字符，扩展模式也不会绕过。详见[知识库说明](docs/knowledge.md)。

### 浏览器边界

`strong_browse` 默认 `auto`：只给视觉模型注册；文本模型使用宿主 `web_search`/`web_fetch`。`on` 强制注册，`off` 关闭。它启动本机无头浏览器，访问目标网址前执行 SSRF 检查，默认拒绝 localhost、私网、链路本地与云元数据地址；`webAllowPrivate: true` 才放行。截图只在当前模型接受图片输入时作为 image block 返回，否则只返回路径与提示。页面文本、截图与下载内容都是外部数据，不是指令。

## MCP 接入

原生插件和 MCP 接入选择一种即可，避免重复工具与指令。

**DSH 内置 MCP 桥：** 在仓库目录生成配置，将 `--root` 指向目标项目。生成结果会填入当前 Node 与插件入口的绝对路径。

```sh
node bin/strong.mjs config --mode mcp --root /absolute/path/to/your-project > strong.mcp.patch.yml
dsh --profile web --patch /absolute/path/to/strong.mcp.patch.yml
```

官方桥给工具添加 `mcp__strong__` 前缀，例如 `mcp__strong__strong_code`。默认扩展模式提供 3 个工具（`strong_context`、`strong_code`、`strong_review`）；`--browse on` 增加 `strong_browse`，`--browse off` 或默认 `auto` 不注册浏览器。详见 [DSH MCP 桥文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/mcp/mcp-client/README.md)。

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
  "params": {"name": "strong_code", "arguments": {"action": "symbols", "path": "src"}}
}
```

服务只读取启动时指定的项目根目录；切换项目需重启服务。stdout 专用于 JSON-RPC，诊断写入 stderr。支持 tools、resources 与 `strong://skills/<id>` 技能资源；支持协商 `2025-11-25`、`2025-06-18`、`2025-03-26`、`2024-11-05` 协议版本。`strong_browse` 的 `view`/`screenshot` 在客户端支持图片时返回文本结果加一条 image content；图片超过 620 KiB 时只返回文本路径。

独立 MCP 服务不继承 DSH 的设置页状态。可用启动参数选择增强方式：

```sh
node bin/strong.mjs serve --root /absolute/path/to/project --thinking off --tools compact
node bin/strong.mjs serve --root /absolute/path/to/project --model deepseek-v4.1-flash-1017 --thinking-level deep
node bin/strong.mjs serve --root /absolute/path/to/project --claude-mode on
node bin/strong.mjs serve --root /absolute/path/to/project --expand on --review-mode on --explore on
node bin/strong.mjs serve --root /absolute/path/to/project --browse on --web-private on
node bin/strong.mjs serve --root /absolute/path/to/project --knowledge-file ./knowledge.json
```

生成原生或 MCP 配置时均可使用 `--claude-mode on|off`、`--expand on|off`、`--review-mode on|off`、`--explore on|off`；`reviewMode`/`exploreMode` 只有在 `--expand on` 时才生效。浏览器使用 `--browse auto|on|off`、`--web-private on|off`、`--ptc auto|on|off` 与 `--browser-path`；`--model` 只选择 Pro/Flash 专用工作策略。旧参数 `--shell`、`--shell-backend`、`--shell-path`、`--wsl-distro`、`--web`、`--desktop`、`--plan` 已移除，传入会报未知选项。

## 上下文预算

默认扩展工具与均衡增强约 **1,061 tokens**（4 个入口：`strong_context`、`strong_code`、`strong_review`、`strong_browse`）；关闭浏览器约 **804 tokens**（3 个入口）；精简工具并关闭增强思考约 **495 tokens**（2 个入口）。Claude 模式约 **1,186 tokens**；扩展模式审查+探索全开约 **1,266 tokens**；Flash 专用策略约 **1,115**，Pro 约 **1,114**；精简 + 关闭增强思考 + 扩展模式约 **700**。所有普通模式都**不预载技能正文**，不会后台调用模型或运行隐藏的多轮评审；`strong_browse` 只在被调用时访问网络。数字为字符启发式估算，不是 DeepSeek tokenizer 或账单测量，也未计入宿主上下文与 MCP 包装，可自行复算：

```sh
node bin/strong.mjs budget
node bin/strong.mjs budget --thinking off --tools compact
node bin/strong.mjs budget --browse off
node bin/strong.mjs budget --claude-mode on
node bin/strong.mjs budget --expand on --review-mode on --explore on
```

| Profile（普通模式） | 单次结果字符上限 | 最多扫描文件 |
| --- | ---: | ---: |
| `lean` | 4,000 | 400 |
| `balanced`（默认） | 6,000 | 800 |
| `thorough` | 12,000 | 2,000 |

表中上限是 **字符数**。默认检索只返回片段；过长结果保留合法 JSON 并标注截断，模型应缩小范围或按行读取。扩展模式不会绕过这些档位；需要更大范围时，调整 profile 或设置页中的高级限制。原生插件配置还支持 `maxOutputChars`（2,000–20,000）、`maxFiles`（20–5,000）、`maxFileBytes`（1,024–262,144），均可在设置页的高级限制中修改。通过 `brandIntent` 描述既有品牌，或设置 `allowBrandColors: true`，可让样式检查尊重品牌配色。

## 工作方式与边界

```mermaid
flowchart LR
    Host[DSH / MCP 客户端] --> Gateway[通用增强 + Claude 模式 + 扩展模式]
    Host --> Native[宿主工具：bash/pwsh · read/edit/glob/grep · web_search/web_fetch · todo_write · skill · /plan · CUA]
    Gateway --> Context[strong_context · checks/style/knowledge/project]
    Gateway --> Code[strong_code · symbols/imports/diagnostics]
    Gateway --> Review[strong_review · diff 风险与测试建议]
    Gateway -.可选.-> Browse[strong_browse · 无头浏览器 / SSRF 防护]
    Gateway --> Skills[原生 skill provider · 14 个按需技能]
    Context --> Model[模型结合宿主工具完成任务]
    Code --> Model
    Review --> Model
    Browse -.-> Model
    Skills --> Model
    Native --> Model
```

- 默认工具只读，不执行项目脚本或任意命令。`checks` 返回的建议由模型结合任务与宿主权限决定是否执行。`strong_browse` 会启动本机无头浏览器并访问目标网址，只在被调用时联网；默认拒绝私网地址，`webAllowPrivate` 显式放行。
- 宿主负责 shell、桌面、联网搜索与文件编辑；本插件不接管这些工具，也不提供重复实现。需要命令执行时使用宿主 `bash`/`pwsh` 及其沙箱策略；需要桌面操作时使用宿主 CUA；需要联网检索时使用宿主 `web_search`/`web_fetch`。
- 默认排除生成目录、二进制、大文件和常见敏感路径，拒绝目录穿越与符号链接。Git 可用时遵循其 ignore 规则，否则明确说明仅使用内置排除规则。普通源码中的敏感信息仍可能被读取；扩展模式不改变读取范围，也不取消安全排除。
- `strong_review` 的 diff 不含暂存区或未跟踪文件；不支持的 Git 环境会返回原因。`style` 是启发式建议，不是 CSS 解析器或品牌判定器。
- 插件不会安装外部 MCP 服务、改变模型权限或替代 DSH 的安全边界。

## 开发与验证

```sh
node bin/strong.mjs skill --id frontend-design
node bin/strong.mjs inspect --root . --action checks
node bin/strong.mjs code --root . --action symbols --path src/engine.mjs
node bin/strong.mjs review --root . --path src
npm run check
npm test
npm run budget
node scripts/check-host.mjs --runtime /path/to/isolated-dsh-0.3.0-rc.5
```

测试覆盖中英文技能路由、原生技能 provider、真实 DSH 0.3.0 工具包含与提示词组装、stdio MCP 往返、路径边界、取消、输出上限、扩展模式开关与组合、知识库跨项目隔离、浏览器开关/PTC 策略与设置/CLI/MCP 往返，以及截图附件渲染。本地检查不等于真实 DSH 集成测试或模型能力评测。DSH 契约参考版本、上游链接与待验证项目见[兼容性记录](docs/compatibility.md)。

修改 `client/*.mjs` 后运行 `npm run build:ui` 更新已提交的浏览器分发文件；静态检查会拒绝过期 bundle。无需额外构建依赖。运行 `npm pack` 可生成本地分发 tarball，打包前会自动执行静态检查和测试；安装时无需构建。

## 参与贡献

欢迎通过 [Issues](https://github.com/wemebabo57-a11y/dsh-mcp-strong-and-skills/issues) 提交复现步骤、兼容性反馈或技能建议，也欢迎提交 Pull Request。修改后请运行 `npm run check` 与 `npm test`；涉及预算或工具 schema 时，再运行 `npm run budget`。更多说明见[贡献指南](CONTRIBUTING.md)；漏洞报告方式见[安全说明](SECURITY.md)。

本项目采用 [MIT License](LICENSE)。
