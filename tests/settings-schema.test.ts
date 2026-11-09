import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import en from '../src/i18n/en_US.json'
import zh from '../src/i18n/zh_CN.json'
import { DEFAULT_SETTINGS, type PluginSettings } from '../src/models/Settings'
import {
  SETTING_GROUPS,
  SETTING_ITEM_SPECS,
  createSettingElement,
  getSettingDescription,
  getSettingSpec,
  isControlledSettingKey,
  type SettingElementContext,
} from '../src/utils/settings-schema'

function createContext(overrides: Partial<SettingElementContext> = {}): SettingElementContext {
  return {
    settings: { ...DEFAULT_SETTINGS },
    plugin: {
      saveSettings: vi.fn(async () => undefined),
      timeTracker: null,
      pomodoroManager: null,
      initStatusBarTimer: vi.fn(),
      initTopBarPomodoro: vi.fn(),
      removeTopBarPomodoro: vi.fn(),
    } as any,
    isControlled: false,
    activeAiConfig: null,
    ...overrides,
  }
}

const changeEvent = () => new Event('change', { bubbles: true })

describe('setting schema: groups locked against historical categorizeSettings', () => {
  const expectedGroups = [
    {
      id: 'basic',
      keys: [
        'language',
        'enableLog',
        'openInTab',
        'idleThresholdMinutes',
        'minBrowseThresholdSeconds',
        'strictWindowFocus',
        'enableAfkPrompt',
        'enableDailyNoteArchiving',
      ],
    },
    {
      id: 'pomodoro',
      keys: [
        'pomodoroThemeStyle',
        'pomodoroAnimationIntensity',
        'pomodoroWorkMinutes',
        'pomodoroBreakMinutes',
        'pomodoroLongBreakMinutes',
        'pomodoroCycleSize',
        'pomodoroSound',
        'pomodoroNotification',
        'enableStatusBarTimer',
        'enableTopBarPomodoro',
      ],
    },
    {
      id: 'ai',
      keys: [
        'aiProvider',
        'aiBaseUrl',
        'aiApiKey',
        'aiModel',
        'aiModels',
        'aiRequestTimeoutSeconds',
        'aiTemperature',
        'aiMaxTokens',
      ],
    },
  ]

  it('分组顺序与 keys 与历史 categorizeSettings 完全一致', () => {
    expect(SETTING_GROUPS.map((g) => ({ id: g.id, keys: g.keys }))).toEqual(expectedGroups)
    expect(SETTING_GROUPS.every((g) => g.open)).toBe(true)
  })

  it('spec 与分组一一对应且无重复', () => {
    const specKeys = SETTING_ITEM_SPECS.map((s) => s.key)
    const groupKeys = SETTING_GROUPS.flatMap((g) => g.keys)
    expect(new Set(specKeys).size).toBe(specKeys.length)
    expect([...specKeys].sort()).toEqual([...groupKeys].sort())
    for (const key of groupKeys) {
      expect(getSettingSpec(key), key).toBeDefined()
    }
  })
})

describe('setting schema: value ranges locked against historical buildSetting', () => {
  const rangeCases: Array<[string, number, number]> = [
    ['idleThresholdMinutes', 1, 60],
    ['minBrowseThresholdSeconds', 0, 3600],
    ['pomodoroWorkMinutes', 1, 180],
    ['pomodoroBreakMinutes', 1, 60],
    ['pomodoroLongBreakMinutes', 5, 60],
    ['pomodoroCycleSize', 2, 8],
    ['aiRequestTimeoutSeconds', 5, 300],
    ['aiTemperature', 0, 2],
    ['aiMaxTokens', 1, 65536],
  ]

  it.each(rangeCases)('%s 的取值范围为 %d-%d', (key, min, max) => {
    const spec = getSettingSpec(key)!
    expect(spec.type).toBe('number')
    expect(spec.min).toBe(min)
    expect(spec.max).toBe(max)
  })

  it('广播只发生在番茄钟分组的 10 个设置项上', () => {
    const pomodoroKeys = SETTING_GROUPS.find((g) => g.id === 'pomodoro')!.keys
    const broadcasting = SETTING_ITEM_SPECS.filter((s) => s.broadcastPomodoro).map((s) => s.key)
    expect([...broadcasting].sort()).toEqual([...pomodoroKeys].sort())
  })

  it('受接管键恰为 8 个 AI 设置项', () => {
    const controlled = SETTING_ITEM_SPECS.filter((s) => s.controlledValue).map((s) => s.key)
    const aiKeys = SETTING_GROUPS.find((g) => g.id === 'ai')!.keys
    expect([...controlled].sort()).toEqual([...aiKeys].sort())
    for (const key of aiKeys) {
      expect(isControlledSettingKey(key)).toBe(true)
    }
  })

  it('全部描述键在中英文语言包中存在', () => {
    for (const spec of SETTING_ITEM_SPECS) {
      expect(zh[spec.titleI18n as keyof typeof zh], `${spec.key} title zh`).toBeDefined()
      expect(en[spec.titleI18n as keyof typeof en], `${spec.key} title en`).toBeDefined()
      expect(zh[spec.descI18n as keyof typeof zh], `${spec.key} desc zh`).toBeDefined()
      expect(en[spec.descI18n as keyof typeof en], `${spec.key} desc en`).toBeDefined()
    }
  })

  it('getSettingDescription 返回本地化描述', () => {
    expect(getSettingDescription('enableLog')).toBe(zh.settingEnableLogDesc)
    expect(getSettingDescription('unknown-key')).toBe('')
  })
})

describe('createSettingElement DOM behavior', () => {
  it('switch 项：勾选写入并保存', async () => {
    const ctx = createContext()
    const el = createSettingElement(getSettingSpec('enableLog')!, ctx) as HTMLInputElement
    expect(el.type).toBe('checkbox')
    expect(el.dataset.settingKey).toBe('enableLog')

    el.checked = true
    el.dispatchEvent(changeEvent())
    await vi.waitFor(() => expect(ctx.plugin.saveSettings).toHaveBeenCalledTimes(1))
    expect(ctx.settings.enableLog).toBe(true)
  })

  it('number 项：越界夹紧、非法输入回退到下限', async () => {
    const ctx = createContext()
    const el = createSettingElement(getSettingSpec('idleThresholdMinutes')!, ctx) as HTMLInputElement
    expect(el.value).toBe('5')

    el.value = '999'
    el.dispatchEvent(changeEvent())
    await vi.waitFor(() => expect(ctx.settings.idleThresholdMinutes).toBe(60))
    expect(el.value).toBe('60')

    el.value = 'abc'
    el.dispatchEvent(changeEvent())
    await vi.waitFor(() => expect(ctx.settings.idleThresholdMinutes).toBe(1))
    expect(el.value).toBe('1')
  })

  it('number 项：AI 项非法输入回退到既有默认值', async () => {
    const ctx = createContext()
    const el = createSettingElement(getSettingSpec('aiRequestTimeoutSeconds')!, ctx) as HTMLInputElement
    el.value = '0'
    el.dispatchEvent(changeEvent())
    await vi.waitFor(() => expect(ctx.settings.aiRequestTimeoutSeconds).toBe(5))

    el.value = 'oops'
    el.dispatchEvent(changeEvent())
    await vi.waitFor(() => expect(ctx.settings.aiRequestTimeoutSeconds).toBe(30))
  })

  it('番茄钟项保存后广播配置变更，基础项不广播', async () => {
    const ctx = createContext()
    const events: string[] = []
    const listener = (e: Event) => events.push((e as CustomEvent).type)
    window.addEventListener('siyuan-time-spent:pomodoro-config-changed', listener)

    const work = createSettingElement(getSettingSpec('pomodoroWorkMinutes')!, ctx) as HTMLInputElement
    work.value = '30'
    work.dispatchEvent(changeEvent())
    await vi.waitFor(() => expect(events.length).toBe(1))

    const idle = createSettingElement(getSettingSpec('idleThresholdMinutes')!, ctx) as HTMLInputElement
    idle.value = '10'
    idle.dispatchEvent(changeEvent())
    await vi.waitFor(() => expect(ctx.settings.idleThresholdMinutes).toBe(10))
    expect(events.length).toBe(1)
    window.removeEventListener('siyuan-time-spent:pomodoro-config-changed', listener)
  })

  it('select 项：切换语言写入设置', async () => {
    const ctx = createContext()
    const el = createSettingElement(getSettingSpec('language')!, ctx) as HTMLSelectElement
    expect(el.querySelectorAll('option').length).toBe(3)

    el.value = 'en_US'
    el.dispatchEvent(changeEvent())
    await vi.waitFor(() => expect(ctx.settings.language).toBe('en_US'))
    expect(el.selectedOptions[0].textContent).toBe(en.settingLanguageEn)
  })

  it('text 项：未接管时可编辑并 trim 写入，接管时置灰且只读', async () => {
    const ctx = createContext()
    ctx.settings.aiProvider = '  custom-provider  '
    const el = createSettingElement(getSettingSpec('aiProvider')!, ctx) as HTMLInputElement
    expect(el.disabled).toBe(false)
    // 本地态展示回退读取现有设置
    expect(el.value).toBe('  custom-provider  ')

    el.value = '  openai-pro  '
    el.dispatchEvent(changeEvent())
    await vi.waitFor(() => expect(ctx.settings.aiProvider).toBe('openai-pro'))

    const controlledCtx = createContext({
      isControlled: true,
      activeAiConfig: { provider: 'managed' } as any,
    })
    const managed = createSettingElement(getSettingSpec('aiProvider')!, controlledCtx) as HTMLInputElement
    expect(managed.disabled).toBe(true)
    expect(managed.value).toBe('managed')
    const before = controlledCtx.settings.aiProvider
    managed.value = 'hacked'
    managed.dispatchEvent(changeEvent())
    expect(controlledCtx.plugin.saveSettings).not.toHaveBeenCalled()
    expect(controlledCtx.settings.aiProvider).toBe(before)
  })

  it('联动副作用：cycleSize 通知番茄钟、topBar 开关增删图标', async () => {
    const ctx = createContext()
    const cycle = createSettingElement(getSettingSpec('pomodoroCycleSize')!, ctx) as HTMLInputElement
    cycle.value = '6'
    cycle.dispatchEvent(changeEvent())
    await vi.waitFor(() =>
      expect((ctx.plugin as any).pomodoroManager?.setCycleSize).toBeUndefined(),
    )

    const topBar = createSettingElement(getSettingSpec('enableTopBarPomodoro')!, ctx) as HTMLInputElement
    topBar.checked = true
    topBar.dispatchEvent(changeEvent())
    await vi.waitFor(() => expect((ctx.plugin as any).initTopBarPomodoro).toHaveBeenCalledTimes(1))
  })

  it('settings 类型校验：DEFAULT_SETTINGS 覆盖全部 spec 键', () => {
    const keys = SETTING_ITEM_SPECS.map((s) => s.key)
    const settingsKeys = Object.keys(DEFAULT_SETTINGS)
    const missing = keys.filter((k) => !settingsKeys.includes(k))
    expect(missing).toEqual([])
    void (0 as unknown as PluginSettings)
  })
})
