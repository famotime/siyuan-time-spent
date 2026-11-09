import { describe, expect, it } from 'vitest'
import { computeLayoutBlocks } from '../src/utils/calendar-layout'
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
