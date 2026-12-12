import { mount } from '@vue/test-utils'
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  defineComponent,
  h,
  nextTick,
  ref,
} from 'vue'
import { usePomodoroShortcuts } from '../../src/components/Pomodoro/composables/usePomodoroShortcuts'
import BreakPanel from '../../src/components/Pomodoro/panels/BreakPanel.vue'
import ReadyPanel from '../../src/components/Pomodoro/panels/ReadyPanel.vue'
import RunningPanel from '../../src/components/Pomodoro/panels/RunningPanel.vue'
import FocusPanelHeader from '../../src/components/Pomodoro/FocusPanelHeader.vue'
import MobilePomodoroCard from '../../src/components/Pomodoro/MobilePomodoroCard.vue'
import AfkPromptModal from '../../src/components/AfkPromptModal.vue'
import AiSummaryModal from '../../src/components/AiSummaryModal.vue'
import ManualLogModal from '../../src/components/ManualLogModal.vue'
import CalendarView from '../../src/components/CalendarView.vue'

const wrappers: ReturnType<typeof mount>[] = []
function render(component: any, props: Record<string, unknown>) {
  const wrapper = mount(component, {
    props,
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  return wrapper
}
afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount())
  vi.useRealTimers()
  document.body.innerHTML = ''
})
const readyProps = {
  isStopwatchMode: false,
  minutes: 25,
  wheelEnabled: true,
}

describe('duration controls', () => {
  it.each([1, 27, 90])(
    'accepts %i minutes via slider range input',
    async (minutes) => {
      const wrapper = render(ReadyPanel, readyProps)
      const input = wrapper.get('input[type="range"]')
      await input.setValue(String(minutes))
      expect(wrapper.emitted('update:minutes')?.at(-1)).toEqual([minutes])
    },
  )
  it.each([15, 25, 45, 60])(
    'selects %i minutes when clicking the mark button',
    async (mark) => {
      const wrapper = render(ReadyPanel, readyProps)
      const markBtn = wrapper.findAll('.pomo-slider-mark-btn').find(
        (b) => b.text().includes(String(mark)),
      )
      expect(markBtn).toBeDefined()
      await markBtn!.trigger('click')
      expect(wrapper.emitted('update:minutes')?.at(-1)).toEqual([mark])
    },
  )
  it('adjusts duration with wheel when wheel adjustment is enabled', async () => {
    const wrapper = render(ReadyPanel, {
      ...readyProps,
      minutes: 25,
      wheelEnabled: true,
    })
    const container = wrapper.get('.pomo-slider-container')
    await container.trigger('wheel', { deltaY: -50 })
    expect(wrapper.emitted('update:minutes')?.at(-1)).toEqual([26])
  })
  it('does not adjust duration when wheel adjustment is disabled', async () => {
    const wrapper = render(ReadyPanel, {
      ...readyProps,
      wheelEnabled: false,
    })
    const container = wrapper.get('.pomo-slider-container')
    await container.trigger('wheel', { deltaY: -50 })
    expect(wrapper.emitted('update:minutes')).toBeUndefined()
  })
  it('provides an explicitly selected count-up mode while keeping duration slider visible', async () => {
    const wrapper = render(ReadyPanel, {
      ...readyProps,
      isStopwatchMode: true,
    })
    expect(wrapper.find('.pomo-slider-container').exists()).toBe(true)
    expect(
      wrapper.get('.pomo-mode button:last-child').attributes('aria-pressed'),
    ).toBe('true')
  })
})

describe('quiet state controls', () => {
  const props = {
    state: 'running',
    confirmingDiscard: false,
  }
  it('emits pause (not resume) while running', async () => {
    const wrapper = render(RunningPanel, {
      ...props,
      state: 'running',
    })
    await wrapper.get('.st-pomo-button--primary').trigger('click')
    expect(wrapper.emitted('pause')).toHaveLength(1)
    expect(wrapper.emitted('resume')).toBeUndefined()
  })
  it('exposes discard button directly and supports confirmation', async () => {
    const wrapper = render(RunningPanel, {
      ...props,
      state: 'running',
    })
    const discardBtn = wrapper.get('.st-pomo-button--danger-text')
    expect(discardBtn.text()).toContain('放弃')
    await discardBtn.trigger('click')
    expect(wrapper.emitted('update:confirmingDiscard')?.at(-1)).toEqual([true])

    const confirmingWrapper = render(RunningPanel, {
      ...props,
      confirmingDiscard: true,
    })
    expect(confirmingWrapper.text()).toContain('确认放弃')
    expect(confirmingWrapper.text()).toContain('继续专注')
  })
  it('does not run a breathing timer until requested', async () => {
    vi.useFakeTimers()
    const wrapper = render(BreakPanel, {
      kind: 'short',
      remainingText: '05:00',
      cycleSize: 4,
      reduced: false,
    })
    expect(vi.getTimerCount()).toBe(0)
    const coachBtn = wrapper.get('button[aria-pressed="false"]')
    await coachBtn.trigger('click')
    expect(wrapper.emitted('update:breathing')?.at(-1)).toEqual([true])
    expect(vi.getTimerCount()).toBeGreaterThan(0)
  })
  it('renders start break and skip break buttons when break is pending', async () => {
    const wrapper = render(BreakPanel, {
      kind: 'short',
      remainingText: '05:00',
      cycleSize: 4,
      reduced: false,
      pending: true,
    })
    expect(wrapper.text()).toContain('开始休息')
    expect(wrapper.text()).toContain('跳过休息')
    const startBtn = wrapper.get('.st-pomo-button--primary')
    await startBtn.trigger('click')
    expect(wrapper.emitted('startBreak')).toBeTruthy()
    const skipBtn = wrapper.get('.st-pomo-button--quiet')
    await skipBtn.trigger('click')
    expect(wrapper.emitted('skip')).toBeTruthy()
  })
})

describe('keyboard ownership', () => {
  function setup(enabled = true) {
    const pause = vi.fn()
    const close = vi.fn()
    const toggle = vi.fn()
    const Component = defineComponent({
      setup() {
        usePomodoroShortcuts(ref(enabled), ref(true), {
          onTogglePanel: toggle,
          onClosePanel: close,
          onTogglePause: pause,
          isPanelTarget: (node) => !!node && document.body.contains(node),
        })
        return () =>
          h('div', { tabindex: -1 }, [
            h('button', 'Start'),
            h('input'),
            h('div', { contenteditable: true }, 'Note'),
          ])
      },
    })
    return {
      wrapper: render(Component, {}),
      pause,
      close,
      toggle,
    }
  }
  it('leaves Space on a button to its native activation', async () => {
    const {
      wrapper,
      pause,
    } = setup()
    await wrapper.get('button').trigger('keydown', {
      key: ' ',
      code: 'Space',
    })
    expect(pause).not.toHaveBeenCalled()
  })
  it('leaves editable content and composition untouched', async () => {
    const {
      wrapper,
      pause,
      toggle,
    } = setup()
    await wrapper.get('input').trigger('keydown', {
      key: ' ',
      code: 'Space',
    })
    await wrapper.get('[contenteditable]').trigger('keydown', {
      key: 'p',
      altKey: true,
    })
    await wrapper.trigger('keydown', {
      key: ' ',
      code: 'Space',
      isComposing: true,
    })
    expect(pause).not.toHaveBeenCalled()
    expect(toggle).not.toHaveBeenCalled()
  })
  it('keeps Escape available when shortcuts are disabled', async () => {
    const {
      wrapper,
      close,
    } = setup(false)
    await wrapper.trigger('keydown', { key: 'Escape' })
    expect(close).toHaveBeenCalledOnce()
  })
  it('cleans up its global listener on unmount', async () => {
    const {
      wrapper,
      pause,
    } = setup()
    wrapper.unmount()
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: ' ',
        code: 'Space',
      }),
    )
    await nextTick()
    expect(pause).not.toHaveBeenCalled()
  })
})

describe('FocusPanelHeader drag and actions', () => {
  it('emits dragStart when pointerdown occurs on the header', async () => {
    const wrapper = render(FocusPanelHeader, {})
    const header = wrapper.get('header.pomo-header')
    await header.trigger('pointerdown', { button: 0 })
    expect(wrapper.emitted('dragStart')).toHaveLength(1)
  })

  it('does not emit dragStart when pointerdown occurs on buttons', async () => {
    const wrapper = render(FocusPanelHeader, {})
    const minimizeBtn = wrapper.get('.pomo-header__minimize')
    await minimizeBtn.trigger('pointerdown', { button: 0 })
    expect(wrapper.emitted('dragStart')).toBeUndefined()
  })

  it('emits minimize and close events on button click', async () => {
    const wrapper = render(FocusPanelHeader, {})
    const minimizeBtn = wrapper.get('.pomo-header__minimize')
    await minimizeBtn.trigger('click')
    expect(wrapper.emitted('minimize')).toHaveLength(1)

    const closeBtn = wrapper.get('.pomo-header__close')
    await closeBtn.trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

describe('CalendarView Pomodoro mark and idle time formatting', () => {
  it('shows pomodoro mark and formats idle time smartly', async () => {
    // 钉住系统时钟到日中时刻：日志相对 now 前移 1-2 小时，
    // 若贴近午夜运行会跨天导致 currentDate 与日志日期不一致（该用例历史上曾跨零点翻车）
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-06-15T10:00:00'))
    const now = Date.now()
    const log1 = {
      id: 'log-1',
      docId: 'doc-pomo',
      startTime: now - 3600000,
      endTime: now,
      duration: 3000,
      idleTime: 600, // 10 minutes
      type: 'pomodoro' as const,
      isPomodoro: true,
    }
    const log2 = {
      id: 'log-2',
      docId: 'doc-pomo', // Same doc, passive log
      startTime: now - 7200000,
      endTime: now - 3600000,
      duration: 3600,
      idleTime: 125, // 2 minutes 5 seconds
      type: 'passive' as const,
    }

    const wrapper = render(CalendarView, {
      logs: [log1, log2],
      dayMap: {},
      mode: 'day',
      currentDate: new Date(now),
    })

    await nextTick()

    const text = wrapper.text()
    // Both should display Lucide Pomodoro mark
    const pomodoroMarks = wrapper.findAll('[data-pomodoro-mark] svg')
    expect(pomodoroMarks.length).toBeGreaterThan(0)
    // Idle time should be formatted into minutes/seconds instead of raw seconds
    expect(text).toContain('10分')
    expect(text).not.toContain('600s')
  })
})

describe('MobilePomodoroCard stopwatch and break pending states', () => {
  it('正计时模式显示 elapsedSeconds 且休息挂起态展示开始休息按钮', async () => {
    const startBreakCountdown = vi.fn()
    const pomodoro = {
      state: ref<'idle' | 'running' | 'paused' | 'break'>('running'),
      isStopwatch: ref(true),
      isBreakPending: ref(false),
      elapsedSeconds: ref(125),
      remainingSeconds: ref(1500),
      totalSeconds: ref(1500),
      targetMinutes: ref(25),
      breakRemainingSeconds: ref(300),
      breakTotalSeconds: ref(300),
      startBreakCountdown,
      skipBreak: vi.fn(),
    } as any

    const wrapper = render(MobilePomodoroCard, { pomodoro })
    expect(wrapper.text()).toContain('02:05')

    pomodoro.state.value = 'break'
    pomodoro.isBreakPending.value = true
    await nextTick()

    const startBreakBtn = wrapper.findAll('button').find((b) => b.text().includes('开始休息'))
    expect(startBreakBtn).toBeDefined()
    await startBreakBtn!.trigger('click')
    expect(startBreakCountdown).toHaveBeenCalledTimes(1)
  })

  it('未传 pomodoro prop 时降级显示 idle 态而不崩溃', () => {
    const wrapper = render(MobilePomodoroCard, {})
    expect(wrapper.exists()).toBe(true)
  })
})

describe('AfkPromptModal countdown and input protection', () => {
  it('用户输入备注时暂停自动倒计时，并在新离桌事件到来时重置为 25s', async () => {
    vi.useFakeTimers()
    const wrapper = render(AfkPromptModal, {
      visible: true,
      afkDurationSec: 900,
      afkStartTime: 1000,
      afkEndTime: 901000,
    })

    vi.advanceTimersByTime(5000)
    await nextTick()
    expect(wrapper.text()).toContain('20s')

    const input = wrapper.get('input[type="text"]')
    await input.trigger('focus')
    await input.setValue('纸质书阅读')
    vi.advanceTimersByTime(30000)
    await nextTick()
    expect(wrapper.emitted('select-break')).toBeUndefined()
    expect(wrapper.text()).toContain('20s')

    // 新的离桌事件覆盖到来时，即使弹窗仍打开也应重置倒计时
    await wrapper.setProps({ afkStartTime: 2000000, afkEndTime: 2900000 })
    await nextTick()
    expect(wrapper.text()).toContain('25s')
  })

  it('支持 Escape 键关闭离桌归因弹窗', async () => {
    const wrapper = render(AfkPromptModal, {
      visible: true,
      afkDurationSec: 600,
      afkStartTime: 1000,
      afkEndTime: 601000,
    })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

describe('AiSummaryModal & ManualLogModal Escape handling', () => {
  it('AiSummaryModal 支持 Escape 键关闭', async () => {
    const plugin = {
      getActiveAiConfig: () => ({ apiKey: '', baseUrl: '', model: '' }),
      openSetting: vi.fn(),
    } as any
    const wrapper = render(AiSummaryModal, {
      visible: true,
      plugin,
      logs: [],
      scopeTitle: 'Today',
      scopeType: 'day',
    })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('ManualLogModal 支持 Escape 键关闭并阻止事件继续冒泡', async () => {
    const wrapper = render(ManualLogModal, {
      visible: true,
      dateStr: '2026-12-12',
      docOptions: [{ id: 'doc-1', title: '测试笔记' }],
    })
    const ev = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    window.dispatchEvent(ev)
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(ev.defaultPrevented).toBe(true)
  })
})
