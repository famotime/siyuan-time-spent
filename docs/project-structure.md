# 项目结构说明

> 本文档反映 v0.9.2 重构后（2026-11-10）的模块结构与职责映射。重构过程与依据见 [refactor-plan.md](./refactor-plan.md)。

## 顶层结构

```
siyuan-time-spent/
├── src/                  # 插件源码（vite 构建入口 src/index.ts）
├── tests/                # Vitest 单测（tests/**/*.test.ts）+ Playwright（tests/browser）
├── scripts/              # 构建/校验/发布辅助脚本
├── docs/                 # 设计与流程文档
└── developer_docs/       # 思源插件开发者文档（本机参考，不入库）
```

## 入口与生命周期

| 文件 | 职责 |
| --- | --- |
| `src/index.ts`（约 640 行） | 插件主类 `TimeSpentPlugin`：平台探测、onload/onunload 编排、设置持久化、API 旋钮与灵犀中枢总线注册（工具协议在 `utils/lunaria-tools.ts`）、看板页签/顶栏/状态栏挂载、窗口 CustomEvent 解耦通道 |
| `src/main.ts` | Vue 挂载壳（弹窗 overlay）、`usePlugin()` 单例服务定位器、宿主主题属性同步（复用 `detectDarkMode`） |
| `src/kernel.ts` | 已删除（曾为脚手架 demo 死代码） |

## 核心业务逻辑（src/utils/）

| 文件 | 行数 | 职责与要点 |
| --- | --- | --- |
| `tracker.ts` | 272 | `TimeTracker` 被动追踪：文档切换会话切分、闲置扣除、严格失焦结清、落盘；bound handler 缓存（start/stop 同引用解绑） |
| `pomodoro.ts` | 646 | `PomodoroManager` 番茄钟状态机（idle/running/paused/break + BreakKind 正交轴）+ 墙钟采样 timeBasis；导出纯函数 `computeRawProgressFrom` / `wallElapsedMsFrom` / `computeTimeBasisFrom` |
| `storage.ts` | 316 | 按日 JSON 分片（含 `_mobile` 双端分片）、Map 缓存、并发池范围加载（日/周/月/年） |
| `setting.ts` | 518 | `SettingManager`：设置面板容器、卡片化分组、AI 接管热更新、Tooltip；DOM 构建委托 `settings-schema.ts`，样式来自 `styles/settings-panel.css` |
| `settings-schema.ts` | 617 | **设置项唯一事实来源**：`SETTING_ITEM_SPECS`（26 项的类型/范围/显示回退/受接管展示/联动/广播标记）+ `SETTING_GROUPS` + select/switch/number/text 四类控件工厂 |
| `lunaria-tools.ts` | 230 | 灵犀总线工具纯逻辑层：日志聚合、文档标题解析（严禁 ID 裸露）、最后编辑文档兜底、专注统计；SQL 经 `SqlQueryFn` 注入 |
| `mini-window.ts` | 364 | Electron 极简小窗：BrowserWindow + BroadcastChannel + DOM 兜底胶囊、位置持久化 |
| `title-cache.ts` | 214 | 模块级全局单例：批量 SQL 拉取文档标题/元数据，10ms 防抖合并 |
| `format.ts` | 64 | 公共格式化纯函数：`formatDateKey` / `pad2` / `toMmSs` / `startOfWeekMonday` / `aggregateByTitle` |
| `stats.ts` | 72 | 看板 KPI 纯函数：`computeScopeKpi`、`computeAverageFocusSeconds`（日峰值/周/月/年口径） |
| `calendar-layout.ts` | 135 | 日视图区间叠加布局纯函数 `computeLayoutBlocks`（重叠分列） |
| `daily-note.ts` | 120 | 日记自动沉淀：SQL 找/建日记文档、生成折叠摘要块 |
| `idle-watcher.ts` | 104 | 活动事件监听 + 1s 轮询闲置判定；超 AFK 阈值广播 `afk-detected`（离桌归因） |
| `ai-service.ts` | 292 | AI 复盘：`normalizeEndpoint` / `buildPrompt`（中英双语）/ SSE 流式生成 |
| `ai-export.ts` | 130 | 中文 Markdown 复盘报告生成 |
| `exporter.ts` | 130 | CSV/JSON 导出（BOM、转义） |
| `markdown.ts` | 104 | 正则 Markdown→HTML（防 XSS 转义） |
| `audio.ts` | 83 | WebAudio 和弦提示音 |
| `logger.ts` / `index.ts` | 41 / 9 | 日志开关；`openSiYuanDoc` 协议跳转 |

## 组件与 Composable

| 目录/文件 | 职责 |
| --- | --- |
| `src/composables/useThemeMode.ts` | 三级主题探测纯函数 `detectDarkMode` + 响应式绑定（Dashboard/Charts/main.ts 共用） |
| `src/composables/useScopeData.ts` | 看板日/周/月/年范围加载：请求序号竞态守卫 + 实时会话合并（`mergeLiveSession` 纯函数） |
| `src/composables/useFocusGoal.ts` | 专注目标 CRUD：localStorage + 插件 saveData 双写、编辑态、提示计时器 |
| `src/components/Dashboard.vue` | 看板主视图（桌面+移动双布局），数据/目标/KPI 逻辑已抽至 composables |
| `src/components/CalendarView.vue` | 日/周/月日历视图；布局算法调用 `utils/calendar-layout` |
| `src/components/Charts.vue` | ECharts 图表：趋势图公共骨架 `buildTrendOption` + 渐变助手，环形图/排行图 |
| `src/components/HeatmapView.vue` / `Timeline.vue` | 年度热力图 / 活动时间线 |
| `src/components/AiSummaryModal.vue` | AI 复盘弹窗 |
| `src/components/AfkPromptModal.vue` | 离桌归因提醒卡片（`afk-detected` 事件驱动） |
| `src/components/ManualLogModal.vue` | 手动补录弹窗 |
| `src/components/Pomodoro/` | 番茄钟子树：`StatusBarTimer`（宿主）→ `FocusPanel`（面板）→ panels/dials/composables；视图模型统一走 `usePomodoroPresenter` |
| `src/components/Common/`、`SiyuanTheme/` | 通用小组件与思源主题风格基础控件 |

## 模型与类型

- `src/models/Settings.ts`：扁平 `PluginSettings` + `DEFAULT_SETTINGS`
- `src/models/TimeLog.ts`：`TimeLog` / `LogType`
- `src/types/`：思源全局类型（index.d.ts）、API 类型（api.d.ts）、API 旋钮 SharedConfig（api-switch.d.ts）
- `src/i18n/index.ts`：双语运行时（zh_CN / en_US），`t` / `formatDurationI18n`（未传语言回退 currentLang）

## 测试

Vitest（jsdom + `tests/stubs/siyuan.ts` 桩），include `tests/**/*.test.ts`：

| 测试文件 | 覆盖 |
| --- | --- |
| `tests/tracker/tracker.test.ts` | 会话切分、落盘阈值、start/stop 同引用解绑 |
| `tests/pomodoro/data.test.ts` | 状态机保存路径、StorageManager 合并/分片 |
| `tests/pomodoro/progress.test.ts` | 计时纯函数边界（进度/墙钟/走时基线） |
| `tests/pomodoro/{motion,stage,panels,mini-window,i18n}.test.ts` | 表盘动效、读屏语义、面板交互、小窗、双语键完整性 |
| `tests/settings-schema.test.ts` | 设置分组顺序/取值范围/广播语义/DOM 行为锁定 |
| `tests/lunaria-tools.test.ts` | 总线工具聚合/标题解析/兜底/专注统计 |
| `tests/format.test.ts` / `tests/stats.test.ts` / `tests/calendar-layout.test.ts` | 格式化/KPI/布局纯函数 |
| `tests/composables/*.test.ts` | 主题探测、专注目标、范围加载与竞态守卫 |
| `tests/browser/pomodoro.spec.ts` | Playwright 浏览器冒烟 |

## 开发命令

```bash
pnpm install            # 仅允许 pnpm（preinstall 强制）
pnpm dev                # vite build --watch
pnpm build              # 构建 + 产物合规校验（verify-package）
pnpm typecheck          # tsc --noEmit（ts 源；SFC 另有 check:sfc）
pnpm check:sfc          # 33 个 SFC 脚本体检
pnpm test:pomodoro      # 全量 Vitest 单测
pnpm test:pomodoro:browser  # Playwright 浏览器冒烟
pnpm release            # 发布打包（patch/minor/major 子命令）
```
