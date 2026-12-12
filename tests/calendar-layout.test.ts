import { describe, expect, it } from 'vitest'
import {
  buildMonthCells,
  computeActiveScrollTarget,
  computeDocScopeSummary,
  computeLayoutBlocks,
  getDocColor,
  isPomodoroLog,
} from '../src/utils/calendar-layout'
import type { TimeLog } from '../src/models/TimeLog'

const HOUR_HEIGHT = 56

function log(id: string, startHour: number, durationHours: number): TimeLog {
  const start = new Date(2026, 5, 15, Math.floor(startHour), Math.round((startHour % 1) * 60))
  return {
    id,
    docId: `doc-${id}`,
    startTime: start.getTime(),
    endTime: start.getTime() + durationHours * 3600_000,
    duration: durationHours * 3600,
    idleTime: 0,
    type: 'passive',
  }
}

describe('computeLayoutBlocks', () => {
  it('空输入返回空数组', () => {
    expect(computeLayoutBlocks([], { hourHeight: HOUR_HEIGHT })).toEqual([])
  })

  it('互不重叠的块各占满一行', () => {
    const blocks = computeLayoutBlocks(
      [log('a', 9, 1), log('b', 11, 1)],
      { hourHeight: HOUR_HEIGHT, minHeight: 24 },
    )
    expect(blocks.length).toBe(2)
    expect(blocks.every((b) => b.totalCols === 1 && b.colIndex === 0)).toBe(true)
    expect(blocks.every((b) => b.leftPercent === 0 && b.widthPercent === 100)).toBe(true)
  })

  it('顶部位置由开始时刻决定，最短高度保底', () => {
    const blocks = computeLayoutBlocks(
      [log('short', 8, 0.05), log('long', 9, 2)],
      { hourHeight: HOUR_HEIGHT, minHeight: 24 },
    )
    const short = blocks.find((b) => b.log.id === 'short')!
    const long = blocks.find((b) => b.log.id === 'long')!
    expect(short.top).toBe(8 * HOUR_HEIGHT)
    expect(short.height).toBe(24)
    expect(long.top).toBe(9 * HOUR_HEIGHT)
    expect(long.height).toBe(2 * HOUR_HEIGHT)
  })

  it('同刻开始的两个块按高度降序排列并分为两列', () => {
    const blocks = computeLayoutBlocks(
      [log('thin', 10, 0.5), log('tall', 10, 2)],
      { hourHeight: HOUR_HEIGHT, minHeight: 24 },
    )
    expect(blocks.length).toBe(2)
    expect(blocks.every((b) => b.totalCols === 2)).toBe(true)
    // 高块排第一列，矮块排第二列
    expect(blocks[0].colIndex).toBe(0)
    expect(blocks[1].colIndex).toBe(1)
    expect(blocks[1].leftPercent).toBe(50)
    expect(blocks[1].widthPercent).toBe(50)
  })

  it('时间上先后不重叠的块即使在同列也复用列位', () => {
    const blocks = computeLayoutBlocks(
      [log('a', 9, 1), log('b', 10.5, 1)],
      { hourHeight: HOUR_HEIGHT, minHeight: 24 },
    )
    expect(blocks.every((b) => b.totalCols === 1)).toBe(true)
  })

  it('title 经 resolveTitle 注入解析', () => {
    const blocks = computeLayoutBlocks(
      [log('a', 9, 1)],
      { hourHeight: HOUR_HEIGHT, resolveTitle: (id) => `标题-${id}` },
    )
    expect(blocks[0].title).toBe('标题-doc-a')
  })
})

describe('buildMonthCells', () => {
  it('始终生成 42 个日历格并按周一到周日对齐补齐前后月', () => {
    // 2026-12-01 是周二，前面需补 11-30（周一）1 格，后面补到 42 格
    const cells = buildMonthCells(new Date(2026, 11, 15), {}, '2026-12-12')
    expect(cells).toHaveLength(42)
    expect(cells[0]).toMatchObject({ key: '2026-11-30', dayNum: 30, isCurrentMonth: false, isToday: false })
    expect(cells[1]).toMatchObject({ key: '2026-12-01', dayNum: 1, isCurrentMonth: true, isToday: false })
    const todayCell = cells.find((c) => c.key === '2026-12-12')
    expect(todayCell?.isToday).toBe(true)
    expect(cells[41].isCurrentMonth).toBe(false)
  })

  it('本月格子按文档聚合 topDocs 并降序排列，非本月不生成 topDocs', () => {
    const dayMap: Record<string, TimeLog[]> = {
      '2026-11-30': [log('prev', 9, 1)],
      '2026-12-05': [
        { ...log('x1', 9, 0.5), docId: 'doc-short' },
        { ...log('x2', 10, 1.5), docId: 'doc-long' },
        { ...log('x3', 14, 0.5), docId: 'doc-long' },
      ],
    }
    const cells = buildMonthCells(new Date(2026, 11, 1), dayMap, '2026-12-12')
    const prevCell = cells.find((c) => c.key === '2026-11-30')!
    expect(prevCell.totalDuration).toBe(3600)
    expect(prevCell.topDocs).toEqual([])

    const target = cells.find((c) => c.key === '2026-12-05')!
    expect(target.sessionCount).toBe(3)
    expect(target.totalDuration).toBe(9000)
    expect(target.topDocs).toEqual([
      { docId: 'doc-long', duration: 7200 },
      { docId: 'doc-short', duration: 1800 },
    ])
  })
})

describe('computeActiveScrollTarget & computeDocScopeSummary', () => {
  it('有日志时对齐最早日志前 30 分钟；无日志时今天对齐当前前 45 分钟，非今天对齐 08:00', () => {
    const logs = [log('late', 14, 1), log('early', 10, 1)]
    expect(computeActiveScrollTarget(logs, true, 15 * 60, HOUR_HEIGHT)).toBe((9.5) * HOUR_HEIGHT)
    expect(computeActiveScrollTarget([], true, 12 * 60, HOUR_HEIGHT)).toBe((11.25) * HOUR_HEIGHT)
    expect(computeActiveScrollTarget([], false, 12 * 60, HOUR_HEIGHT)).toBe(8 * HOUR_HEIGHT)
  })

  it('computeDocScopeSummary 汇总同一文档时长与次数并给出兜底', () => {
    const logs = [
      { ...log('a', 9, 1), docId: 'd1' },
      { ...log('b', 11, 0.5), docId: 'd1' },
      { ...log('c', 13, 2), docId: 'd2' },
    ]
    expect(computeDocScopeSummary(logs, 'd1', 600)).toEqual({ totalDuration: 5400, sessionCount: 2 })
    expect(computeDocScopeSummary(logs, 'missing', 600)).toEqual({ totalDuration: 600, sessionCount: 1 })
  })

  it('getDocColor 稳定映射到莫兰迪调色板且 isPomodoroLog 准确识别番茄记录', () => {
    expect(getDocColor('doc-abc')).toBe(getDocColor('doc-abc'))
    expect(getDocColor('')).toMatch(/^#/)
    expect(isPomodoroLog({ ...log('p', 9, 0.5), isPomodoro: true })).toBe(true)
    expect(isPomodoroLog({ ...log('p', 9, 0.5), type: 'pomodoro' })).toBe(true)
    expect(isPomodoroLog({ ...log('p', 9, 0.5), note: '番茄冲刺' })).toBe(true)
    expect(isPomodoroLog(log('p', 9, 0.5))).toBe(false)
  })
})
