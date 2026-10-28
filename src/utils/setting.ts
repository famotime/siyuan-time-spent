import { Setting, showMessage } from "siyuan";
import type TimeSpentPlugin from "../index";
import Logger from "./logger";
import { PluginSettings } from "../models/Settings";
import { t, setLangSetting, type LangSetting } from "../i18n";

/**
 * 插件设置面板管理器
 * 参考 siyuan-canvas 项目设计，采用标准化卡片式折叠分组（基础设置、AI 服务）
 * 确保所有卡片与选项完全左对齐，并支持 siyuan-api-switch 统一接管与热更新。
 */
export class SettingManager {
  private plugin: TimeSpentPlugin;
  private setting: Setting | null = null;
  private globalTooltip: HTMLElement | null = null;
  private onAiConfigChangedListener: ((e: Event) => void) | null = null;

  constructor(plugin: TimeSpentPlugin) {
    this.plugin = plugin;
  }

  /**
   * 初始化思源原生 Setting 实例供思源调用
   */
  public initSetting(settings: PluginSettings) {
    this.buildSetting(settings);
  }

  /**
   * 打开设置面板并进行卡片化分类
   */
  public open() {
    this.buildSetting(this.plugin.settings);
    if (this.setting) {
      this.setting.open(this.plugin.name);

      let retryCount = 0;
      const isControlled = this.plugin.isAiControlled();
      const tryCategorize = () => {
        const anchorEl = document.querySelector('[data-setting-key="language"]') || document.querySelector('[data-setting-key="enableLog"]');
        if (anchorEl) {
          try {
            this.categorizeSettings(isControlled);
          } catch (err) {
            console.error("Failed to categorize siyuan-time-spent settings:", err);
          }
        } else if (retryCount < 50) {
          retryCount++;
          setTimeout(tryCategorize, 50);
        }
      };
      tryCategorize();

      // 监听 API 旋钮切换广播，实现零刷新热更新
      this.bindAiConfigListener();
    }
  }

  /**
   * 监听 API 旋钮广播事件实现热更新
   */
  private bindAiConfigListener() {
    if (this.onAiConfigChangedListener) {
      window.removeEventListener("siyuan-time-spent:ai-config-changed", this.onAiConfigChangedListener);
    }

    this.onAiConfigChangedListener = (e: Event) => {
      const customEvent = e as CustomEvent;
      const newConfig = customEvent.detail;
      const isNowControlled = Boolean(newConfig);

      const baseUrlEl = document.querySelector('[data-setting-key="aiBaseUrl"]') as HTMLInputElement | null;
      if (!baseUrlEl) {
        if (this.onAiConfigChangedListener) {
          window.removeEventListener("siyuan-time-spent:ai-config-changed", this.onAiConfigChangedListener);
          this.onAiConfigChangedListener = null;
        }
        return;
      }

      const providerEl = document.querySelector('[data-setting-key="aiProvider"]') as HTMLInputElement | null;
      const apiKeyEl = document.querySelector('[data-setting-key="aiApiKey"]') as HTMLInputElement | null;
      const modelEl = document.querySelector('[data-setting-key="aiModel"]') as HTMLInputElement | null;
      const modelsEl = document.querySelector('[data-setting-key="aiModels"]') as HTMLInputElement | null;
      const timeoutEl = document.querySelector('[data-setting-key="aiRequestTimeoutSeconds"]') as HTMLInputElement | null;
      const tempEl = document.querySelector('[data-setting-key="aiTemperature"]') as HTMLInputElement | null;
      const maxTokensEl = document.querySelector('[data-setting-key="aiMaxTokens"]') as HTMLInputElement | null;

      const draft = this.plugin.settings;

      if (providerEl) {
        providerEl.value = isNowControlled ? (newConfig.provider || "openai") : (draft.aiProvider || "openai");
        providerEl.disabled = isNowControlled;
      }
      if (baseUrlEl) {
        baseUrlEl.value = isNowControlled ? (newConfig.baseUrl || "") : (draft.aiBaseUrl || "");
        baseUrlEl.disabled = isNowControlled;
      }
      if (apiKeyEl) {
        apiKeyEl.value = isNowControlled ? (newConfig.apiKey || "") : (draft.aiApiKey || "");
        apiKeyEl.disabled = isNowControlled;
      }
      if (modelEl) {
        modelEl.value = isNowControlled ? (newConfig.model || "") : (draft.aiModel || "");
        modelEl.disabled = isNowControlled;
      }
      if (modelsEl) {
        modelsEl.value = isNowControlled
          ? (Array.isArray(newConfig.models) ? newConfig.models.join(", ") : (newConfig.model || ""))
          : (draft.aiModels || "");
        modelsEl.disabled = isNowControlled;
      }
      if (timeoutEl) {
        timeoutEl.value = isNowControlled
          ? (newConfig.requestTimeoutSeconds ?? 30).toString()
          : (draft.aiRequestTimeoutSeconds ?? 30).toString();
        timeoutEl.disabled = isNowControlled;
      }
      if (tempEl) {
        tempEl.value = isNowControlled
          ? (newConfig.temperature ?? 0.7).toString()
          : (draft.aiTemperature ?? 0.7).toString();
        tempEl.disabled = isNowControlled;
      }
      if (maxTokensEl) {
        maxTokensEl.value = isNowControlled
          ? (newConfig.maxTokens ?? 4096).toString()
          : (draft.aiMaxTokens ?? 4096).toString();
        maxTokensEl.disabled = isNowControlled;
      }

      // 切换行置灰状态
      const apiKeys = [
        "aiProvider", "aiBaseUrl", "aiApiKey", "aiModel", "aiModels",
        "aiRequestTimeoutSeconds", "aiTemperature", "aiMaxTokens"
      ];
      for (const key of apiKeys) {
        const el = document.querySelector(`[data-setting-key="${key}"]`);
        if (el) {
          let itemWrapper: HTMLElement | null = el as HTMLElement;
          while (itemWrapper && itemWrapper.parentElement && !itemWrapper.classList.contains("siyuan-time-spent-settings-details-content")) {
            if (itemWrapper.parentElement.classList.contains("siyuan-time-spent-settings-details-content")) {
              break;
            }
            itemWrapper = itemWrapper.parentElement;
          }
          if (itemWrapper) {
            if (isNowControlled) {
              itemWrapper.classList.add("siyuan-time-spent-settings-item--disabled");
            } else {
              itemWrapper.classList.remove("siyuan-time-spent-settings-item--disabled");
            }
          }
        }
      }

      // 切换徽标
      const badge = document.querySelector(".siyuan-time-spent-ai-badge");
      if (badge) {
        badge.className = `siyuan-time-spent-ai-badge ${isNowControlled ? "siyuan-time-spent-ai-badge--managed" : ""}`;
        badge.textContent = isNowControlled
          ? t("settingsAiBadgeManaged")
          : t("settingsAiBadgeLocal");
      }

      // 切换横幅
      const aiContent = document.querySelector('[data-setting-key="aiProvider"]')?.closest(".siyuan-time-spent-settings-details-content");
      if (aiContent) {
        let banner = aiContent.querySelector(".siyuan-time-spent-settings-banner");
        if (isNowControlled) {
          if (!banner) {
            banner = document.createElement("div");
            banner.className = "siyuan-time-spent-settings-banner";
            banner.innerHTML = this.getBannerHtml(newConfig);
            aiContent.insertBefore(banner, aiContent.firstChild);
          } else {
            banner.innerHTML = this.getBannerHtml(newConfig);
          }
        } else {
          if (banner) {
            banner.remove();
          }
        }
      }
    };

    window.addEventListener("siyuan-time-spent:ai-config-changed", this.onAiConfigChangedListener);
  }

  /**
   * 构建思源原生 Setting 实例及各项设置项
   */
  public buildSetting(settings: PluginSettings) {
    this.injectSettingsPanelStyles();

    this.setting = new Setting({
      width: "560px",
      destroyCallback: () => {
        if (this.onAiConfigChangedListener) {
          window.removeEventListener("siyuan-time-spent:ai-config-changed", this.onAiConfigChangedListener);
          this.onAiConfigChangedListener = null;
        }
        if (this.globalTooltip) {
          this.globalTooltip.classList.remove("siyuan-time-spent-global-tooltip--show");
          this.globalTooltip.style.display = "none";
        }
      },
    });

    const isControlled = this.plugin.isAiControlled();
    const activeAiConfig = this.plugin.getActiveAiConfig();

    // ================= 1. 基础设置项 =================
    // 1.0 界面语言设置项
    this.setting.addItem({
      title: t("settingLanguageTitle"),
      description: t("settingLanguageDesc"),
      createActionElement: () => {
        const select = document.createElement("select");
        select.dataset.settingKey = "language";
        select.className = "b3-select fn__flex-center";
        select.style.width = "180px";

        const options: { value: LangSetting; text: string }[] = [
          { value: "auto", text: t("settingLanguageAuto") },
          { value: "zh_CN", text: t("settingLanguageZh") },
          { value: "en_US", text: t("settingLanguageEn") },
        ];

        options.forEach(opt => {
          const optEl = document.createElement("option");
          optEl.value = opt.value;
          optEl.textContent = opt.text;
          if ((settings.language || "auto") === opt.value) {
            optEl.selected = true;
          }
          select.appendChild(optEl);
        });

        select.addEventListener("change", async () => {
          const val = select.value as LangSetting;
          settings.language = val;
          setLangSetting(val);
          await this.plugin.saveSettings();
          showMessage(t("settingLanguageUpdatedMsg"));
        });

        return select;
      },
    });

    // 1.1 日志打印开关项
    this.setting.addItem({
      title: t("settingEnableLogTitle"),
      description: t("settingEnableLogDesc"),
      createActionElement: () => {
        const checkbox = document.createElement("input");
        checkbox.dataset.settingKey = "enableLog";
        checkbox.type = "checkbox";
        checkbox.className = "b3-switch fn__flex-center";
        checkbox.checked = !!settings.enableLog;
        checkbox.addEventListener("change", async () => {
          const isChecked = checkbox.checked;
          settings.enableLog = isChecked;
          Logger.setEnableLog(isChecked);
          await this.plugin.saveSettings();
        });
        return checkbox;
      },
    });

    // 1.2 在页签打开开关项
    this.setting.addItem({
      title: t("settingOpenInTabTitle"),
      description: t("settingOpenInTabDesc"),
      createActionElement: () => {
        const checkbox = document.createElement("input");
        checkbox.dataset.settingKey = "openInTab";
        checkbox.type = "checkbox";
        checkbox.className = "b3-switch fn__flex-center";
        checkbox.checked = settings.openInTab ?? true;
        checkbox.addEventListener("change", async () => {
          const isChecked = checkbox.checked;
          settings.openInTab = isChecked;
          await this.plugin.saveSettings();
        });
        return checkbox;
      },
    });

    // 1.3 闲置判定阈值（分钟）
    this.setting.addItem({
      title: t("settingIdleThresholdTitle"),
      description: t("settingIdleThresholdDesc"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "idleThresholdMinutes";
        input.type = "number";
        input.min = "1";
        input.max = "60";
        input.className = "b3-text-field fn__flex-center";
        input.style.width = "90px";
        input.value = (settings.idleThresholdMinutes ?? 5).toString();
        input.addEventListener("change", async () => {
          let val = parseInt(input.value, 10);
          if (isNaN(val) || val < 1) val = 1;
          if (val > 60) val = 60;
          input.value = val.toString();
          settings.idleThresholdMinutes = val;
          if (this.plugin.timeTracker) {
            this.plugin.timeTracker.updateIdleThreshold(val);
          }
          await this.plugin.saveSettings();
        });
        return input;
      },
    });

    // 1.3.1 浏览阈值下限（秒）
    this.setting.addItem({
      title: t("settingMinBrowseThresholdTitle"),
      description: t("settingMinBrowseThresholdDesc"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "minBrowseThresholdSeconds";
        input.type = "number";
        input.min = "0";
        input.max = "3600";
        input.className = "b3-text-field fn__flex-center";
        input.style.width = "90px";
        input.value = (settings.minBrowseThresholdSeconds ?? 5).toString();
        input.addEventListener("change", async () => {
          let val = parseInt(input.value, 10);
          if (isNaN(val) || val < 0) val = 0;
          if (val > 3600) val = 3600;
          input.value = val.toString();
          settings.minBrowseThresholdSeconds = val;
          if (this.plugin.timeTracker) {
            this.plugin.timeTracker.updateMinBrowseThreshold(val);
          }
          await this.plugin.saveSettings();
        });
        return input;
      },
    });

    // 1.3.2 严格计时开关项（思源失焦时不计入）
    this.setting.addItem({
      title: t("settingStrictWindowFocusTitle"),
      description: t("settingStrictWindowFocusDesc"),
      createActionElement: () => {
        const checkbox = document.createElement("input");
        checkbox.dataset.settingKey = "strictWindowFocus";
        checkbox.type = "checkbox";
        checkbox.className = "b3-switch fn__flex-center";
        checkbox.checked = !!settings.strictWindowFocus;
        checkbox.addEventListener("change", async () => {
          const isChecked = checkbox.checked;
          settings.strictWindowFocus = isChecked;
          if (this.plugin.timeTracker) {
            this.plugin.timeTracker.updateStrictWindowFocus(isChecked);
          }
          await this.plugin.saveSettings();
        });
        return checkbox;
      },
    });

    // 1.4 离桌归因提醒卡片开关项
    this.setting.addItem({
      title: t("settingEnableAfkPromptTitle"),
      description: t("settingEnableAfkPromptDesc"),
      createActionElement: () => {
        const checkbox = document.createElement("input");
        checkbox.dataset.settingKey = "enableAfkPrompt";
        checkbox.type = "checkbox";
        checkbox.className = "b3-switch fn__flex-center";
        checkbox.checked = !!settings.enableAfkPrompt;
        checkbox.addEventListener("change", async () => {
          const isChecked = checkbox.checked;
          settings.enableAfkPrompt = isChecked;
          await this.plugin.saveSettings();
        });
        return checkbox;
      },
    });

    // 1.5 自动沉淀至每日日记开关项
    this.setting.addItem({
      title: t("settingEnableDailyNoteTitle"),
      description: t("settingEnableDailyNoteDesc"),
      createActionElement: () => {
        const checkbox = document.createElement("input");
        checkbox.dataset.settingKey = "enableDailyNoteArchiving";
        checkbox.type = "checkbox";
        checkbox.className = "b3-switch fn__flex-center";
        checkbox.checked = !!settings.enableDailyNoteArchiving;
        checkbox.addEventListener("change", async () => {
          const isChecked = checkbox.checked;
          settings.enableDailyNoteArchiving = isChecked;
          await this.plugin.saveSettings();
        });
        return checkbox;
      },
    });

    // ================= 1.6~1.11 番茄钟与心流专属设置项 =================
    // 交互设计形态
    this.setting.addItem({
      title: t("settingPomodoroThemeStyleTitle"),
      description: t("settingPomodoroThemeStyleDesc"),
      createActionElement: () => {
        const select = document.createElement("select");
        select.dataset.settingKey = "pomodoroThemeStyle";
        select.className = "b3-select fn__flex-center";
        select.style.width = "220px";

        const options = [
          { value: "zen", text: t("settingPomodoroThemeStyleZen") },
          { value: "chrono", text: t("settingPomodoroThemeStyleChrono") },
          { value: "hourglass", text: t("settingPomodoroThemeStyleHourglass") },
        ];

        options.forEach(opt => {
          const optEl = document.createElement("option");
          optEl.value = opt.value;
          optEl.textContent = opt.text;
          if ((settings.pomodoroThemeStyle || "zen") === opt.value) {
            optEl.selected = true;
          }
          select.appendChild(optEl);
        });

        select.addEventListener("change", async () => {
          settings.pomodoroThemeStyle = select.value as 'zen' | 'chrono' | 'hourglass';
          await this.plugin.saveSettings();
          window.dispatchEvent(new CustomEvent("siyuan-time-spent:pomodoro-config-changed", { detail: settings }));
        });

        return select;
      },
    });

    // 动效仪式感级别
    this.setting.addItem({
      title: t("settingPomodoroAnimationTitle"),
      description: t("settingPomodoroAnimationDesc"),
      createActionElement: () => {
        const select = document.createElement("select");
        select.dataset.settingKey = "pomodoroAnimationIntensity";
        select.className = "b3-select fn__flex-center";
        select.style.width = "220px";

        const options = [
          { value: "expressive", text: t("settingPomodoroAnimationExpressive") },
          { value: "calm", text: t("settingPomodoroAnimationCalm") },
        ];

        options.forEach(opt => {
          const optEl = document.createElement("option");
          optEl.value = opt.value;
          optEl.textContent = opt.text;
          if ((settings.pomodoroAnimationIntensity || "expressive") === opt.value) {
            optEl.selected = true;
          }
          select.appendChild(optEl);
        });

        select.addEventListener("change", async () => {
          settings.pomodoroAnimationIntensity = select.value as 'calm' | 'expressive';
          await this.plugin.saveSettings();
          window.dispatchEvent(new CustomEvent("siyuan-time-spent:pomodoro-config-changed", { detail: settings }));
        });

        return select;
      },
    });

    // 默认专注时长（分钟）
    this.setting.addItem({
      title: t("settingPomodoroWorkMinutesTitle"),
      description: t("settingPomodoroWorkMinutesDesc"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "pomodoroWorkMinutes";
        input.type = "number";
        input.min = "1";
        input.max = "180";
        input.className = "b3-text-field fn__flex-center";
        input.style.width = "90px";
        input.value = (settings.pomodoroWorkMinutes ?? 25).toString();
        input.addEventListener("change", async () => {
          let val = parseInt(input.value, 10);
          if (isNaN(val) || val < 1) val = 1;
          if (val > 180) val = 180;
          input.value = val.toString();
          settings.pomodoroWorkMinutes = val;
          await this.plugin.saveSettings();
          window.dispatchEvent(new CustomEvent("siyuan-time-spent:pomodoro-config-changed", { detail: settings }));
        });
        return input;
      },
    });

    // 默认短休息时长（分钟）
    this.setting.addItem({
      title: t("settingPomodoroBreakMinutesTitle"),
      description: t("settingPomodoroBreakMinutesDesc"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "pomodoroBreakMinutes";
        input.type = "number";
        input.min = "1";
        input.max = "60";
        input.className = "b3-text-field fn__flex-center";
        input.style.width = "90px";
        input.value = (settings.pomodoroBreakMinutes ?? 5).toString();
        input.addEventListener("change", async () => {
          let val = parseInt(input.value, 10);
          if (isNaN(val) || val < 1) val = 1;
          if (val > 60) val = 60;
          input.value = val.toString();
          settings.pomodoroBreakMinutes = val;
          await this.plugin.saveSettings();
          window.dispatchEvent(new CustomEvent("siyuan-time-spent:pomodoro-config-changed", { detail: settings }));
        });
        return input;
      },
    });

    // 和弦音效开关
    this.setting.addItem({
      title: t("settingPomodoroSoundTitle"),
      description: t("settingPomodoroSoundDesc"),
      createActionElement: () => {
        const checkbox = document.createElement("input");
        checkbox.dataset.settingKey = "pomodoroSound";
        checkbox.type = "checkbox";
        checkbox.className = "b3-switch fn__flex-center";
        checkbox.checked = settings.pomodoroSound ?? true;
        checkbox.addEventListener("change", async () => {
          settings.pomodoroSound = checkbox.checked;
          await this.plugin.saveSettings();
        });
        return checkbox;
      },
    });

    // 系统桌面通知开关
    this.setting.addItem({
      title: t("settingPomodoroNotificationTitle"),
      description: t("settingPomodoroNotificationDesc"),
      createActionElement: () => {
        const checkbox = document.createElement("input");
        checkbox.dataset.settingKey = "pomodoroNotification";
        checkbox.type = "checkbox";
        checkbox.className = "b3-switch fn__flex-center";
        checkbox.checked = settings.pomodoroNotification ?? true;
        checkbox.addEventListener("change", async () => {
          settings.pomodoroNotification = checkbox.checked;
          await this.plugin.saveSettings();
        });
        return checkbox;
      },
    });

    // ================= 1.6 - 1.13 番茄钟心流体验扩展项 =================
    // 1.6 一轮番茄数
    this.setting.addItem({
      title: t("settingPomodoroCycleSizeTitle"),
      description: t("settingPomodoroCycleSizeDesc"),
      createActionElement: () => this.buildNumberSetting(
        "pomodoroCycleSize",
        settings.pomodoroCycleSize ?? 4,
        2,
        8,
        settings,
        async (val) => {
          settings.pomodoroCycleSize = val;
          this.plugin.pomodoroManager?.setCycleSize(val);
        },
      ),
    });

    // 1.7 长休息时长
    this.setting.addItem({
      title: t("settingPomodoroLongBreakTitle"),
      description: t("settingPomodoroLongBreakDesc"),
      createActionElement: () => this.buildNumberSetting(
        "pomodoroLongBreakMinutes",
        settings.pomodoroLongBreakMinutes ?? 15,
        5,
        60,
        settings,
        async (val) => {
          settings.pomodoroLongBreakMinutes = val;
        },
      ),
    });

    // 1.8 离桌守卫
    this.setting.addItem({
      title: t("settingPomodoroAfkGuardianTitle"),
      description: t("settingPomodoroAfkGuardianDesc"),
      createActionElement: () => this.buildSwitchSetting(
        "pomodoroAfkGuardian",
        settings.pomodoroAfkGuardian ?? true,
        settings,
        async (val) => {
          settings.pomodoroAfkGuardian = val;
        },
      ),
    });

    // 1.9 打断记录
    this.setting.addItem({
      title: t("settingPomodoroInterruptionTitle"),
      description: t("settingPomodoroInterruptionDesc"),
      createActionElement: () => this.buildSwitchSetting(
        "pomodoroInterruptionLog",
        settings.pomodoroInterruptionLog ?? true,
        settings,
        async (val) => {
          settings.pomodoroInterruptionLog = val;
        },
      ),
    });

    // 1.10 智能时长推荐
    this.setting.addItem({
      title: t("settingPomodoroSmartDurationTitle"),
      description: t("settingPomodoroSmartDurationDesc"),
      createActionElement: () => this.buildSwitchSetting(
        "pomodoroSmartDuration",
        settings.pomodoroSmartDuration ?? true,
        settings,
        async (val) => {
          settings.pomodoroSmartDuration = val;
        },
      ),
    });

    // 1.11 达成微时刻
    this.setting.addItem({
      title: t("settingPomodoroAchievementTitle"),
      description: t("settingPomodoroAchievementDesc"),
      createActionElement: () => this.buildSwitchSetting(
        "pomodoroAchievementMoment",
        settings.pomodoroAchievementMoment ?? true,
        settings,
        async (val) => {
          settings.pomodoroAchievementMoment = val;
        },
      ),
    });

    // 1.12 键盘快捷键
    this.setting.addItem({
      title: t("settingPomodoroShortcutTitle"),
      description: t("settingPomodoroShortcutDesc"),
      createActionElement: () => this.buildSwitchSetting(
        "pomodoroShortcut",
        settings.pomodoroShortcut ?? true,
        settings,
        async (val) => {
          settings.pomodoroShortcut = val;
        },
      ),
    });

    // 1.13 表盘滚轮微调
    this.setting.addItem({
      title: t("settingPomodoroWheelTitle"),
      description: t("settingPomodoroWheelDesc"),
      createActionElement: () => this.buildSwitchSetting(
        "pomodoroWheelAdjust",
        settings.pomodoroWheelAdjust ?? true,
        settings,
        async (val) => {
          settings.pomodoroWheelAdjust = val;
        },
      ),
    });

    // 1.14 专注完成自动开始休息
    this.setting.addItem({
      title: t("settingPomodoroAutoStartBreakTitle"),
      description: t("settingPomodoroAutoStartBreakDesc"),
      createActionElement: () => this.buildSwitchSetting(
        "pomodoroAutoStartBreak",
        settings.pomodoroAutoStartBreak ?? false,
        settings,
        async (val) => {
          settings.pomodoroAutoStartBreak = val;
        },
      ),
    });

    // 1.15 顶栏番茄钟快捷图标
    this.setting.addItem({
      title: t("settingEnableTopBarPomodoroTitle"),
      description: t("settingEnableTopBarPomodoroDesc"),
      createActionElement: () => this.buildSwitchSetting(
        "enableTopBarPomodoro",
        settings.enableTopBarPomodoro ?? true,
        settings,
        async (val) => {
          settings.enableTopBarPomodoro = val;
          if (val) {
            this.plugin.initTopBarPomodoro();
          } else {
            this.plugin.removeTopBarPomodoro();
          }
        },
      ),
    });

    // 1.16 极简小窗默认置顶
    this.setting.addItem({
      title: t("settingPomodoroMiniAlwaysOnTopTitle"),
      description: t("settingPomodoroMiniAlwaysOnTopDesc"),
      createActionElement: () => this.buildSwitchSetting(
        "pomodoroMiniAlwaysOnTop",
        settings.pomodoroMiniAlwaysOnTop ?? true,
        settings,
        async (val) => {
          settings.pomodoroMiniAlwaysOnTop = val;
          if (this.plugin.miniWindowManager) {
            this.plugin.miniWindowManager.alwaysOnTop = val;
          }
        },
      ),
    });

    // ================= 2. AI 服务设置项 =================
    // 2.1 API 提供商
    this.setting.addItem({
      title: t("settingsAiProviderTitle"),
      description: t("settingsAiProviderDescription"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "aiProvider";
        input.className = "b3-text-field fn__flex-center";
        input.type = "text";
        input.value = isControlled && activeAiConfig
          ? activeAiConfig.provider || "openai"
          : settings.aiProvider || "openai";
        input.disabled = isControlled;
        if (!isControlled) {
          input.addEventListener("change", async () => {
            settings.aiProvider = input.value.trim();
            await this.plugin.saveSettings();
          });
        }
        return input;
      },
    });

    // 2.2 API 接口地址
    this.setting.addItem({
      title: t("settingsAiBaseUrlTitle"),
      description: t("settingsAiBaseUrlDescription"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "aiBaseUrl";
        input.className = "b3-text-field fn__flex-center";
        input.type = "text";
        input.value = isControlled && activeAiConfig
          ? activeAiConfig.baseUrl || ""
          : settings.aiBaseUrl || "";
        input.disabled = isControlled;
        if (!isControlled) {
          input.addEventListener("change", async () => {
            settings.aiBaseUrl = input.value.trim();
            await this.plugin.saveSettings();
          });
        }
        return input;
      },
    });

    // 2.3 API 密钥
    this.setting.addItem({
      title: t("settingsAiApiKeyTitle"),
      description: t("settingsAiApiKeyDescription"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "aiApiKey";
        input.className = "b3-text-field fn__flex-center";
        input.type = "password";
        input.value = isControlled && activeAiConfig
          ? activeAiConfig.apiKey || ""
          : settings.aiApiKey || "";
        input.disabled = isControlled;
        if (!isControlled) {
          input.addEventListener("change", async () => {
            settings.aiApiKey = input.value.trim();
            await this.plugin.saveSettings();
          });
        }
        return input;
      },
    });

    // 2.4 模型名称
    this.setting.addItem({
      title: t("settingsAiModelTitle"),
      description: t("settingsAiModelDescription"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "aiModel";
        input.className = "b3-text-field fn__flex-center";
        input.type = "text";
        input.value = isControlled && activeAiConfig
          ? activeAiConfig.model || ""
          : settings.aiModel || "";
        input.disabled = isControlled;
        if (!isControlled) {
          input.addEventListener("change", async () => {
            settings.aiModel = input.value.trim();
            await this.plugin.saveSettings();
          });
        }
        return input;
      },
    });

    // 2.5 可选模型列表
    this.setting.addItem({
      title: t("settingsAiModelsTitle"),
      description: t("settingsAiModelsDescription"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "aiModels";
        input.className = "b3-text-field fn__flex-center";
        input.type = "text";
        input.value = isControlled && activeAiConfig
          ? Array.isArray(activeAiConfig.models)
            ? activeAiConfig.models.join(", ")
            : activeAiConfig.model || ""
          : settings.aiModels || "";
        input.disabled = isControlled;
        if (!isControlled) {
          input.addEventListener("change", async () => {
            settings.aiModels = input.value.trim();
            await this.plugin.saveSettings();
          });
        }
        return input;
      },
    });

    // 2.6 请求超时 (秒)
    this.setting.addItem({
      title: t("settingsAiRequestTimeoutSecondsTitle"),
      description: t("settingsAiRequestTimeoutSecondsDescription"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "aiRequestTimeoutSeconds";
        input.className = "b3-text-field fn__flex-center";
        input.type = "number";
        input.min = "5";
        input.max = "300";
        input.value = isControlled && activeAiConfig
          ? (activeAiConfig.requestTimeoutSeconds ?? 30).toString()
          : (settings.aiRequestTimeoutSeconds ?? 30).toString();
        input.disabled = isControlled;
        if (!isControlled) {
          input.addEventListener("change", async () => {
            const val = Number.parseInt(input.value, 10);
            settings.aiRequestTimeoutSeconds = Number.isNaN(val)
              ? 30
              : Math.min(300, Math.max(5, val));
            input.value = settings.aiRequestTimeoutSeconds.toString();
            await this.plugin.saveSettings();
          });
        }
        return input;
      },
    });

    // 2.7 温度 (Temperature)
    this.setting.addItem({
      title: t("settingsAiTemperatureTitle"),
      description: t("settingsAiTemperatureDescription"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "aiTemperature";
        input.className = "b3-text-field fn__flex-center";
        input.type = "number";
        input.min = "0";
        input.max = "2";
        input.step = "0.1";
        input.value = isControlled && activeAiConfig
          ? (activeAiConfig.temperature ?? 0.7).toString()
          : (settings.aiTemperature ?? 0.7).toString();
        input.disabled = isControlled;
        if (!isControlled) {
          input.addEventListener("change", async () => {
            const val = Number.parseFloat(input.value);
            settings.aiTemperature = Number.isNaN(val)
              ? 0.7
              : Math.min(2, Math.max(0, val));
            input.value = settings.aiTemperature.toString();
            await this.plugin.saveSettings();
          });
        }
        return input;
      },
    });

    // 2.8 最大 Token 数
    this.setting.addItem({
      title: t("settingsAiMaxTokensTitle"),
      description: t("settingsAiMaxTokensDescription"),
      createActionElement: () => {
        const input = document.createElement("input");
        input.dataset.settingKey = "aiMaxTokens";
        input.className = "b3-text-field fn__flex-center";
        input.type = "number";
        input.min = "1";
        input.max = "65536";
        input.value = isControlled && activeAiConfig
          ? (activeAiConfig.maxTokens ?? 4096).toString()
          : (settings.aiMaxTokens ?? 4096).toString();
        input.disabled = isControlled;
        if (!isControlled) {
          input.addEventListener("change", async () => {
            const val = Number.parseInt(input.value, 10);
            settings.aiMaxTokens = Number.isNaN(val)
              ? 4096
              : Math.min(65536, Math.max(1, val));
            input.value = settings.aiMaxTokens.toString();
            await this.plugin.saveSettings();
          });
        }
        return input;
      },
    });

    // 挂载到 plugin 实例供思源调用
    this.plugin.setting = this.setting;
  }

  /**
   * 构建数值型设置项（带上下限夹紧）
   * 与既有手写数值项的 DOM 结构、事件流、热更新广播完全一致，仅将重复部分参数化
   */
  private buildNumberSetting(
    key: string,
    value: number,
    min: number,
    max: number,
    settings: PluginSettings,
    onChange: (val: number) => void | Promise<void>,
  ): HTMLInputElement {
    const input = document.createElement("input");
    input.dataset.settingKey = key;
    input.type = "number";
    input.min = min.toString();
    input.max = max.toString();
    input.className = "b3-text-field fn__flex-center";
    input.style.width = "90px";
    input.value = value.toString();
    input.addEventListener("change", async () => {
      let val = parseInt(input.value, 10);
      if (isNaN(val) || val < min) val = min;
      if (val > max) val = max;
      input.value = val.toString();
      await onChange(val);
      await this.plugin.saveSettings();
      window.dispatchEvent(new CustomEvent("siyuan-time-spent:pomodoro-config-changed", { detail: settings }));
    });
    return input;
  }

  /**
   * 构建开关型设置项
   * 与既有 pomodoroNotification 开关的 DOM 结构、事件流一致，仅补上热更新广播
   */
  private buildSwitchSetting(
    key: string,
    checked: boolean,
    settings: PluginSettings,
    onChange: (val: boolean) => void | Promise<void>,
  ): HTMLInputElement {
    const checkbox = document.createElement("input");
    checkbox.dataset.settingKey = key;
    checkbox.type = "checkbox";
    checkbox.className = "b3-switch fn__flex-center";
    checkbox.checked = checked;
    checkbox.addEventListener("change", async () => {
      await onChange(checkbox.checked);
      await this.plugin.saveSettings();
      window.dispatchEvent(new CustomEvent("siyuan-time-spent:pomodoro-config-changed", { detail: settings }));
    });
    return checkbox;
  }

  /**
   * 将设置项分类组织为统一的折叠卡片（基础设置、AI 服务）
   * 彻底避免混排和分栏挤压，保证所有卡片及条目完全左对齐
   */
  private categorizeSettings(isControlled: boolean) {
    const anchorEl = (document.querySelector('[data-setting-key="language"]') || document.querySelector('[data-setting-key="enableLog"]')) as HTMLElement | null;
    if (!anchorEl) return;

    let wrapper: HTMLElement | null = anchorEl;
    while (wrapper && wrapper.parentElement) {
      const parent = wrapper.parentElement;
      if (parent.classList.contains("b3-dialog__content") || parent.children.length > 5) {
        break;
      }
      wrapper = parent;
    }

    const container = (anchorEl.closest(".b3-dialog__content") || wrapper?.parentElement) as HTMLElement | null;
    if (!container) return;

    const groups = [
      {
        id: "basic",
        title: t("settingsGroupBasic"),
        keys: [
          "language",
          "enableLog",
          "openInTab",
          "idleThresholdMinutes",
          "minBrowseThresholdSeconds",
          "strictWindowFocus",
          "enableAfkPrompt",
          "enableDailyNoteArchiving",
        ],
        open: true,
      },
      {
        id: "pomodoro",
        title: t("settingsGroupPomodoro"),
        keys: [
          "enableStatusBarTimer",
          "enableTopBarPomodoro",
          "pomodoroThemeStyle",
          "pomodoroAnimationIntensity",
          "pomodoroWorkMinutes",
          "pomodoroBreakMinutes",
          "pomodoroSound",
          "pomodoroNotification",
          "pomodoroCycleSize",
          "pomodoroLongBreakMinutes",
          "pomodoroAfkGuardian",
          "pomodoroInterruptionLog",
          "pomodoroSmartDuration",
          "pomodoroAchievementMoment",
          "pomodoroShortcut",
          "pomodoroWheelAdjust",
          "pomodoroAutoStartBreak",
          "pomodoroMiniAlwaysOnTop",
        ],
        open: true,
      },
      {
        id: "ai",
        title: t("settingsGroupAi"),
        keys: [
          "aiProvider",
          "aiBaseUrl",
          "aiApiKey",
          "aiModel",
          "aiModels",
          "aiRequestTimeoutSeconds",
          "aiTemperature",
          "aiMaxTokens",
        ],
        open: true,
      },
    ];

    const itemWrappersMap = new Map<string, HTMLElement>();
    for (const group of groups) {
      for (const key of group.keys) {
        const el = container.querySelector(`[data-setting-key="${key}"]`) as HTMLElement | null;
        if (el) {
          let itemWrapper: HTMLElement | null = el;
          while (itemWrapper && itemWrapper.parentElement !== container) {
            itemWrapper = itemWrapper.parentElement;
          }
          if (itemWrapper) {
            itemWrappersMap.set(key, itemWrapper);

            const apiKeys = [
              "aiProvider", "aiBaseUrl", "aiApiKey", "aiModel", "aiModels",
              "aiRequestTimeoutSeconds", "aiTemperature", "aiMaxTokens"
            ];
            if (isControlled && apiKeys.includes(key)) {
              itemWrapper.classList.add("siyuan-time-spent-settings-item--disabled");
            }
          }
        }
      }
    }

    // 全量设置项描述映射字典，双保险确保每个选项在悬浮时均具备清晰 Tooltip
    const settingDescriptions: Record<string, string> = {
      // 基础设置
      language: t("settingLanguageDesc"),
      enableLog: t("settingEnableLogDesc"),
      openInTab: t("settingOpenInTabDesc"),
      idleThresholdMinutes: t("settingIdleThresholdDesc"),
      minBrowseThresholdSeconds: t("settingMinBrowseThresholdDesc"),
      strictWindowFocus: t("settingStrictWindowFocusDesc"),
      enableAfkPrompt: t("settingEnableAfkPromptDesc"),
      enableDailyNoteArchiving: t("settingEnableDailyNoteDesc"),

      // 番茄钟双模引擎设置
      enableStatusBarTimer: t("settingEnableStatusBarTimerDesc"),
      enableTopBarPomodoro: t("settingEnableTopBarPomodoroDesc"),
      pomodoroThemeStyle: t("settingPomodoroThemeStyleDesc"),
      pomodoroAnimationIntensity: t("settingPomodoroAnimationDesc"),
      pomodoroWorkMinutes: t("settingPomodoroWorkMinutesDesc"),
      pomodoroBreakMinutes: t("settingPomodoroBreakMinutesDesc"),
      pomodoroSound: t("settingPomodoroSoundDesc"),
      pomodoroNotification: t("settingPomodoroNotificationDesc"),
      pomodoroCycleSize: t("settingPomodoroCycleSizeDesc"),
      pomodoroLongBreakMinutes: t("settingPomodoroLongBreakMinutesDesc"),
      pomodoroAfkGuardian: t("settingPomodoroAfkGuardianDesc"),
      pomodoroInterruptionLog: t("settingPomodoroInterruptionLogDesc"),
      pomodoroSmartDuration: t("settingPomodoroSmartDurationDesc"),
      pomodoroAchievementMoment: t("settingPomodoroAchievementMomentDesc"),
      pomodoroShortcut: t("settingPomodoroShortcutDesc"),
      pomodoroWheelAdjust: t("settingPomodoroWheelAdjustDesc"),
      pomodoroAutoStartBreak: t("settingPomodoroAutoStartBreakDesc"),
      pomodoroMiniAlwaysOnTop: t("settingPomodoroMiniAlwaysOnTopDesc"),

      // AI 服务设置
      aiProvider: t("settingsAiProviderDescription"),
      aiBaseUrl: t("settingsAiBaseUrlDescription"),
      aiApiKey: t("settingsAiApiKeyDescription"),
      aiModel: t("settingsAiModelDescription"),
      aiModels: t("settingsAiModelsDescription"),
      aiRequestTimeoutSeconds: t("settingsAiRequestTimeoutSecondsDescription"),
      aiTemperature: t("settingsAiTemperatureDescription"),
      aiMaxTokens: t("settingsAiMaxTokensDescription"),
    };

    // 收集所有设置项容器（包含所有分组项及其他未分组项）
    const allWrappers: HTMLElement[] = [];
    itemWrappersMap.forEach((wrapper) => {
      if (!allWrappers.includes(wrapper)) allWrappers.push(wrapper);
    });
    container.querySelectorAll(".b3-label.config-item, .config-item").forEach((node) => {
      const el = node as HTMLElement;
      if (!allWrappers.includes(el)) allWrappers.push(el);
    });

    allWrappers.forEach((itemWrapper) => {
      const keyEl = itemWrapper.querySelector("[data-setting-key]") as HTMLElement | null;
      const key = keyEl?.dataset.settingKey || "";
      const descEl = itemWrapper.querySelector(".b3-label__text") as HTMLElement | null;

      // 优先从 DOM 读取描述文本，若无则从字典映射获取
      let desc = descEl?.textContent?.trim() || "";
      if (!desc && key && settingDescriptions[key]) {
        desc = settingDescriptions[key];
      }
      if (!desc) {
        const titleEl = itemWrapper.querySelector(".config-name") as HTMLElement | null;
        desc = titleEl?.textContent?.trim() || "";
      }

      // 隐藏原生占位文本，保持整洁统一单行行高
      if (descEl) {
        descEl.style.display = "none";
      }

      if (!desc) return;
      itemWrapper.dataset.timeSpentTooltip = desc;

      if (!(itemWrapper as any).__tooltipBound) {
        (itemWrapper as any).__tooltipBound = true;

        itemWrapper.addEventListener("mouseenter", () => {
          const text = itemWrapper.dataset.timeSpentTooltip;
          if (!text) return;

          const tooltip = this.getOrCreateGlobalTooltip();
          tooltip.textContent = text;
          tooltip.style.display = "block";
          tooltip.style.visibility = "hidden";
          tooltip.classList.remove("siyuan-time-spent-global-tooltip--show");

          void tooltip.offsetHeight;

          const tooltipH = tooltip.offsetHeight || 36;
          const tooltipW = tooltip.offsetWidth || 260;
          const rect = itemWrapper.getBoundingClientRect();
          let top = rect.bottom + 6;
          // 若下方超出视口，向上翻转展示
          if (top + tooltipH > window.innerHeight - 10) {
            top = Math.max(8, rect.top - tooltipH - 6);
          }
          const rawLeft = rect.left + 16;
          const left = Math.max(8, Math.min(rawLeft, window.innerWidth - tooltipW - 8));

          tooltip.style.top = `${top}px`;
          tooltip.style.left = `${left}px`;
          tooltip.style.visibility = "";
          tooltip.classList.add("siyuan-time-spent-global-tooltip--show");
        });

        itemWrapper.addEventListener("mouseleave", () => {
          const tooltip = this.getOrCreateGlobalTooltip();
          tooltip.classList.remove("siyuan-time-spent-global-tooltip--show");
          tooltip.style.display = "none";
        });
      }
    });

    if (!(container as any).__tooltipScrollBound) {
      (container as any).__tooltipScrollBound = true;
      container.addEventListener(
        "scroll",
        () => {
          const tooltip = this.getOrCreateGlobalTooltip();
          tooltip.classList.remove("siyuan-time-spent-global-tooltip--show");
          tooltip.style.display = "none";
        },
        { passive: true }
      );
    }

    const categorizedWrappers = new Set(itemWrappersMap.values());
    const otherWrappers: HTMLElement[] = [];
    Array.from(container.children).forEach((child) => {
      const htmlChild = child as HTMLElement;
      if (
        htmlChild.tagName !== "DETAILS" &&
        htmlChild.tagName !== "STYLE" &&
        !categorizedWrappers.has(htmlChild)
      ) {
        otherWrappers.push(htmlChild);
      }
    });

    // 逐组创建 details 折叠卡片并移入子项
    groups.forEach((group) => {
      const groupWrappers = group.keys
        .map((k) => itemWrappersMap.get(k))
        .filter((w): w is HTMLElement => !!w);

      if (groupWrappers.length === 0) return;

      const details = document.createElement("details");
      details.className = "siyuan-time-spent-settings-details";
      if (group.open) {
        details.setAttribute("open", "");
      }

      const summary = document.createElement("summary");
      summary.className = "siyuan-time-spent-settings-summary fn__flex fn__flex-center";

      const arrowIcon = document.createElement("span");
      arrowIcon.className = "siyuan-time-spent-settings-summary-arrow fn__flex fn__flex-center";
      arrowIcon.innerHTML = `<svg viewBox="0 0 24 24" class="siyuan-time-spent-settings-arrow-svg"><path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.41z"/></svg>`;

      const titleSpan = document.createElement("span");
      titleSpan.className = "siyuan-time-spent-settings-summary-title";
      titleSpan.textContent = group.title;

      summary.appendChild(arrowIcon);
      summary.appendChild(titleSpan);

      if (group.id === "ai") {
        const badge = document.createElement("span");
        badge.className = `siyuan-time-spent-ai-badge ${isControlled ? "siyuan-time-spent-ai-badge--managed" : ""}`;
        badge.textContent = isControlled
          ? t("settingsAiBadgeManaged")
          : t("settingsAiBadgeLocal");
        summary.appendChild(badge);
      }

      details.appendChild(summary);

      const contentDiv = document.createElement("div");
      contentDiv.className = "siyuan-time-spent-settings-details-content";

      if (group.id === "ai" && isControlled) {
        const banner = document.createElement("div");
        banner.className = "siyuan-time-spent-settings-banner";
        banner.innerHTML = this.getBannerHtml(this.plugin.getActiveAiConfig());
        contentDiv.appendChild(banner);
      }

      groupWrappers.forEach((wrapper) => {
        const providerEl = wrapper.querySelector('[data-setting-key="aiProvider"]');
        if (providerEl) {
          const separator = document.createElement("div");
          separator.className = "siyuan-time-spent-settings-separator siyuan-time-spent-settings-separator--first";
          const title = document.createElement("div");
          title.className = "siyuan-time-spent-settings-separator-title";
          title.textContent = t("settingsGroupAiApiSubTitle");
          separator.appendChild(title);
          contentDiv.appendChild(separator);
        }
        contentDiv.appendChild(wrapper);
      });

      details.appendChild(contentDiv);
      container.appendChild(details);
    });

    if (otherWrappers.length > 0) {
      const details = document.createElement("details");
      details.className = "siyuan-time-spent-settings-details";
      details.setAttribute("open", "");

      const summary = document.createElement("summary");
      summary.className = "siyuan-time-spent-settings-summary fn__flex fn__flex-center";

      const arrowIcon = document.createElement("span");
      arrowIcon.className = "siyuan-time-spent-settings-summary-arrow fn__flex fn__flex-center";
      arrowIcon.innerHTML = `<svg viewBox="0 0 24 24" class="siyuan-time-spent-settings-arrow-svg"><path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.41z"/></svg>`;

      const titleSpan = document.createElement("span");
      titleSpan.className = "siyuan-time-spent-settings-summary-title";
      titleSpan.textContent = t("settingsGroupOther");

      summary.appendChild(arrowIcon);
      summary.appendChild(titleSpan);
      details.appendChild(summary);

      const contentDiv = document.createElement("div");
      contentDiv.className = "siyuan-time-spent-settings-details-content";
      otherWrappers.forEach((wrapper) => {
        contentDiv.appendChild(wrapper);
      });
      details.appendChild(contentDiv);
      container.appendChild(details);
    }
  }

  /**
   * 生成接管提示横幅 HTML
   */
  public getBannerHtml(config: { profileName?: string } | null): string {
    const profileText = config?.profileName ? ` (${config.profileName})` : "";
    const rawTpl = t("settingsAiControlledHint");
    return rawTpl.replace("{profile}", profileText);
  }

  /**
   * 获取或创建挂在 body 下的全局 Tooltip，避免被父容器 overflow 裁剪
   */
  private getOrCreateGlobalTooltip(): HTMLElement {
    if (this.globalTooltip) return this.globalTooltip;
    this.globalTooltip = document.querySelector(".siyuan-time-spent-global-tooltip") as HTMLElement | null;
    if (!this.globalTooltip) {
      this.globalTooltip = document.createElement("div");
      this.globalTooltip.className = "siyuan-time-spent-global-tooltip";
      document.body.appendChild(this.globalTooltip);
    }
    return this.globalTooltip;
  }

  /**
   * 注入设置面板专用样式（完全对齐 siyuan-canvas 标准风格）
   */
  private injectSettingsPanelStyles() {
    if (document.getElementById("siyuan-time-spent-settings-panel-styles")) return;

    const style = document.createElement("style");
    style.id = "siyuan-time-spent-settings-panel-styles";
    style.textContent = `
      /* 折叠卡片容器：与 siyuan-canvas 保持完全一致的优雅圆角卡片 */
      .siyuan-time-spent-settings-details {
        margin: 6px 0 18px 0 !important;
        border: 1px solid var(--b3-theme-border, rgba(0,0,0,0.1)) !important;
        border-radius: 8px !important;
        background-color: rgba(120, 120, 128, 0.06) !important;
        display: block !important;
        transition: all 0.2s ease-in-out !important;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.03) !important;
        box-sizing: border-box !important;
      }
      .siyuan-time-spent-settings-details[open] {
        background-color: var(--b3-theme-background) !important;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.06) !important;
      }

      /* 头部摘要行：完全左对齐、点击展开/折叠 */
      .siyuan-time-spent-settings-summary {
        padding: 14px 18px !important;
        font-size: 14px !important;
        font-weight: 600 !important;
        cursor: pointer !important;
        user-select: none !important;
        background-color: rgba(120, 120, 128, 0.04) !important;
        border-bottom: 1px solid transparent !important;
        display: flex !important;
        align-items: center !important;
        color: var(--b3-theme-on-background) !important;
        transition: background-color 0.2s ease !important;
        outline: none !important;
        border-radius: 8px !important;
        box-sizing: border-box !important;
      }
      .siyuan-time-spent-settings-details[open] .siyuan-time-spent-settings-summary {
        border-bottom-color: var(--b3-theme-border) !important;
        background-color: rgba(120, 120, 128, 0.02) !important;
        border-radius: 8px 8px 0 0 !important;
      }
      .siyuan-time-spent-settings-summary:hover {
        background-color: rgba(120, 120, 128, 0.1) !important;
      }
      .siyuan-time-spent-settings-summary::-webkit-details-marker,
      .siyuan-time-spent-settings-summary::marker {
        display: none !important;
      }
      .siyuan-time-spent-settings-summary-arrow {
        margin-right: 12px !important;
        width: 16px !important;
        height: 16px !important;
        color: var(--b3-theme-on-background) !important;
        transition: transform 0.2s ease !important;
        opacity: 0.8 !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
      }
      .siyuan-time-spent-settings-arrow-svg {
        width: 100% !important;
        height: 100% !important;
        fill: currentColor !important;
        transition: transform 0.2s ease !important;
      }
      .siyuan-time-spent-settings-details[open] .siyuan-time-spent-settings-summary-arrow {
        transform: rotate(90deg) !important;
      }
      .siyuan-time-spent-settings-summary-title {
        flex: 1 !important;
        letter-spacing: 0.5px !important;
      }

      /* 状态胶囊徽标 */
      .siyuan-time-spent-ai-badge {
        font-size: 11px !important;
        font-weight: 500 !important;
        padding: 2px 8px !important;
        border-radius: 12px !important;
        background-color: var(--b3-theme-surface-lighter, rgba(120, 120, 128, 0.15)) !important;
        color: var(--b3-theme-on-surface-mute, #888) !important;
        margin-right: 4px !important;
      }
      .siyuan-time-spent-ai-badge--managed {
        background-color: rgba(63, 81, 181, 0.15) !important;
        color: #5c6bc0 !important;
      }

      /* 内容面板容器 */
      .siyuan-time-spent-settings-details-content {
        padding: 6px 12px 10px 12px !important;
        box-sizing: border-box !important;
      }

      /* 内部条目行：单行水平布局、左右绝对对齐 */
      .siyuan-time-spent-settings-details-content > .fn__flex,
      .siyuan-time-spent-settings-details-content > .b3-label,
      .siyuan-time-spent-settings-details-content > .config-item,
      .b3-dialog__content .config-item:has([data-setting-key]) {
        padding: 10px 12px !important;
        margin: 2px 0 !important;
        border-bottom: 1px solid var(--b3-theme-border-mute, rgba(0, 0, 0, 0.04)) !important;
        border-radius: 6px !important;
        transition: background-color 0.15s ease !important;
        display: flex !important;
        flex-direction: row !important;
        flex-wrap: nowrap !important;
        align-items: center !important;
        justify-content: space-between !important;
        box-sizing: border-box !important;
      }
      .siyuan-time-spent-settings-details-content > *:hover {
        background-color: var(--b3-theme-hover) !important;
      }
      .siyuan-time-spent-settings-details-content > *:last-child {
        border-bottom: none !important;
      }

      /* 消除思源默认换行分栏 */
      .b3-dialog__content .config-item:has([data-setting-key]) > .fn__flex-1,
      .siyuan-time-spent-settings-details-content .config-item:has([data-setting-key]) > .fn__flex-1 {
        flex: 1 1 auto !important;
        min-width: 0 !important;
        width: auto !important;
        max-width: none !important;
        margin-bottom: 0 !important;
        margin-right: 16px !important;
      }
      .b3-dialog__content .config-item:has([data-setting-key]) .config-name,
      .siyuan-time-spent-settings-details-content .config-item:has([data-setting-key]) .config-name {
        margin-bottom: 0 !important;
        line-height: 20px !important;
        font-size: 14px !important;
      }
      .b3-dialog__content .config-item:has([data-setting-key]) > .fn__space,
      .siyuan-time-spent-settings-details-content .config-item:has([data-setting-key]) > .fn__space {
        display: none !important;
      }

      /* 文本输入框：固定 200px 尺寸靠右对齐 */
      .b3-dialog__content .config-item > input[data-setting-key]:not([type="checkbox"]),
      .siyuan-time-spent-settings-details-content input[data-setting-key]:not([type="checkbox"]) {
        flex: 0 0 200px !important;
        width: 200px !important;
        min-width: 200px !important;
        max-width: 200px !important;
        margin: 0 !important;
        box-sizing: border-box !important;
        align-self: center !important;
      }

      /* 开关控件：思源标准 26px × 16px 样式 */
      .b3-dialog__content .config-item input[data-setting-key][type="checkbox"],
      .b3-dialog__content input[data-setting-key][type="checkbox"],
      .siyuan-time-spent-settings-details-content input[data-setting-key][type="checkbox"],
      input[data-setting-key][type="checkbox"].fn__size200,
      input[data-setting-key][type="checkbox"] {
        position: relative !important;
        appearance: none !important;
        -webkit-appearance: none !important;
        width: 26px !important;
        min-width: 26px !important;
        max-width: 26px !important;
        height: 16px !important;
        min-height: 16px !important;
        max-height: 16px !important;
        flex: 0 0 26px !important;
        box-sizing: border-box !important;
        background-color: var(--b3-switch-background, #e1e3e1) !important;
        border: 1px solid var(--b3-switch-border, rgba(120, 120, 128, 0.3)) !important;
        border-radius: 12px !important;
        outline: none !important;
        cursor: pointer !important;
        transition: background-color 0.15s ease, border-color 0.15s ease !important;
        display: inline-block !important;
        margin: 0 !important;
      }
      .b3-dialog__content input[data-setting-key][type="checkbox"]:checked,
      input[data-setting-key][type="checkbox"]:checked {
        background-color: var(--b3-switch-checked-background, var(--b3-theme-primary, #3575f0)) !important;
        border-color: transparent !important;
      }
      .b3-dialog__content input[data-setting-key][type="checkbox"]::after,
      input[data-setting-key][type="checkbox"]::after {
        content: "" !important;
        position: absolute !important;
        top: 50% !important;
        left: 7px !important;
        transform: translate(-50%, -50%) !important;
        width: 8px !important;
        height: 8px !important;
        border-radius: 50% !important;
        background-color: var(--b3-switch-border, rgba(0, 0, 0, 0.4)) !important;
        transition: left 0.12s ease, width 0.12s ease, height 0.12s ease, background-color 0.12s ease !important;
        pointer-events: none !important;
        box-shadow: none !important;
      }
      .b3-dialog__content input[data-setting-key][type="checkbox"]:checked::after,
      input[data-setting-key][type="checkbox"]:checked::after {
        left: 17px !important;
        width: 12px !important;
        height: 12px !important;
        background-color: var(--b3-switch-checked, #ffffff) !important;
      }

      /* AI 接管提示 Banner（警告黄色虚线框） */
      .siyuan-time-spent-settings-banner {
        margin: 6px 12px 12px 12px !important;
        padding: 10px 14px !important;
        background-color: rgba(246, 190, 0, 0.1) !important;
        border: 1px dashed rgba(246, 190, 0, 0.4) !important;
        border-radius: 6px !important;
        color: var(--b3-theme-warning, #f6be00) !important;
        font-size: 13px !important;
        font-weight: 500 !important;
        line-height: 1.5 !important;
      }

      /* AI 设置分隔区 */
      .siyuan-time-spent-settings-separator {
        margin: 18px 12px 10px 12px !important;
        display: flex !important;
        flex-direction: column !important;
        gap: 8px !important;
      }
      .siyuan-time-spent-settings-separator--first {
        margin-top: 6px !important;
      }
      .siyuan-time-spent-settings-separator-title {
        font-size: 12px !important;
        font-weight: 600 !important;
        color: var(--b3-theme-on-surface-mute, rgba(0,0,0,0.5)) !important;
        letter-spacing: 0.8px !important;
      }

      /* 接管置灰禁用样式 */
      .siyuan-time-spent-settings-item--disabled {
        opacity: 0.55 !important;
        pointer-events: none !important;
        background-color: rgba(120, 120, 128, 0.02) !important;
        filter: grayscale(1) !important;
      }
      .siyuan-time-spent-settings-item--disabled input {
        cursor: not-allowed !important;
      }

      /* 挂在 body 下的全局气泡浮层，彻底防 overflow 裁剪 */
      .siyuan-time-spent-global-tooltip {
        position: fixed !important;
        background-color: #1e1e2e !important;
        color: #e2e8f0 !important;
        border: 1px solid rgba(255,255,255,0.12) !important;
        padding: 7px 13px !important;
        border-radius: 7px !important;
        font-size: 12px !important;
        font-weight: normal !important;
        line-height: 1.55 !important;
        white-space: pre-wrap !important;
        max-width: 320px !important;
        min-width: 140px !important;
        width: max-content !important;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.3) !important;
        z-index: 999999 !important;
        pointer-events: none !important;
        display: none;
        opacity: 0;
        transform: scale(0.88) translateY(4px);
        transform-origin: bottom center;
        transition: opacity 0.14s ease, transform 0.14s ease;
      }
      .siyuan-time-spent-global-tooltip.siyuan-time-spent-global-tooltip--show {
        opacity: 1 !important;
        transform: scale(1) translateY(0) !important;
      }
    `;
    document.head.appendChild(style);
  }
}
