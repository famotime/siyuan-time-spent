import { describe, expect, it } from 'vitest'
import {
  buildScopeDayLabels,
  formatCalendarSectionTitle,
  formatPeriodLabel,
  getIsoWeekNumber,
} from '../src/utils/period'

describe('getIsoWeekNumber', () => {
  it('正确计算 ISO 周序号及跨年周边界', () => {
    expect(getIsoWeekNumber(new Date(2026, 0, 1))).toBe(1)
    expect(getIsoWeekNumber(new Date(2026, 11, 31))).toBe(53)
    expect(getIsoWeekNumber(new Date(2027, 0, 3))).toBe(53)
  })
})

describe('formatPeriodLabel & formatCalendarSectionTitle', () => {
  const sample = new Date(2026, 11, 12) // 2026-12-12 周六

  it('中文模式下准确生成 day / week / month / year 标签', () => {
    expect(formatPeriodLabel('day', sample, 'zh_CN')).toBe('2026年12月12日 周六')
    expect(formatPeriodLabel('week', sample, 'zh_CN')).toBe('2026年 (周度 12/7 - 12/13)')
    expect(formatPeriodLabel('month', sample, 'zh_CN')).toBe('2026年 12月')
    expect(formatPeriodLabel('year', sample, 'zh_CN')).toBe('2026年 (全年度热力)')

    expect(formatCalendarSectionTitle('day', sample, 'zh_CN')).toBe('日历视图 (2026年12月12日 周六)')
    expect(formatCalendarSectionTitle('week', sample, 'zh_CN')).toContain('第50周 · 12/7 - 12/13')
    expect(formatCalendarSectionTitle('month', sample, 'zh_CN')).toBe('日历视图 (2026年 第12月)')
    expect(formatCalendarSectionTitle('year', sample, 'zh_CN')).toBe('年度专注热力图 (2026年)')
  })

  it('英文模式下准确生成 day / week / month / year 标签', () => {
    expect(formatPeriodLabel('week', sample, 'en_US')).toBe('12/7 - 12/13, 2026 (Week 50)')
    expect(formatPeriodLabel('year', sample, 'en_US')).toBe('2026 (Annual Heatmap)')
    expect(formatCalendarSectionTitle('week', sample, 'en_US')).toBe('Calendar View (2026 Week 50 · 12/7 - 12/13)')
    expect(formatCalendarSectionTitle('year', sample, 'en_US')).toBe('Annual Focus Heatmap (2026)')
  })
})

describe('buildScopeDayLabels', () => {
  const sample = new Date(2026, 11, 12)
  const zhWeekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
  const enWeekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

  it('day / week / month / year 返回正确数量与键格式', () => {
    expect(buildScopeDayLabels('day', sample, 'zh_CN', zhWeekdays)).toEqual([
      { key: '2026-12-12', label: '12/12' },
    ])

    const weekLabels = buildScopeDayLabels('week', sample, 'zh_CN', zhWeekdays)
    expect(weekLabels).toHaveLength(7)
    expect(weekLabels[0]).toEqual({ key: '2026-12-07', label: '周一 (12/7)' })
    expect(weekLabels[6]).toEqual({ key: '2026-12-13', label: '周日 (12/13)' })

    const monthLabels = buildScopeDayLabels('month', sample, 'zh_CN', zhWeekdays)
    expect(monthLabels).toHaveLength(31)
    expect(monthLabels[0]).toEqual({ key: '2026-12-01', label: '1' })
    expect(monthLabels[30]).toEqual({ key: '2026-12-31', label: '31' })

    const yearEn = buildScopeDayLabels('year', sample, 'en_US', enWeekdays)
    expect(yearEn).toHaveLength(12)
    expect(yearEn[0]).toEqual({ key: '2026-01', label: 'Jan' })
    expect(yearEn[11]).toEqual({ key: '2026-12', label: 'Dec' })
  })
})
