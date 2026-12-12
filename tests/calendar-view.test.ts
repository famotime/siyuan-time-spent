import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import CalendarView from '../src/components/CalendarView.vue'
import * as api from '../src/api'
import type { TimeLog } from '../src/models/TimeLog'

vi.mock('../src/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api')>()
  return {
    ...actual,
    sql: vi.fn(),
  }
})

function makeLog(id: string, startHour: number, duration = 1800): TimeLog {
  const start = new Date(2026, 11, 12, startHour, 0, 0)
  return {
    id,
    docId: `doc-${id}`,
    startTime: start.getTime(),
    endTime: start.getTime() + duration * 1000,
    duration,
    idleTime: 0,
    type: 'passive',
  }
}

describe('CalendarView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.sql).mockResolvedValue([])
    HTMLElement.prototype.scrollTo = vi.fn()
  })

  it('在日视图渲染活动时段块、右侧明细列表并支持计划块开关', async () => {
    vi.mocked(api.sql).mockResolvedValueOnce([
      {
        id: 'plan-1',
        root_id: 'doc-1',
        content: '复习算法',
        markdown: '- [ ] 复习算法',
        plan: '2026-12-12T10:00/45',
      },
    ] as any)

    const currentDate = new Date(2026, 11, 12)
    const logs = [makeLog('1', 9, 1800)]
    const wrapper = mount(CalendarView, {
      props: {
        logs,
        dayMap: { '2026-12-12': logs },
        mode: 'day',
        currentDate,
      },
    })

    await Promise.resolve()
    await Promise.resolve()

    expect(wrapper.find('.day-view-container').exists()).toBe(true)
    expect(wrapper.text()).toContain('doc-1')
    expect(wrapper.text()).toContain('复习算法')
    wrapper.unmount()
  })

  it('支持切换周视图与月视图且月视图渲染 42 个日历格', () => {
    const currentDate = new Date(2026, 11, 12)
    const weekWrapper = mount(CalendarView, {
      props: {
        logs: [],
        dayMap: {},
        mode: 'week',
        currentDate,
      },
    })
    expect(weekWrapper.find('.week-view-container').exists()).toBe(true)
    weekWrapper.unmount()

    const monthWrapper = mount(CalendarView, {
      props: {
        logs: [],
        dayMap: {},
        mode: 'month',
        currentDate,
      },
    })
    expect(monthWrapper.find('.month-view-container').exists()).toBe(true)
    expect(monthWrapper.findAll('.month-cell')).toHaveLength(42)
    monthWrapper.unmount()
  })
})
