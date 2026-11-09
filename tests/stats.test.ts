import { describe, expect, it } from 'vitest'
import {
  computeAverageFocusSeconds,
  computeScopeKpi,
} from '../src/utils/stats'

const logs = [
  { duration: 1500, idleTime: 60 },
  { duration: 900, idleTime: 30 },
  { duration: 600, idleTime: 0 },
]

describe('computeScopeKpi', () => {
  it('累计时长与平均单会话口径', () => {
    expect(computeScopeKpi(logs)).toEqual({
      totalFocusSeconds: 3000,
      totalIdleSeconds: 90,
      sessionAverageSeconds: 1000,
    })
  })

  it('空输入安全返回', () => {
    expect(computeScopeKpi([])).toEqual({
      totalFocusSeconds: 0,
      totalIdleSeconds: 0,
      sessionAverageSeconds: 0,
    })
  })
})

describe('computeAverageFocusSeconds', () => {
  const anchor = new Date(2026, 1, 15) // 2026-02，28 天

  it('日模式取峰值小时', () => {
    const logs = [
      { startTime: new Date(2026, 5, 15, 9).getTime(), duration: 1200 },
      { startTime: new Date(2026, 5, 15, 9).getTime(), duration: 600 },
      { startTime: new Date(2026, 5, 15, 20).getTime(), duration: 900 },
    ]
    expect(computeAverageFocusSeconds('day', logs, 2700, anchor)).toBe(1800)
  })

  it('周模式按 7 天均摊', () => {
    expect(computeAverageFocusSeconds('week', logs, 2800, anchor)).toBe(400)
  })

  it('月模式按当月实际天数均摊（2026-02 为 28 天）', () => {
    expect(computeAverageFocusSeconds('month', logs, 2800, anchor)).toBe(100)
  })

  it('年模式固定按 365 天均摊', () => {
    expect(computeAverageFocusSeconds('year', logs, 3650, anchor)).toBe(10)
  })
})
