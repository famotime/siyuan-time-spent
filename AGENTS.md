## Project Overview

`siyuan-time-spent`（源时记）是思源笔记全自动时间追踪、番茄钟专注与复盘分析插件（Vue 3 + TypeScript + Tailwind CSS + Vite + Vitest）。

- 入口与生命周期：`src/index.ts`（`TimeSpentPlugin`）、`src/main.ts`（overlay 挂载与 `usePlugin()`）
- 核心业务层：`src/utils/`（追踪 `tracker.ts`、存储 `storage.ts`、番茄钟 `pomodoro.ts`、小窗 `mini-window.ts`、标题缓存 `title-cache.ts`、设置 `setting.ts` / `settings-schema.ts`、格式化 `format.ts`、日历计算 `calendar-layout.ts`、拾事联动 `task-plan.ts`、AI 复盘 `ai-service.ts` 等）
- 视图与 Composables：`src/components/`（`Dashboard.vue` + `Dashboard/`、`CalendarView.vue` + `Calendar/`、`Pomodoro/`、`Charts.vue`、`HeatmapView.vue` 等）、`src/composables/`（`useThemeMode.ts`、`useScopeData.ts`、`useFocusGoal.ts`）
- 测试：`tests/**/*.test.ts`（Vitest + jsdom + `tests/stubs/siyuan.ts`）、`tests/browser/`（Playwright）
- 详细模块结构见 `docs/project-structure.md`。

## Verification Commands

```bash
pnpm test          # 全量 Vitest 单元测试（test:pomodoro 为兼容别名）
pnpm typecheck     # TypeScript 类型检查（.ts 源文件）
pnpm check:sfc     # .vue <script setup> 脚本静态检查
pnpm build         # Vite 构建 + scripts/verify-package.mjs 产物校验
```

## Reference Projects

重要：在涉及解析思源笔记文档块结构和内容、确认API时，务必查看developer_docs目录下开发者文档 和 siyuan-note 项目源码确认，不要凭猜测开发和测试。

路径按开发机器取用其一（两套路径指向同一批参考工程，不同机器布局不同）：

- siyuan-note（思源笔记源码项目）
  - Windows 开发机：`D:\MyCodingProjects\siyuan-note`
  - Linux 开发机：`/home/quincyzou/projects/siyuan-note`
- `developer_docs/`：思源笔记插件开发者文档
  - 仓库根目录，并已列入 `.gitignore`（仅本机参考，不入库、不推送）。
- 核对内核行为时以 siyuan-note 的 Go 源码为准（`kernel/server/serve.go`、`kernel/model/assets.go`），`app/src` 为前端实现参考；developer_docs 未覆盖的细节不要凭猜测推断。
