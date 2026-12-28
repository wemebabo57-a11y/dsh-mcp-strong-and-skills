# 更新记录

## 0.5.0 — 2026-12-28（正式版：DSH 0.3.0 收敛与并发边界收口）

包版本：`0.5.0`。本版以 `0.5.0-preview.2` 的 DSH 0.3.0 收敛为基线，完成正式版发布前的生命周期与设置并发修复；目标宿主仍为 **DSH 0.3.0-rc.5**（`engines.dsh: ">=0.3.0-rc.5 <0.4.0"`）。

- **浏览器生命周期（P1）**：`closeAllBrowsers()` 现在先标记并等待所有正在启动的会话，再按队列关闭已建立会话；启动完成后若根会话已关闭，会立即清理浏览器、代理和临时 profile 并拒绝 late session。全局关闭也会拦截 URL 校验期间才开始的 `open()`。策略代理关闭时会主动销毁浏览器连接和上游请求/隧道 socket，Windows 使用进程树终止，临时 profile 删除使用有界重试，避免退出后残留浏览器或阻塞 Node 自然退出。
- **统一生命周期清理（P1）**：原生插件通过 owner fiber 的 `ctx.effect` 注册异步卸载，等待 `closeAllBrowsers()` 完成；MCP 传输关闭会中止活跃请求并等待同一全局浏览器清理，且 `close()` 幂等。
- **设置写入并发（P1）**：设置 `set`、`update` 与 `reset` 统一进入一个 FIFO 写队列。恢复继承设置会排在所有已提交写入之后，不会再被另一个字段的旧写入覆盖；界面销毁后已排队 Promise 会结算为 `false`，不会永久挂起。
- **回归覆盖**：新增 pending browser launch + global close、跨字段 reset barrier、dispose queued write、原生插件卸载清理与 MCP 传输关闭清理用例；同步重建 `client/client.js`。
- **继承 preview.2 的破坏性变更**：重复的宿主工具能力继续交还 DSH，14 个技能使用原生 `skill` provider；详见 [0.5.0 正式版发行说明](docs/releases/0.5.0.md)。
- **验证**：`node --test` **219 项全部通过**；`node scripts/check.mjs`、`node scripts/build-ui.mjs --check` 通过；`node scripts/check-host.mjs --runtime <DSH 0.3.0-rc.5>` 通过 **16 项**真实宿主契约检查（含真实 fiber 卸载等待 pending 浏览器清理）。Windows 真实 Edge 连续三次验证正常打开/快照、启动中全局关闭、late open 拒绝、关闭后快照拒绝、无残留临时 profile 及 Node 自然退出全部通过。未调用模型，未做真实桌面验收，未在 macOS/Linux 或 Chrome/Brave 上复验。

## 0.5.0-preview.2 — 2026-12-25（DSH 0.3.0 收敛：宿主工具优先 + 原生技能）

包版本：`0.5.0-preview.2`。目标宿主升级为 **DSH 0.3.0-rc.5**（`engines.dsh: ">=0.3.0-rc.5 <0.4.0"`）。本版移除 DSH 已内置或重复的功能，把 14 个技能迁移到原生 `skill` 体系，并保留本插件独有的项目上下文、代码定位、差异审查与无头浏览器能力。

- **移除重复工具（破坏性）**：删除 `strong_task`、`strong_web`、`strong_shell`（含内置 Bash、沙箱包装、原生 shell 接管与 `src/shell/`）、`strong_desktop`、`strong_skill`、`strong_git`，以及 `strong_context` 的 `map`/`search`/`read`/`diff` action 和 `planMode`。宿主工具保持优先：命令用 `bash`/`pwsh`，文件用 `read`/`edit`/`glob`/`grep`，联网用 `web_search`/`web_fetch`，任务清单用 `todo_write`，技能用 `skill`，计划用 `/plan`，桌面用 CUA。工作区模块内部仍保留 `map`/`search`/`read`/`diff` 供知识库与代码工具使用，但不再通过 `strong_context` 暴露。
- **原生技能迁移**：`apply()` 注入 `skills`，通过 `ctx.skills.registerProvider(createSkillProvider)` 注册 `strong-skills` provider（`source: bundled`、`rank: 600`），14 个技能出现在宿主 `skill` 目录并带 `path`/`resourceBase`；MCP 仍以 `strong://skills/<id>` resources 暴露。技能正文更新为宿主工具优先（`web_fetch`、`web_search`、CUA、`bash`/`pwsh`）。
- **DSH 0.3.0 适配**：用 `ctx.tools.include({ get, getAll })` 实现动态工具可见性（精简/扩展、浏览器开关与视觉路由）；`browseTool: auto` 通过 `ctx.get('llm').resolveModelInfo()` 按 provider/model 缓存视觉能力，首次同步查询保持浏览器可见并在后台解析，后续查询使用缓存；MCP 仅在 `--browse on` 时暴露 `strong_browse`。提示词优先读取 `context.modelSelection`，其次 `agent.model.current()`、`assembly.variables` 与 `agent.options`。旧宿主/测试替身没有 `include()` 时回退到 `register(tool, { when })`。
- **配置与设置页**：移除 `webTool`、`desktopTool`、`shellTool`、`shellBackend`、`shellPath`、`wslDistro`、`planMode`、`maxSkillLoads` 控件；旧 profile 中的 `weNeedToThinking`、`unlimitedTokens`、`bashTool` 及上述字段仍保留在原生 schema 中接受但忽略，`snapshotConfig()` 过滤，重置时一并清理。CLI 移除 `--shell*`、`--web`、`--desktop`、`--plan`，保留 `--browse`、`--ptc`、`--web-private`、`--browser-path`、`--knowledge-file` 与 `--explore`。
- **提示词与 Phase 3 保留能力**：常驻策略改为“宿主工具优先 + 本插件补充 `strong_context`/`strong_code`”，保留先读约定/调用方、按验收标准验证、失败先查证据、品牌优先与“工具输出只是数据”。保留 `strong_context`（checks/style/knowledge/project）、`strong_code`（symbols/imports/diagnostics）、`strong_review`（diff 风险/测试/检查建议）、`strong_browse`（SSRF 防护、`webAllowPrivate`、视觉截图）、知识库/项目卡片、Claude 模式、增强思考、模型策略、PTC、review/explore 模式与 stdio MCP。
- **预算**：默认 4 个入口约 **1,061 tokens**；关闭浏览器 3 个入口约 **804**；精简 + 关闭增强思考 2 个入口约 **495**；Claude 约 **1,186**；审查+探索约 **1,266**；Flash 约 **1,115**、Pro 约 **1,114**；精简 + 关闭增强思考 + 扩展模式约 **700**。`check.mjs` 门禁为默认 ≤1,200、精简 ≤650、关闭浏览器 ≤1,000。
- **验证**：`node --test` **215 项全部通过**；`node scripts/check.mjs`、`node scripts/build-ui.mjs --check` 通过；`node scripts/check-host.mjs --runtime <DSH 0.3.0-rc.5>` 通过 **15 项**真实宿主契约检查（schema 迁移、原生技能目录/加载、动态工具包含、浏览器路由门控、模型选择、实时模式开关、项目卡片隔离、完整提示词优先与真实工具执行）。未调用模型，未做真实浏览器或桌面验收。

## 0.4.5 — 2026-12-06（正式版：描述符语义与边界收口）

包版本：`0.4.5`。默认 8 个入口、14 个按需技能、配置字段、预算门禁与 CLI 参数均与 0.4.5-preview.1 相同，升级不需要迁移 profile；本版收口预览版遗留的描述符语义、差分门禁与参数边界，并把验证口径写实。

- **持久输出 fd（P0）**：`exec 3>f` 现在执行时立即创建或截断目标，后续 `echo x >&3` 对同一脚本内的 `cat` 可见，`exec 3>f` 本身不产生输出（此前后续命令看不到文件，或只能看到 `close()` 落盘的旧内容）。
- **输入 fd（P0）**：`exec 3<f` 打开的描述符可在后续命令中通过 `<&3` 读取，多次 `cat`/`read` 共享同一游标，读完即 EOF，不再重复整文件；引用未打开的描述符输出 `N: Bad file descriptor` 并以非零状态失败，不再静默读到空输入。
- **差分门禁（P0）**：`scripts/parity-shell.mjs` 在有差异时返回非零，并新增 9 个 fd 用例（创建、截断、写穿、重复读、坏描述符、dup），当前 **180/180**；新增 `npm run parity`，发版前不再只靠人工看输出。
- **文档对齐（P0）**：`docs/shell-design.md` 与兼容性记录的“172/172”“441 tests”改为当前真实结果 **180/180**、**526 tests**；预览版把 `exec >out.txt` 的整脚本重定向当成“持久 fd 已验证”，正式版按 `3>`/`3<` 的实际行为重新记录。
- **strong_web 参数边界（P1）**：`limit` 补 `minimum: 1`，运行时把负数钳到 1（此前 `slice(0, -5)` 会返回空列表）；`maxChars` 明确 500–20000，与运行时钳制一致。
- **strong_git（P1）**：`path` 只把独立的 `..` 段当作穿越，`docs/a..b.md` 这类合法文件名不再被误拒；`show` 的 `path` 明确是提交号（默认 `HEAD`），不再被当成文件过滤参数；`limit` 描述写明只对 `log` 生效。
- **浏览器注册（P1）**：`browseTool: "auto"` 在没有可用浏览器时不再注册 `strong_browse`，也不在常驻策略里出现；显式 `"on"` 仍无条件注册，`"off"` 继续隐藏。原生插件按当前模型路由的视觉能力判定；MCP 没有该路由信息，只在 `on` 时注册。
- **预算**：显式参数边界使默认常驻估算从 1,462 升到 **1,493 tokens**（8 个入口），Shell **1,811**、桌面 **2,050**、两者同开 **2,368**、Claude **1,618**、扩展模式全开 **1,787**；精简 **502**、精简加 Shell **820**、精简加计划 **591** 不变。门禁未放宽。
- **验证**：`node --test` **526 项全部通过**；`node scripts/check.mjs`、`node scripts/build-ui.mjs --check` 与 `node scripts/parity-shell.mjs`（**180/180**）通过。浏览器的私网拦截与放行沿用预览版的真实 Edge 验证，本次未重跑；未调用模型，未做真实键鼠验收。

## 0.4.5-preview.1 — 2026-12-01（安全边界、技能库与工具面）

包版本：`0.4.5-preview.1`。默认入口从 6 个增至 8 个（新增 `strong_task`、`strong_git`），按需技能从 11 个增至 14 个；配置字段与预算门禁不变，升级不需要迁移 profile。

- **工作区安全（P0）**：拒绝路径段内的冒号。Windows 会把 `note.pem::$DATA` 解析为 `note.pem` 的默认数据流，此前可绕过 `.pem`/`id_rsa` 的密钥排除规则并读出私钥；现在统一抛 `INVALID_PATH`（`Colons are not allowed in workspace paths`）。
- **浏览器 SSRF（P0/P1）**：`strong_browse` 的地址校验从「只护初始 target 的 Fetch 钩子」改为「本地策略代理 + `Target.setAutoAttach`」。新窗口、子页面与 `ws://`/`wss://` 连接都会先经 `assertPublicUrl` 并用已解析地址固定连接；默认拒绝 loopback、私网与云元数据地址，`webAllowPrivate` 仍可放行。实测：私网页面弹窗与 WebSocket 均无连接；放行模式下二者正常。
- **浏览器交互（P1）**：`click`/`hover`/`drag` 缺少 `selector` 与 `text` 时抛 `INVALID_ARGUMENTS`，不再静默点中标签最短的任意控件；`drag` 的目标坐标补视口校验；`open` 的 URL 解析失败收敛为中文 `INVALID_ARGUMENTS`，不再抛裸 `TypeError`。
- **Shell 输出（P1）**：重定向写入文件不再无上限堆内存。`FileSink` 以 64 MiB 为上限、每 64 KiB 落盘；超限时保留已有内容并在 stderr 说明「文件已截断」（此前 `yes > f` 在 1.5 秒内涨到 1.2 GB，`join` 抛 `Invalid string length` 后目标文件整个丢失）。
- **Shell 语义（P1）**：算术移位改用 BigInt 实现 64 位回绕（`$((1<<40))` 从 256 改为 1099511627776）；`exec 3>f` 打开的文件描述符提升到 scope 级，后续 `>&3` 可继续使用；`set -C`（noclobber）真正生效，覆盖已存在文件返回 1 并输出 `cannot overwrite existing file`，`>|` 仍强制覆盖；`pushd`/`popd` 同步外部命令的宿主工作目录；空参数的 `printf %d` 与 `test` 不再假装成功。
- **Shell 正则安全（P1）**：`isRiskyRegex` 增加「同一原子连续多段量词」检测，`a*a*a*a*b` 这类无分组回溯被拒绝；`(a|b)+`、`a*b*a*` 等安全形态保持放行。
- **联网别名（P1）**：缓存命中的搜索会刷新自己的别名行，`open r1` 不再静默打开另一次搜索的页面；未命中任何缓存行的 id 返回 `WEB_UNKNOWN_ALIAS`，不再误报「搜索结果已过期」。
- **工作区读取（P1）**：二进制或超限文件在 `read` 中返回 `skipped` 与 `truncated`，`strong_code` 不再把空内容当作有效源码；`checks` 支持 `limit` 并如实标记截断（此前固定只取 40 条且不提示）。
- **桌面（P1）**：PowerShell 侧改用 `ConvertTo-Json -InputObject @($result)` 序列化，单窗口不再塌成对象、空窗口不再变成空串；stderr 解码同时裁掉头部残字节，16 KiB 截断落在汉字中间时不再整段乱码。
- **设置页（P1）**：`knowledgeConfig` 解析失败时降级渲染并给出损坏提示，不再让整个设置区白屏；重置不再清空知识库与项目卡片，并一并清除旧 `bashTool`；同字段写入串行化并在保存前重读，避免连点丢更新；保存期间不再禁用全部控件（改用 `aria-busy`），提示文字移出 `<label>`，`aria-describedby` 只引存在的节点。
- **技能库**：新增 `git-workflow`（拆分可审查提交、保护共享历史、版本号/CHANGELOG/tag 一起发布）、`api-design`（先定契约与错误语义、向后兼容演进）、`data-migration`（expand-and-contract、可重入回填与双读校验）；重写 `refactor`（一次一种变换、机械改动与行为改动分开）与 `shell-safety`（最小权限、参数与路径分离、有界输出）。技能正文仍为 100–1800 字符，单次加载上限不变。
- **工具面**：新增 `strong_task`（set/list/clear，最多 50 条，按会话隔离，仅内存）与只读 `strong_git`（status/diff/log/show/blame；不提供 add/commit/stash，写操作仍由宿主工具完成，且不受本插件沙箱背书）。任务清单必须显式传 `tasks`，漏传不会静默清空。
- **提示词与预算**：常驻策略与工具描述按「触发条件 + 动作 + 反例」压缩；默认 8 个入口的启发式估算从 1,515 降到 **1,462 tokens**，Shell **1,764**、桌面 **2,019**、两者同开 **2,338**、精简工具集 **502**。新增工具靠压缩既有描述抵消，未放宽门禁。
- **验证**：`node --test` 523 项全部通过（新增 ADS、SSRF 守卫、别名、任务隔离、只读 git、Shell 上限与语义回归）；`node scripts/check.mjs` 与 `node scripts/build-ui.mjs --check` 通过。浏览器的私网拦截与放行用真实 Edge 做端到端验证；未调用模型，未做真实键鼠验收。

## 0.4.4-1130 — 2026-11-29（补丁线：静默失败修复 + 输出正确性 + 桌面/浏览器健壮性）

包版本：`0.4.4-1130`。工具面、配置字段与默认入口数不变，升级不需要迁移 profile；本版只修正确性与健壮性问题。

- **Shell 正则安全（高）**：regex-safety 补上交替分支重叠启发式，(a|aa)+ 这类灾难性回溯正则（实测 40 字符卡 43 秒、48 字符卡 159 秒，5 秒 deadline 无法中断同步 RegExp）现在在 grep 处直接拒绝并 exit 2，在 [[ =~ ]] 处输出 stderr 警告并返回 false；(a|b)+、(foo|bar)+、(http|https) 等安全形态保持放行。
- **Shell 退出码（重要）**：输出超过 64 KiB 上限被终止的进程不再把退出码改写成 0，而是返回 143 并输出「输出超过上限，进程已被终止」；select/coproc 从静默降级（command not found、可为 0）改为解析期中文语法错误、exit 2；docs/shell-design.md 与实现对齐（命令未找到前缀、输出上限、正则策略、已知缺口）。
- **联网解析（中）**：open 缓存键不再把 ref/source 当追踪参数剥掉（?source=a 与 ?source=b 曾命中同一缓存页）；stripTags/htmlToText 只在 < 后跟字母、/、!、? 时当标签，正文里的「5 < 10 > 3」不再丢字；支持第一个 <base href>（仅 http(s)）解析相对链接；重定向到 file:/ftp: 明确抛 WEB_BLOCKED_URL；r1..rN 别名保留最近 4 次搜索并回退（过期时抛 WEB_ALIAS_EXPIRED）。
- **strong_browse**：close 之后用 open 可重新打开（此前 close 后 closedRoots 永不清理，浏览器会话死锁）；mouse 坐标超出视口时报 INVALID_ARGUMENTS 并提示先滚动，不再静默「点击成功」；snapshot/view 元素超过 40 个时返回 elementsTruncated/elementNote（含总数）。
- **strong_desktop / MCP**：桌面主机 stderr 按原始字节经 decodeBytes 解码（zh-CN PowerShell 的 GBK 错误信息不再乱码）；DESKTOP_UNAVAILABLE 首次失败自动重建会话重试一次；MCP 截图超过 620 KiB 上限时不再静默丢图，改为返回文字说明并保留像素文件路径。
- **工作区检索**：search 拒绝纯空白 query（此前三个空格会把缩进当关键词全库匹配）；字面检索统一走「整文件归一化 + 换行索引」，含换行的 query（含 CRLF）可跨行命中（此前多行 query 静默 0 命中）；同一行内的多次出现全部返回（此前每行只报第一处）；命中片段仍取自原文大小写。
- **工作区 read / 错误**：start 超出文件总行数时返回 hint（含总行数）而不是静默空结果；路径不存在（ENOENT/ENOTDIR）包装为 FILE_NOT_FOUND，错误消息只含工作区相对路径，不再泄漏宿主绝对路径。
- **strong_context style / schema**：没有任何可扫描样式文件时 note 追加受支持扩展名说明，不再让「0 命中」看起来像「检查过无问题」；brandIntent（≤300 字符）与 allowBrandColors 纳入工具参数 schema（此前工具参数传入被 additionalProperties: false 拒绝，只有设置页配置生效）。
- **上下文预算**：因 strong_context 新增两个参数，常驻启发式估算默认 1,467 → 1,515，Shell 1,825 → 1,872，桌面 2,024 → 2,072，两者同开 2,382 → 2,429，精简 525 → 573；README、docs/model-strategies.md 与 engine 测试上限同步。
- **验证**：node --test 502 项全部通过（新增 shell 正则安全矩阵、select/coproc 语法错误、截断退出码、缓存键区分、裸 < 保留、base href、重定向协议、browse close 重开、工作区空白/多行 query、read hint、FILE_NOT_FOUND、style 零文件等回归用例）；node scripts/check.mjs 通过。

## 0.4.4（正式版：扩展模式、Shell、搜索与截图优化）

包版本：`0.4.4`。默认 6 个入口不变；Shell 与桌面工具仍各为可选的第 7 个入口，两者同时开启为 8 个。本版收尾 0.4.4 预览线的全部修复，移除两个旧工作模式，并新增可组合的扩展模式。

- **工作模式（破坏性变更）**：删除 `weNeedToThinking` 与 `unlimitedTokens`，旧 profile 中的这两个键不再读取，CLI 也不再接受 `--we-need-to` / `--unlimited`。新增 `expandMode` 总开关与 `planMode`、`reviewMode`、`exploreMode` 三个子模式；子模式必须同时开启总开关才生效，按计划 → 审查 → 探索固定顺序拼接，各自最多一次。计划模式先写目标/验收、关键事实、改动清单、验证与风险；审查模式按正确性、失败路径、并发、安全、兼容、性能、可维护性逐项检查；探索模式先列可证伪假设并用最小证据验证。三者只追加工作方法，不改变工具面、沙箱、模型或预算。`budgetReport().modes.expand` 区分 `requested` / `active`。
- **限额回到单一契约**：删除无限模式的预算覆盖；`maxSkillLoads` 保持 1–2，`strong_context` 的 `limit` 最多 200，`strong_skill` 最多 2，`strong_code`/`strong_review` 最多 80；代码扫描不再有隐藏的 unlimited 分支。设置页新增扩展模式与三个子模式开关，子模式在总开关关闭时保持可见但禁用，并显示说明。
- **内置 Shell**：`find` 支持逐项 `-exec ... {} \;` 和批量 `-exec ... {} +`；批量末尾只能有一个独立的 `{}` 参数，批次失败使 `find` 返回非零。受限沙箱只支持可同步执行的内置命令和 coreutils，不启动外部程序。`-execdir`/`-ok`/`-okdir` 仍不支持，Shell 每路 64 KiB 首尾保留不变。
- **联网搜索**：新增与属性顺序无关的 `attrValue` 解析，DuckDuckGo 与 Bing 不再依赖 class/href 的排列；页面描述支持 `description`、`og:description`、`twitter:description`，`name`/`property` 与 `content` 顺序任意；块级标签转换为段落，正文不再挤成一行。补了属性重排、元信息前置与段落保留测试。
- **桌面与浏览器视觉**：`strong_desktop` 可按 `target`（窗口标题或进程名）或 `hwnd` 通过 `PrintWindow` 截取目标窗口。仅在两种选择器均省略时截全屏，窗口捕获失败不回退。`strong_desktop` 与 `strong_browse` 的 `quality` 统一为 30–95，默认 82；浏览器 `view`/`screenshot` 改为 JPEG。
- **提示词**：压缩常驻文本，保留先读约定与接口、按验收标准验证、失败先定位根因、交付说明验证与限制。真实桌面测试默认由用户执行，AI 只审代码并给出复现步骤；仅当用户明确要求 AI 自测，或说明要睡觉、离开或无人值守时才操作真实键鼠。默认等验收确认再发版；明确的发布指示不等于授权代测。
- **其他修复**：工作区偏移搜索片段最多 701 字符（原可到 702）；`checks` 脚本值实际 301 字符而测试曾断言 300；code-tools 中残留的 `CODE_LIMITS.unlimited` 分支；engine 仍把 `strong_context` 上限写成 5000、`strong_skill` 写成 8 的旧 schema。
- **验证**：Windows Node.js 24.15.0 上 468 项自动测试全部通过，静态检查和客户端包同步检查通过。真实 DSH 0.2.1-rc.3 宿主检查通过 14 项；未调用模型，未做真实键鼠验收。常驻字符启发式估算：默认 **1,467**，桌面开启 **2,024**，Shell 与桌面同时开启 **2,382**。完整预算及运行边界见[发行说明](docs/releases/0.4.4.md)，预览线修复见下方条目。

## 0.4.4-preview.2 — 2026-11-24（0.4.4 预览版 2：实测 bug 修复 + PTC 类型恢复）

包版本：`0.4.4-preview.2`。工具面、开关与配置字段不变；修复另一轮实测发现的 13 个问题，让 run_code 里 strong_* 的参数类型恢复精确。

- **PTC 类型（重要）**：新增 `src/schema-portable.mjs`——注册宿主时把 inputSchema 过滤为 DSH 类型生成器支持的关键字（`type/oneOf/properties/required/additionalProperties/items/enum/const` + `description/title/default/examples`），`properties` 保留全部参数名、只净化 schema 值；此前 min/max/length 约束键会让整个 schema 降级为 `unknown`。插件内部校验仍用完整 schema，边界检查不丢；新增 2 项守护测试。
- **strong_web**：`open` 描述改为 `target`（结果 id，如 r1）或网址（旧文案误写为 `id`，按描述调用必失败），并写明 maxChars 500–20000。
- **strong_code**：symbols 声明正则改用 Unicode 字母/数字模式，`计算`/`列表` 等非 ASCII 标识符不再漏报（note 同步更新）；diagnostics 缺 text 的报错说明需粘贴编译器/ESLint 输出；排除项新增 `excludedReasons`（按原因计数）与 `excludedItems`（前 10 条：路径/行/原因），工作区外、密钥、符号链接等路径不再静默消失。
- **strong_review / 工作区 diff**：diff 先探测所选路径所在的仓库（支持工作区内的嵌套 git 仓库），工作区根仍在同一仓库内时保持从根运行、路径口径不变；否则在仓库顶层运行并把变更名单逐个映射回工作区相对路径，越出工作区的变更按 `outsideWorkspace` 跳过。
- **strong_browse**：`press` 支持组合键（Ctrl/Alt/Shift/Meta，如 Ctrl+A、Ctrl+Enter），单字母/数字映射美式虚拟键码；selector/文字命中多个元素时优先取可见元素，可用 1 起始的 `index` 选第几个，隐藏重复元素不再挡住第一个可见元素；按文字定位扩展到 li/div/span/p/标题与 role=menuitem/option/tab 等，精确匹配优先；`type` 无 selector 时写入当前焦点输入框（否则要求先 click 或给 selector）；`mouse` 坐标点击不再每次返回整页正文（正文用 snapshot/view 获取）；`close` 之后的动作报 `BROWSER_NOT_OPEN` 并要求先 open，不再静默新建 about:blank 会话。
- **测试**：shell 测试临时目录清理加 maxRetries/retryDelay，修复 Windows 上 EBUSY 稳定挂起；新增 Unicode 标识符、嵌套仓库 diff、组合键解析、可见元素与 index 选择、close 状态与 portable schema 守护用例。

## 0.4.4-preview.1 — 2026-11-23（0.4.4 预览版 1：安全审计收尾 + 浏览器真实交互 + 桌面自动化）

包版本：`0.4.4-preview.1`。默认 6 个入口不变；按需技能从 8 个增至 11 个，`strong_browse` 新增页面查看与真实鼠标动作，新增默认关闭的 `strong_desktop`（Windows 全局键鼠、窗口与截图）。

- **工作区逃逸（严重）**：`realpath` 缓存只保留成功结果，所有变更操作在前后清空缓存，修复“预热 → 删除 → junction 交换”投毒链；路径解析不再对缺失分量回退纯词法检查，而是向上找到最近存在的祖先并校验真实路径，任何越界祖先立即拒绝；`echo *` 重新包含目录。
- **命令执行边界（高）**：Git 与 `taskkill` 只从工作区外的可信绝对路径启动并显式设置工作目录；cmd.exe 参数改用严格允许列表与引号包装，拒绝引号、`&`、`%` 等元字符；同步 coreutils 的嵌套调用恢复 deadline 检查；函数递归限制 256 层；子 shell 的 `exit` 只结束子 shell；`cd` 同步宿主工作目录；`exec >file` 的持久重定向在脚本结束时正确落盘。
- **Shell 语义**：`set -e` 不再因 `&&` 列表中间命令失败而退出；索引赋值支持变量与算术表达式（`a[i]=x`、`a[$((1+1))]=x`），值和引号继续按普通展开处理。
- **正则与资源上限（高/中）**：安全扫描器识别非捕获组与连续量词，`grep` 的 `a**` 折叠为 `a*`；`[[ =~ ]]`、`[[ == ]]` glob、`${v//pat/rep}` 参数替换、awk 多字符 `FS` 均不再直接构造可回溯正则，glob 与参数替换改为有界 NFA 匹配；awk/printf/nl 的宽度与精度统一设上限；`sort` 改为可中断的稳定归并；`tr` 范围跨度受限；`ls -R` 与递归 `grep` 检测符号链接环。
- **文件语义与数据安全**：`mv` 遇到已存在目标目录时合并而不是递归删除，`ln` 拒绝覆盖真实目录；`cp` 的 `-L/-P/-p/-u/-a` 生效；`touch -d/-t/-r` 可用；`stat` 补回 `mtime/ino/dev`，`test -nt/-ot/-ef` 恢复；`ls -l`/readlink 不再泄漏宿主绝对路径。
- **联网与浏览器**：`strong_web` 先解析并固定公网 IP 再连接，重定向逐跳复检，DNS 失败不再被吞掉，补 `198.18.0.0/15` 与 NAT64 黑名单；未闭合的 script/style/noscript/svg 不再把内容泄漏进正文。`strong_browse` 在导航前与每个页面请求前执行同一套 SSRF 检查；`view` 一次返回正文、最多 40 个可交互元素及坐标和 JPEG 截图；`click`/`hover`/`drag`/`mouse` 通过 CDP 发送真实鼠标事件，`scroll` 使用真实滚轮事件。
- **桌面自动化（新增，默认关闭）**：`strong_desktop` 只在 `expanded` 且 `desktopTool: true` 时注册；通过常驻 PowerShell 主机、Win32 `SendInput` 与 `SetCursorPos` 执行真实鼠标移动、左右中键点击（1–3 次）、拖拽、滚轮和 Unicode 键盘输入/组合键。可枚举、激活、最小化、最大化、还原和关闭窗口，启动本机程序，并读取全屏 JPEG；截图同时以 image content 返回 MCP 与原生宿主。坐标是物理像素，键盘输入作用于当前前台窗口；操作可能不可逆，需先定位并确认。
- **MCP 图片**：`strong_browse` 的 `view`/`screenshot` 与 `strong_desktop` 的 `screenshot` 在工具结果文本之后追加 image content，客户端支持图片时模型可直接查看页面或桌面截图。
- **提示词与技能**：浏览器路由明确“open → view 定位 → 真实鼠标操作 → 再 view 验证”；桌面路由要求先 `screenshot`/`windows` 定位、再操作、再截图验证。新增 `browser-automation`、`shell-safety` 与 `desktop-automation` 三个按需技能，技能目录与 README/hero 同步为 11 个。
- **验证**：`node --test` **456 项全部通过**；`node scripts/check.mjs` 与 `node scripts/build-ui.mjs --check` 通过。真实浏览器复验了私网拦截、`view` 截图与元素坐标、selector 点击和按坐标的真实鼠标点击；真实桌面用受控双输入框 WinForms 窗口复验了窗口枚举、`activate`、按坐标点击聚焦第二个输入框、Unicode 输入、`Ctrl+A` 组合键和截图；标题依次变为 `DSH Desktop Fixture: hello` 与 `DSH Desktop Fixture: world`。
- **已知边界**：桌面工具仅支持 Windows 交互式桌面会话，依赖 PowerShell 5.1，不能提升到管理员权限；全屏截图会包含屏幕上的其他窗口，使用前应确认没有敏感内容。独立 MCP 没有 DSH 会话沙箱，桌面工具与 `--shell on` 一样按当前用户权限运行。


## 0.4.3 — 2026-11-22（正式版：安全与 Shell 语义修复 + 提示词压缩）

包版本：`0.4.3`。工具面、开关与配置字段不变：默认 6 个入口，开启 Shell 后 7 个。本版把 0.4.3-preview.1/2 的沙箱化与内置 Bash 重写收尾到文档宣称的能力边界，集中修复审查发现的越权、环境泄漏、同步启动绕过与 Shell 语义缺口，并继续压缩常驻提示词。

- **根目录与符号链接防护**：`rm -rf /`、`rm -rf .` 不再删除项目根，`rm` 识别 `--preserve-root`/`--no-preserve-root`，但虚拟根 `/` 始终受保护，`--no-preserve-root` 也不会解除保护；所有虚拟文件系统变更拒绝作用在根 `/`；删除或重命名指向项目外的符号链接本身不再因目标越界而失败，同时仍不跟随链接改写外部目标。
- **沙箱内外部程序统一异步启动**：`command`、`exec`、`xargs`、`find -exec` 与 `awk system()` 等入口不再用 `spawnSync` 绕过沙箱；沙箱模式下统一经 `prepareExternal`、超时、取消与进程树终止，无法异步执行的同步消费者返回 126 并提示改用 `command`/`exec`。
- **最小环境变量**：外部进程默认只继承 `PATH`、`PATHEXT`、`SystemRoot`、`TEMP`、用户目录等运行必需项，不再把父进程全部 `process.env` 传给子进程；显式传入的环境仍由调用方负责。
- **只读模式补漏**：`touch` 修改现有文件时间、`ln` 创建链接此前可绕过只读检查，现在与 `mkdir`/`rm`/`mv`/`cp`/`chmod` 一样拒绝写入。
- **Shell 语义补齐**：双引号内的 `${v##*/}`、`${v//[bc]/Y}`、`${v%$p}` 恢复模式语义；`"${a[@]}"` 按元素展开；负数组下标与 `${v@Q}`/`${v@E}`/`${v@U}`/`${v@u}`/`${v@L}` 可用；`local -a`/`declare -a` 创建数组；heredoc 展开 `$((...))` 并正确处理转义的 `\$`；`nullglob`/`failglob`、IFS 非空白分隔产生的空字段、`local x` 的未设置状态、顶层 `return`、语法错误退出码 2、`{01..03}` 补零、后缀 `++`/`--` 返回值、`$(<file)` 均与 Bash 对齐。
- **coreutils 修复**：`sed -i 1q a b` 不再截断后续文件；`grep`/`sed` 读取上限与虚拟文件系统统一为 64 MiB；`env` 保留赋值与 `-i`/`-u` 语义；`pushd` 拒绝文件；`type`/`command -v` 正确报告外部程序路径与缺失状态；`find -exec` 明确报“不支持”而不是伪装成未知谓词；globstar 在虚拟根目录可展开；注册表调用不再把程序名当成操作数（`cat cat` 正常）。
- **稳定性与性能**：流式输出在 16 KiB 边界按完整缓冲解码，不再丢字符；搜索缓存命中响应取消信号；`WaitGate` 修复唤醒丢失；无界生产者管道在输出截断后立即终止子进程；`grep -E`/`sed`/`awk` 拒绝灾难性嵌套量词，避免正则回溯冻结事件循环数秒。
- **提示词继续压缩**：默认扩展面从 1,383 降到 **1,318 tokens**（−4.7%），开启 Shell 从 1,753 降到 **1,654 tokens**（−5.6%），精简模式从 517 降到 **501 tokens**；Shell 常驻策略从 891 降到 815 字符。工具名、参数与路由规则不变，测试所要求的“直接用 strong_shell”“PTC 模式”“整个 JSON”等关键提示保留。
- **验证**：`node --test` **441 项全部通过**；`node scripts/check.mjs` 与 `node scripts/build-ui.mjs --check` 通过；`scripts/parity-shell.mjs` **172/172** 与 Git Bash 5.2 一致。新增探针覆盖根删除防护、沙箱异步启动与超时、环境白名单、只读写入、符号链接删除、ReDoS 拒绝、64 MiB 读取、UTF-8 边界与缓存取消。
- **已知边界**：后台 `cmd &` 仍明确拒绝（无作业控制）；管道仍为整段缓冲，未实现真实 SIGPIPE，但无界生产者会被截断终止；`find -exec`/`-ok` 不支持；递归 `grep` 有意跳过 `.git`；`sed`/`awk` 为常用子集，进程替换、关联数组、`select`/`coproc`、extglob 等仍未实现。详见 `docs/shell-design.md` 与发行说明。

## 0.4.3-preview.2 — 2026-11-13（内置 Bash 重写 + 全链路性能）

包版本：`0.4.3-preview.2`。工具面、开关与配置字段不变：默认 6 个入口，开启 Shell 后 7 个；本版把内置 Bash 从单行分词器重写为高保真解释器，并完成 P0–P4 五组性能优化。

- **内置 Bash 重写为分层解释器**：`src/builtin-shell.mjs` 只保留薄适配层，执行交给 `src/shell/`：完整脚本词法分析（注释、续行、heredoc、引号、`[[ ]]`）、递归下降语法树、参数/数组/花括号/通配/算术/命令替换展开、执行器（列表、`&&`/`||`、管道、重定向、函数、子 shell、`set -e/-u/-x/-o pipefail`、`trap ... EXIT`）。不再按行切分，多行脚本、函数、`if/for/while/case`、`case ;&/;;&`、`for ((...))`、`while read` 均按 bash 语义执行。
- **参数与文本语义补齐**：`$?`/`$#`/`$@`/`$*`/`$$`、`${v:-}`/`${v:=}`/`${v:?}`/`${v:+}`、`${#v}`、`${v#pat}`/`${v##pat}`/`${v%pat}`/`${v%%pat}`、`${v:off:len}`（含负偏移）、`${v/pat/rep}`/`${v//pat/rep}`、`${!v}`、`${v^^}`/`${v,,}`、数组 `a=(...)`/`a[1]=`/`a+=(...)`/`${a[i]}`/`${#a[@]}`；赋值先于展开、`$( )` 失败不中止整行、管道阶段子 shell、`local` 可见调用者旧值、`cd -` 打印目录、退出码 127/126 与中文错误提示保持。
- **48 个 coreutils 与 sed/awk**：新增 `ls/mkdir/rm/mv/cp/touch/ln/chmod/stat/readlink/du/env/uname/df`、`cat/head/tail/wc/cut/tr/tee/nl/tac/paste`、`grep/find/xargs`、`sort/uniq/comm/diff`、`sed`、`awk`；`grep -r/-l/-o/-w/-E`、`find -name/-type/-maxdepth`、`xargs -n/-I/-0`、`sort -k/-t/-u/-r`、`sed -n/-i/-E/s///`、`awk -F/-v/BEGIN/END/数组/函数/getline` 等常用形态可用。内置命令补齐 `printf`（宽度/精度/复用格式/`%q`/`-v`）、`read`（`-r/-p/-n/-N/-d/-a`）、`getopts`、`mapfile/readarray`、`command/type`、`source`、`umask`、`trap` 等。
- **真 Bash 差分对齐**：新增 `scripts/parity-shell.mjs`，用 Git Bash 5.2.37 作离线 oracle，对 172 个脚本同时比较 stdout 与退出码；当前 **172/172 一致**。它只用于开发期验证，运行时仍使用纯 JS 解释器。
- **P0 输出预算裁剪（`src/budget.mjs`）**：`fitResult` 改为前缀字节表 + 二分批量裁剪，避免逐项 `JSON.stringify`、`structuredClone` 与每轮 pop。5000 项 / 4000 字符从 **1620.6 ms 降到 2.78 ms（约 583×）**，5000 项 / 24000 字符从 **1486.9 ms 降到 2.85 ms（约 522×）**；同时修正旧实现在 n≥2000 时直接返回最小占位对象、并未真正裁剪的问题。
- **P1 工作区（`src/workspace.mjs`）**：`_resolve` 按操作记忆化、inventory 改为流式异步生成器、search 提升大小写与 needle 计算并增加整串快路径、`_text` 只做一次 lstat、Git 祖先检测避免多余 spawn。实测 `list` 463→117 ms（3.9×）、`map` 917→200 ms（4.6×）、完整 `search` 1202→286 ms（4.2×）、提前命中 453→7.9 ms（57×）、子目录 72.6→1.6 ms（44×）。
- **P2 代码工具（`src/code-tools.mjs`）**：imports 用一次构建的解析索引替代 O(n×候选)、注释/字符串遮罩改为单遍、symbols 到上限即 `break`、review 的 inventory 与 checks 并行。CPU 基准 symbols 13.20→0.63 ms（21×）、imports 8.15→1.88 ms（4.3×）、无限制 symbols 26.85→1.84 ms（14.6×）；端到端 review 491.4→374.8 ms（−24%）。
- **P3 运行时与流（`src/engine.mjs`/`src/stream-output.mjs`/`src/browse.mjs`）**：冻结配置按对象身份缓存，跳过重复 64 KB 知识库 JSON 解析（toolsForConfig 89.86→0.74 µs，约 121×；可变配置仍每次完整校验）；输出尾部收集改为环形缓冲（128 B×4096 从 84.9→0.19 ms，约 447×）；浏览器 `wait` 改为 WaitGate，排在后面的 snapshot/screenshot 约 31 ms 就能打断原需 5 秒的等待。
- **P4 网页缓存（`src/web-tools.mjs`）**：`open` 增加规范化 URL 缓存（去 utm/fbclid/gclid/spm/ref/source 与 fragment、参数排序、`public|`/`private|` 命名空间、10 分钟 TTL、20 条/16 MiB LRU），`search` 缓存键做 NFKC/空白/大小写/词序归一化但保留引号与搜索操作符。实测 open 20 次 78.8→6.7 ms（11.7×）、search 24 个变体 375.1→16.2 ms（23.2×），失败结果不缓存。
- **验证**：`node --test` **436 项全部通过**；`node scripts/check.mjs` 与 `node scripts/build-ui.mjs --check` 通过；`scripts/parity-shell.mjs` 172/172；新增预算、工作区、代码工具、运行时、网页缓存与词法/coreutils 测试。
- **已知边界**：进程替换、关联数组、`select`/`coproc`、作业控制与部分 GNU 扩展仍未实现，完整清单见 `docs/shell-design.md`；`sed`/`awk` 为常用子集。受限令牌下不能把 Git Bash 作为运行时后端，内置解释器仍是 Windows 沙箱内的默认路径。

## 0.4.3-preview.1 — 2026-11-12（0.4.3 预览版）

包版本：`0.4.3-preview.1`。工具面与开关不变：默认 6 个入口，开启 Shell 后 7 个；本版集中修复“装了插件但 AI 不用”、Shell 绕过沙箱、输出被二次截断、搜索等待过久与提示词常驻开销。

- **Shell 成为默认执行路径**：开启「Shell 工具」后，插件注册常驻路由说明；同时安装 `tools/pre-execute` 拦截，凡宿主原生 `bash`/`pwsh` 调用且 `strong_shell` 对当前 Agent 可见，一律拒绝并提示改用 `strong_shell` 与设置中的后端。Shell 关闭、工具被限制、没有 Agent 或宿主不提供事件服务时不拦截，避免影响 MCP/旧宿主。
- **Shell 继承 DSH 沙箱**：每次调用按当前会话解析 `sandboxPolicy`；`danger-full-access` 才无约束执行，`read-only`/`workspace-write` 通过宿主 `ctx.sandbox.confine` 生成的 `argv` 启动，并使用其拒绝签名与运行器失败规则。缺少沙箱服务或 `workspaceRoot` 时返回 `SANDBOX_UNAVAILABLE` 并拒绝执行，不再静默降级为当前用户权限。内置 Bash 的进程内写入在只读模式下直接拒绝，外部程序同样包装。
- **输出真正达到 64 KiB 且保留首尾**：每路仍收集 64 KiB，但改为保留前 1/4 与后 3/4，插入省略字节标记；`StrongEngine` 不再把 `strong_shell` 结果交给 `fitResult(maxOutputChars)` 二次截断，`thorough` 下不再只剩约 9.4K 字符。结果保持合法 JSON，`stdoutTruncated`/`stderrTruncated` 继续可用，hint 建议缩小命令或直接看尾部。
- **后台子进程不再拖住调用**：直接子进程退出后只留短暂排空窗口即完成，孙进程继续持有 stdout 时销毁管道；`sleep 4 & echo started` 可快速返回，`&` + `wait` 仍按超时处理。
- **编码回退**：输出先按严格 UTF-8 解码，失败后尝试 GBK，再退回有损 UTF-8；`chcp 936` 的中文输出不再变成乱码。
- **Windows 沙箱兼容**：DSH 的 Windows ACL 受限令牌运行器无法启动 Git Bash（MSYS 报 `couldn't create signal pipe, Win32 error 5`）。`auto` 在受限模式下改用插件内置 Bash；固定 `git-bash` 返回可操作的 `SHELL_UNAVAILABLE`，不再无约束执行或返回空输出。PowerShell 5.1 加入 `pwsh` 候选，Electron 宿主的沙箱运行器会保留 `ELECTRON_RUN_AS_NODE` 与宿主 `NODE_OPTIONS` preload。
- **内置 Bash 补齐常用命令**：新增 `printf`（格式、宽度、精度、转义）、`seq`（步长、补零、格式）与 `exit`，避免这些命令落到沙箱下无法启动的 MSYS 可执行文件。
- **搜索并发竞速**：`strong_web` 的 DuckDuckGo 与 Bing 改为同时发起，首个非空结果获胜并中止另一方；单引擎 4 秒、整体 8 秒上限。本机此前每次未命中缓存都要等 DuckDuckGo 连接超时约 11 秒，实测 5 个查询中位耗时从 11,079 ms 降到 251 ms，首条结果一致。页面打开仍保留 15 秒、2 MB、SSRF/DNS 检查与 10 分钟缓存。
- **提示词继续压缩**：常驻策略、设计/思考/模式块、PTC 与 Shell 说明合计从 1,403 字符 / 1,179 tokens 降到 1,094 字符 / 894 tokens（约 −22% / −24%）；含工具 schema 的默认扩展面从 1,561 降到 1,436（Pro 上下文），CLI 通用估算为 1,383。默认、精简、Shell、精简+Shell 分别为 1,383 / 517 / 1,753 / 888 tokens，仍低于 1,600 / 650 / 1,900 的静态门禁。
- **设置与文档口径修复**：设置页与重新生成的 `client/client.js` 明确说明开启后 AI 直接使用 `strong_shell`、原生 bash/pwsh 会被接管、命令继承沙箱；删除“不经过沙箱/审批”的旧文案。README 与兼容性记录同步更新。
- **MCP 边界标注**：独立 stdio MCP 服务没有 DSH 会话沙箱。显式 `--shell on` 时 `strong_shell` 仍可用，但初始化提示词现在明确说明它按当前用户权限运行，并建议需要沙箱时改用原生插件；README 的 MCP 与安全边界同步标注，不再写成继承 DSH 沙箱。
- **验证**：197 项自动化测试通过，覆盖路由拦截及跳过条件、沙箱包装/失败关闭、Windows 受限模式后端回退、Electron 运行器环境、只读写入拒绝、首尾截断、后台收尾、GBK 解码、内置 `printf`/`seq`/`exit` 与搜索竞速；`node scripts/check.mjs`、`node scripts/build-ui.mjs --check` 通过。真实网络 5 查询基准见上。另用 DSH 0.2.1-rc.3 无头会话与真实模型复验四次短指令：未点名工具时模型自行选择 `strong_shell`，内置 Bash 在 `workspace-write` 沙箱中返回正确输出；固定 `pwsh` 经 Windows PowerShell 5.1 在沙箱内成功；固定 `git-bash` 返回明确的 `SHELL_UNAVAILABLE` 并拒绝在沙箱外执行，模型未尝试绕过。详见发行说明。

## 0.4.2 — 2026-11-10（维护版）

包版本：`0.4.2`。本版不新增常驻工具，保持默认 6 个入口、开启附加 Shell 后 7 个入口；修复四项会在真实使用中直接暴露的正确性问题。

- **Bing 搜索解包**：`strong_web` 的 Bing 结果解析会识别 `bing.com/ck/a` 跳转，解出 `u=a1…` 的 base64url 目标、解码 HTML 实体，并只接受 http(s) 地址；无法解包时保留原链接。结果继续按规范化 URL 去重，搜索不再返回 Bing 跳转页。
- **`strong_shell` 超时收尾**：超时或取消后，除终止进程树外，还会在 750 ms 内强制完成结果，并监听子进程 `exit` 作为兜底；不再因孙进程持有 stdout 导致工具一直等到超时被外层截断。超时后会销毁输出流并 unref 子进程。
- **`strong_browse` 点击校验**：点击 DOM 谓词在找不到目标时返回 `false`，动作层抛出 `BROWSER_TARGET_MISSING`，不再把不存在元素的点击当成成功。
- **PTC 截图序列化**：截图附件的图像块改由模块级 `WeakMap` 按工具结果传递，`execute` 返回的 JSON 不再带有非枚举 `_imageBlocks`；`render` 仍会追加 image 块，PTC 不再因 “value is not lossless JSON” 拒绝截图结果。
- **验证**：168 项自动化测试、`node --test` 全部通过；`node scripts/check.mjs` 与 `node scripts/build-ui.mjs --check` 通过。真实网络复验 Bing 搜索与正文打开，真实 Edge 复验缺失元素报错和 1280×900 截图；PTC 真实截图需安装 0.4.2 后复验，序列化回归由原生工具测试覆盖。开发过程中未发送模型生成请求。

## 0.4.1 — 2026-11-10（维护版）

包版本：`0.4.1`。本版不新增常驻工具，保持默认 6 个入口、开启附加 Shell 后 7 个入口；集中修复安全、并发、路径与预算问题，并进一步压低常驻提示词。

- **`strong_web` 安全与缓存**：搜索缓存与 `r1…rN` 别名改为按项目根隔离，只解析该项目最近一次搜索，避免跨项目读取旧结果；增加根缓存 TTL/LRU 上限。默认拒绝 localhost、回环、私有、链路本地与云元数据地址，手动跟随重定向时逐跳复查，并提供 `webAllowPrivate` 显式开关。响应改为流式读取并在 2 MB 上限处中止，按响应头/meta 解码字符集；实体解码不再因非法码点抛错；搜索结果按规范化 URL 去重。
- **非 ASCII diff 路径**：`strong_review` 与 `strong_context diff` 使用 `core.quotePath=false`，并兼容 Git 的 C 引号八进制文件名；中文、空格与特殊字符路径不再被遗漏或误判。
- **`strong_browse` 生命周期**：并发打开同一项目复用同一个启动 Promise；启动超时/失败会杀掉子进程并清理临时 profile；关闭动作排入会话队列，避免与截图/点击并发；截图改为会话内的独立目录与递增文件名，关闭时随 profile 清理；`fullPage` 可按整页截图，`type` 改用 CDP `Input.insertText`，补充 PageUp/PageDown/Home/End/Delete，修正 `scroll y=0` 与 `wait` 实际等待时间。
- **工作区与代码工具**：新增无内容的 `list`/采样清单，`map`、代码 inventory 与 `strong_review` 不再为每个文件读取完整正文；统一 `fitResult` 输出预算，避免多次 JSON 序列化；`diff` 支持 `unstaged|staged|all`，`search` 支持 `literal|terms` 与 `caseSensitive`；符号扫描补充类/对象方法，截断提示改为按实际资源档位生成。
- **Shell 与 MCP**：Shell 后端探测按平台/后端/路径/WSL 发行版/PATH 缓存，减少每次命令重复探测；内置 Shell 的路径检查加入真实路径（realpath）校验，阻止目录链接逃逸，并新增 `sort`、`uniq`、`tr`、`cut`；MCP 输入改为分块收集后一次拼接，消除大帧的二次复杂度。
- **校验、策略与知识库**：引擎、代码工具与 Shell 共用同一套参数校验，覆盖 number/boolean/minLength 等类型与范围；浏览提示只在工具实际注册时出现，视觉能力缓存增加 TTL 与有界淘汰；知识库本地检索与 GitHub 一样按全部词匹配，本地扫描上限继承配置，项目设定解析增加记忆化；技能加载返回 `appliedLimit` 与 `limitReason`，不再静默截断。
- **CLI**：新增 `--version`/`-v`/`version`，参数解析支持 `--flag=value`，并新增 `--web-private on|off` 控制内网访问；同时保留重复参数与缺少值的报错。
- **预算**：常驻提示词、工具描述与策略提示进一步压缩。默认扩展工具约 **1,473 tokens**（6 个入口），精简 + 关闭增强思考约 **562 tokens**（2 个入口），附加 Shell 约 **1,798 tokens**（7 个入口），精简 + Shell 约 **886 tokens**（3 个入口）；静态门禁仍为默认 ≤1,600、精简 ≤650、Shell ≤1,900。
- **验证**：164 项自动化测试、`node --test` 全部通过；`node scripts/check.mjs` 通过。新增覆盖包括跨项目缓存、SSRF/实体解码、非 ASCII diff、diff scope、terms 搜索、代码方法、内置 Shell 文本命令与链接逃逸、Shell 缓存、CLI 版本/等号参数等。


## 0.4.0 — 2026-11-08（正式版）

包版本：`0.4.0`。

- **提示词工程重写**：通用增强、澄清策略、Pro/Flash 策略、深度检查、Claude 模式与 we need to 思维改用短句和常见词，删除重复要求与长定语，保留原有工作流、证据、自审与汇报边界。常驻提示词更短、更好读。
- **新增 `strong_web`（默认开启，扩展工具集）**：不启动浏览器的联网入口。`search` 返回 JSON 结果列表（`id`、标题、网址、域名、摘要），模型可挑选后用 `open` 按 `id` 或网址读正文、描述与前 40 条链接。DuckDuckGo HTML 搜索失败时回退 Bing；最近 10 次查询缓存 10 分钟；单页 2 MB、15 秒超时。
- **新增 `strong_browse`（视觉模型）**：用本机 Chrome/Edge/Brave 的 headless 模式与 CDP 驱动，后台运行、不显示窗口。支持 `open`、`snapshot`、`screenshot`、`click`、`type`、`press`、`scroll`、`wait`、`close`。截图保存到临时目录，并在模型支持图片输入时作为 image 内容返回；文本模型只得到路径与提示。`auto` 只给视觉路由注册，`on` 强制，`off` 关闭；`browserPath` 可指定浏览器路径。每个项目一个会话，动作串行，空闲 3 分钟关闭。
- **插件内置 Bash（`shellBackend: "builtin"`）**：插件内的 JavaScript POSIX 子集解释器，不要求系统已经安装 Bash。支持引号、变量、`$()`、管道、`&&`、`||`、`;`、`>`、`>>`、`<`、`2>`、`1>&2` 与通配符；内置 `echo`、`cd`、`pwd`、`ls`、`cat`、`head`、`tail`、`grep`、`wc`、`mkdir`、`touch`、`rm`、`cp`、`mv`、`test`/`[`、`env`、`export`、`sleep`、`which`、`basename`、`dirname` 等；外部程序按 PATH 直接启动，不再经过第二层 shell。`auto` 在 Windows 依次尝试 Git Bash → WSL → PowerShell 7 → cmd，最后落到内置 Bash；POSIX 先找 `bash`，再落到内置 Bash。其他后端行为不变。
- **PTC 模式优化**：新增 PTC 指导，说明工具就是 `run_code` 里的代码函数、独立查询用 `Promise.all` 并行、只返回筛选字段或短摘要、不要打印整份 JSON、浏览器用完 `close`、截图只在需要看页面时使用。DSH 暴露 `run_code` 时自动注入；`ptcMode` 支持 `auto`、`on`、`off`。新工具 schema 保持紧凑，结果有明确上限。
- **设置、CLI 与 MCP 全链路**：设置页新增联网开关、浏览器 auto/on/off、PTC auto/on/off、浏览器路径，Shell 后端下拉加入「内置 Bash」；CLI 新增 `--web`、`--browse`、`--ptc`、`--browser-path`；MCP 将 `strong_web` / `strong_browse` 标记为开放世界，`strong_shell` 继续标记为非只读、可破坏。
- **工具面与预算**：扩展模式默认 6 个入口（`strong_skill`、`strong_context`、`strong_code`、`strong_review`、`strong_web`、`strong_browse`），开启附加 Shell 后为 7 个；精简模式仍为 2 个。默认估算 1,560 tokens，精简 + 关闭增强思考 632 tokens，附加 Shell 1,886 tokens，均在静态预算门禁内。
- **兼容保留**：0.3.1 的项目设定与知识库、6000 字符知识预算、8 个按需技能、无限 token 模式、Claude 模式与 we need to 思维继续工作；旧 `bashTool` 继续迁移为 `shellTool`；运行时依赖仍为 0。
- 150 项自动化测试与静态预算检查通过；真实无头 Edge 页面与 1280×900 截图、真实 DuckDuckGo 搜索与正文打开已验证。开发过程中未发送模型生成请求。

## 0.4.0-preview.1 — 2026-11-07（0.4 预览版）

- **版本号校正**：本次功能以 0.4 线的预览版发布，不从 0.3.1 跳到更高版本；稳定后再发布 0.4.0，后续按 0.5.0 正常推进。

- **可选附加 Shell（默认关闭）**：新增第 5 个工具 `strong_shell`，后端可选 `auto`、`git-bash`、`wsl`、`bash`、`pwsh`、`cmd`。Windows 的 `auto` 依次尝试 Git Bash → WSL → PowerShell 7 → cmd；POSIX 使用 Bash。可另设 `shellPath` 绝对路径和 `wslDistro`。
- **真正使用 Bash**：命令用选定可执行文件直接启动，不通过 `shell:true` 交给 Windows 默认 shell 转义。Git Bash 和 WSL 均以非交互式 `bash --noprofile --norc -c` 执行，让模型直接使用 Bash 语法。
- **不替换原生能力**：DSH 默认 shell、原生命令与文件工具保持不变；`strong_shell` 只是用户显式开启的附加通道，不经过 DSH 原生沙箱或审批。设置页警告明确说明：工作目录从项目内开始，但命令以当前用户权限运行，可访问项目外文件，仅应在可信项目中开启。
- **边界控制**：相对 `cwd` 经过词法与真实路径校验；过滤明显敏感的环境变量；stdin 关闭；stdout/stderr 各限制 64 KiB；默认超时 60 秒（1–120 秒可调）；取消或超时终止子进程树。它是便捷命令通道，不是操作系统级隔离。
- **全链路开关**：设置页、原生 Config、CLI `--shell on|off`、`--shell-backend`、`--shell-path`、`--wsl-distro`、生成的 native/MCP patch 与独立 MCP 服务共用配置。MCP 将 `strong_shell` 标记为非只读、可破坏、非幂等、开放世界。
- **兼容迁移**：旧 profile 的 `bashTool` 迁移为 `shellTool`；显式 `shellTool` 优先。默认工具面仍为 4 个，开启后为 5 个；精简工具集下为 2 + 1 个。
- 0.4.0 与 0.5.0 的两次尝试及其发行版、标签均已撤回，不作为正式版本保留；本版以 0.4 预览版重新实现。
- 137 项自动化测试通过；静态检查覆盖默认与启用 Shell 的预算，真实 DSH 组件检查覆盖第 5 个工具的动态注册。未发送模型生成请求，也未访问真实联网仓库。

## 0.5.0 — 2026-11-07（已撤回，未作为正式版本发布）

> 本版直接移除 0.4.0 的 Bash 工具，未提供真正的可切换 Shell；其发行版与标签已删除。0.4.0-preview.1 以可选 `strong_shell` 取代本版方案，以下保留原始记录。


- **移除 0.4.0 的 `strong_bash` 与 `bashTool` 开关**：它并非“把默认 shell 改成 Bash”，而是在 DSH 原生 shell（Windows 为 `pwsh`）和文件工具之外额外注册的命令工具；Windows 上实际调用 `cmd.exe`，并绕过原生沙箱/审批。
- 旧提示“内置 Bash 已开启：模型可以执行命令并修改文件”把 DSH 已有能力说成新能力，已随工具一并删除；设置页、原生 Config、CLI `--bash`、MCP 暴露、文档与测试全部清理。
- 工具面恢复为 4 个；旧 profile 中残留的 `bashTool` 会被接受但忽略，避免升级后配置加载失败。
- 127 项自动化测试通过；未发送模型生成请求。

## 0.4.0 早期尝试 — 2026-11-07（已撤回，未作为正式版本发布）

> 本版 `strong_bash` 在 Windows 实际调用 `cmd.exe`，不能选择 Git Bash/WSL，也不改变 DSH 默认 shell；其发行版与标签已删除。0.4.0-preview.1 以可选多后端 `strong_shell` 取代本版方案，以下保留原始记录。

- **新增可选内置 Bash**（`bashTool`，默认关闭）：开启后原生插件注册第 5 个工具 `strong_bash`，模型可在工作区执行构建、测试、格式化、Git 等非交互命令，返回退出码、标准输出、错误输出与超时/截断状态。
- 设置页、原生 Config、CLI `--bash on|off`、`config` 生成的原生/MCP patch 与独立 MCP 服务共用同一开关；关闭时不注册、不列出、不执行该工具。默认工具面仍为 4 个。
- 命令限制在工作区根目录及相对 `cwd`，过滤明显敏感的环境变量，stdout/stderr 各限制 64 KiB，默认超时 60 秒（可设 1–120 秒），支持取消并终止子进程树。它继承当前用户权限，并非操作系统级沙箱。
- 134 项自动化测试通过；新增覆盖开关与工具发现、MCP 注解、CLI 往返、路径越界拒绝、超时、输出上限、取消与敏感环境变量不继承。未发送模型生成请求。

## 0.3.1 — 2026-11-01

- 在专用设置页加入本地目录、单个文本文件和公开 GitHub 仓库的来源登记，支持公共库与项目专属库、分支/提交、编辑和移除。
- 每个项目可保存最多 1200 字的设定卡片，按当前工作目录及最长父路径自动匹配，跨会话复用。修改根目录时迁移专属库关联，删除项目时保留公共来源。
- 复用 `strong_context` 的 `knowledge` / `project` action，目录、关键词命中、行范围逐级按需读取，输出来源与覆盖范围；不增加工具数量，不加载整库。
- 知识结果独立限制为最多 6000 字符，即使开启无限模式也保留预算；0.3.0 的全模型引导、原有工具及技能无限行为保留。
- 支持 CLI/MCP `--knowledge-file`；GitHub 延迟访问公开 API，进程内缓存 10 分钟，无嵌入模型或额外运行依赖。
- 126 项自动化测试、12 项真实 rc.3 组件检查通过；真实隔离设置页验证公共/专属来源与项目卡片保存和刷新保持，中英文移动预览无溢出。GitHub 读取使用模拟接口验证，未发送模型请求。

## 0.3.0 — 2026-10-31

包版本：`0.3.0`（次版本功能更新）。

- **修复 we need to 思维“勾选后没用”**：旧版同时要求增强思考开启且当前模型名称含 `deepseek`/「深度求索」，其他模型或关闭增强思考时完全无效。现在仅取决于 `weNeedToThinking` 开关：所有模型、有无模型名称、增强思考开启或关闭时都进入最终提示词，并明确要求先写下 `We need to …` 目标，再按目标、事实、证据、行动、验证与风险展开。
- 增强通用策略：要求先读约定、相关实现、调用方与公开契约；复杂任务按依赖排序并定义可观察验收标准；最小完整改动覆盖错误、边界、并发、兼容与可访问性；完成后自审并依次做定向测试、构建/类型检查、集成或手动验证。
- 加强 Pro 的依赖/兼容/取舍分析、Flash 的符号定位与小步验证，以及深度模式的有界反例检查；收紧“汇报简洁、不逐字复述内部推理”的边界。
- **新增无限 token 模式**（`unlimitedTokens`）：取消本插件默认输出与读取预算；工作区最多 5,000 文件、单文件 262,144 字节、读取最多 5,000 行且单行不截断；`strong_code`/`strong_review` 使用更高扫描与条目预算；强制 4 个工具入口；单次最多 8 个技能正文；要求完整目标、约束、验收矩阵、至少两个方案和尽可能全面的验证。
- 设置页新增第三个模式开关，中英文提示、旧 profile 默认值、Config 校验、CLI `--unlimited on|off`、MCP 参数转发与预算诊断全链路接通。
- 静态检查补充无限模式预算断言，真实宿主检查覆盖所有模型引导、增强思考关闭时继续生效与无限策略注入。
- 116 项自动化测试与 9 项真实 DSH rc.5 组件集成检查通过；未发起模型生成或付费请求，不声称已完成模型能力基准评测。

## 0.2.2previre.1 — 2026-10-26

包版本：`0.2.2-previre.1`。

- 修复 DSH rc.3 原生注入缺陷：原先读取不存在的 `context.modelSelection`，导致 we need to 开关已开启但引导未进入最终提示词。改为在组装瀑布流完成后读取宿主本步骤的 `variables.model`，只更新本插件自己的片段。
- 补充 `deepseek-ai/DeepSeek-V4.1-Flash-1017`、对应无前缀名称及 V4 Pro 0813 明确版本名称的专用策略匹配，不改写实际 API 模型名。
- 增加真实 DSH rc.3 模块集成脚本与 CI，验证最终提示词、模型切换、会话隔离、实时开关和完整自定义提示词优先级；修复前使用同一宿主路径可复现未注入，修复后通过。
- 111 项自动化测试及 7 项真实宿主组件集成检查通过；不据此声称模型能力已提升或保证思考句式改变。

## 0.2.2previre — 2026-10-25

包版本：`0.2.2-previre`（SemVer 预发行版本）；展示名保留 `0.2.2previre`。

- 独立设置页新增默认关闭的「Claude 模式」与「we need to 思维」，通过当前 DSH profile 保存并在下一次请求时读取。
- Claude 模式向所有模型提供简洁、温暖的前端设计方向，以及目标、证据、行动和验证驱动的任务处理指导；尊重用户要求与现有品牌。
- we need to 思维使用短示例引导共同目标与行动，不强制开头、不禁止特定措辞，也不要求展示内部推理。仅当前模型名称含 `deepseek` 或「深度求索」时启用，不依据 provider 或手动策略预设绕过检测。
- 关闭增强思考时暂停两个模式的推理指导，Claude 前端设计偏好仍可保留。旧配置默认不启用新模式。
- 为 CLI 添加模式参数与预算诊断，保持 4 个工具入口、按需技能加载及输出上限；不新增后台模型调用或运行依赖。
- 108 项自动化测试通过；在隔离的真实 DSH rc.3 中验证两个模式的开关保存、刷新保持与增强思考关闭时的暂停提示。当前中英文控件在 320–420px 预览无溢出。

## 0.2.1 — 2026-10-25

- 独立设置入口不再被宿主表单的就绪状态隐藏，中文名称改为「Strong Skills 编程增强」。
- 表单尚未可用或被撤下时，保留可见页面并提示连接、版本、当前配置及启用状态；恢复后自动显示可编辑控件。
- 增加设置入口的加载与恢复回归测试；补充 Desktop/web profile 区别与历史 CI 失败排查说明。

## 0.2.0 — 2026-10-25

- 所有模型共享增强编码流程，增加可关闭的规划、自审、澄清与深度检查。
- 为 DeepSeek V4 Pro 与 V4.1 Flash 1017 提供额外工作策略；自动识别当前步骤模型，保留其他模型的通用增强。
- 新增 Strong Skills 独立设置区域和插件配置面板，通过 DSH ConfigForms 持久保存并读取实时配置。
- 新增 `strong_code` 与 `strong_review`，提供符号、静态导入、诊断上下文与实际差异风险检查。
- 支持扩展/精简工具切换，保持原有按需技能与输出预算；增加 CLI 增强选项与模型策略诊断。
- 提交可直接加载的浏览器分发文件，新增设置保存、拒绝恢复、动态开关、模型策略及工具测试。

## 0.1.0 — 2026-10-24

- 首次开源：8 个按需技能、仓库上下文工具、原生 DSH 插件与独立 stdio MCP 服务。
- 加入默认设计风格约束、上下文预算与 GitHub 安装说明。
