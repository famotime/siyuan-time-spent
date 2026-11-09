export interface PluginSettings {
  // 基础设置
  language?: 'auto' | 'zh_CN' | 'en_US';
  enableLog: boolean;
  openInTab: boolean;
  idleThresholdMinutes?: number;
  minBrowseThresholdSeconds?: number;// 浏览阈值下限（默认 5 秒），低于阈值不纳入统计，为0则不限最低浏览时间
  strictWindowFocus?: boolean;       // 严格计时模式：思源失去焦点时立即暂停并结清，默认 false

  // 番茄钟双模设置
  pomodoroThemeStyle?: 'zen' | 'chrono' | 'hourglass'; // 交互设计形态：极光流体 / 精密机械 / 时空沙漏
  pomodoroAnimationIntensity?: 'calm' | 'expressive'; // 动效仪式感强度：沉浸克制 / 灵动充沛
  pomodoroWorkMinutes?: number;      // 专注时长（默认 25）
  pomodoroBreakMinutes?: number;     // 短休息时长（默认 5）
  pomodoroLongBreakMinutes?: number; // 长休息时长（默认 15，范围 5-60）
  pomodoroCycleSize?: number;        // 一轮番茄数（默认 4，范围 2-8），完成一轮后进入长休息
  pomodoroSound?: boolean;           // 是否播放和弦完成提示音
  pomodoroNotification?: boolean;    // 是否弹出系统通知
  enableStatusBarTimer?: boolean;    // 是否在状态栏显示专注计时胶囊
  enableTopBarPomodoro?: boolean;    // 是否在顶栏显示番茄钟快捷图标（默认关闭）
  pomodoroMiniPosition?: { x: number; y: number } | null; // 极简小窗最后停靠坐标

  // 离桌归因设置
  enableAfkPrompt?: boolean;         // 离桌唤醒后是否弹窗询问归因
  afkPromptThresholdMinutes?: number;// 触发弹窗的闲置门槛（默认 10 分钟）

  // Daily Note 自动沉淀设置
  enableDailyNoteArchiving?: boolean;// 是否启用自动沉淀至日记
  dailyNoteAutoTime?: string;        // 触发时间点（默认 "23:55"）

  // AI 服务设置（支持本地配置及 siyuan-api-switch 接管）
  aiProvider?: string;
  aiBaseUrl?: string;
  aiApiKey?: string;
  aiModel?: string;
  aiModels?: string;
  aiRequestTimeoutSeconds?: number;
  aiTemperature?: number;
  aiMaxTokens?: number;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  language: 'auto',
  enableLog: false,
  openInTab: true,
  idleThresholdMinutes: 5,
  minBrowseThresholdSeconds: 5,
  strictWindowFocus: false,
  pomodoroThemeStyle: 'zen',
  pomodoroAnimationIntensity: 'expressive',
  pomodoroWorkMinutes: 25,
  pomodoroBreakMinutes: 5,
  pomodoroLongBreakMinutes: 15,
  pomodoroCycleSize: 4,
  pomodoroSound: true,
  pomodoroNotification: true,
  enableStatusBarTimer: true,
  enableTopBarPomodoro: false,
  pomodoroMiniPosition: null,
  enableAfkPrompt: false,
  afkPromptThresholdMinutes: 10,
  enableDailyNoteArchiving: false,
  dailyNoteAutoTime: "23:55",
  aiProvider: "openai",
  aiBaseUrl: "",
  aiApiKey: "",
  aiModel: "",
  aiModels: "",
  aiRequestTimeoutSeconds: 30,
  aiTemperature: 0.7,
  aiMaxTokens: 4096,
};
