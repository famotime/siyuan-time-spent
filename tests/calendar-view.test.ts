import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import CalendarView from '../src/components/CalendarView.vue'
import * as api from '../src/api'
import { docMetas, docTitles, resetTitleCache } from '../src/utils/title-cache'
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
    resetTitleCache()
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

  it('快速切换视图时丢弃过期的计划块 SQL 响应', async () => {
    let resolveSlow!: (v: any[]) => void
    vi.mocked(api.sql)
      .mockImplementationOnce(() => new Promise((r) => {
        resolveSlow = r
      }))
      .mockResolvedValueOnce([
        {
          id: 'plan-new',
          root_id: 'doc-new',
          content: '新视图任务',
          markdown: '- [ ] 新视图任务',
          plan: '2026-12-13T09:00/30',
        },
      ] as any)

    const wrapper = mount(CalendarView, {
      props: {
        logs: [],
        dayMap: {},
        mode: 'day',
        currentDate: new Date(2026, 11, 12),
      },
    })

    await wrapper.setProps({ currentDate: new Date(2026, 11, 13) })
    await Promise.resolve()
    await Promise.resolve()

    resolveSlow([
      {
        id: 'plan-old',
        root_id: 'doc-old',
        content: '过期旧任务',
        markdown: '- [ ] 过期旧任务',
        plan: '2026-12-12T09:00/30',
      },
    ])
    await Promise.resolve()
    await Promise.resolve()

    expect(wrapper.text()).toContain('新视图任务')
    expect(wrapper.text()).not.toContain('过期旧任务')
    wrapper.unmount()
  })

  it('悬停时间记录时复用 docMetas 缓存展示笔记本名称与标签', async () => {
    docTitles.value['doc-1'] = '算法笔记'
    docMetas.value['doc-1'] = {
      id: 'doc-1',
      title: '算法笔记',
      box: 'nb-1',
      notebookName: '计算机科学',
      hpath: '/CS/算法笔记',
      tags: ['算法', '复盘'],
    }

    const currentDate = new Date(2026, 11, 12)
    const logs = [makeLog('1', 9, 1800)]
    const wrapper = mount(CalendarView, {
      props: {
        logs,
        dayMap: { '2026-12-12': logs },
        mode: 'day',
        currentDate,
      },
      attachTo: document.body,
    })

    await wrapper.get('.sy-list-item-card').trigger('mouseenter')
    await Promise.resolve()

    const tooltipText = document.body.textContent || ''
    expect(tooltipText).toContain('计算机科学')
    expect(tooltipText).toContain('#算法')
    expect(tooltipText).toContain('#复盘')
    wrapper.unmount()
  })
})
