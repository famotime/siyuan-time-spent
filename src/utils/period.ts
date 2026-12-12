/**
 * 看板周期标题与图表 X 轴标签纯函数。
 * 从 Dashboard.vue 抽出，消除 currentPeriodLabel 与 calendarSectionTitle 的重复分支。
 */
import type { ScopeMode } from '../composables/useScopeData'
import { formatDateKey, pad2, startOfWeekMonday } from './format'

const ZH_WEEKDAYS_SUN_FIRST = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const
const EN_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
const ZH_MONTH_NAMES = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'] as const

export function getIsoWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
}

function getWeekBoundsLabel(d: Date): { mStr: string; sStr: string } {
  const monday = startOfWeekMonday(d)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  return {
    mStr: `${monday.getMonth() + 1}/${monday.getDate()}`,
    sStr: `${sunday.getMonth() + 1}/${sunday.getDate()}`,
  }
}

function formatDayText(d: Date, isEn: boolean): string {
  if (isEn) {
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
  }
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${ZH_WEEKDAYS_SUN_FIRST[d.getDay()]}`
}

export function formatPeriodLabel(mode: ScopeMode, d: Date, lang: string): string {
  const isEn = lang === 'en_US'
  const year = d.getFullYear()
  const month = d.getMonth() + 1

  if (mode === 'day') {
    return formatDayText(d, isEn)
  }
  if (mode === 'week') {
    const { mStr, sStr } = getWeekBoundsLabel(d)
    if (isEn) {
      return `${mStr} - ${sStr}, ${year} (Week ${getIsoWeekNumber(d)})`
    }
    return `${year}年 (周度 ${mStr} - ${sStr})`
  }
  if (mode === 'month') {
    return isEn
      ? d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
      : `${year}年 ${month}月`
  }
  return isEn ? `${year} (Annual Heatmap)` : `${year}年 (全年度热力)`
}

export function formatCalendarSectionTitle(mode: ScopeMode, d: Date, lang: string): string {
  const isEn = lang === 'en_US'
  const year = d.getFullYear()
  const month = d.getMonth() + 1

  if (mode === 'day') {
    const dayStr = formatDayText(d, isEn)
    return isEn ? `Calendar View (${dayStr})` : `日历视图 (${dayStr})`
  }
  if (mode === 'week') {
    const weekNum = getIsoWeekNumber(d)
    const { mStr, sStr } = getWeekBoundsLabel(d)
    return isEn
      ? `Calendar View (${year} Week ${weekNum} · ${mStr} - ${sStr})`
      : `日历视图 (${year}年 第${weekNum}周 · ${mStr} - ${sStr})`
  }
  if (mode === 'month') {
    return isEn
      ? `Calendar View (${d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })})`
      : `日历视图 (${year}年 第${month}月)`
  }
  return isEn ? `Annual Focus Heatmap (${year})` : `年度专注热力图 (${year}年)`
}

export function buildScopeDayLabels(
  mode: ScopeMode,
  d: Date,
  lang: string,
  weekdayNames: string[],
): { key: string; label: string }[] {
  const year = d.getFullYear()
  const month = d.getMonth()

  if (mode === 'day') {
    return [{ key: formatDateKey(d), label: `${month + 1}/${d.getDate()}` }]
  }
  if (mode === 'week') {
    const monday = startOfWeekMonday(d)
    const labels: { key: string; label: string }[] = []
    for (let i = 0; i < 7; i++) {
      const item = new Date(monday)
      item.setDate(monday.getDate() + i)
      labels.push({
        key: formatDateKey(item),
        label: `${weekdayNames[i]} (${item.getMonth() + 1}/${item.getDate()})`,
      })
    }
    return labels
  }
  if (mode === 'month') {
    const lastDay = new Date(year, month + 1, 0).getDate()
    const labels: { key: string; label: string }[] = []
    for (let i = 1; i <= lastDay; i++) {
      const item = new Date(year, month, i)
      labels.push({
        key: formatDateKey(item),
        label: `${i}`,
      })
    }
    return labels
  }
  const monthNames = lang === 'en_US' ? EN_MONTH_NAMES : ZH_MONTH_NAMES
  return monthNames.map((label, idx) => ({
    key: `${year}-${pad2(idx + 1)}`,
    label,
  }))
}
