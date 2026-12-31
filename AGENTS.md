# AGENTS.md — FreeHand-Custom

> 本文件服务于 AI Agent 与人类开发者协作开发 FreeHand-Custom 插件体系。
> 项目根目录：`/Users/titor/harness/FreeHand-Custom`。
> 本文件为本地维护的内部决策参考，不上传 GitHub。

## 1. 进度

### 计划中

| todoID | todoName | TodoContent | TaolunID |
|---|---|---|---|
| TDe8ccaff0-7128-4ecf-9a7f-789c1630d16b | 能力目录 v2 通用界面插槽 | 将硬编码挂点（设置页、用量页、模型选框）抽象为具名插槽（`settings.section`、`workbench.panel`、`modelPicker.decorate`、`statusBar.item`、`message.action`、`drawer.section` 等），插件声明并渲染，宿主只负责调用与撤销。 | TL20270101T053500 |
| TD5a2830ef-4097-4e36-acaa-a029a4aad679 | 迁出 FreeHand 非运行时改动 | 将性能优化四项、网关回传费用与模型选框适配从 FreeHand 官方源码迁入插件能力或提交上游，使 fork 仅保留插件宿主壳与单行哨兵。 | TL20270101T053500 |
| TDa51d83cb-4dd3-4c87-bbe8-024272a3bebc | 无索引插件安装来源机制 | 取消市场索引后，设计从 GitHub 仓库目录 / Release 资产 / 本地目录安装插件的方式，按 `engines.running` 与能力目录校验兼容性。 | TL20270101T053500 |
| TDe2d1cc67-4ef2-40fd-8997-1da8b5d38978 | Zig sidecar host 半运行时 | 以 Zig 实现独立本地服务进程，提供 loopback HTTP 白名单：插件命名空间配置读写、价表/规则计算、后续连接器能力；承担插件底层服务角色。 | TL20261228T053134 |
| TDdaded499-3f71-44ad-ba6d-96aa3bc2e46e | 价格管理器插件（父项：v5 规则与货币切换） | 已完成部分：第一版五集合计价器（见 TDecb4a039）、v5 条件引擎与界面补齐（见 TDdaded499 子项记录 TD3c9e1a2-7b6f-4a10-9d3e-3f0b2c4a5e61）、计费货币切换（见 TDc4f2b8e-1a6d-4c9e-8b72-5d3a9e0f2c47）。本项剩余：AI 辅助配置（暂缓，待模型面能力就绪）、兜底价设置（模型停用/方案缺失时的显式回落价）、配置导入导出。 | TL20261228T053134 |
| TDffce0b0b-35c7-4c8b-b4b3-7247eebd6d61 | context 抽屉增强 | 补齐 `web/i18n.js` 的 context 抽屉中文词条；增加 You/The model/Notes/Commands/Output 总量统计视图；列表改为可折叠详情（需补只读全文接口）。 | TL20261228T053134 |
| TDf9592397-b1cb-43ef-963b-7706a2f71c40 | 插件市场索引与能力过滤 | 仿 DSH `plugin-market-generator` 从包 manifest 采集 `requires` / `engines.freehand` 生成 `index.json`；FreeHand 按自身能力目录版本过滤可安装条目。 | TL20261228T053134 |
| TDa8d021c4-590d-4477-a6a5-46deab9c5b8e | 界面字体选择器插件 | 允许用户选择系统安装字体，接入设置持久化与样式变量。 | TL20261228T053134 |
| TD00313f16-fefa-4e3e-96fb-1df06fa7f0fa | 免费模型中转连接器插件 | 以显式能力提供连接预设与本地中转服务，接入 `gateway` / `api_base` 配置；该能力进入请求路径，需单独开启。 | TL20261228T053134 |

### 已完成

| todoID | todoName | TodoContent | TaolunID |
|---|---|---|---|
| TD3195eb5a-e05e-4776-b624-805b52fd5cde | GitHub Actions 编译与发布流水线 | 运行时仓库 `.github/workflows/ci.yml`（Zig 单测、构建、sidecar 冒烟）与 `release.yml`（`v*` 标签校验版本，交叉编译 macOS x64/arm64 sidecar 并发布资产）；插件仓库 `ci.yml`（`scripts/verify.js` 校验每个一级目录独立清单 + `bun test`）与 `release.yml`（`*@*` 标签或手动触发，按目录打包 zip 并发布 Release）；FreeHand 仓库 `plugin-release.yml`（`freehand-v*` 标签：拉取运行时仓库、同步宿主适配层、构建 sidecar、打包 macOS x64/arm64 应用并发布）。`desktop/package.json` 的 `files` 补齐插件宿主文件。验证：YAML 解析通过、`bun scripts/verify.js` 通过。 | TL20270101T054500 |
| TDe4b0c2f1-8a7d-4c63-b5e9-2f1a9d6c3b70 | 官方性能优化插件 performance | 新建官方插件 `FreeHand-Plugins/performance/`：设置页逐项开关 8 项（视口外 Markdown 延迟渲染、大代码块延迟高亮、空闲内存释放、关闭界面释放 DOM、历史分页窗口限制、通知窗口空闲销毁、启动调优、低端设备模式），重启生效项在界面标注；`ui/index.js` 导出 `mount(pane, host)` 与 `renderHook(host)`，开关存共享状态 `performance.settings`；原 FreeHand 四个渲染层实现文件删除，官方钩子改为通用渲染钩子。验证：插件测试通过，钩子检查通过（14 官方文件 / 9 新增文件 / 68 哨兵），FreeHand 插件宿主测试 6 项通过。 | TL20270101T054500 |
| TDc2f8a6b4-7d1e-4a39-9e5c-0a6d3b1f8e72 | 能力目录 v2：渲染 Hook 与性能开关 | 能力目录新增 `ui.render_hook` 与 `host.performance`（共 18 项）；`plugins.js` 新增渲染 Hook 宿主（按能力加载 `renderHook(host)`，状态变更自动重建）；`pricing_bridge.performance_settings()` 与 `plugin-performance.js` 读取插件开关并校验插件启用状态；`history_page_limits` 受 `historyPageLimits` 开关控制，Electron 启动调优/窗口偏好/通知回收受 `startupTuning`/`lowEndMode`/`noticeRecycle` 控制；未安装或停用插件时全部回到官方默认。验证：运行时 `bun test` 2 项、Zig 单测通过；Python 开关校验通过；FreeHand 插件宿主测试通过。 | TL20270101T054500 |
| TD9a7e5d13-4c2b-4f86-a1d0-6b3e8f2c5a94 | 宿主适配层内置迁移 | Electron / Python / Web 宿主适配文件从 FreeHand 迁入 `FreeHand-Plugin-Running/host/`（desktop、python、web 三组，含 `host/README.md` 映射表）；FreeHand 仓库不再跟踪适配文件（加入 `.gitignore`），新增 `scripts/sync_host_adapters.sh` 并在 `verify.py`、`sync_upstream.sh` 前自动同步。验证：同步后钩子检查 14 官方文件/13 新增文件/70 哨兵、`bun test tests/plugin_host` 10 项通过、`py_compile` 通过。 | TL20270101T054500 |
| TD1b9188f7-c9c5-409c-877b-0205ab4e5167 | 运行时仓库独立 | 从 FreeHand-Custom 拆出 `Titor-Z/FreeHand-Plugin-Running`：仅保留 Zig sidecar 源码（`src/`、`build.zig`）、运行时文档、冒烟测试与验证脚本；新增 `src/core/version.zig` 运行时版本 `0.1.0`。验证：`zig build test`、`zig build`、`bun test`（2 项 sidecar 冒烟）通过。 | TL20270101T053500 |
| TDa8c56055-b0f8-400e-814e-77fa75b4c5af | 插件集合仓库独立 | 建立 `Titor-Z/FreeHand-Plugins`：`price-manager/`、`model-prefs/`、`usage-view/` 各为一级目录；不设索引与集合元数据，每个目录自持 `manifest.version` 与 `engines.running`；界面测试随插件目录归档（`price-manager/tests/ui.test.js`、`model-prefs/tests/prefs.test.js`）。验证：`bun test` 8 项通过。 | TL20270101T053500 |
| TD5c9305e0-5745-4164-b4c3-0dbcc21fc67f | FreeHand fork 宿主壳整理 | `Titor-Z/FreeHand` 推送 `main` 与 `local/plugins`；新增 `docs/UPSTREAM.md`、`docs/Taolun.md`、`docs/Release.md`、`CHANGELOG`、脚本（`check_hooks.py`、`sync_upstream.sh`、`build_dev_app.sh`、`perf_report.py`、`verify.py`、`check_gateway_cost.py`）与插件宿主测试（`tests/plugin_host/`）；开发态 sidecar 路径指向 `../FreeHand-Plugin-Running/zig-out/bin/`。验证：钩子检查 14 官方文件/13 新增文件/70 哨兵；`bun test tests/plugin_host` 10 项通过。 | TL20270101T053500 |
| TDdba89fe0-5474-441c-8b7c-6d9999e37cb3 | 全局开发工作区与四仓文档规范 | 建立 `Titor-Z/FreeHand-Dev-Workspace`（只放文档不写版本），统一承载全局进度看板、讨论记录与发布记录；四仓均补 `AGENTS.md`（进度看板/认知修正/开发规范/备注）、`docs/Taolun.md`、`docs/Release.md`、`CHANGELOG`；`AGENTS.md` 加入 `.gitignore` 不上传 GitHub。 | TL20270101T053500 |
| TD74c10853-bb62-4b93-9243-73804dec5e14 | 插件清单运行时版本校验 | 清单新增可选 `engines.running`（缺省 `>=0.0.0`）；生命周期 `readAndValidateManifest` 增加 `RuntimeIncompatible` 判断；三个官方插件声明 `running: ">=0.1.0"`。验证：运行时 Zig 单测与插件测试通过。 | TL20270101T053500 |
| TD5a7c2e91-model-prefs-4b7e-9c3f-1e8a6d905b66 | 模型选框增强插件（模型偏好） | 能力目录新增 `ui.model_picker`（共 16 项，UI 作用域默认允许无需确认）；新增插件包 `plugin/model-prefs/`：清单声明 `ui.model_picker` + `state.shared.read/write`，`ui/index.js` 导出 `modelPicker(host)`，偏好存共享状态命名空间 `model-prefs.prefs`（`{connections:{<id>:{<model>:{hidden?,effort?,window?}}}}`），对话框借鉴 Qoder（模型名称/思考开关/思考强度/显示状态/上下文窗口刻度），当前模型不可隐藏、至少保留一个可见模型、说明全局生效与下一轮生效。FreeHand 新增通用适配文件 `src/freehand/web/plugin-model-picker.js`（`window.FreeHandModelPicker`：attach/refresh/extendPicker/filterList/applyModel/rememberEffort/reconcile/openManager），官方文件仅加哨兵钩子：`index.html` 加载脚本；`app.js` 弹层「管理模型…」入口、`drawList` 隐藏过滤、`pick` 选中后应用偏好、`setEffort` 写回偏好、`setState` 会话校准、模型列表记录 `context_windows`、`ensureSession` 连带应用 `context_window`；`plugins.js` 列表刷新后 `refresh()`；`ui.py` `models_reply` 附带 `context_windows`（`pricing_bridge.model_context_windows`）；`control.py` `configure` 允许 `context_window` 正整数（只写会话配置，不写全局默认）。验证：`zig build test`、`bun test` 18 项通过（新增 `tests/model_prefs.test.js` 4 项：规范化/乐观锁/对话框保存与至少保留一个可见模型）；真实 sidecar 冒烟（安装→默认允许→启用 active→state 读写→停用）；隔离启动服务冒烟（`/api/sessions/<id>/config` 设置 `context_window` 生效、非法值 409、不写全局设置）；`check_hooks.py` 通过（14 官方文件/13 新增文件/22 哨兵）。 | TL20270101T041500 |
| TDf9a2b7e13-window-limit-4b7e-9c3f-1e8a6d905b55 | 渲染窗口收缩与关闭即释放 | `pricing_bridge.history_page_limits()`（默认 10 轮 / 160 行 / 200KB，可由 turns/lines/bytes 覆盖并限幅）经 `server.py` 钩子传入 `HistoryIndex.page` / `opening_history`，会话打开与「加载更早」每页只渲染最近 10 轮附近内容；新增 `web/plugin-lifecycle.js`：设置对话框关闭后清空其 DOM，抽屉关闭后移除 `.workbench` 面板 DOM（保留终端等其它面板）；`app.js` 的 `closeDrawer()` 加一行哨兵钩子；`index.html` 加载新脚本。验证：`HistoryIndex.page(max_turns=2)` 20 轮只返回 2 轮且有更早游标；headless 验证关闭设置后 `childElementCount===0`、抽屉关闭移除 `.workbench` 保留 `.xterm`；`verify.py --skip-perf` 通过（bun 13 项）。 | TL20261229T053500 |
| TDe6b1c4a80-lazy-md-verify-4b7e-9c3f-1e8a6d905b44 | 视口外 Markdown 延迟渲染 + 性能预算常规验证 | 新增 `web/plugin-lazy-markdown.js`：≥240 字符的助手 Markdown 在视口外（±800px）先显示纯文本预览，进入视口后调用宿主 `renderMarkdown` 渲染；`app.js` 在 `fillSay()` 与 `findTextRanges()` 各加一行哨兵钩子（搜索前 `materializeAll` 保证页内查找完整），`index.html` 加载新脚本，`plugins.css` 增加 `.say.fh-lazy-md` 占位样式。性能验证：`scripts/perf_report.py` 新增 `--compare`/`--save-baseline` 基线比较（15%+容差），新增 `scripts/verify.py` 串联钩子检查 + Zig 单测 + bun 测试 + 隔离启动性能预算（读取 `docs/perf-baseline.json`）；`docs/perf-baseline.json` 记录空闲基线（total ~140MB）。验证：`python3 scripts/verify.py` 全流程通过；headless 验证延迟占位、查找前渲染、滚动后渲染与可见节点立即渲染。 | TL20261229T052500 |
| TDa4f7c2e91-sessions-ui-4b7e-9c3f-1e8a6d905b33 | 用量视图会话列表/搜索入口 | `plugins.js` 面板宿主新增白名单 `host.call(method, params)`（仅 `sessions.list` / `sessions.search`）；`plugin/usage-view/ui/index.js` 顶部新增「用量分析 / 会话」页签：会话页签调用 `sessions.list` 展示最近会话（标题、时间、模型/调用/费用/服务、最后用户消息），搜索框防抖调用 `sessions.search` 展示角色、标题、时间与 `<mark>` 高亮片段，点击任意行关闭设置并 `openSession(id)`；列表首次加载后缓存、清空搜索不重复请求。headless 验证：列表 2 行、调用序列 `usage.query → sessions.list → sessions.search`、高亮 mark=`Zig`、清空回列表且 `sessions.list` 只调 1 次。 | TL20261229T051500 |
| TDc3e8a1f72-perf-index-4b7e-9c3f-1e8a6d905b22 | Zig sidecar 会话投影缓存/索引 | 新增 `src/core/sessions.zig`：会话摘要 + 用量事件 + 可搜索片段投影，按 journal/config/session 文件指纹增量更新（未变零日志读取、追加只读新增完整行）；有界 LRU（64 会话 / 10 万事件 / 16MB 文本）；原子 checkpoint `<home>/marketplace/cache/session-index.json` 重启零日志读取；`usage.query` 复用索引事件；`plugin.call` 新增只读 `sessions.list` / `sessions.search`（同 `usage.query` 门槛）；单测 28 项全绿；真实数据副本冒烟：冷 520ms → 热 5.8ms，list 4.7ms，search 9ms，重启后 6–9ms，checkpoint 154KB。 | TL20261229T050500 |
| TDb2c94f60-perf-4a7e-9c3f-1e8a6d905b11 | GUI 性能优化第一轮 | Electron 主进程：`desktop/plugin-performance.js`（V8 `--optimize-for-size --max-old-space-size=256`、剔除无用 Chromium feature、`spellcheck:false`/`enableWebSQL:false`、≤8GB 机器 `enable-low-end-device-mode`、`FREEHAND_LOW_END=1/0` 覆盖）；通知窗口隐藏后 60 秒空闲销毁（省 renderer ~26.5MB + AudioService ~10.5MB）；修复沙箱 preload 不能 `require("./plugin-preload")` 的潜伏问题，改由 `plugin-host` 通过 `session.setPreloads` 注册附加 preload，`desktop/preload.js` 恢复官方原样；渲染器：`#log > * { content-visibility:auto }` 视口外跳过布局/绘制，`plugin-code-highlight.js` 让 ≥4000 字符代码块进入视口后才高亮（`md.js` 单行哨兵接入）。验证：Zig/bun 测试 9 项通过、钩子检查 12 官方文件/9 新增文件/32 哨兵、headless 验证 `contentVisibility:auto` 与延迟高亮、packaged smoke `pluginsBridge:function` + sidecar running。 | TL20261229T045000 |
| TDf78079fc-dfea-4075-8ab9-73f53f5c4c44 | 网关回传费用优先展示（`freehand-pricing-usage/1`） | 网关响应 `usage` 的 `credits`/`cost`/`cost_currency` 接入 FreeHand 侧：`pricing_bridge.py` 新增 `attach_reported_cost`/`reported_cost_info`/`remember_reported_cost`/`reported_cost_fields`，`published_currency(meta)` 会话币种优先；`providers.py` `Chat.usage()` 带入币种与积分；`agent.py` `account()` 选择性覆盖：`pricing_per_token`/计价器发布条目显式配置优先（`explicit_local_pricing`），未配置才透传网关费用；写 `meta.cost_currency/cost_symbol/cost_credits/cost_parts` 与 journal 事件（`cost_currency`/`cost_credits`/`cost_parts`，含 `cost_parts`/`credits_parts` 分项）；展示钩子（`ui.py`/`session.py`/`export.py`/状态栏）按会话币种显示；Zig 会话索引 `UsageEvent` 增加事件币种与 `cost_parts` 分项（checkpoint 兼容），`usage.query` 构成优先用事件自带分项（网关连接不再全归「其他」），发布文件未显式设币种时按费用占比最大事件币种展示。验证：`scripts/check_gateway_cost.py` 5 场景（透传/本地优先/普通上游/口径为 0/非流式）通过；`verify.py --skip-perf` 通过（Zig 29 项单测、钩子 13 文件/21 哨兵）。 | TL20261231T191657 |
| TD7b2e4f1a-9c3d-4f8e-b1a6-6d0c5e9a2f83 | 用量视图插件与工作台面板接管（Zig `usage.query` 聚合） | 能力目录新增 `ui.panel`（共 15 项）；清单支持 `ui.panels`；`workbench.js` 渲染钩子允许插件 `panel(key, host)` 接管 `usage` 页。全部解析聚合下沉 Zig：新增 `src/core/usage.zig` 与 `plugin.call → usage.query`（要求声明 `ui.panel` 且 `allow`）：扫描 `sessions/*/log/journal.jsonl`（按 mtime+size 缓存，无则回退 `.state/meta.json`），费率优先级 `config.pricing_per_token` → 发布文件条目，费用构成按 `plain = input-cached-written` 估算并归一到每次调用 `cost_usd`，按今天 24 小时 / 7 天 / 本月 / 12 月分桶（TZif 时区），按模型聚合与服务过滤，输出 totals/buckets/models/services/currency 紧凑 JSON；实测 20 次查询中位数 4.54ms。`usage-view` 插件改为纯渲染：汇总卡、费用堆叠柱+圆角明细、按模型（费用构成条/请求次数面积图/Tokens 三段蓝），顶部统一周期切换（今天按小时/7 天/本月/本年）与多服务下拉。Python 侧回退：`workbench.py` 恢复上游原样，`pricing_bridge` 移除用量增强函数（钩子 11 文件/24 哨兵）。验证：Zig 27 项单测、sidecar 冒烟（今日/7 天/费率/meta 回退/延迟）、无头 Chromium 周视图与今天小时视图截图。 | TL20261229T034409 |
| TD9f4e2c7a-5b8d-4e61-9a3f-7c2d1b8e6f40 | FreeHand 最小侵入钩子化与数据桥路径修正 | 官方文件改动由 12 文件 +1188/-26（49 hunk）收敛为 13 文件 +257/-18（其中 182 行为新增 `desktop/plugin-sidecar.js`），新增 7 个独立文件（`desktop/plugin-host.js`、`plugin-preload.js`、`src/freehand/pricing_bridge.py`、`web/plugins.js`、`plugins.css`、`plugins-i18n.js` 等），每个官方改动点带 `[freehand-plugins hook]` 哨兵。`FreeHand` 本地分支 `local/plugins`，`main` 保持上游；新增 `docs/UPSTREAM.md`、`scripts/check_hooks.py`、`scripts/sync_upstream.sh`。数据桥路径由 `~/FreeHand/pricing.json` 更正为 `~/.FreeHand/pricing.json`（sidecar 发布根、`pricing_bridge.py`、文档同步，迁移现有文件）。验证：钩子检查通过（10 官方文件/7 新文件/22 哨兵）；无头 Chromium 冒烟（Plugins 页、计费货币 CNY、Permissions 表、插件页签与模型卡片）；货币符号脚本与 `py_compile`。 | TL20261229T030649 |
| TD3c9e1a2-7b6f-4a10-9d3e-3f0b2c4a5e61 | 计价器 v5 条件引擎、日历与界面补齐 | 对齐 pi-pricer v5：新增 `calendars` 集合（`name`/`region?`/`dates[]`，日期两位补零 `YYYY-MM-DD` 或 `MM-DD`）与规则全部时间条件（`timezone`/`weekdays`/`ranges`/`includeCalendars`/`excludeCalendars`/`includeDates`/`excludeDates`/`validUntil`），条件取交集、方案内 `createdAt` 严格递增后建覆盖先建、按系统 `/usr/share/zoneinfo`（`std.tz`）求值；新 RPC `pricing.upsertCalendar/deleteCalendar`、只读 `pricing.resolve`（此刻生效预览）、只读 `pricing.models`（`<home>/models.json` 检索，≤30 条）；sidecar `poll` 20 秒 tick 按时刻重发布（忽略 `publishedAt` 去重）。界面标签顺序 模型→价格表→日历→规则→方案，新增日历页、规则条件编辑与中文摘要、模型名防抖检索候选、模型卡片「此刻生效」；修复新建表单无交互（解构 `this.dom` 丢 `this`）、日期格式补零校验与行内提示；重写计价器样式限定 `dialog.settings .pricer-form`（修复全局 `.wb-field input{width:100%}` 拉宽复选框、标签挤成竖排、卡片样式串入表单），Plugins 页动作行与下方卡片留距。验证：Zig 26 项单测；Bun 6 项测试（含界面回归）；真实 sidecar 冒烟；无头 Chromium 截图。 | TL20261229T021500 |
| TDc4f2b8e-1a6d-4c9e-8b72-5d3a9e0f2c47 | 计费货币切换与设置落点 | 计价数据与发布文件根新增可选 `currency`：数据文件 `{enabled, code}`，发布文件 `{code, symbol}`；只切换计费单位与显示符号，不做汇率换算；支持 CNY/USD/EUR/GBP/JPY/HKD；新增 RPC `pricing.setCurrency`（复用计费权限与授权弹框）；`InvalidCurrency` 校验。FreeHand `runtime/agent.py` 新增 `published_currency()`（mtime 缓存，默认 `$`），统一用于 `status_line`、结束日志、`ui.cost_text`、会话列表、记录末尾与导出费用符号；停用/卸载/撤销权限即回退 `$`。设置 UI 位于「设置 → 工具 → 插件 → 计价器」插件管理详情页的「计费货币」区块（开关「启用货币种类自定义」+ 条件显示的默认货币下拉；宿主用只读 `pricing.state` 探测协议支持，i18n 补齐中文词条）；计价器页内只读跟随货币符号，价格表文案随货币变化。同时把 Plugins 页「从文件夹安装… / 重新加载插件」改为与「已安装」标题同行的 `section-head`。验证：Zig 26 项单测；Bun 6 项测试；真实 sidecar 冒烟（CNY 发布、非法代码拒绝、关闭回退）；FreeHand `published_currency()`/`cost_text()` 脚本验证；无头 Chromium 截图。 | TL20261229T022500 |
| TDecb4a039-83db-494a-84cc-8c8bd0510de3 | 计价器第一版（模型库/绑定/生效/界面） | 计价器改为插件自持扁平五集合数据（`src/core/pricing.zig`，`<home>/marketplace/data/price-manager.json`，v5 兼容，16 位 hex `_id`）：价格表 `inputMiss/inputHit/cacheWrite?/output`、规则引用价格表（第一版条件恒真）、方案 `ruleIds[]`、模型绑定 `model/provider?/planId/enabled`；校验/乐观锁/原子写/删除引用保护；后创建规则覆盖先创建；`provider` 为空或停用不发布。发布协议 `freehand-pricing/1` 写到 `~/.FreeHand/pricing.json`（测试可用 `FREEHAND_PRICING_PUBLISH_DIR` 覆盖），仅活跃且计费权限为总是允许时发布；停用/卸载/关闭权限即移除。新增 `plugin.call` 作用域 RPC 承载 `pricing.*` 与 `pricing.connections`（只读列出 FreeHand 连接），`plugins-call` IPC 与 `call` 桥接。FreeHand 运行时 `Agent._rates()` 增加 `external_pricing()`（按 mtime 缓存，按会话 `connection_id + model` 命中，全局一份价格，不改会话/全局 config）。设置页新增「计价器」页签（仅插件启用且 `ui.settings`、`config.bridge.pricing` 均为允许时可见），含模型/方案/规则/价格表四个胶囊分栏与内联表单；`plugin/price-manager` 版本 0.2.0、协议 `freehand-pricing/1`、声明 `ui.settings`。验证：Zig 23 项单测；Python `external_pricing` 命中/未命中检查；Electron smoke 安装→权限→启用→建价格表/规则/方案/绑定→发布文件 `schema=freehand-pricing/1`、1 条、`input=0.000002`、`output=0.000008`→停用→卸载后发布文件移除、无残留 sidecar。 | TL20261228T065222 |
| TD620e2786-95ec-4d88-b8b3-09367fe5b4ab | 计价器界面迁入插件包 | 将「计价器」设置页的业务界面从 FreeHand `web/app.js` 移出，落到 `plugin/price-manager/ui/index.js`（`definePlugin({ mount(root, host) })` 约定）；FreeHand 仅保留通用加载：新增 `plugins-ui-source` IPC 与 `window.freehand.plugins.uiSource(id)` 读取已安装插件的 `ui/index.js`，`app.js` 中 `pricing()` 只调用 `module.mount(pane, host)`，host 提供 `call`/`toast`/`confirm`。插件源码目录改为 `plugin/price-manager`，真实档案里的临时安装已卸载。 | TL20261228T065222 |
| TDc7f1e2a9-3b6d-4d0e-8c5a-2e9f1b7a6d30 | 插件设置分组与热重载 | 设置页新增动态「插件」分组：按 `plugin.list` 的 `has_settings_ui`、启用状态与 `ui.settings` 权限生成入口，入口名取插件标题（如「计价器」），宿主 `PluginSettingsHost` 按 `plugin:<id>` 通用加载 `ui/index.js`，不再硬编码计价器页签或标题；计费权限未允许时入口仍显示，插件页只读并提示去开权限（`pricing.access`/只读 `pricing.state`）。新增 `plugin.reload` RPC、`plugins-reload` IPC、`reload()` 桥接与 Plugins 页「重新加载插件」按钮：从 `source_path` 重新复制并原子切换、重新激活、清空界面模块缓存，实现插件热替换。 | TL20261228T065222 |
| TDe4c9a7b2-6d1f-4f3a-9c8b-5a2e7d1c3f60 | Android 式使用时授权弹框 | `ask` 模式接入真实授权流程：sidecar 对需权限的计价写操作返回 `permissionRequest`；主进程 `runPluginCall` 转发渲染层，渲染层弹出「拒绝 / 仅此一次 / 总是允许」模态框（60 秒超时拒绝），按结果拒绝、带 `approval:"once"` 重试或先写为 `allow` 再重试；preload 新增 `onPermissionRequest`/`respondPermission`，主进程新增 `plugins-permission-response`。`pricing.access` 返回 `mode`；`pricing.state` 在启用后始终可读；插件界面每次进入重新查询权限模式，修复允许权限后仍显示只读提示的缓存问题；`ask` 时可编辑并提示保存会弹框，`deny` 时只读。 | TL20261228T065222 |
| TDb8a3d5e1-9c4f-4a7e-b2d6-1f0e9c8a7b50 | 全局共享状态与 MVVM 基类 | 新增 `src/core/shared_state.zig`（命名空间状态文件、拥有者写保护、revision 乐观锁、列表）与能力 `state.shared.read`/`state.shared.write`；sidecar 新增 `state.get/set/list/events` RPC，`state.set` 在 ask 模式下复用 Android 式授权弹框；主进程轮询事件日志并经 `plugin-state-changed` 推给渲染层，preload 暴露 `stateGet/stateSet/stateList/onStateChanged`；渲染层新增 `ViewModel` 与 `PluginStateClient` 类，插件通过 `host.state`/`host.ViewModel` 使用；计价器保存/加载后发布 `pricing.effective` 作为跨插件共享示例。 | TL20261228T065222 |
| TD7fadf22f-ff0d-4700-812c-e4253b623899 | 插件加载器与能力契约（父项） | MVP1–MVP4 已完成：侧车起停、能力目录只读展示、本地包管理界面均经 `preload` 窄桥与主进程 IPC 落地；`/api/plugins/<id>/ui/<asset>` 静态资源路由已在 FreeHand `server.py` 实现（单次资源票据校验、仅限已安装插件 `ui/` 目录），插件界面经同源动态 import 加载，不执行 `eval`。 | TL20261228T053134 |
| TDa23e597e-9872-461b-8882-92b948b91362 | 权限模式与插件市场界面改版 | 能力目录新增中文 `title`、`description` 并通过 `capabilities.get` 返回；插件清单新增可选中文 `title`、`description`。权限改为按插件持久化的三态模式 `allow / ask / deny`（`PluginRecord.modes`，写入 `state.json` 的 `modes`），默认能力默认 `allow`、敏感能力默认 `ask`；启用插件不再因权限未授予被拒绝，权限不足只限制行为：`plugin.setPermission` 切换模式时插件保持 active，定价桥梁在允许时应用、关闭或提示时撤销回原值。新增 `plugin.setPermission` RPC 与 `plugins-set-permission` IPC/`setPermission` 桥接。界面重做：Plugins 页为插件列表（中文名、简介、状态、启用胶囊开关），点击进入详情（说明、主开关、每项权限的中文名/说明与三态胶囊 `关闭 / 使用时提示 / 总是允许`、卸载）；新增 Permissions 页表格展示全部 12 项权限（不折叠未开放项），列为权限/说明/使用插件/胶囊开关，开关对使用该权限的全部已安装插件统一允许或关闭，点击插件名跳转详情。`plugin/price-manager` 补中文名与简介。验证：Zig 21 项单测（权限模式持久化、切换不改变运行状态、定价桥梁随模式生效/撤销、重启保持模式）；Electron smoke 报告权限表 12 行、`config.bridge.pricing` 中文标题「修改对话计费费率」、使用插件 1 个、开关 12 个，详情切到 Always allowed 后 `mode:"allow"`、启用 `active` 且授予含计费权限、停用 `installed`、卸载为空列表；退出无残留 sidecar。 | TL20261228T062722 |
| TDf96c466c-c52a-440c-8226-e11616221901 | MVP4 价格管理器最小闭环 | 新增声明式宿主半协议 `freehand-effects/1`（`src/core/host_effects.zig`）：sidecar 激活时读取 `host.entry` 计划，校验 `config.bridge.pricing` 授予后把固定 `pricing_per_token` 写入全局 `config.json` 与现有会话 `sessions/*/config.json`，保留其他字段；修改前把各目标原值备份到 `marketplace/effects/<id>.json`，失败自动回退，停用/卸载按备份恢复原值并删除备份，重启恢复启用态插件保留最初备份。FreeHand 本地补丁 `session.py` 的 `USER_SETTINGS` 加入 `pricing_per_token`，新会话从全局设置继承费率。新增示例插件包 `plugin/price-manager/`（manifest、host/effects.json、ui/index.js）。验证：Zig 21 项单测；curl 实测安装→未授拒启→授予启用写入全局与会话配置（保留原字段）→停用恢复原值（含原会话 0.5 费率）并删除备份；Python 校验 `new_config` 继承费率且 `Agent._rates()` 返回新费率；Electron smoke 用真实插件包完成界面闭环。`npm_audit` 与 `pyflakes` 因本机缺少对应工具未执行，session.py 通过 `py_compile`。 | TL20261228T061355 | Zig `plugin.list/status/install/...` 记录新增 `requires` 与 `consent_required`（sidecar 读取已安装清单计算）；主进程新增 `plugins-list/install/enable/disable/uninstall/pick-folder` IPC（固定方法、参数校验、令牌不下发）；`preload.js` 暴露 `window.freehand.plugins.{list,pickFolder,install,enable,disable,uninstall}`；`web/app.js` 的 Plugins 页新增 Installed 区块：从文件夹安装、启用（需确认能力在卡片下方逐项勾选后才可启用）、停用、卸载（确认对话框）、错误码中文映射与状态刷新；`web/app.css` 与 `web/i18n.js` 同步。Electron smoke 冒烟实测界面闭环：`installed → consent true → active（grants 含 config.bridge.pricing）→ installed → 空列表`。 | TL20261228T060953 |
| TD12c41a7e-a696-4227-9405-6ab425d67b69 | MVP2 能力目录只读展示 | 主进程新增 `plugins-capabilities` IPC 转发 `capabilities.get`（令牌与端口不下发渲染层），`preload.js` 增加 `window.freehand.plugins.capabilities()`；`web/app.js` 设置新增 Plugins 页，按 Interface/Configuration/Host/Model 分组只读展示 `catalog_version` 与 12 项能力（名称、绑定、Default/Needs approval/Not yet available 状态），加载失败显示错误与重试；`web/i18n.js` 补齐中文词条。Electron smoke（`FREEHAND_BIN` 指源码 CLI 以加载新 UI）报告 `tab:"plugins"`、12 张卡片与全部能力名。 | TL20261228T060733 |
| TD0d33f14f-1f87-4da5-8592-e2ce565e72bb | MVP1 侧车随 FreeHand 起停 | 新增 `desktop/plugin-sidecar.js`（随机回环端口、一次性令牌、`/health` 与 `capabilities.get` 握手、SIGTERM→SIGKILL 清理）；`main.js` 在 `app.whenReady` 拉起 sidecar 并经 `plugins-status` IPC 只读暴露状态快照，`before-quit` 与进程 `exit` 清理子进程；`preload.js` 暴露 `window.freehand.plugins.status()` 窄桥；sidecar 缺失或崩溃不影响主界面。`bun test` 3 项 + Electron smoke（`available:true, catalogVersion:fh-cap:1, capabilities:12`、退出后无残留）通过。 | TL20261228T060034 |
| TD01582afd-fc53-41e8-9c05-404408e4140a | Zig 0.17.1 技术探针 | 验证 `std.Io.net` loopback listen/accept、`std.http.Server`、`std.json` 解析与 `std.Io.Writer.Allocating` 序列化、`writeFile` + `renameAbsolute` 原子写；curl 实测 HTTP 请求/响应闭环。 | TL20261228T054220 |
| TDf94ead4a-eb97-4f95-b3d3-5aeb4e2e64cb | sidecar 领域模型与生命周期状态机 | Zig 实现 `CapabilityCatalog`（v0 目录、版本范围与授予解析）、`Manifest`、`PluginRecord`、`StateStore`（原子写 + 乐观锁）、`EffectScope`（逆序撤销）、`LocalSource`、`LifecycleManager`（install/enable/disable/update 回滚/uninstall/restore）；全部带中文注释、英文标识符（`src/core/`）。 | TL20261228T054220 |
| TD37835884-c6ca-4244-b5da-e19eca85b2f7 | sidecar loopback API 与本地包安装闭环 | 实现 `src/server/sidecar.zig` 与 `src/main.zig`：127.0.0.1 监听、一次性令牌校验（401）、`/health` 与 `/rpc`；RPC 覆盖 `capabilities.get`、`plugin.list/status/install/enable/disable/update/uninstall`；安装来源为本地目录包并校验目录哈希；实测编译、启动、重启恢复、停用与卸载闭环。 | TL20261228T054220 |
| TD90f79a64-e593-46a5-ba54-b3cb9c914bdf | headless 验收测试与不变量校验 | `zig build test` 18 项全绿：能力兼容/授予、清单校验、原子写与乐观锁、effect 逆序、需确认能力拒绝启用、不兼容能力拒绝、更新激活失败自动回滚、目录篡改进入 `error`、默认能力插件启停不改会话 `transcript.json`/`prompt.md`/`tool_specs.json`/`config.json` 哈希。 | TL20261228T054220 |
| TD7178f778-f3c2-425f-b7e8-85298417164c | 插件市场生命周期底座架构设计 | 形成 `docs/ARCHITECTURE.md` 与 `docs/CONTRACTS.md`：定义能力目录归属、索引格式 1、插件包与安装态、生命周期状态机、可逆 effect、单一写入者、能力授予策略、模块与验收不变量；作为后续全部开发的底座。 | TL20261228T053636 |
| TDb0113bd4-90a7-4de7-b377-bd8795ac3566 | 本地 FreeHand macOS 12 适配构建 | 将 `desktop/package.json` 与 `desktop/package-lock.json` 的 electron 定为 43.10.1；经 npmmirror 下载并缓存 Electron 二进制；绕开 electron-builder 在 Bun 下的 node_modules 遍历，从已解压 `Electron.app` 组装 ad-hoc 签名的 `desktop/dist/mac/Freehand.app`（`LSMinimumSystemVersion 12.0`）；smoke 与实际启动验证通过。 | TL20261228T053134 |
| TD1de0194e-2c2c-4245-807f-42fa27246fb2 | FreeHand-Custom 项目骨架与文档规范落地 | 建立项目根目录、`AGENTS.md` 进度看板与规范、`docs/Taolun.md`、`docs/Release.md`、`CHANGELOG`、`.gitignore`；补记本次讨论记录。 | TL20261228T053134 |

### 已发布

（无）

## 2. 讨论记录

存放于 `docs/Taolun.md`。每条记录包含 TaolunID、陈述句纪要、知识点提炼、`TodoIDs[]`。

## 3. 认知修正

> 格式：什么技术方向、版本号、认知纠正（陈述句、笔记重点）、TaolunID。

- Electron / 43.10.1 / Bun 1.4.3：electron-builder 26.18.0 在 Bun 下无依赖树 CLI，回退手工遍历 `node_modules`（7338 文件）耗时显著；复用已解压的 `Electron.app` 手工组装 .app 可将打包步骤收敛为文件复制与 ad-hoc 签名。TaolunID：TL20261228T053134
- Electron / 43.10.1 / npmmirror：官方 GitHub 二进制下载超时；设置 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 与 `ELECTRON_CUSTOM_DIR=43.10.1` 可从 CDN 获取同一官方 zip，SHA256 一致，实测约 4.5 MB/s。TaolunID：TL20261228T053134
- Electron / 43.10.1 / npm：electron 包本身不含 postinstall，Bun 安装依赖时不会下载 Electron 二进制，下载由 electron-builder 在打包阶段执行。TaolunID：TL20261228T053134
- FreeHand / 0.2.0 / `web/i18n.js`：项目存在基于字典的 UI chrome i18n 层，仅覆盖部分界面词条；`/context` 抽屉英文说明属于词条覆盖缺口，不是 i18n 架构缺失。TaolunID：TL20261228T053134
- FreeHand / 0.2.0 / `runtime/agent.py:1469`：`Agent._rates()` 读取会话 `config.json` 的 `pricing_per_token` 或 `~/.freehand/models.json` 的 `pricing`；内置 `PRICING` 与 `models.dev` 同步目录为美元静态单价，无积分、峰谷、日历与人民币口径。修改上述配置文件即可改变 `status_line` 计费，无需修改 `runtime/`。TaolunID：TL20261228T053134
- FreeHand / 0.2.0 / `status_line`：`Agent.status_line()` 硬编码 `$` 与 `cost_usd`，并通过 `append_note()` 进入 transcript；货币符号切换需要单独的本地格式开关。TaolunID：TL20261228T053134
- 插件界面 / ES 模块：把 `this.dom` 的类方法解构后裸调用会丢失 `this`，严格模式抛 `TypeError`；若在 `render()` 清空根节点之后抛错，表现为点击按钮无任何反应。正确写法是保留 `dom` 对象并调用 `dom.row()/dom.input()` 等。TaolunID：TL20261229T021500
- 宿主样式 / FreeHand 设置页：`dialog.settings :is(.card,.wb-field,…)` 与 `.wb-field input { width: 100% }` 的优先级高于普通的 `.pricer-form .wb-field` 规则，会给插件表单注入行卡片边框、拉宽复选框、挤压标签；插件样式必须书写为 `dialog.settings .pricer-form …` 级别的选择器并显式复位 `width/min-height/border/background`。TaolunID：TL20261229T021500
- 计价器 / pi-pricer v5 条件：单条规则条件取交集（有效期→排除日期→排除日历→包含日历→指定日期→星期→时段），规则间按 `createdAt` 后建覆盖先建；`createdAt` 需在同一毫秒内强制递增保证顺序；时区用系统 `/usr/share/zoneinfo`（`std.tz` 解析 TZif）换算本地日期/星期/分钟；时间窗价格由 sidecar 每 20 秒 tick 重发布，发布去重需忽略 `publishedAt`。TaolunID：TL20261229T021500
- FreeHand 上游合并 / 最小侵入：官方文件中只保留带 `[freehand-plugins hook]` 哨兵的单行钩子，插件代码全部放 FreeHand 新增文件或 FreeHand-Custom；同步上游用 `local/plugins` 分支 rebase + `scripts/sync_upstream.sh`（含 `check_hooks.py` 哨兵/锚点检查），冲突以上游为准重贴钩子。TaolunID：TL20261229T030649
- 用量计算下沉 / 性能：日志解析、时间分桶、费率与费用构成归一、按模型聚合放 Zig sidecar（`usage.query`），journal 按 mtime+size 缓存并做行关键字 Fast-path；页面 JS 只渲染紧凑 JSON（无需 WASM）。测试对比：缓存命中查询 ~4.5ms 中位数。TaolunID：TL20261229T034409
- 用量数据源：`sessions/<id>/log/journal.jsonl` 的 `model_call`/`cache_keepalive` 带每次调用 `ts`、模型、tokens 与 `cost_usd`，可做小时粒度与准确归日；`.state/meta.json` 只作无 journal 会话的回退。TaolunID：TL20261229T034409
- 用量面板接管 / CSP：插件不能注入内联 `<style>`（CSP `default-src 'self'`），样式用 `new CSSStyleSheet()` + `document.adoptedStyleSheets`；面板接管由 `ui.panel` 能力 + 清单 `ui.panels` + `workbench.js` 渲染钩子构成，返回空或异常自动回退官方页。TaolunID：TL20261229T031943
- 用量费用构成：会话 `meta` 只有累计 `cost_usd` 与 tokens；分项费用按 `plain = input - cached - written` 与会话费率估算后按比例缩放到 `cost_usd`，保证分项和等于总计（订阅/无费率时为 `null`）。TaolunID：TL20261229T031943
- 数据桥路径：计价器发布文件位于 `~/.FreeHand/pricing.json`（`~/.FreeHand` 目录由 sidecar 默认发布根决定，测试用 `FREEHAND_PRICING_PUBLISH_DIR` 覆盖）；读取集中在 `src/freehand/pricing_bridge.py`。TaolunID：TL20261229T030649
- 计费货币 / 只换单位不换算：货币设置存于计价数据与发布文件根 `currency`（`{code,symbol}`），FreeHand `published_currency()` 按 mtime 缓存读取符号，统一驱动状态栏/费用文案；关闭开关、停用插件或撤销计费权限即自动回到 `$`；设置 UI 放在插件管理详情页（仅对支持 `pricing.state` 的插件显示）。TaolunID：TL20261229T022500
- 插件架构 / pi-pricer v0.15.0 / deepseek-harness Cordis：扩展可分为模型面与 UI/配置面；Cordis 采用 host 半与浏览器半分工，浏览器半为受限纯 JS 求值。FreeHand 插件市场结构采用 Zig sidecar 作为 host 半、Electron 注入浏览器半，能力目录由宿主定义并发布，插件通过 `requires` 声明所需能力。TaolunID：TL20261228T053134
- 架构约束 / FreeHand 0.2.0：能力层级是默认策略，不是绝对禁令；默认只启用 UI 与配置能力，模型面能力在确有需求时显式开启。配置文件作为桥梁时，修改 `pricing_per_token` 不构成对内部实现的替换。TaolunID：TL20261228T053134
- 插件市场 / deepseek-harness 索引格式 1：索引是纯元数据清单，由离线生成器从 npm 包名与 Git 仓库采集；生成器只读取校验，不安装或执行包代码。安装使用精确版本（npm `name@version`、Git 固定 commit）并校验哈希，安装前需用户确认来源与能力请求。TaolunID：TL20261228T053636
- 插件生命周期 / FreeHand-Custom 架构 v1：生命周期状态必须有单一写入者（Zig sidecar），浏览器半与 Python 服务只发命令或读状态；多头写状态会造成安装态与运行态不一致。TaolunID：TL20261228T053636
- 插件生命周期 / FreeHand-Custom 架构 v1：可逆 effect 是热启停与热更新的前提；激活顺序为宿主半先于界面半，卸载顺序相反，更新失败原子回滚至上一可用版本。TaolunID：TL20261228T053636
- Zig / 0.17.1 / 标准库迁移：`std.heap.GeneralPurposeAllocator` 已移除，改用 `std.heap.DebugAllocator`；分配器类型为 `std.mem.Allocator`；`ArrayList.deinit` 需传分配器；数组转十六进制用 `std.fmt.bytesToHex`；文件系统走 `std.Io.Dir.cwd()`，`readFileAlloc` 上限参数为 `std.Io.Limit`（`.unlimited` / `.limited(n)`）；`deleteTree` 对不存在路径幂等；`std.json.Stringify.valueAlloc` 不能直接序列化 `StringHashMap`，需用 `std.json.Stringify` + `std.Io.Writer.Allocating` 手写。TaolunID：TL20261228T054220
- Zig / 0.17.1 / `std.Io.Threaded`：`.io()` 返回的 `Io` 内部 `userdata` 指向 `Threaded` 自身，结构体值拷贝后该指针失效，会在 `createFileAtomic` 等处触发 CSPRNG 崩溃；必须让 `Threaded` 地址稳定（堆分配或原地不移动）。TaolunID：TL20261228T054220
- Zig / 0.17.1 / `std.http.Server`：`req.readerExpectNone(...)` 会使 `req.head` 内字符串失效，读取请求体前必须先复制 `target` 与请求头值；请求体用 `readAllocShort` 读取（`readAllocAll` 会因定长读返回 `EndOfStream`）。TaolunID：TL20261228T054220
- 计价器 / 数据归属与发布：计价器是“规则制定与存储”插件，数据自持为扁平五集合（rates/calendars/rules/plans/models）并以不透明 `_id` 跨表引用，不嵌套；方案只引用规则，模型是顶层绑定记录。发布给 FreeHand 的是派生只读快照 `~/.FreeHand/pricing.json`（`freehand-pricing/1`），按 FreeHand 连接的 `connection_id + model` 命中，全局一份不分会话/项目；`provider` 为空即该模型关闭。TaolunID：TL20261228T065222
- 插件权限 / Android 式模型：关闭或“使用时提示”某项权限不应停用插件，只限制依赖该能力的行为（如计费桥梁不写入、界面入口不挂载）；权限模式必须按插件持久化且默认值来自能力目录，启用插件不能要求全部权限已授予。总权限表用胶囊开关批量调整用法，插件详情用三态胶囊单独配置。TaolunID：TL20261228T062722
- FreeHand / 0.2.0 / 全局设置继承：`session.new_config()` 只把 `USER_SETTINGS` 白名单中的键从 `~/.freehand/config.json` 复制进新会话配置；`pricing_per_token` 原不在白名单，写入全局设置不会进入新会话。本地补丁在 `session.py` 的 `USER_SETTINGS` 增加该键（不改 `runtime/`），现有会话配置由 sidecar 直接更新；运行中的会话需重载配置或重启服务后生效，新建会话立即继承。TaolunID：TL20261228T061355
- 宿主半效果 / 配置桥梁：配置修改类效果必须“先备份原值、再改目标”，备份按插件持久化到 `marketplace/effects/<id>.json`；重复启用保留最初原值，停用/卸载恢复原值而非简单删键，才能不覆盖用户原先的 `pricing_per_token`。修改 JSON 时不得直接改 `std.json.parseFromSlice` 返回的对象映射（其存储在解析 arena 中，扩容会触发 allocator 崩溃），应复制到自有 `ObjectMap` 再序列化。TaolunID：TL20261228T061355
- 插件界面 / 需确认能力：`plugin.list` 记录若只有 `grants`，界面无法知道插件声明了哪些需确认能力；由 sidecar 在序列化记录时读取已安装 `manifest.json` 附带 `requires` 与 `consent_required`，界面据此逐项勾选，授予仍以 `plugin.enable` 的 `grants` 为准。TaolunID：TL20261228T060953
- Electron / 43.10.1 / 插件目录选择：安装插件用独立 `dialog.showOpenDialog` IPC，不复用 `freehandDesktop.pickFolder`，避免把插件目录写入“上次工作文件夹”影响新会话。TaolunID：TL20261228T060953
- Electron / 43.10.1 / FreeHand 主进程：`app.exit()` 不会触发 `before-quit`/`will-quit`，子进程清理必须同时挂 `process.on("exit")` 同步终止；打包形态经 `process.resourcesPath/freehand/` 解析 sidecar，开发态经同级仓库 `../FreeHand-Custom/zig-out/bin/`，`FREEHAND_PLUGIN_SIDECAR` 可覆盖。TaolunID：TL20261228T060034
- 开发流程 / MVP 竖切：横向底座完成后按可演示、可验收的最小竖切推进：MVP1 侧车起停 → MVP2 能力目录只读展示 → MVP3 本地包管理界面 → MVP4 价格管理器最小闭环；每项列出“明确不做”，逐项提交与更新看板。TaolunID：TL20261228T060034
- Zig / 0.17.1 / 内存所有权：记录/清单的 `deinit` 释放全部自有字段，测试或调用方构造时须用 `initOwned`/`parse` 复制，不能塞静态字面量；effect 回调收到的 `Effect` 字符串仅在回调期间有效，需在回调内复制后保存。TaolunID：TL20261228T054220

- Electron / 43.10.1 / 沙箱 preload：`webPreferences.sandbox: true` 时 preload 的 `require` 只允许 `electron` 与有限内置模块，`require("./plugin-preload")` 会报 `module not found` 且整段 preload 失败；本地新增 preload 必须用 `session.defaultSession.setPreloads([...])` 在主进程附加注册（附加脚本同样在沙箱内执行，只能 `require("electron")`），官方 `preload.js` 无需改动。TaolunID：TL20261229T045000

- Zig / 0.17.1 / 会话投影：跨请求共享的大文本投影必须明确所有权与容量上限；用文件指纹（mtime+size）+ 追加偏移量增量解析可让活跃会话只读新增字节，配合原子 checkpoint 实现重启零日志读取。TaolunID：TL20261229T050500

- Zig / 会话索引 checkpoint：解析字段变化（新增事件币种、`cost_parts`）时须递增 `CHECKPOINT_VERSION` 让旧缓存失效重解析；仅靠文件指纹判断会让旧事件永久缺新字段（表现为用量视图「其他」占比偏高）。TaolunID：TL20261231T194100
- FreeHand / 计价优先级 / 计价器是选择性覆盖：显式配置（`pricing_per_token` 或发布条目）优先，未配置才透传上游回报费用，再退回内置美元价；费用构成优先用网关回传的 `cost_parts`，无分项才按本地费率估算。TaolunID：TL20261231T194100
- FreeHand / gateway usage / `usage.cost` 规范化为 `cost_usd` 且仅在无本地费率时兜底；网关回传需带 `cost_currency` 标记并在 `account()` 中优先于本地费率与内置价，展示符号按会话 `meta.cost_symbol` 覆盖。TaolunID：TL20261231T191657
- FreeHand / 0.2.0 / 历史分页与 DOM 内存：`HistoryIndex` 每页默认 32 轮/512KB，渲染器会把整页消息挂载到 `#log`；缩小每页窗口（10 轮/200KB）配合懒渲染与关闭即释放对话框/抽屉 DOM，比单做视口外懒渲染更能直接压低长会话 DOM 规模。TaolunID：TL20261229T053500

- 插件清单兼容有三个独立维度：`engines.freehand`（宿主版本）、`engines.running`（运行时版本）、`engines.catalog`（能力目录版本），分别校验；运行时版本常量集中在 `src/core/version.zig`。TaolunID：TL20270101T053500
- 插件集合不设索引与集合元数据：一级目录即插件，版本与最低运行时要求由目录内 `manifest.json` 自描述。TaolunID：TL20270101T053500

- 可卸载插件的宿主能力必须定义「无插件默认行为」：性能优化插件停用或卸载后全部优化关闭、回到官方原样。TaolunID：TL20270101T054500
- 性能插件的执行边界：插件只写配置与提供界面，实际挂载与卸载由运行时宿主适配层按配置执行；启动期参数类优化需标注「重启后生效」。TaolunID：TL20270101T054500

## 4. 开发规范

- 尽量使用 OOP 面向对象的模式来设计模块、拆分模块，同时融入编程界的设计模式来做架构。
- 如果有需要使用 MVC 的地方，则优先使用 MVC；如果不涉及 MVC，则使用 OOP 方式。
- 如果使用 TypeScript 语言，则使用 TS 的 class 来做面向对象。
- 如果使用 JS，请优先考虑使用 TS；不建议时，则使用 ESNext 语法 + Class 来实现 OOP 设计。
- 如果可以使用 switch，就不要使用多余的 if else。
- 如果可以使用三元运算，就不要使用 if else。
- 遇到 `if true` 场景，优先使用 if / else 做流程分断。
- 循环语句不应嵌套多层；最多 2 层，超过时拆分成函数压缩层级。
- 命名要有实际意义，不要定义多余无用的变量和常量。
- 每个类、变量、函数加入中文注释。
- 决不允许使用中文命名函数、变量等关键字，这是红线。
- 公共函数、公共类、公共方法单独抽离，方便其他模块公用与未来打包为工具包。
- 写代码时具备架构师思维，站在全局角度设计模块和衔接。
- 写文档时站在产品经理角度，用普通人能听懂的文案。
- 做 UI 时站在 UI 设计师角度考虑审美、交互、配色；避免不必要的辅助标签和说明，让布局本身发挥解释作用，少写说明书，多投入 UI/UX。
- 生成的代码要有良好的人类可阅读性，复杂繁琐则推倒重来。
- TS 项目根据情况写 `.d.ts` 文件；写清每个字段含义、每个模块职责、每个流程控制的原因。
- 发布 npm 包时，忽略 test 等与源码和 readme 无关的文件。
- `AGENTS.md` 不上传 GitHub，或加密后上传。
- 上传 GitHub 时优先使用本地 `gh` 命令行；通过 GitHub 发包到 NPM 时，在 GitHub Tokens 中添加 NPM Token 发布。

## 5. Release 版本更新记录

存放于 `docs/Release.md`。按版本号倒序记录：版本号、更新记录（书记员身份、陈述句、重点提炼、剔除情感语句和语气词）、`TodoLists[]`（此次发布状态的 TodoID 列表聚合）。

## 6. 备注

- TaolunID：时间戳格式唯一 ID，例如 `TL20261025T180900`；TL 为讨论前缀。
- TodoID：`TD` + UUID 确定唯一标识。
- CHANGELOG：只放最新版本发布内容，用于 GitHub Actions 发布 release，产品经理视角，去掉语气词。
- 开发流程：开发前先将对话按格式写入 `docs/Taolun.md`，并将对应计划放入【进度】的【计划中】；完成后移至【已完成】；测试验证后、发版前移至【已发布】，同时更新 `CHANGELOG` 与 `docs/Release.md`。


---

# 上游 FreeHand AGENTS 原文

# Rules for coding agents in this repository

Freehand itself loads this file into the first message of a session started here. Other agents that read `AGENTS.md`
do the same.

## Commands

```bash
uv sync --extra dev                                # set up
uv run pyflakes src tests .github/scripts          # lint; must print nothing
uv run pytest -q tests/test_runtime.py -k <name>   # targeted test (fast: run this while iterating)
uv run pytest -q tests/test_web_e2e.py --require-browser  # targeted real-browser test file
# Broad local core check (3 parallel shards, ~1.5-2 min); avoid single-threaded `pytest -q` (~15 min with Chrome):
uv run --no-sync python .github/scripts/ci.py parallel --shards 3 -- uv run --no-sync pytest -q --suite=core
```

While iterating locally, run `pyflakes` and only the directly affected test file(s); leave the full cross-OS and full
browser suite to GitHub CI rather than running single-threaded `uv run pytest -q` after every edit.

When changing `src/freehand/runtime/`, verify stdlib-only Python 3.9 imports:

```bash
uv run --no-project --python 3.9 python -I -c \
  "import sys; sys.path.insert(0, 'src/freehand/runtime'); import agent, providers, auth, shellenv, wsclient, calltrace"
```

When changing `desktop/`, run `python3 ../.github/scripts/npm_audit.py`, `npm run test:build-deps`, and
`npm run test:updates` inside `desktop/`.

## Layout

- `src/freehand/runtime/`: the agent loop and providers. Standard library only, and it must import on Python 3.9,
  because it is copied into benchmark containers. Do not add a dependency or 3.10+ syntax here
  (`from __future__ import annotations` is what makes the type hints work).
- `src/freehand/`: the command line and the interactive interface (prompt_toolkit, rich), Python 3.10+.
- `src/freehand/control.py`, `server.py`, `web/`: the browser interface (`freehand web`). Standard library and plain
  JavaScript, no build step and no dependency. `desktop/` is an Electron shell around it and holds no agent code.
- `src/freehand/mcp.py`: the MCP client behind `freehand mcp`. Servers are reached from bash; they are never turned
  into tools of the model.
- `src/freehand/prompt.md`: the system prompt.
- `tests/`: offline tests. `fakes.py` and `fake_providers.py` script the model APIs; `repl_driver.py` drives the
  interactive interface in a pseudo-terminal.

## Rules

- What the model sees (`prompt.md`, the tool descriptions in `tool_specs`, the status line, harness notes, the
  first message's context block in `session.context_block`) is not changed as part of another task. Ask first.
- Do not add a feature that decides something for the model: no plan mode, todo tool, sub-agent tool, automatic
  compaction or approval prompt.
- A change in behaviour comes with a test. Never call a real model API from a test.
- The version lives in four places that must match: `__version__` in `src/freehand/__init__.py`, `VERSION` in
  `src/freehand/runtime/agent.py`, `version` in `desktop/package.json`, and `desktop/package-lock.json`.
- Do not edit `CHANGELOG.md` in ordinary pull requests; maintainers update it at release time to avoid merge conflicts.
- Lines are at most 120 characters. Comments say why, not what.
- Never write credentials, tokens or the contents of `~/.freehand/auth.json` to a log, transcript or test fixture.
- Do not commit temporary debugging or reproduction artifacts (such as local `reproductions/` scripts or screenshots).
- After implementing a feature and verifying that its tests pass, commit your changes for that feature.
- Commit only your own changes; leave unrelated or pre-existing changes untouched unless explicitly asked to
  include them.
- Do not push or tag unless asked.
