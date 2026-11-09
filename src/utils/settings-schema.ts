/**
 * 设置面板声明式 schema 与控件工厂。
 *
 * SETTING_ITEM_SPECS 是全部设置项的唯一事实来源：
 * - buildSetting 据此生成 DOM（settings-schema 的 createSettingElement）
 * - categorizeSettings 据此生成分组卡片与 Tooltip 描述（getSettingDescription）
 * - tests/settings-schema.test.ts 据此锁定分组顺序与取值范围
 */
import { showMessage } from "siyuan";
import type TimeSpentPlugin from "../index";
import type { PluginSettings } from "../models/Settings";
import { setLangSetting, t, type LangSetting } from "../i18n";
import Logger from "./logger";

/** 受控（AI 被 siyuan-api-switch 接管）时的展示与写入上下文 */
export interface SettingElementContext {
  settings: PluginSettings;
  plugin: TimeSpentPlugin;
  isControlled: boolean;
  activeAiConfig: ReturnType<TimeSpentPlugin["getActiveAiConfig"]> | null;
}

export type SettingControlType = "switch" | "number" | "select" | "text";

export interface SettingItemSpec {
  /** 设置键，同时是 categorizeSettings 的 DOM 定位锚点 */
  key: string;
  type: SettingControlType;
  titleI18n: string;
  descI18n: string;
  /** switch 初始勾选态 */
  checked?: (s: PluginSettings) => boolean;
  /** number 范围下限 */
  min?: number;
  /** number 范围上限 */
  max?: number;
  /** number 步进（float 输入用） */
  step?: number;
  /** number 数值形态，默认整数解析 */
  numeric?: "int" | "float";
  /** number 非法输入回退值；缺省回退 min（AI 项回退既有默认值） */
  invalidFallback?: number;
  /** select 选项，label 为 i18n key */
  options?: Array<{ value: string, labelI18n: string }>;
  /** select/text 控件内联宽度（CSS 外的其他既有宽度） */
  width?: string;
  /** text 输入类型，默认 text */
  inputType?: "text" | "password";
  /** 受控时的展示值；声明该字段即代表本项会被 api-switch 置灰接管 */
  controlledValue?: (cfg: ReturnType<TimeSpentPlugin["getActiveAiConfig"]>) => string;
  /** 本地（未接管）态的展示值；缺省用 settings[key] 原值 */
  localValue?: (s: PluginSettings) => string;
  /** 值变更：写入 settings 与联动副作用（不含保存） */
  onChange: (ctx: SettingElementContext, val: any) => void | Promise<void>;
  /** 保存成功后的动作（如语言切换提示） */
  afterSaved?: (ctx: SettingElementContext, val: any) => void;
  /** 保存后是否广播 siyuan-time-spent:pomodoro-config-changed */
  broadcastPomodoro?: boolean;
}

const POMODORO_CONFIG_EVENT = "siyuan-time-spent:pomodoro-config-changed";

const writeBool = (key: keyof PluginSettings) => {
  return (ctx: SettingElementContext, v: boolean) => {
    (ctx.settings as any)[key] = v;
  };
};

const writeStr = (key: keyof PluginSettings) => {
  return (ctx: SettingElementContext, v: string) => {
    (ctx.settings as any)[key] = v;
  };
};

const writeNum = (key: keyof PluginSettings) => {
  return (ctx: SettingElementContext, v: number) => {
    (ctx.settings as any)[key] = v;
  };
};

const broadcast = (ctx: SettingElementContext) => {
  window.dispatchEvent(new CustomEvent(POMODORO_CONFIG_EVENT, { detail: ctx.settings }));
};

/**
 * 全部设置项声明（顺序即面板渲染顺序，与历史 buildSetting 完全一致）
 */
export const SETTING_ITEM_SPECS: SettingItemSpec[] = [
  // ================= 1. 基础设置项 =================
  {
    key: "language",
    type: "select",
    titleI18n: "settingLanguageTitle",
    descI18n: "settingLanguageDesc",
    width: "180px",
    options: [
      { value: "auto", labelI18n: "settingLanguageAuto" },
      { value: "zh_CN", labelI18n: "settingLanguageZh" },
      { value: "en_US", labelI18n: "settingLanguageEn" },
    ],
    onChange: (ctx, val) => {
      ctx.settings.language = val as LangSetting;
      setLangSetting(val as LangSetting);
    },
    afterSaved: () => {
      showMessage(t("settingLanguageUpdatedMsg"));
    },
  },
  {
    key: "enableLog",
    type: "switch",
    titleI18n: "settingEnableLogTitle",
    descI18n: "settingEnableLogDesc",
    checked: (s) => !!s.enableLog,
    onChange: (ctx, val) => {
      ctx.settings.enableLog = val;
      Logger.setEnableLog(val);
    },
  },
  {
    key: "openInTab",
    type: "switch",
    titleI18n: "settingOpenInTabTitle",
    descI18n: "settingOpenInTabDesc",
    checked: (s) => s.openInTab ?? true,
    onChange: writeBool("openInTab"),
  },
  {
    key: "idleThresholdMinutes",
    type: "number",
    titleI18n: "settingIdleThresholdTitle",
    descI18n: "settingIdleThresholdDesc",
    min: 1,
    max: 60,
    localValue: (s) => (s.idleThresholdMinutes ?? 5).toString(),
    onChange: (ctx, val) => {
      ctx.settings.idleThresholdMinutes = val;
      ctx.plugin.timeTracker?.updateIdleThreshold(val);
    },
  },
  {
    key: "minBrowseThresholdSeconds",
    type: "number",
    titleI18n: "settingMinBrowseThresholdTitle",
    descI18n: "settingMinBrowseThresholdDesc",
    min: 0,
    max: 3600,
    localValue: (s) => (s.minBrowseThresholdSeconds ?? 5).toString(),
    onChange: (ctx, val) => {
      ctx.settings.minBrowseThresholdSeconds = val;
      ctx.plugin.timeTracker?.updateMinBrowseThreshold(val);
    },
  },
  {
    key: "strictWindowFocus",
    type: "switch",
    titleI18n: "settingStrictWindowFocusTitle",
    descI18n: "settingStrictWindowFocusDesc",
    checked: (s) => !!s.strictWindowFocus,
    onChange: (ctx, val) => {
      ctx.settings.strictWindowFocus = val;
      ctx.plugin.timeTracker?.updateStrictWindowFocus(val);
    },
  },
  {
    key: "enableAfkPrompt",
    type: "switch",
    titleI18n: "settingEnableAfkPromptTitle",
    descI18n: "settingEnableAfkPromptDesc",
    checked: (s) => !!s.enableAfkPrompt,
    onChange: writeBool("enableAfkPrompt"),
  },
  {
    key: "enableDailyNoteArchiving",
    type: "switch",
    titleI18n: "settingEnableDailyNoteTitle",
    descI18n: "settingEnableDailyNoteDesc",
    checked: (s) => !!s.enableDailyNoteArchiving,
    onChange: writeBool("enableDailyNoteArchiving"),
  },

  // ================= 2. 番茄钟设置项 =================
  {
    key: "pomodoroThemeStyle",
    type: "select",
    titleI18n: "settingPomodoroThemeStyleTitle",
    descI18n: "settingPomodoroThemeStyleDesc",
    width: "220px",
    options: [
      { value: "zen", labelI18n: "settingPomodoroThemeStyleZen" },
      { value: "chrono", labelI18n: "settingPomodoroThemeStyleChrono" },
      { value: "hourglass", labelI18n: "settingPomodoroThemeStyleHourglass" },
    ],
    onChange: writeStr("pomodoroThemeStyle"),
    broadcastPomodoro: true,
  },
  {
    key: "pomodoroAnimationIntensity",
    type: "select",
    titleI18n: "settingPomodoroAnimationTitle",
    descI18n: "settingPomodoroAnimationDesc",
    width: "220px",
    options: [
      { value: "expressive", labelI18n: "settingPomodoroAnimationExpressive" },
      { value: "calm", labelI18n: "settingPomodoroAnimationCalm" },
    ],
    onChange: writeStr("pomodoroAnimationIntensity"),
    broadcastPomodoro: true,
  },
  {
    key: "pomodoroWorkMinutes",
    type: "number",
    titleI18n: "settingPomodoroWorkMinutesTitle",
    descI18n: "settingPomodoroWorkMinutesDesc",
    min: 1,
    max: 180,
    localValue: (s) => (s.pomodoroWorkMinutes ?? 25).toString(),
    onChange: writeNum("pomodoroWorkMinutes"),
    broadcastPomodoro: true,
  },
  {
    key: "pomodoroBreakMinutes",
    type: "number",
    titleI18n: "settingPomodoroBreakMinutesTitle",
    descI18n: "settingPomodoroBreakMinutesDesc",
    min: 1,
    max: 60,
    localValue: (s) => (s.pomodoroBreakMinutes ?? 5).toString(),
    onChange: writeNum("pomodoroBreakMinutes"),
    broadcastPomodoro: true,
  },
  {
    key: "pomodoroLongBreakMinutes",
    type: "number",
    titleI18n: "settingPomodoroLongBreakTitle",
    descI18n: "settingPomodoroLongBreakDesc",
    min: 5,
    max: 60,
    localValue: (s) => (s.pomodoroLongBreakMinutes ?? 15).toString(),
    onChange: writeNum("pomodoroLongBreakMinutes"),
    broadcastPomodoro: true,
  },
  {
    key: "pomodoroCycleSize",
    type: "number",
    titleI18n: "settingPomodoroCycleSizeTitle",
    descI18n: "settingPomodoroCycleSizeDesc",
    min: 2,
    max: 8,
    localValue: (s) => (s.pomodoroCycleSize ?? 4).toString(),
    onChange: (ctx, val) => {
      ctx.settings.pomodoroCycleSize = val;
      ctx.plugin.pomodoroManager?.setCycleSize(val);
    },
    broadcastPomodoro: true,
  },
  {
    key: "pomodoroSound",
    type: "switch",
    titleI18n: "settingPomodoroSoundTitle",
    descI18n: "settingPomodoroSoundDesc",
    checked: (s) => s.pomodoroSound ?? true,
    onChange: writeBool("pomodoroSound"),
    broadcastPomodoro: true,
  },
  {
    key: "pomodoroNotification",
    type: "switch",
    titleI18n: "settingPomodoroNotificationTitle",
    descI18n: "settingPomodoroNotificationDesc",
    checked: (s) => s.pomodoroNotification ?? true,
    onChange: writeBool("pomodoroNotification"),
    broadcastPomodoro: true,
  },
  {
    key: "enableStatusBarTimer",
    type: "switch",
    titleI18n: "settingEnableStatusBarTimerTitle",
    descI18n: "settingEnableStatusBarTimerDesc",
    checked: (s) => s.enableStatusBarTimer !== false,
    onChange: (ctx, val) => {
      ctx.settings.enableStatusBarTimer = val;
      ctx.plugin.initStatusBarTimer();
    },
    broadcastPomodoro: true,
  },
  {
    key: "enableTopBarPomodoro",
    type: "switch",
    titleI18n: "settingEnableTopBarPomodoroTitle",
    descI18n: "settingEnableTopBarPomodoroDesc",
    checked: (s) => s.enableTopBarPomodoro === true,
    onChange: (ctx, val) => {
      ctx.settings.enableTopBarPomodoro = val;
      if (val) {
        ctx.plugin.initTopBarPomodoro();
      } else {
        ctx.plugin.removeTopBarPomodoro();
      }
    },
    broadcastPomodoro: true,
  },

  // ================= 3. AI 服务设置项 =================
  {
    key: "aiProvider",
    type: "text",
    titleI18n: "settingsAiProviderTitle",
    descI18n: "settingsAiProviderDescription",
    localValue: (s) => s.aiProvider || "openai",
    controlledValue: (cfg) => cfg?.provider || "openai",
    onChange: (ctx, val) => {
      ctx.settings.aiProvider = val;
    },
  },
  {
    key: "aiBaseUrl",
    type: "text",
    titleI18n: "settingsAiBaseUrlTitle",
    descI18n: "settingsAiBaseUrlDescription",
    localValue: (s) => s.aiBaseUrl || "",
    controlledValue: (cfg) => cfg?.baseUrl || "",
    onChange: (ctx, val) => {
      ctx.settings.aiBaseUrl = val;
    },
  },
  {
    key: "aiApiKey",
    type: "text",
    titleI18n: "settingsAiApiKeyTitle",
    descI18n: "settingsAiApiKeyDescription",
    inputType: "password",
    localValue: (s) => s.aiApiKey || "",
    controlledValue: (cfg) => cfg?.apiKey || "",
    onChange: (ctx, val) => {
      ctx.settings.aiApiKey = val;
    },
  },
  {
    key: "aiModel",
    type: "text",
    titleI18n: "settingsAiModelTitle",
    descI18n: "settingsAiModelDescription",
    localValue: (s) => s.aiModel || "",
    controlledValue: (cfg) => cfg?.model || "",
    onChange: (ctx, val) => {
      ctx.settings.aiModel = val;
    },
  },
  {
    key: "aiModels",
    type: "text",
    titleI18n: "settingsAiModelsTitle",
    descI18n: "settingsAiModelsDescription",
    localValue: (s) => s.aiModels || "",
    controlledValue: (cfg) =>
      Array.isArray(cfg?.models) ? cfg.models.join(", ") : cfg?.model || "",
    onChange: (ctx, val) => {
      ctx.settings.aiModels = val;
    },
  },
  {
    key: "aiRequestTimeoutSeconds",
    type: "number",
    titleI18n: "settingsAiRequestTimeoutSecondsTitle",
    descI18n: "settingsAiRequestTimeoutSecondsDescription",
    min: 5,
    max: 300,
    invalidFallback: 30,
    localValue: (s) => (s.aiRequestTimeoutSeconds ?? 30).toString(),
    controlledValue: (cfg) => (cfg?.requestTimeoutSeconds ?? 30).toString(),
    onChange: (ctx, val) => {
      ctx.settings.aiRequestTimeoutSeconds = val;
    },
  },
  {
    key: "aiTemperature",
    type: "number",
    titleI18n: "settingsAiTemperatureTitle",
    descI18n: "settingsAiTemperatureDescription",
    min: 0,
    max: 2,
    step: 0.1,
    numeric: "float",
    invalidFallback: 0.7,
    localValue: (s) => (s.aiTemperature ?? 0.7).toString(),
    controlledValue: (cfg) => (cfg?.temperature ?? 0.7).toString(),
    onChange: (ctx, val) => {
      ctx.settings.aiTemperature = val;
    },
  },
  {
    key: "aiMaxTokens",
    type: "number",
    titleI18n: "settingsAiMaxTokensTitle",
    descI18n: "settingsAiMaxTokensDescription",
    min: 1,
    max: 65536,
    invalidFallback: 4096,
    localValue: (s) => (s.aiMaxTokens ?? 4096).toString(),
    controlledValue: (cfg) => (cfg?.maxTokens ?? 4096).toString(),
    onChange: (ctx, val) => {
      ctx.settings.aiMaxTokens = val;
    },
  },
];

/** 设置项折叠分组（顺序与 open 态与历史 categorizeSettings 完全一致） */
export interface SettingGroupSpec {
  id: string;
  titleI18n: string;
  keys: string[];
  open: boolean;
}

export const SETTING_GROUPS: SettingGroupSpec[] = [
  {
    id: "basic",
    titleI18n: "settingsGroupBasic",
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
    titleI18n: "settingsGroupPomodoro",
    keys: [
      "pomodoroThemeStyle",
      "pomodoroAnimationIntensity",
      "pomodoroWorkMinutes",
      "pomodoroBreakMinutes",
      "pomodoroLongBreakMinutes",
      "pomodoroCycleSize",
      "pomodoroSound",
      "pomodoroNotification",
      "enableStatusBarTimer",
      "enableTopBarPomodoro",
    ],
    open: true,
  },
  {
    id: "ai",
    titleI18n: "settingsGroupAi",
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

const SPEC_MAP = new Map(SETTING_ITEM_SPECS.map((spec) => [spec.key, spec]));

/** 按键取设置项声明 */
export function getSettingSpec(key: string): SettingItemSpec | undefined {
  return SPEC_MAP.get(key);
}

/** 设置项描述单一来源（categorizeSettings 的 Tooltip 兜底字典） */
export function getSettingDescription(key: string): string {
  const spec = SPEC_MAP.get(key);
  return spec ? t(spec.descI18n) : "";
}

/** 是否为受 api-switch 接管置灰的 AI 设置键 */
export function isControlledSettingKey(key: string): boolean {
  return SPEC_MAP.get(key)?.controlledValue !== undefined;
}

const clamp = (val: number, min: number, max: number): number => {
  if (val < min) return min;
  if (val > max) return max;
  return val;
};

/** 构建 select 控件 */
function buildSelectElement(spec: SettingItemSpec, ctx: SettingElementContext): HTMLSelectElement {
  const select = document.createElement("select");
  select.dataset.settingKey = spec.key;
  select.className = "b3-select fn__flex-center";
  if (spec.width) {
    select.style.width = spec.width;
  }

  const currentValue = (ctx.settings as any)[spec.key];
  spec.options?.forEach((opt) => {
    const optEl = document.createElement("option");
    optEl.value = opt.value;
    optEl.textContent = t(opt.labelI18n);
    if ((currentValue ?? opt.value) === opt.value && currentValue != null) {
      optEl.selected = true;
    } else if (currentValue == null && opt.value === spec.options![0].value) {
      optEl.selected = true;
    }
    select.appendChild(optEl);
  });

  select.addEventListener("change", async () => {
    await spec.onChange(ctx, select.value);
    await ctx.plugin.saveSettings();
    if (spec.broadcastPomodoro) {
      broadcast(ctx);
    }
    spec.afterSaved?.(ctx, select.value);
  });
  return select;
}

/** 构建 switch 控件 */
function buildSwitchElement(spec: SettingItemSpec, ctx: SettingElementContext): HTMLInputElement {
  const checkbox = document.createElement("input");
  checkbox.dataset.settingKey = spec.key;
  checkbox.type = "checkbox";
  checkbox.className = "b3-switch fn__flex-center";
  checkbox.checked = spec.checked ? spec.checked(ctx.settings) : false;
  checkbox.addEventListener("change", async () => {
    await spec.onChange(ctx, checkbox.checked);
    await ctx.plugin.saveSettings();
    if (spec.broadcastPomodoro) {
      broadcast(ctx);
    }
    spec.afterSaved?.(ctx, checkbox.checked);
  });
  return checkbox;
}

/** 构建 number 控件（夹紧范围，非法输入回退） */
function buildNumberElement(spec: SettingItemSpec, ctx: SettingElementContext): HTMLInputElement {
  const input = document.createElement("input");
  input.dataset.settingKey = spec.key;
  input.type = "number";
  input.min = (spec.min ?? 0).toString();
  input.max = (spec.max ?? 100).toString();
  if (spec.step != null) {
    input.step = spec.step.toString();
  }
  input.className = "b3-text-field fn__flex-center";
  input.style.width = "90px";
  const min = spec.min ?? 0;
  const max = spec.max ?? Number.MAX_SAFE_INTEGER;
  const fallback = spec.invalidFallback ?? min;
  const display = spec.localValue
    ? spec.localValue(ctx.settings)
    : ((ctx.settings as any)[spec.key] ?? fallback).toString();
  input.value = display;

  input.addEventListener("change", async () => {
    const parsed = spec.numeric === "float"
      ? Number.parseFloat(input.value)
      : Number.parseInt(input.value, 10);
    const val = clamp(Number.isNaN(parsed) ? fallback : parsed, min, max);
    input.value = val.toString();
    await spec.onChange(ctx, val);
    await ctx.plugin.saveSettings();
    if (spec.broadcastPomodoro) {
      broadcast(ctx);
    }
    spec.afterSaved?.(ctx, val);
  });
  return input;
}

/** 构建 text/password 控件（受接管时置灰且不可改） */
function buildTextElement(spec: SettingItemSpec, ctx: SettingElementContext): HTMLInputElement {
  const input = document.createElement("input");
  input.dataset.settingKey = spec.key;
  input.className = "b3-text-field fn__flex-center";
  input.type = spec.inputType || "text";
  const controlled = ctx.isControlled && spec.controlledValue;
  input.value = controlled
    ? spec.controlledValue!(ctx.activeAiConfig)
    : (spec.localValue
      ? spec.localValue(ctx.settings)
      : ((ctx.settings as any)[spec.key] ?? "").toString());
  input.disabled = Boolean(controlled);
  if (!controlled) {
    input.addEventListener("change", async () => {
      await spec.onChange(ctx, input.value.trim());
      await ctx.plugin.saveSettings();
      if (spec.broadcastPomodoro) {
        broadcast(ctx);
      }
      spec.afterSaved?.(ctx, input.value);
    });
  }
  return input;
}

/** 按声明构建单个设置项控件 */
export function createSettingElement(spec: SettingItemSpec, ctx: SettingElementContext): HTMLElement {
  switch (spec.type) {
    case "select":
      return buildSelectElement(spec, ctx);
    case "switch":
      return buildSwitchElement(spec, ctx);
    case "number":
      return buildNumberElement(spec, ctx);
    case "text":
      return buildTextElement(spec, ctx);
    default:
      throw new Error(`Unknown setting control type: ${(spec as any).type}`);
  }
}
