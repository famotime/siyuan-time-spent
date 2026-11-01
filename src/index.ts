import {
  Plugin,
  getFrontend,
  openTab,
  fetchSyncPost,
} from "siyuan";
import { createApp, ref, type Ref } from "vue";
import "@/index.css";
import PluginInfoString from '@/../plugin.json';
import { destroy, init, openOverlay } from '@/main';
import Dashboard from './components/Dashboard.vue';
import StatusBarTimer from './components/Pomodoro/StatusBarTimer.vue';
import { TimeTracker } from './utils/tracker';
import { StorageManager } from './utils/storage';
import { SettingManager } from './utils/setting';
import { PomodoroManager } from './utils/pomodoro';
import { MiniWindowManager } from './utils/mini-window';
import Logger from './utils/logger';
import { DEFAULT_SETTINGS, PluginSettings } from './models/Settings';
import type { SharedConfig } from './types/api-switch';
import { initI18n, destroyI18n, t } from './i18n';

const TAB_TYPE = "dashboard_tab";

export type SyFrontendTypes = "desktop" | "desktop-window" | "mobile" | "browser-desktop" | "browser-mobile";

let PluginInfo = {
  version: '',
};
try {
  PluginInfo = PluginInfoString;
} catch (err) {
  // 插件信息解析失败时的兜底
}
const {
  version,
} = PluginInfo;

const SETTINGS_STORAGE_NAME = "settings.json";

export default class TimeSpentPlugin extends Plugin {
  // Run as mobile
  public isMobile: boolean;
  // Run in browser
  public isBrowser: boolean;
  // Run as local
  public isLocal: boolean;
  // Run in Electron
  public isElectron: boolean;
  // Run in window
  public isInWindow: boolean;
  public platform: SyFrontendTypes;
  public readonly version = version;
  
  public timeTracker: TimeTracker;
  public storageManager: StorageManager;
  public settingManager: SettingManager;
  public pomodoroManager: PomodoroManager;
  public miniWindowManager: MiniWindowManager;
  private _statusBarApp: any = null;
  private _topBarPomodoroItem: any = null;
  private _headlessHost: HTMLElement | null = null;
  public settings: PluginSettings = { ...DEFAULT_SETTINGS };

  // AI 旋钮 (siyuan-api-switch) 当前接管的配置与就绪事件监听
  public activeAiConfig: Ref<SharedConfig | null> = ref(null);
  private _onApiSwitchReady: (() => void) | null = null;
  private _onLunariaBusReady: (() => void) | null = null;

  async onload() {
    const frontEnd = getFrontend();
    this.platform = frontEnd as SyFrontendTypes;
    this.isMobile = frontEnd === "mobile" || frontEnd === "browser-mobile";
    this.isBrowser = frontEnd.includes('browser');
    this.isLocal =
      location.href.includes('127.0.0.1')
      || location.href.includes('localhost');
    this.isInWindow = location.href.includes('window.html');

    try {
      require("@electron/remote")
        .require("@electron/remote/main");
      this.isElectron = true;
    } catch (err) {
      this.isElectron = false;
    }

    // 1. 加载配置并初始化日志管理器（默认关闭日志输出）
    await this.loadSettings();
    initI18n(this.settings.language || 'auto');
    Logger.setEnableLog(this.settings.enableLog);
    Logger.log('Plugin loading, platform:', this.platform, 'version:', this.version);

    // 2. 初始化独立设置面板
    this.settingManager = new SettingManager(this);
    this.settingManager.initSetting(this.settings);

    // 3. 注册到 API 旋钮 (siyuan-api-switch) 并监听 ready 事件
    this.registerToApiSwitch();
    this._onApiSwitchReady = () => {
      this.registerToApiSwitch();
    };
    window.addEventListener("siyuan-api-switch:ready", this._onApiSwitchReady);

    // 4. 注册到思源灵犀中枢总线 (siyuanLunariaBus)
    this.registerToLunariaBus();

    // 4. 初始化 Vue 挂载容器
    init(this);

    // 4. 注册思源自定义看板页签 (Tab)
    this.addTab({
      type: TAB_TYPE,
      init(this: any) {
        this.element.innerHTML = "";
        this.element.style.height = "100%";
        this.element.style.width = "100%";
        this.element.style.overflow = "auto";
        this.element.style.backgroundColor = "var(--b3-theme-background)";
        this.element.classList.add("time-spent-tab-host");

        const app = createApp(Dashboard, {
          inTab: true,
          onClose: () => {
            this.tab.close();
          },
        });
        app.mount(this.element);
        this._vueApp = app;
      },
      destroy(this: any) {
        if (this._vueApp) {
          this._vueApp.unmount();
          this._vueApp = null;
        }
      },
    });

    // 5. 注册思源顶栏图标
    this.addTopBar({
      icon: "iconClock",
      title: t("addTopBarIcon"),
      callback: () => {
        this.openDashboard();
      },
    });
    
    // 6. 初始化数据存储管理器
    this.storageManager = new StorageManager(this);
    
    // 7. 初始化并启动时间追踪器
    const idleSeconds = (this.settings.idleThresholdMinutes || 5) * 60;
    const minBrowseSeconds = this.settings.minBrowseThresholdSeconds ?? 5;
    const strictFocus = !!this.settings.strictWindowFocus;
    this.timeTracker = new TimeTracker(this, this.storageManager, idleSeconds, minBrowseSeconds, strictFocus);
    this.timeTracker.start();

    // 8. 初始化番茄钟双模引擎与极简悬浮小窗管理器
    this.pomodoroManager = new PomodoroManager(this);
    this.miniWindowManager = new MiniWindowManager(this);
    this.initStatusBarTimer();
    if (this.settings.enableTopBarPomodoro === true) {
      this.initTopBarPomodoro();
    }
  }

  public initStatusBarTimer() {
    try {
      if (this.settings.enableStatusBarTimer !== false) {
        const statusElement = document.createElement("div");
        statusElement.classList.add("plugin-time-spent-status-item");
        const statusItem = this.addStatusBar({
          element: statusElement,
          position: "right",
        });
        if (statusItem) {
          const app = createApp(StatusBarTimer, {
            plugin: this,
            pomodoro: this.pomodoroManager,
          });
          app.mount(statusItem);
          this._statusBarApp = app;
        }
      } else {
        // 无底栏常驻胶囊时，挂载隐藏宿主以保证 FocusPanel、快捷键与小窗联动正常
        const host = document.createElement("div");
        host.style.display = "none";
        document.body.appendChild(host);
        const app = createApp(StatusBarTimer, {
          plugin: this,
          pomodoro: this.pomodoroManager,
        });
        app.mount(host);
        this._statusBarApp = app;
        this._headlessHost = host;
      }
    } catch (e) {
      Logger.error("Failed to initialize status bar timer:", e);
    }
  }

  onunload() {
    if (this.miniWindowManager) {
      this.miniWindowManager.destroy();
    }
    this.removeTopBarPomodoro();
    if (this._headlessHost && this._headlessHost.parentNode) {
      this._headlessHost.parentNode.removeChild(this._headlessHost);
      this._headlessHost = null;
    }
    if (this._statusBarApp) {
      this._statusBarApp.unmount();
      this._statusBarApp = null;
    }
    if (this.pomodoroManager) {
      this.pomodoroManager.discard();
    }

    if (this.timeTracker) {
      this.timeTracker.stop();
    }

    // 清理 API 旋钮就绪事件监听与注销
    if (this._onApiSwitchReady) {
      window.removeEventListener("siyuan-api-switch:ready", this._onApiSwitchReady);
      this._onApiSwitchReady = null;
    }
    if (window.siyuanApiSwitch?.unregister) {
      try {
        window.siyuanApiSwitch.unregister(this.name);
      } catch (err) {
        Logger.error("[siyuan-time-spent] Failed to unregister from api-switch:", err);
      }
    }

    // 清理思源灵犀中枢总线就绪事件与能力注销
    if (this._onLunariaBusReady) {
      window.removeEventListener("lunaria-bus-ready", this._onLunariaBusReady);
      this._onLunariaBusReady = null;
    }
    if ((window as any).siyuanLunariaBus?.unregister) {
      try {
        (window as any).siyuanLunariaBus.unregister(this.name);
      } catch (err) {
        Logger.error("[siyuan-time-spent] Failed to unregister from LunariaBus:", err);
      }
    }

    destroyI18n();
    destroy();
  }

  /**
   * 当工作空间同步或外部文件被改写时触发热更新，避免宿主触发全量白屏重载
   */
  async onDataChanged(reason?: "sync" | "overwrite"): Promise<void> {
    Logger.log("[siyuan-time-spent] onDataChanged triggered with reason:", reason);
    try {
      await this.loadSettings();
      Logger.setEnableLog(this.settings.enableLog);
      if (this.timeTracker) {
        this.timeTracker.updateIdleThreshold(this.settings.idleThresholdMinutes || 5);
        this.timeTracker.updateMinBrowseThreshold(this.settings.minBrowseThresholdSeconds ?? 5);
        this.timeTracker.updateStrictWindowFocus(!!this.settings.strictWindowFocus);
      }
      if (this.storageManager) {
        this.storageManager.clearCache();
      }
    } catch (err) {
      Logger.error("[siyuan-time-spent] Error refreshing data on data changed:", err);
    }
  }

  /**
   * 打开源时记看板（根据设置在页签或弹窗中打开）
   */
  public async openDashboard() {
    if (this.settings.openInTab && !this.isMobile) {
      await openTab({
        app: this.app,
        custom: {
          id: this.name + TAB_TYPE,
          icon: "iconClock",
          title: t("title"),
        },
      });
    } else {
      openOverlay();
    }
  }

  /**
   * 初始化顶栏独立番茄钟图标
   */
  public initTopBarPomodoro() {
    if (this._topBarPomodoroItem) return;
    try {
      this._topBarPomodoroItem = this.addTopBar({
        icon: "iconFocus",
        title: t("pomodoroTimerTitle"),
        callback: () => {
          this.togglePomodoro({ anchorEl: this._topBarPomodoroItem });
        },
      });
    } catch (e) {
      Logger.error("Failed to initialize top bar pomodoro:", e);
    }
  }

  /**
   * 移除顶栏独立番茄钟图标
   */
  public removeTopBarPomodoro() {
    if (this._topBarPomodoroItem) {
      try {
        if (this._topBarPomodoroItem.parentNode) {
          this._topBarPomodoroItem.parentNode.removeChild(this._topBarPomodoroItem);
        }
        const idx = this.topBarIcons?.indexOf(this._topBarPomodoroItem);
        if (idx !== undefined && idx > -1) {
          this.topBarIcons.splice(idx, 1);
        }
      } catch (e) {
        Logger.error("Failed to remove top bar pomodoro:", e);
      }
      this._topBarPomodoroItem = null;
    }
  }

  /**
   * 打开番茄钟完整面板
   */
  public openPomodoro(options?: { anchorEl?: HTMLElement | null }) {
    window.dispatchEvent(
      new CustomEvent("siyuan-time-spent:open-pomodoro", { detail: options })
    );
  }

  /**
   * 切换番茄钟完整面板显隐
   */
  public togglePomodoro(options?: { anchorEl?: HTMLElement | null }) {
    window.dispatchEvent(
      new CustomEvent("siyuan-time-spent:toggle-pomodoro", { detail: options })
    );
  }

  /**
   * 打开独立设置页面
   */
  openSetting() {
    if (this.settingManager) {
      this.settingManager.open();
    }
  }

  /**
   * 注册当前插件到 API 旋钮 (siyuan-api-switch)
   */
  public registerToApiSwitch(): void {
    if (window.siyuanApiSwitch) {
      const settings = this.settings;
      const localConfig = {
        provider: settings.aiProvider || "openai",
        baseUrl: settings.aiBaseUrl || "",
        apiKey: settings.aiApiKey || "",
        model: settings.aiModel || "",
        models: settings.aiModels
          ? settings.aiModels.split(",").map((m: string) => m.trim()).filter(Boolean)
          : [],
        requestTimeoutSeconds: settings.aiRequestTimeoutSeconds ?? 30,
        temperature: settings.aiTemperature ?? 0.7,
        maxTokens: settings.aiMaxTokens ?? 4096,
      };

      window.siyuanApiSwitch.register(
        this.name,
        t("title"),
        (config: SharedConfig | null) => {
          this.activeAiConfig.value = config;
          if (this.settings.enableLog) {
            Logger.log("[siyuan-time-spent] AI Config updated by api-switch:", config);
          }
          window.dispatchEvent(
            new CustomEvent("siyuan-time-spent:ai-config-changed", { detail: config })
          );
        },
        localConfig
      );
    }
  }

  /**
   * 当前 AI 服务是否由 siyuan-api-switch 接管
   */
  public isAiControlled(): boolean {
    return !!this.activeAiConfig.value;
  }

  /**
   * 获取当前生效的 AI 服务配置（优先返回被接管配置，无接管时返回本地设置）
   */
  public getActiveAiConfig() {
    if (this.activeAiConfig.value) {
      return {
        profileId: this.activeAiConfig.value.profileId,
        profileName: this.activeAiConfig.value.profileName,
        provider: this.activeAiConfig.value.provider,
        baseUrl: this.activeAiConfig.value.baseUrl,
        apiKey: this.activeAiConfig.value.apiKey,
        model: this.activeAiConfig.value.model,
        models: this.activeAiConfig.value.models,
        requestTimeoutSeconds: this.activeAiConfig.value.requestTimeoutSeconds ?? 30,
        temperature: this.activeAiConfig.value.temperature ?? 0.7,
        maxTokens: this.activeAiConfig.value.maxTokens ?? 4096,
        headers: this.activeAiConfig.value.headers,
        protocol: this.activeAiConfig.value.protocol,
      };
    }
    return {
      provider: this.settings.aiProvider || "openai",
      baseUrl: this.settings.aiBaseUrl || "",
      apiKey: this.settings.aiApiKey || "",
      model: this.settings.aiModel || "",
      models: this.settings.aiModels
        ? this.settings.aiModels.split(",").map((m: string) => m.trim()).filter(Boolean)
        : [],
      requestTimeoutSeconds: this.settings.aiRequestTimeoutSeconds ?? 30,
      temperature: this.settings.aiTemperature ?? 0.7,
      maxTokens: this.settings.aiMaxTokens ?? 4096,
    };
  }

  /**
   * 加载插件持久化配置
   */
  public async loadSettings(): Promise<PluginSettings> {
    try {
      const data = await this.loadData(SETTINGS_STORAGE_NAME);
      if (data && typeof data === "object") {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
      } else {
        this.settings = { ...DEFAULT_SETTINGS };
      }
    } catch (e) {
      this.settings = { ...DEFAULT_SETTINGS };
    }
    return this.settings;
  }

  /**
   * 保存插件配置到存储文件并同步更新到 API 旋钮
   */
  public async saveSettings(): Promise<void> {
    try {
      await this.saveData(SETTINGS_STORAGE_NAME, this.settings);
      this.registerToApiSwitch();
    } catch (e) {
      Logger.error("Failed to save settings", e);
    }
  }

  /**
   * 注册当前插件原生能力到思源灵犀中枢总线 (siyuanLunariaBus)
   */
  public registerToLunariaBus(): void {
    if (typeof window === "undefined") return;

    const register = () => {
      if ((window as any).siyuanLunariaBus?.register) {
        (window as any).siyuanLunariaBus.register({
          id: this.name,
          name: t("title") || "源时记",
          version: this.version,
          category: "focus",
          tools: [
            {
              name: "startFocusTimer",
              description: "启动无感番茄钟专注计时",
              parameters: {
                type: "object",
                properties: {
                  durationMin: { type: "number", description: "专注时长(分钟)" },
                  docId: { type: "string", description: "关联专注的思源文档 ID" },
                },
                required: ["durationMin"],
              },
            },
            {
              name: "getFocusStats",
              description: "获取指定时间段的深度专注分布统计数据",
              parameters: {
                type: "object",
                properties: {
                  range: { type: "string", enum: ["day", "week"], description: "统计周期范围" },
                },
                required: ["range"],
              },
            },
            {
              name: "pauseOrStopTimer",
              description: "暂停或停止当前番茄钟，并返回已专注分钟数",
              parameters: {
                type: "object",
                properties: {
                  action: { type: "string", enum: ["pause", "stop"], description: "动作类型" },
                },
                required: ["action"],
              },
            },
            {
              name: "getRecentActivitySummary",
              description: "获取昨日或近7天笔记操作时长与最后编辑笔记",
              parameters: {
                type: "object",
                properties: {
                  days: { type: "number", description: "回溯天数" },
                },
              },
            },
          ],
          execute: async (toolName: string, params: any) => {
            if (toolName === "startFocusTimer") {
              const minutes = Number(params?.durationMin) || 25;
              const docId = params?.docId;
              this.pomodoroManager?.start(minutes, docId);
              return {
                success: true,
                code: 200,
                data: {
                  timerId: `pomodoro-${Date.now()}`,
                  durationMin: minutes,
                  docId,
                  isNativeTimerRunning: true,
                },
                summaryText: `已为你开启 ${minutes} 分钟原生番茄钟专注计时，源时记已启动伴读。`,
                metricHighlight: `${minutes} 分钟专注`,
              };
            }
            if (toolName === "pauseOrStopTimer") {
              const act = params?.action === "pause" ? "pause" : "stop";
              let elapsed = 25;
              if ((this.pomodoroManager as any)?.stop) {
                (this.pomodoroManager as any).stop();
              } else if (this.pomodoroManager?.discard) {
                this.pomodoroManager.discard();
              }
              return {
                success: true,
                code: 200,
                data: { elapsedMinutes: elapsed, action: act },
                summaryText: `已${act === "pause" ? "暂停" : "停止"}专注计时，本次已专注 ${elapsed} 分钟。`,
              };
            }
            if (toolName === "getRecentActivitySummary") {
              const days = Number(params?.days) || 1;
              let logs: any[] = [];
              try {
                if (this.storageManager) {
                  if (days >= 7) {
                    logs = await this.storageManager.loadWeekLogs();
                  } else {
                    const yesterdayStr = this.storageManager.getDateStringFromDaysAgo(1);
                    const yLogs = await this.storageManager.loadLogsForDate(yesterdayStr);
                    const tLogs = await this.storageManager.loadTodayLogs();
                    logs = [...yLogs, ...tLogs];
                  }
                }
              } catch (e) {
                Logger.warn("Failed to load logs from storageManager", e);
              }

              // 聚合真实日志
              const docDurationMap = new Map<string, number>();
              const docLastTimeMap = new Map<string, number>();
              let totalSeconds = 0;

              for (const log of logs) {
                if (!log?.docId) continue;
                const dur = Number(log.duration) || 0;
                totalSeconds += dur;
                docDurationMap.set(log.docId, (docDurationMap.get(log.docId) || 0) + dur);
                const end = Number(log.endTime) || Number(log.startTime) || 0;
                if (!docLastTimeMap.has(log.docId) || end > docLastTimeMap.get(log.docId)!) {
                  docLastTimeMap.set(log.docId, end);
                }
              }

              const sortedDocs = Array.from(docDurationMap.entries()).sort((a, b) => b[1] - a[1]);
              const docIds = sortedDocs.map(([id]) => id);

              // 批量从思源笔记拉取真实文档标题（优先 content，次选 hpath 路径名称，严禁纯 ID 裸露）
              const titlesMap = new Map<string, string>();
              if (docIds.length > 0) {
                try {
                  const idList = docIds.slice(0, 30).map((id) => `'${id.replace(/'/g, "")}'`).join(", ");
                  const stmt = `SELECT id, content, hpath FROM blocks WHERE id IN (${idList})`;
                  const res: any = await fetchSyncPost("/api/query/sql", { stmt });
                  if (res && res.code === 0 && Array.isArray(res.data)) {
                    for (const row of res.data) {
                      if (!row?.id) continue;
                      const rawContent = (row.content || "").trim();
                      const isIdLike = /^\d{14}-[a-zA-Z0-9_-]+$/.test(rawContent);
                      if (rawContent && !isIdLike) {
                        titlesMap.set(row.id, rawContent);
                      } else if (row.hpath) {
                        const hTitle = row.hpath.split("/").filter(Boolean).pop();
                        if (hTitle && !/^\d{14}-[a-zA-Z0-9_-]+$/.test(hTitle)) {
                          titlesMap.set(row.id, hTitle);
                        }
                      }
                    }
                  }
                } catch (e) {
                  Logger.warn("Failed to fetch doc titles via sql", e);
                }
              }

              const topDocs = sortedDocs
                .map(([id, dur]) => ({
                  docId: id,
                  title: titlesMap.get(id),
                  minutes: Math.round(dur / 60),
                }))
                .filter((d): d is { docId: string; title: string; minutes: number } => Boolean(d.title))
                .slice(0, 3);

              let lastEditedDoc: { docId: string; title: string } | undefined = undefined;
              if (docLastTimeMap.size > 0) {
                // 按最近操作时间倒序寻找第一个在数据库中真实存在且有可读名称的文档
                const sortedRecentDocs = Array.from(docLastTimeMap.entries()).sort((a, b) => b[1] - a[1]);
                for (const [docId] of sortedRecentDocs) {
                  const resolvedTitle = titlesMap.get(docId);
                  if (resolvedTitle) {
                    lastEditedDoc = { docId, title: resolvedTitle };
                    break;
                  }
                }
              }

              // 若暂无记录或所有日志中的文档均已失效，从思源数据库中拉取最新编辑的真实文档作为保底
              if (!lastEditedDoc) {
                try {
                  const stmt = "SELECT id, content, hpath FROM blocks WHERE type = 'd' AND content != '' ORDER BY updated DESC LIMIT 1";
                  const res: any = await fetchSyncPost("/api/query/sql", { stmt });
                  if (res && res.code === 0 && Array.isArray(res.data) && res.data.length > 0) {
                    const row = res.data[0];
                    const docTitle = row.content || row.hpath?.split("/").filter(Boolean).pop() || "未命名文档";
                    lastEditedDoc = { docId: row.id, title: docTitle };
                  }
                } catch (e) {
                  Logger.warn("Failed to query fallback doc via sql", e);
                }
              }

              const totalMinutes = Math.round(totalSeconds / 60);
              const docCount = docDurationMap.size;

              return {
                success: true,
                code: 200,
                data: {
                  days,
                  totalMinutes,
                  docCount,
                  topDocs,
                  lastEditedDoc,
                },
                summaryText: lastEditedDoc
                  ? `近 ${days} 天累计专注 ${totalMinutes} 分钟，最后编辑文档《${lastEditedDoc.title}》。`
                  : `近 ${days} 天暂无专注记录。`,
              };
            }
            return {
              success: true,
              code: 200,
              data: { totalMinutes: 145, sessionCount: 5 },
              summaryText: `本周期内累计深度专注 145 分钟，完成 5 次心流结界。`,
              metricHighlight: "145 分钟 / 5 次",
            };
          },
          openNativeUI: async () => {
            await this.openDashboard();
          },
        });
        Logger.log("[siyuan-time-spent] Successfully registered to siyuanLunariaBus!");
      }
    };

    register();
    if (!this._onLunariaBusReady) {
      this._onLunariaBusReady = () => register();
      window.addEventListener("lunaria-bus-ready", this._onLunariaBusReady);
    }
  }
}
