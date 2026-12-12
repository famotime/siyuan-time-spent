# 重构计划

> 说明：上一轮重构（v0.9.2，`RF-001` ~ `RF-009`）已全部完成并随提交 `bf180cb` 收尾归档。本计划基于当前 **v0.9.3**（commit `48b13c9`）全仓代码分析生成，聚焦后续演进引入的新模块与遗留复杂度热点。

## 1. 项目快照

- 生成日期：2026-12-12
- 范围：`siyuan-time-spent` v0.9.3 全仓（入口 / 核心逻辑 / Composables / 视图组件 / 测试）
- 目标：消除日期解析时区偏移与 SQL 拼接安全隐患，收敛 `Dashboard.vue` / `CalendarView.vue` / `FocusPanel.vue` 的超大组件与重复模板逻辑，补齐 `ai-service` / `title-cache` / `storage` 等核心工具模块自动化测试覆盖。
- 文档刷新目标：`docs/project-structure.md`、`README.md`、`AGENTS.md`
- 基线状态（2026-12-12 实测）：
  - `pnpm typecheck`：通过
  - `pnpm check:sfc`：35 个 SFC 脚本全部通过
  - `pnpm test:pomodoro`：18 个测试文件，177 个用例全部通过

## 2. 架构与模块分析

| 模块 | 关键文件 | 当前职责 | 主要痛点 | 测试覆盖情况 |
| --- | --- | --- | --- | --- |
| 入口与生命周期 | `src/index.ts`(664)、`src/main.ts` | 插件启动/卸载、API 旋钮注册、灵犀中枢总线工具、顶栏/底栏挂载、CustomEvent 调度 | 结构已较清晰，但与 `Dashboard`/`useScopeData`/`useFocusGoal` 间缺少轻量类型接口约束，下游存在多处 `(plugin as any)` | 仅 `lunaria-tools.ts` 有 20 个纯函数单测；入口生命周期无单测 |
| 数据存储与检索 | `src/utils/storage.ts`(316)、`src/utils/title-cache.ts`(214)、`src/utils/daily-note.ts`(120)、`src/utils/task-plan.ts`(97) | 按日分片持久化、SQL 批量标题元数据缓存、日记自动归档、拾事任务排期块解析 | ① `storage.ts:89-90` 与 `ManualLogModal.vue:254` 直接用 `new Date("YYYY-MM-DD")`（UTC 解析），负时区下本地日期前移 1 天；② `daily-note.ts:15,101` 与 `CalendarView.vue:714` SQL 拼接未转义单引号；`title-cache.ts:69` 删引号而非转义 `''`；③ `title-cache.ts:98-166` 单条 `getBlockByID` 降级与异常兜底重复两遍 | `data.test.ts` 测部分 storage；`task-plan.test.ts` 4 用例；`title-cache.ts` 与 `daily-note.ts` 零单测 |
| AI 复盘服务 | `src/utils/ai-service.ts`(292)、`src/utils/ai-export.ts`(71)、`src/components/AiSummaryModal.vue`(451) | OpenAI 兼容 SSE 流式复盘、中英双语 Prompt 生成、Markdown 复盘保存为思源文档 | ① `ai-service.ts:57-157` 中英文 `buildPrompt` 镜像重复约 100 行，且含死方法 `formatDuration`（160-162 行）；② `signal` 监听未在 `finally` 移除；③ `AiSummaryModal.vue` 未传 `AbortSignal` 取消进行中请求，且与 `daily-note.ts` 重复「查可用笔记本 + 建文档」流程及手拼日期 | `ai-service.ts` 与 `ai-export.ts` 零单测 |
| 番茄钟与极简小窗 | `src/utils/pomodoro.ts`(669)、`src/utils/mini-window.ts`(364)、`src/components/Pomodoro/FocusPanel.vue`(768)、`StatusBarTimer.vue`(397)、`usePomodoroPresenter.ts`(189) | 状态机、走时基线采样、Electron/DOM 极简小窗、表盘与面板编排 | ① `mini-window.ts:279-310` 重复实现 `getDisplayText` 与 `isDark` 检测（未复用 `detectDarkMode()`）；② `FocusPanel.vue:370-424` 拖拽与重定位夹紧逻辑重复；③ `StatusBarTimer.vue:115-116` 硬编码禁用 `smartEnabled`/`interruptionEnabled`，但 `useSmartDuration.ts`、FocusPanel/ReadyPanel props 与 `pomodoro.ts` 打断记录链路仍在；④ `pomodoro.ts` `finishEarly`/`reset` 重置代码重复 | 番茄钟目录共 8 个测试文件覆盖主路径；`mini-window.ts` 的显示/主题口径与拖拽定位未单测 |
| 看板与日历视图 | `src/components/Dashboard.vue`(1682)、`src/components/CalendarView.vue`(1127)、`src/components/Charts.vue`(616)、`src/components/HeatmapView.vue`(444)、`src/components/ManualLogModal.vue`(343) | 桌面/移动看板、日/周/月时间轴与排期叠加、ECharts 图表、年热力图、手动补录 | ① `Dashboard.vue` 1682 行：桌面/移动模板重复、大量手写内联 `<svg>`、周期标题逻辑重复、`showToast` 定时器未清理；② `CalendarView.vue` 1127 行：`monthCells` 75 行重复构造、`showBlockTooltip` 绕过 `title-cache` 直接发未转义 SQL 且有竞态风险、周视图滚动未读周日志、硬编码 `'线下'`/`'补录'`；③ `ManualLogModal.vue` 硬编码快捷按钮中文且时间解析有 UTC 风险 | `calendar-layout.test.ts`、`stats.test.ts`、`use-scope-data.test.ts`、`use-focus-goal.test.ts`、`use-theme-mode.test.ts`、`css-isolation.test.ts`；视图核心辅助逻辑缺测试 |
| 工具与配置体系 | `src/utils/format.ts`(64)、`src/utils/setting.ts`(518)、`src/utils/settings-schema.ts`(617)、`package.json` | 公共格式化、声明式设置面板、构建/测试脚本 | ① `package.json` 仅有 `test:pomodoro` 无通用 `test` 别名；② 多个组件残留单行 `formatDuration` 包装与硬编码中文（未走 `i18n`） | `format.test.ts`(11)、`settings-schema.test.ts`(23)、`i18n.test.ts`(1) |

## 3. 按优先级排序的重构待办

| ID | 优先级 | 模块/场景 | 涉及文件 | 重构目标 | 风险等级 | 重构前测试清单 | 文档影响 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| RF-010 | P0 | 日期本地解析与 SQL 安全/缓存收口 | `src/utils/format.ts`、`src/utils/storage.ts`、`src/utils/daily-note.ts`、`src/utils/title-cache.ts`、`src/components/ManualLogModal.vue`、`src/components/CalendarView.vue` | ① 新增 `parseDateKeyLocal` 纯函数替换 `storage.ts:89-90` 与 `ManualLogModal.vue:254` 的 `new Date("YYYY-MM-DD")`（消除负时区偏差）；② 提取 SQL 字面量转义函数，修复 `daily-note.ts:15,101`、`title-cache.ts:69`、`CalendarView.vue:714` 的未转义/删引号问题；③ `CalendarView.vue` Tooltip 路径优先读 `getDocMeta(log.docId)` 并在异步补全时加悬停目标守卫，避免绕过缓存与竞态覆写；行为不变式：正时区（UTC+8）日期范围/补录/SQL 结果与既有行为一致 | 中高 | - [x] `tests/format.test.ts` 新增 `parseDateKeyLocal` 与 `escapeSqlLiteral` 边界用例；- [x] 新增/补充 `storage.test.ts`（`loadLogsForDateRange` 与 `deleteLog`）；- [x] 新增 `tests/daily-note.test.ts`（SQL 转义与归档逻辑）；- [x] 运行全套 `pnpm test:pomodoro` + `pnpm typecheck` | `docs/project-structure.md`：更新 `format.ts` 函数说明；`README.md`：无 | done |
| RF-011 | P0 | AI 复盘健壮性、取消控制与双语模板收敛 | `src/utils/ai-service.ts`、`src/components/AiSummaryModal.vue`、`src/utils/daily-note.ts`（或共享思源建档 helper） | ① `AiSummaryModal.vue` 引入 `AbortController`，弹窗关闭或重新生成时主动中止在途 SSE 请求并忽略陈旧回调；② `ai-service.ts` 在 `finally` 清理外部 `signal` 监听，删除死方法 `AIService.formatDuration`，并将中英双语 `buildPrompt` 收敛为表驱动模板；③ 提取「查找开放笔记本并创建文档」共享 helper，供 `daily-note.ts` 与 `AiSummaryModal.vue` 共用，并统一用 `formatDateKey`；行为不变式：Prompt 内容语义、SSE 解析与保存文档结果不变 | 中 | - [x] 新增 `tests/ai-service.test.ts`（`normalizeEndpoint`、中英 `buildPrompt` 有无目标、`generateSummary` 错误/SSE 流式/JSON 回退/AbortSignal）；- [x] 运行 `pnpm test:pomodoro` + `pnpm typecheck` + `pnpm check:sfc` | `docs/project-structure.md`：更新 `utils` 共享建档说明；`README.md`：无 | done |
| RF-012 | P1 | 日历视图拆分与周/月计算纯函数化 | `src/components/CalendarView.vue`、`src/utils/calendar-layout.ts`（或新增 `src/utils/calendar-grid.ts`） | ① 从 `CalendarView.vue` 抽出月历 42 格构建 `buildMonthCells`、Tooltip 汇总计算、周视图最早记录滚动目标计算为纯函数；② 提取共享日期块渲染子组件/辅助逻辑，减少日/周视图重复模板；③ 修复 `autoScrollToActiveTime` 在周视图仅看单日的局限；行为不变式：日/周/月视图展示、排期叠加、双向高亮与删除交互不变 | 中高 | - [x] 扩充 `tests/calendar-layout.test.ts`：覆盖 `buildMonthCells`（42 格、非本月补齐、topDocs 排序）、周/日汇总统计、滚动目标时间计算；- [x] 新增 `CalendarView` 组件交互单测（挂载、模式切换、计划块点击）；- [x] 全套 `pnpm test:pomodoro` + `pnpm check:sfc` | `docs/project-structure.md`：更新日历组件与布局工具映射；`README.md`：无 | done |
| RF-013 | P1 | 看板 `Dashboard.vue` 模块化瘦身与类型边界强化 | `src/components/Dashboard.vue`、新增子组件（如 `FocusGoalCard.vue` / `DashboardKpiGrid.vue` / `DashboardMobileNav.vue`）、新增 `src/utils/period.ts`、调整 `useScopeData.ts` / `useFocusGoal.ts` / `types/` | ① 抽出周期标题与图表日期标签纯函数（消除 `currentPeriodLabel`/`calendarSectionTitle` 重复）到 `utils/period.ts`；② 将 `Dashboard.vue`（1682 行）的专注目标卡片、KPI 网格、移动端底部导航/Tab 内容拆分为职责清晰的局部子组件，并替换可复用的手写 SVG 为 `LucideIcon`；③ 修复 `showToast` 定时器清理与防抖覆盖问题；④ 定义清晰的插件能力接口替代跨文件 `(plugin as any)` 强转；行为不变式：桌面/移动布局、快捷键、导出、目标持久化行为完全不变 | 中 | - [x] 新增 `tests/period.test.ts`（日/周/月/年标题与标签，中英文、跨年周）；- [x] 组件与 composable 回归测试 + `pnpm typecheck` + `pnpm check:sfc` + `pnpm build` | `docs/project-structure.md`：刷新 `Dashboard` 子组件与 `utils/period.ts`；`README.md`：无 | done |
| RF-014 | P1 | `title-cache.ts` 降级路径去重与测试补全 | `src/utils/title-cache.ts` | ① 抽出 `fetchSingleDocMetaFallback(id)` 合并 `flushBatch` 中重复两遍的单条 `getBlockByID` 降级与异常兜底逻辑；② 支持注入查询依赖或暴露可重置状态接口以便单测；行为不变式：批量查询、10ms 防抖合批与兜底元数据结构完全不变 | 中低 | - [x] 新增 `tests/title-cache.test.ts`：覆盖 `parseTags`、SQL 批量命中、部分未命中单条回退、SQL 异常整批降级、防抖合并；- [x] 全套 `pnpm test:pomodoro` + `pnpm typecheck` | `docs/project-structure.md`：更新 `title-cache.ts` 备注；`README.md`：无 | done |
| RF-015 | P2 | 番茄钟与极简小窗去重及禁用链路决策清理 | `src/utils/mini-window.ts`、`src/utils/pomodoro.ts`、`src/components/Pomodoro/FocusPanel.vue`、`src/components/Pomodoro/StatusBarTimer.vue`、`src/components/Pomodoro/composables/usePomodoroPresenter.ts`（视确认结果涉及 `useSmartDuration.ts`、`ReadyPanel.vue`） | ① `mini-window.ts` 复用 `detectDarkMode()` 与共享 `formatPomodoroDisplayText` 纯函数（与 `usePomodoroPresenter.ts` 统一）；② `FocusPanel.vue` 抽出拖拽/定位边界夹紧逻辑到 composable（`usePanelPosition.ts`）；③ 合并 `pomodoro.ts` 中 `finishEarly` 与 `reset` 的公共复位逻辑；④ **待确认**：清理 `StatusBarTimer.vue` 中已硬编码关闭的 `smartEnabled` / `interruptionEnabled` 死链路（或确认保留）；行为不变式：表盘/小窗显示、拖拽、状态机转换不变 | 低 | - [x] 新增极简小窗显示文本/主题口径与面板边界夹紧纯函数测试；- [x] 现有 `tests/pomodoro/*`（8 个文件）全量通过 + `pnpm check:sfc` + `pnpm build` | `docs/project-structure.md`：更新 Pomodoro composables 与 `mini-window.ts`；`README.md`：无 | done |
| RF-016 | P2 | i18n 硬编码收敛与构建脚本规范化 | `src/components/CalendarView.vue`、`src/components/ManualLogModal.vue`、`src/utils/task-plan.ts`、`src/utils/title-cache.ts`、`src/i18n/zh_CN.json`、`src/i18n/en_US.json`、`package.json` | ① 将组件与工具中残留的硬编码中文（`'线下'`、`'补录'`、补录快捷时长标签、`'未命名任务'`、默认/未知笔记本名称）迁移到双语词典；② 在 `package.json` 增加 `"test"` 脚本别名指向 Vitest（保留 `"test:pomodoro"` 兼容）；行为不变式：中文界面文案零变化，英文界面补齐翻译 | 低 | - [x] `tests/pomodoro/i18n.test.ts`（双语键对齐校验）；- [x] 全套测试 + `pnpm typecheck` + `pnpm check:sfc` + `pnpm build` | `docs/project-structure.md` / `README.md` / `AGENTS.md`：同步测试命令与最新用例数 | done |

优先级说明：
- `P0`：存在正确性/时区/SQL 安全隐患或高影响健壮性缺陷，优先执行
- `P1`：高复杂度大文件拆分与核心模块测试覆盖补齐，放在 `P0` 之后
- `P2`：低风险去重、死链路收口与工程规范一致性优化，最后执行

状态说明：
- `pending`
- `in_progress`
- `done`
- `blocked`

## 4. 执行日志

| ID | 开始日期 | 结束日期 | 验证命令 | 结果 | 已刷新文档 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| RF-010 | 2026-12-12 | 2026-12-12 | `npx vitest run tests/format.test.ts tests/storage.test.ts tests/daily-note.test.ts tests/task-plan.test.ts` (24/24)；`pnpm test:pomodoro` (186/186)；`pnpm typecheck`；`pnpm check:sfc` (35 SFC) | pass | 无（终稿统一刷新） | 新增 `parseDateKeyLocal` / `escapeSqlLiteral` 修复负时区日期偏差与 SQL 单引号未转义问题；`CalendarView` Tooltip 复用 `getDocMeta` 缓存并加竞态守卫 |
| RF-011 | 2026-12-12 | 2026-12-12 | `npx vitest run tests/ai-service.test.ts tests/daily-note.test.ts` (8/8)；`pnpm test:pomodoro` (192/192)；`pnpm typecheck`；`pnpm check:sfc` (35 SFC) | pass | 无（终稿统一刷新） | `ai-service.ts` 双语模板表驱动去重、清理 `formatDuration` 与外部 `AbortSignal` 监听；`AiSummaryModal` 支持取消与竞态守卫；`createDocInOpenNotebook` 共享建档 |
| RF-012 | 2026-12-12 | 2026-12-12 | `npx vitest run tests/calendar-layout.test.ts tests/calendar-view.test.ts` (13/13)；`pnpm test:pomodoro` (199/199)；`pnpm typecheck`；`pnpm check:sfc` (38 SFC) | pass | 无（终稿统一刷新） | 抽出 `buildMonthCells`/`computeActiveScrollTarget`/`computeDocScopeSummary`/`getDocColor`/`isPomodoroLog` 纯函数；拆分 `CalendarMonthView`/`CalendarTimeBlock`/`CalendarTooltip` 子组件（CalendarView 1134→约 650 行），修复周视图滚动对齐范围 |
| RF-013 | 2026-12-12 | 2026-12-12 | `npx vitest run tests/period.test.ts tests/composables/use-scope-data.test.ts tests/composables/use-focus-goal.test.ts` (18/18)；`pnpm test:pomodoro` (203/203)；`pnpm typecheck`；`pnpm check:sfc` (41 SFC) | pass | 无（终稿统一刷新） | 新增 `utils/period.ts` 与 4 用例；拆出 `FocusGoalCard`/`DashboardKpiGrid`/`DashboardMobileNav`（Dashboard 1682→1309 行）；修复 `showToast` 定时器清理；消除跨文件 `(plugin as any)` |
| RF-014 | 2026-12-12 | 2026-12-12 | `npx vitest run tests/title-cache.test.ts` (4/4)；`pnpm test:pomodoro` (207/207)；`pnpm typecheck`；`pnpm check:sfc` (41 SFC) | pass | 无（终稿统一刷新） | 抽出 `applyDocMeta`/`fetchSingleDocMetaFallback` 合并重复降级逻辑；新增 `resetTitleCache` 与 4 个单测用例 |
| RF-015 | 2026-12-12 | 2026-12-12 | `npx vitest run tests/pomodoro/mini-window.test.ts tests/pomodoro/panel-position.test.ts tests/pomodoro/panels.test.ts` (30/30)；`pnpm test:pomodoro` (210/210)；`pnpm typecheck`；`pnpm check:sfc` (41 SFC) | pass | 无（终稿统一刷新） | `mini-window.ts` 复用 `detectDarkMode()` 与共享 `formatPomodoroDisplayText`；抽出 `usePanelPosition`（FocusPanel 768→651 行）；`pomodoro.ts` 合并 `resetCoreTimers`；保留 `smartEnabled`/`interruptionEnabled` 链路以兼容既有测试 |
| RF-016 | 2026-12-12 | 2026-12-12 | `npx vitest run tests/pomodoro/i18n.test.ts` (2/2)；`pnpm test` (211/211)；`pnpm typecheck`；`pnpm check:sfc` (41 SFC)；`pnpm build` | pass | `docs/project-structure.md`、`README.md`、`AGENTS.md` | 补齐 5 个遗漏 i18n 键并迁移 9 处硬编码中文；扩展 `i18n.test.ts` 覆盖全仓 `src/`；`package.json` 新增 `pnpm test` 别名 |

## 5. 决策与确认

- 用户批准的条目：RF-010 ~ RF-016 全部（2026-12-12 用户指令「全部执行」）
- 延后的条目：无
- 阻塞条目及原因：无
- 决策记录：
  1. **RF-015 禁用链路处理**：鉴于 `tests/pomodoro/panels.test.ts` 仍测试 `smartEnabled`/`interruptionEnabled` props 且用户未单独指定删除功能代码，本轮仅完成 `mini-window.ts`/`usePomodoroPresenter.ts`/`FocusPanel.vue`/`pomodoro.ts` 的去重与抽取，保留既有链路接口以保证向后兼容。

## 6. 文档刷新

- `docs/project-structure.md`：已刷新（2026-12-12）。同步补入 `task-plan.ts`、`period.ts`、`DeviceBadge.vue`、`LucideIcon.vue`、`Dashboard/`（3 个子组件）、`Calendar/`（3 个子组件）、`usePanelPosition.ts` 与全部 25 个测试文件 / 211 个用例映射及 `pnpm test` / `pnpm check:sfc`（41 SFC）说明。
- `README.md`：已刷新（2026-12-12）。更新「🛠️ 开发」小节中的 `pnpm test` 命令说明、25 个测试文件 / 211 个用例数及 41 个 SFC 体检说明。
- `AGENTS.md`：已刷新（2026-12-12）。在保留原 `Reference Projects` 约束的基础上新增精简的 `Project Overview` 与 `Verification Commands` 速览。
- 最终同步检查：全部 7 个条目 `RF-010` ~ `RF-016` 状态均为 `done`，执行日志与文档状态已同步。

## 7. 下一步

1. ~~用户按条目 ID 批准本计划~~（已批准：`RF-010` ~ `RF-016` 全部，2026-12-12）
2. ~~按 `P0 -> P1 -> P2` 顺序逐项执行获批条目并完成测试验证~~（7/7 已完成）
3. ~~刷新 `docs/project-structure.md`、`README.md` 与 `AGENTS.md` 并回写本计划~~（已完成）
4. 等待用户审阅 diff 与验证结果，确认后再按规范创建本地 commit。
