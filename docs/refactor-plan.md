# 重构计划

## 1. 项目快照

- 生成日期：2026-11-09
- 范围：siyuan-time-spent v0.9.2 全仓（入口 / 核心逻辑 / UI / 测试）
- 目标：清除 AFK 死链路与已知缺陷，提升核心计时与设置模块的可测性与可维护性，消灭跨组件重复逻辑；全程行为不变式受测试保护。
- 文档刷新目标：`docs/project-structure.md`（新建）、`README.md`
- 基线状态（2026-11-09 实测）：
  - `pnpm typecheck` 通过
  - `pnpm test:pomodoro` 68/68 通过（6 个测试文件）
  - 工作区存在一批未提交改动（精简番茄钟设置项：移除离桌守卫/打断记录/智能时长/达成时刻/快捷键/滚轮微调/自动休息/小窗置顶 8 个设置项及关联逻辑），改动自洽、测试全绿，作为本次重构基线。

## 2. 架构与模块分析

| 模块 | 关键文件 | 当前职责 | 主要痛点 | 测试覆盖情况 |
| --- | --- | --- | --- | --- |
| 插件入口 | `src/index.ts`(696) | 生命周期、平台探测、API 旋钮/灵犀总线注册、设置持久化 | ① `registerToLunariaBus` 约 230 行 execute 内联统计实现（SQL 拉标题与 title-cache.ts 重复）；② `pauseOrStopTimer` 硬编码 `elapsed = 25` 假数据且 `stop` 方法经 `as any` 调用不存在；③ `getFocusStats` 无 execute 分支，落入兜底返回硬编码"145 分钟/5 次"；④ AI 本地配置映射在 `registerToApiSwitch` 与 `getActiveAiConfig` 重复两抄 | 无 |
| 计时追踪 | `src/utils/tracker.ts`(270) | 文档切换会话切分、闲置扣除、窗口失焦结清、落盘 | **缺陷**：`start()` 用 `.bind(this)` 注册监听，`stop()` 用新的 `.bind(this)` 注销（`src/utils/tracker.ts:52-60, 111-120`），引用不同导致 `eventBus.off` 与 4 个 `removeEventListener` 全部失效，插件卸载后仍监听事件 | 无（核心路径零测试） |
| 番茄钟引擎 | `src/utils/pomodoro.ts`(696) | 状态机（idle/running/paused/break）+ 20+ 响应式 ref + 墙钟采样 + 落盘 | AFK 守卫链路残留：`probeAfk()` 已被清空为注释，但 `afkFrozen/afkIdleSeconds/afkReturn` refs、`afkFreezeProgress/afkFreezeElapsedMs/afkArmedAt/AFK_GRACE_MS` 字段、`armAfk()`、缩进损坏的 `commitAfk()`、`getFrozenProgress()`、`dismissAfkReturn()`、无调用方的 `enterBreak()`、`uiPhase` 与 `computeTimeBasis` 的冻结分支全部仍在；无导出纯函数，`computeRawProgress/computeTimeBasis/wallElapsedMs` 为天然纯函数候选 | 68 个测试覆盖状态机主路径（data/motion/panels/stage/mini-window） |
| 设置面板 | `src/utils/setting.ts`(1530) | 设置项 DOM 构建、分组卡片化、Tooltip、AI 接管热更新、内联样式 | ① `buildSetting()` 约 650 行巨型方法，22 个 addItem 手工 DOM 构建；辅助方法 `buildNumberSetting/buildSwitchSetting` 采用率仅 4/19，7 个手写开关、4 个手写数字框、3 个手写下拉、5 个手写 AI 文本框；② 手写项不发 `pomodoro-config-changed` 广播、helper 恒发，行为不一致；③ `categorizeSettings()` 约 320 行，描述字典（994-1026）与 buildSetting 传入 description 双份维护；④ `injectSettingsPanelStyles()` 约 280 行 CSS 字符串内联；⑤ `open()` 用 50 次 × 50ms 轮询等锚点 | 无 |
| 数据存储 | `src/utils/storage.ts`(318) | 按日 JSON 分片（含 `_mobile`）、Map 缓存、并发池范围加载 | 设计良好；`deleteLog`/`loadLogsForDateRange` 并发池与缓存失效未测 | 部分（data.test.ts 152-350） |
| 标题缓存 | `src/utils/title-cache.ts`(214) | 模块级全局单例，批量 SQL 拉标题，10ms 防抖 | 模块级单例不可注入，难测试 | 无 |
| 视图 UI | `src/components/Dashboard.vue`(1889)、`CalendarView.vue`(1090)、`Charts.vue`(679)、`HeatmapView.vue`(453) | 看板 / 日历 / 图表 / 热力图 | Dashboard 混杂主题检测、移动导航、专注目标 CRUD（localStorage+saveData 双写）、AFK 归因弹窗、导出、KPI computed、带竞态守卫的 scope 加载、全局快捷键；桌面/移动模板重复 KPI 卡片；CalendarView 内含 ~105 行纯布局算法；Charts `barOption` 一个 computed 内 3 份近似 option | 无 |
| 公共格式化 | 散落各组件 | 日期/时长格式化 | `formatDateKey` 4 抄（Dashboard:1111、CalendarView:426、HeatmapView:168、storage.ts:15）；`formatDurationI18n` 包装 8 抄；mm:ss 格式化 4 套；"周一日期"计算 12 处；按文档聚合时长 reduce 循环 5 抄（ai-service/ai-export/daily-note/Charts/Dashboard） | 无 |
| 主题检测 | Dashboard:975-998 / Charts:132-169 / main.ts:36-48 / mini-window.ts:64-80 | 监听主题类变化 | 4 套独立 MutationObserver 实现 | 无 |
| 死代码 | `src/kernel.ts`(89)、`src/utils/index.ts` 的 `getDomByVueComponent` | — | kernel.ts 为脚手架 demo，src 内零引用、不在 vite 构建入口；`getDomByVueComponent` 全库无引用 | — |
| 死设置链 | `src/models/Settings.ts` | — | `afkPromptThresholdMinutes`、`dailyNoteAutoTime` 已声明但全库无消费者；`tracker.updateAfkThreshold` 无人调用（断链的"离桌归因阈值"功能） | — |

正面先例：`src/components/Pomodoro/composables/usePomodoroPresenter.ts` 已是"视图模型 composable + 薄组件"的成熟拆分模式，Dashboard/CalendarView 可照此推进。

## 3. 按优先级排序的重构待办

| ID | 优先级 | 模块/场景 | 涉及文件 | 重构目标 | 风险等级 | 重构前测试清单 | 文档影响 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| RF-001 | P0 | 计时追踪：事件解绑缺陷修复 | `src/utils/tracker.ts`、新增 `tests/tracker/tracker.test.ts` | 在字段中缓存 bound handler 引用，`start()` 注册与 `stop()` 注销使用同一引用；行为不变式：文档切换/窗口失焦/可见性结清的追踪行为完全不变，仅"卸载后彻底解绑"被修正 | 低 | - [x] 新增测试：`stop()` 后 switch-protyle 事件不再切换会话；- [x] `stop()` 后 window blur/visibilitychange/pagehide 不再触发结清；- [x] `eventBus.off` / `removeEventListener` 收到与注册时相同的引用；- [x] 现有 68 测试回归 | `docs/project-structure.md`：tracker 职责补充说明；`README.md`：无 | done |
| RF-002 | P0 | 番茄钟：AFK 死链路整体清除 + 计时纯函数抽出 | `src/utils/pomodoro.ts`、`src/components/Pomodoro/composables/usePomodoroPresenter.ts`、`src/components/Pomodoro/panels/RunningPanel.vue`、`src/components/Pomodoro/FocusPanel.vue`、`src/components/Pomodoro/StatusBarTimer.vue`、`src/i18n/zh_CN.json`、`src/i18n/en_US.json`、`tests/pomodoro/*` | ① 删除 AFK 数据链：afkFrozen/afkIdleSeconds/afkReturn refs、afkFreeze* 字段、AFK_GRACE_MS、armAfk()、空壳 probeAfk()、commitAfk()、getFrozenProgress()、dismissAfkReturn()、死代码 enterBreak()（无调用方）；② 删除 uiPhase/computeTimeBasis/presenter 的冻结分支与"欢迎回来"UI（probeAfk 清空后永不触发，行为零变化）；③ 将 `computeRawProgress/computeTimeBasis/wallElapsedMs` 等抽出为可测纯函数；行为不变式：倒计时/正计时/休息/暂停/提前完成/重置、墙钟休眠恢复对齐、落盘记录格式完全不变 | 中低 | - [x] 基线：现有 68 测试在删除前全部通过；- [x] 新增纯函数测试：computeRawProgress 边界（0/越界/暂停）13 个用例（`tests/pomodoro/progress.test.ts`）；- [x] 新增测试：专注完成直接进入 break 就绪态（既有 data.test.ts 用例覆盖）；- [x] 删除后全套回归 86 用例 | `docs/project-structure.md`：pomodoro 模块去 AFK 说明；`README.md`：无（AFK 守卫功能在上轮改动已从设置与文档移除） | done |
| RF-003 | P0 | 插件入口：LunariaBus 工具抽离 + 假数据修复 + AI 配置映射去重 | `src/index.ts`、新增 `src/utils/lunaria-tools.ts`、删除 `src/kernel.ts`、新增 `tests/lunaria-tools.test.ts`（纯函数部分） | ① `getRecentActivitySummary` 的聚合/SQL 标题解析/fallback 逻辑抽到 `lunaria-tools.ts`（纯函数化：aggregateLogs、resolveDocTitle、pickLastEditedDoc），SQL 查询经依赖注入以便测试；② `pauseOrStopTimer` 修复：真实读取番茄钟状态计算 elapsed 分钟数，pause 分支调用 `pause()`、stop 分支调用 `discard()`，移除 `elapsed = 25` 硬编码与 `as any` 调用；③ `getFocusStats` 实现真实统计（复用 storageManager，默认 145 分钟假数据兜底删除）——已确认；④ `registerToApiSwitch` 与 `getActiveAiConfig` 的本地 AI 配置映射抽成单一 `buildLocalAiConfig()`；⑤ 删除死代码 `src/kernel.ts`；行为不变式：4 个总线工具的对外协议（参数/返回结构）除修复假数据外保持不变 | 中 | - [x] 新增纯函数测试：aggregateLogs 聚合/去空/排序、resolveDocTitle 的 ID 状内容判断、pickLastEditedDoc 兜底顺序（20 用例）；- [x] `pnpm typecheck` + 全套回归 106/106；- [x] `pnpm build` 产物校验通过；- [x] 总线 4 工具 execute 返回结构逐分支核对（startFocusTimer 原样保留、pause/stop 分流修复、stats/summary 委托） | `docs/project-structure.md`：入口模块新文件清单；`README.md`：灵犀中枢工具能力描述核实 | done |
| RF-004 | P1 | 公共格式化层：utils/format.ts 统一 | 新增 `src/utils/format.ts` 与 `tests/format.test.ts`；替换调用点：`Dashboard.vue`、`CalendarView.vue`、`HeatmapView.vue`、`Charts.vue`、`Timeline.vue`、`ManualLogModal.vue`、`ai-service.ts`、`ai-export.ts`、`daily-note.ts`、`storage.ts` | 抽出 `formatDateKey`（YYYY-MM-DD）、`toMmSs`（mm:ss）、`startOfWeekMonday`（周一日期）、`aggregateByTitle`（按标题聚合时长/会话）为纯函数并补测试，再替换 4 处 formatDateKey、5 处周一计算、2 处 mm:ss（presenter/mini-window）、5 处聚合 reduce；`formatDurationI18n` 未传语言时本就回退 currentLang，8 处包装统一省略显式语言参数；行为不变式：所有格式化输出与聚合结果逐字段不变 | 中 | - [x] 新增纯函数测试 11 个用例（补零/跨月/周日跨年/空输入/同名合并）；- [x] 替换后全套回归 117/117 + `pnpm typecheck` + `pnpm check:sfc` 33 SFC + `pnpm build` | `docs/project-structure.md`：新增 utils/format.ts；`README.md`：无 | done |
| RF-005 | P1 | 设置面板：声明式改造 | `src/utils/setting.ts`（1534→518 行）、新增 `src/utils/settings-schema.ts`（617 行）、新增 `src/styles/settings-panel.css`、新增 `tests/settings-schema.test.ts` | ① 声明式 SETTING_ITEM_SPECS（key/type/min/max/options/localValue/controlledValue/onChange/广播标记）替代 650 行 buildSetting 手工 DOM 构建；② 统一 select/switch/number/text 四类工厂，手写项与 helper 项行为对齐（番茄钟分组 10 项统一广播 `pomodoro-config-changed`）；③ categorizeSettings 描述字典与 buildSetting 传参合并为 getSettingDescription 单一来源，apiKeys 由 controlledValue 推导；④ 280 行内联 CSS 外迁 `src/styles/settings-panel.css`（?raw 注入）；行为不变式：设置面板全部 26 项的展示（含显示回退值）、取值、保存、热更新行为不变 | 中 | - [x] 新增 schema 测试 23 用例：分组 keys/顺序锁定、type/min/max 锁定、广播语义（10 项番茄钟）、接管键（8 个 AI 项）、描述键双语存在、DOM 行为（夹紧/回退/trim/置灰/联动）；- [x] 全套 140/140 回归 + `pnpm typecheck` + `pnpm check:sfc` + `pnpm build`；- [ ] 手动冒烟清单（不阻塞）：设置面板打开、逐项修改保存、番茄钟设置修改后状态栏/面板即时生效 | `docs/project-structure.md`：设置模块新文件清单与职责；`README.md`：无 | done |
| RF-006 | P1 | 主题检测：useThemeMode composable | 新增 `src/composables/useThemeMode.ts`；替换 `Dashboard.vue`、`Charts.vue`、`main.ts`（mini-window 仅做"主题变更时重播"不涉及探测口径，保持原状） | 统一 4 处主题检测中 3 处真正做探测的实现（Dashboard/Charts/main.ts）为单一 detectDarkMode 纯函数 + useThemeMode 响应式绑定（双节点 MutationObserver，卸载自动断开）；行为不变式：亮/暗主题切换的响应时机与效果不变 | 中 | - [x] 新增 composable 单测 5 用例（三级探测优先级、属性变化驱动更新、卸载断开）；- [x] 全套 145/145 回归 + `pnpm typecheck` + `pnpm check:sfc` + `pnpm build`；- [ ] 手动冒烟清单（不阻塞）：切换思源亮/暗主题看板与图表颜色跟随 | `docs/project-structure.md`：composables 目录；`README.md`：无 | done |
| RF-007 | P2 | Dashboard/CalendarView composable 化 | `src/components/Dashboard.vue`（1889）、`src/components/CalendarView.vue`（1090）、新增 `src/composables/useScopeData.ts`、`src/composables/useFocusGoal.ts`、新增 `src/utils/calendar-layout.ts` 与 `tests/calendar-layout.test.ts` | ① Dashboard 拆 useScopeData（竞态守卫 + 实时会话合并加载）、useFocusGoal（localStorage+saveData 双写）与 KPI 纯函数；② CalendarView 抽 `computeLayoutBlocks`（~105 行区间叠加布局纯函数）到 utils 并补测试；行为不变式：看板数据加载顺序、竞态守卫语义、目标持久化键名、日历布局输出逐项不变 | 中高 | - [ ] 新增测试：computeLayoutBlocks 区间叠加/空列/单块；- [ ] 新增测试：KPI 纯函数（今日专注/完成率口径）；- [ ] 全套回归 + `pnpm typecheck`；- [ ] 手动冒烟：看板四视图切换、移动端布局、专注目标增删改 | `docs/project-structure.md`：组件/composable 映射；`README.md`：无 | pending |
| RF-008 | P2 | Charts：option 构建表驱动去重 | `src/components/Charts.vue` | 三份近似 option 的背景/网格/Tooltip 主题色/双轴样式收敛为组件内 `buildTrendOption` 工厂（轴字体差异走可选参数）；纵向/横向渐变函数化并被排行图复用；行为不变式：图表渲染配置输出逐字段不变 | 低 | - [x] 全套回归 171/171；- [x] `pnpm typecheck` + `pnpm check:sfc` + `pnpm build`；- [ ] 手动冒烟清单（不阻塞）：日/周/月三档图表与排行图渲染 | `docs/project-structure.md`：无实质变化；`README.md`：无 | done |
| RF-009 | P2 | 死代码与死设置收尾 | `src/utils/index.ts`、`src/models/Settings.ts`、`src/models/TimeLog.ts`、`src/utils/tracker.ts`、`src/utils/idle-watcher.ts`、`src/components/Pomodoro/StatusBarTimer.vue` | ① 删除 `getDomByVueComponent`（全库无引用）；② 删除死设置链：`afkPromptThresholdMinutes`、`dailyNoteAutoTime`、`tracker.updateAfkThreshold`、`idle-watcher.setAfkThreshold`（断链透传，无调用方；`afk-detected` 广播与离桌归因功能保留）；③ 删除 `TimeLog.DocumentMeta`；④ StatusBarTimer 恒真死分支简化；行为不变式：无运行时行为变化 | 低 | - [x] 全库 grep 确认零引用后再删；- [x] 全套回归 171/171 + `pnpm typecheck` + `pnpm build` | `docs/project-structure.md`：模型字段清单更新；`README.md`：无 | done |

优先级说明：
- `P0`：价值高且影响核心路径（计时正确性、缺陷修复、死链路清除），优先执行
- `P1`：中等风险或中等价值，放在 `P0` 之后
- `P2`：清理与一致性优化，最后执行

状态说明：`pending` / `in_progress` / `done` / `blocked`

## 4. 执行日志

| ID | 开始日期 | 结束日期 | 验证命令 | 结果 | 已刷新文档 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| RF-001 | 2026-11-09 | 2026-11-09 | `npx vitest run tests/tracker/tracker.test.ts`（修复前 3 失败复现缺陷 → 修复后 6/6）；`pnpm test:pomodoro` 74/74；`pnpm typecheck` | pass | 无 | TDD：先写 6 个测试（3 个复现解绑缺陷、3 个回归保护），再缓存 bound handler 修复；vitest include 扩展为 `tests/**/*.test.ts`；commit `57519f0` |
| RF-002 | 2026-11-09 | 2026-11-09 | `pnpm test:pomodoro` 86/86（新增 progress.test.ts 13 用例）；`pnpm typecheck` | pass | 无 | 清除 AFK 全链路（6 个源文件 + i18n 21 死键 + CSS 令牌 + 测试同步）；pomodoro.ts 696→约 590 行；额外清理：RunningPanel 欢迎卡、凝滞态 CSS 变量、`completionVisible` 死分支、`pomodoroStartBreak` 重复键；commit `d03b68c` |
| RF-003 | 2026-11-10 | 2026-11-10 | `npx vitest run tests/lunaria-tools.test.ts` 20/20；`pnpm test:pomodoro` 106/106；`pnpm typecheck`；`pnpm build` 产物校验 | pass | 无 | 新增 lunaria-tools.ts（230 行）与 20 用例；index.ts 696→642 行；修复 elapsed=25 假数据、pause 误走 discard、getFocusStats 假数据；AI 配置映射去重；删 kernel.ts；顺带修复 panels.test.ts 跨零点脆弱用例与 getBannerHtml 弱类型；commit `aa1d636` |
| RF-004 | 2026-11-10 | 2026-11-10 | `npx vitest run tests/format.test.ts` 11/11；`pnpm test:pomodoro` 117/117；`pnpm typecheck`；`pnpm check:sfc`；`pnpm build` | pass | 无 | 新增 utils/format.ts 与 11 用例；formatDateKey×4、周一计算×5、mm:ss×2、聚合 reduce×5 收敛；8 处 formatDuration 包装省略显式语言参数；修复 HeatmapView 重复 formatDuration 声明；commit `4e05d75` |
| RF-005 | 2026-11-10 | 2026-11-10 | `npx vitest run tests/settings-schema.test.ts` 23/23；`pnpm test:pomodoro` 140/140；`pnpm typecheck`；`pnpm check:sfc` 33 SFC；`pnpm build` 产物校验 | pass | 无 | setting.ts 1534→518 行；新增 settings-schema.ts（声明式 26 项 + 四类工厂 + 分组/描述单一来源）、settings-panel.css（280 行 CSS 外迁）、23 个锁定用例；番茄钟分组广播行为统一；commit `8a38bbe` |
| RF-006 | 2026-11-10 | 2026-11-10 | `npx vitest run tests/composables/use-theme-mode.test.ts` 5/5；`pnpm test:pomodoro` 145/145；`pnpm typecheck`；`pnpm check:sfc`；`pnpm build` | pass | 无 | 新增 composables/useThemeMode.ts；Dashboard/Charts/main.ts 三处探测口径统一；mini-window 保持原状（仅重播不探测）；commit `6977500` |
| RF-007 | 2026-11-10 | 2026-11-10 | 新增 4 测试文件 26 用例；`pnpm test:pomodoro` 171/171；`pnpm typecheck`；`pnpm check:sfc` 33 SFC；`pnpm build` | pass | `docs/project-structure.md`（随终稿刷新） | Dashboard 1889→1678、CalendarView 1090→971；新增 calendar-layout/stats/useFocusGoal/useScopeData；Toast 通道注入；commit `69a0615` |
| RF-008 | 2026-11-10 | 2026-11-10 | `pnpm test:pomodoro` 171/171；`pnpm typecheck`；`pnpm check:sfc`；`pnpm build` | pass | 无 | Charts.vue 679→616；buildTrendOption 工厂 + 渐变助手；渲染配置逐字段不变；commit `a7e52d5` |
| RF-009 | 2026-11-10 | 2026-11-10 | `pnpm test:pomodoro` 171/171；`pnpm typecheck`；`pnpm check:sfc`；`pnpm build` | pass | `docs/project-structure.md`（随终稿刷新） | 删 getDomByVueComponent/DocumentMeta/死设置链/updateAfkThreshold/setAfkThreshold；StatusBarTimer 恒真分支简化；commit `7a84c22` |

## 5. 决策与确认

- 用户批准的条目：RF-001 ~ RF-009 全部（2026-11-09）
- 延后的条目：无
- 阻塞条目及原因：无

### 决策记录

1. **未提交改动处理**：用户选择先单独提交。已于 2026-11-09 以 `ee26864` 提交为基线（`refactor(pomodoro): 精简番茄钟设置项，收敛心流扩展开关`），未跟踪的预览文档与根目录测试图片未纳入。
2. **RF-003 `getFocusStats`**：用户选择实现真实统计，删除硬编码假数据兜底。

## 6. 文档刷新

- `docs/project-structure.md`：已新建（2026-11-10）。覆盖入口/核心逻辑（utils 19 模块）/composables（3 个）/组件与 Pomodoro 子树/模型类型/测试矩阵/开发命令的完整职责映射
- `README.md`：已刷新（2026-11-10）。新增「🛠️ 开发」小节（开发命令表 + 架构文档链接 + 当前测试规模 171 用例）；用户功能章节逐节核对，与重构后现状一致（本次重构无用户可见行为变化，仅 RF-003 修复总线假数据为真实统计）
- 最终同步检查：全部 9 个条目 `done`，执行日志已回写（见第 4 节）

## 7. 下一步

1. ~~用户按条目 ID 批准本计划~~（已批准：RF-001 ~ RF-009 全部，2026-11-09）
2. ~~按 P0 → P1 → P2 顺序逐项执行~~（9/9 完成，每项独立 commit）
3. ~~全部获批条目完成后刷新 `docs/project-structure.md` 与 `README.md`~~（已完成）

### 遗留的手动冒烟清单（不阻塞交付，建议发布前走查）

- 设置面板：逐项修改并保存、番茄钟设置修改后状态栏/面板即时生效（RF-005）
- 思源亮/暗主题切换：看板与图表颜色跟随（RF-006）
- 看板四视图切换、移动端布局、专注目标增删改（RF-007）
- 日/周/月三档图表与排行图渲染（RF-008）
- 灵犀总线 4 工具经外部 AI 实测（RF-003：startFocusTimer / pauseOrStopTimer / getFocusStats / getRecentActivitySummary）
