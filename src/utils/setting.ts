import { Setting } from "siyuan";
import type TimeSpentPlugin from "../index";
import Logger from "./logger";
import { PluginSettings } from "../models/Settings";
import { t } from "../i18n";
import {
  SETTING_GROUPS,
  SETTING_ITEM_SPECS,
  createSettingElement,
  getSettingDescription,
  isControlledSettingKey,
  type SettingElementContext,
} from "./settings-schema";
import settingsPanelStyles from "../styles/settings-panel.css?raw";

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
  private categorizeTimer: ReturnType<typeof setTimeout> | null = null;
  private isDestroyed: boolean = false;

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
    this.isDestroyed = false;
    this.clearCategorizeTimer();
    this.buildSetting(this.plugin.settings);
    if (this.setting) {
      this.setting.open(this.plugin.name);

      let retryCount = 0;
      const isControlled = this.plugin.isAiControlled();
      const tryCategorize = () => {
        this.categorizeTimer = null;
        if (this.isDestroyed) return;
        const anchorEl = document.querySelector('[data-setting-key="language"]') || document.querySelector('[data-setting-key="enableLog"]');
        if (anchorEl) {
          try {
            this.categorizeSettings(isControlled);
          } catch (err) {
            Logger.error("Failed to categorize siyuan-time-spent settings:", err);
          }
        } else if (retryCount < 50) {
          retryCount++;
          this.categorizeTimer = setTimeout(tryCategorize, 50);
        }
      };
      tryCategorize();

      // 监听 API 旋钮切换广播，实现零刷新热更新
      this.bindAiConfigListener();
    }
  }

  private clearCategorizeTimer() {
    if (this.categorizeTimer) {
      clearTimeout(this.categorizeTimer);
      this.categorizeTimer = null;
    }
  }

  /**
   * 销毁设置面板管理器，清理轮询定时器、事件监听与全局 DOM 节点
   */
  public destroy() {
    this.isDestroyed = true;
    this.clearCategorizeTimer();
    if (this.onAiConfigChangedListener) {
      window.removeEventListener("siyuan-time-spent:ai-config-changed", this.onAiConfigChangedListener);
      this.onAiConfigChangedListener = null;
    }
    if (this.globalTooltip) {
      if (this.globalTooltip.parentNode) {
        this.globalTooltip.parentNode.removeChild(this.globalTooltip);
      }
      this.globalTooltip = null;
    }
    const styleEl = document.getElementById("siyuan-time-spent-settings-panel-styles");
    if (styleEl && styleEl.parentNode) {
      styleEl.parentNode.removeChild(styleEl);
    }
    this.setting = null;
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
        this.clearCategorizeTimer();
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
    const context: SettingElementContext = {
      settings,
      plugin: this.plugin,
      isControlled,
      activeAiConfig,
    };

    // 遍历声明式 schema 构建全部设置项（顺序、行为与历史手写版本逐项一致）
    for (const spec of SETTING_ITEM_SPECS) {
      this.setting.addItem({
        title: t(spec.titleI18n),
        description: t(spec.descI18n),
        createActionElement: () => createSettingElement(spec, context),
      });
    }
    // 挂载到 plugin 实例供思源调用
    this.plugin.setting = this.setting;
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

    const groups = SETTING_GROUPS.map((g) => ({
      ...g,
      title: t(g.titleI18n),
    }));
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

            if (isControlled && isControlledSettingKey(key)) {
              itemWrapper.classList.add("siyuan-time-spent-settings-item--disabled");
            }
          }
        }
      }
    }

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
      if (!desc && key) {
        desc = getSettingDescription(key);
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
   * 生成接管提示横幅 HTML（接管配置含 profileName，本地配置只含 provider/model 等）
   */
  public getBannerHtml(config: {
    profileName?: string
    provider?: string
    model?: string
  } | null): string {
    const rawName = config?.profileName
      ? String(config.profileName)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
      : "";
    const profileText = rawName ? ` (${rawName})` : "";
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
    style.textContent = settingsPanelStyles;
    document.head.appendChild(style);
  }
}
