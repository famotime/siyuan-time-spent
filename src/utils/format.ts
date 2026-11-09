/**
 * 通用日期/时长格式化与聚合纯函数。
 * 全部无副作用、不依赖思源或 i18n 运行时，方便单测与跨组件复用。
 */

/** 本地时区 YYYY-MM-DD 日期键 */
export function formatDateKey(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** 两位数字补零 */
export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** 秒数转 mm:ss（分钟数不封顶，如 180:00；负值按 0 处理） */
export function toMmSs(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds || 0))
  return `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`
}

/** 所在周的周一 00:00（周一为一周起点，周日归入上一周） */
export function startOfWeekMonday(d: Date): Date {
  const monday = new Date(d)
  const dayOfWeek = monday.getDay()
  monday.setDate(monday.getDate() + (dayOfWeek === 0 ? -6 : 1 - dayOfWeek))
  monday.setHours(0, 0, 0, 0)
  return monday
}

export interface DocAggregate {
  title: string
  duration: number
  sessions: number
}

/**
 * 按解析出的标题聚合日志时长与会话数，按时长降序返回。
 * resolveTitle 由调用方注入（标题缓存 -> docId -> 兜底文案的既有回退链保持不变）。
 */
export function aggregateByTitle(
  logs: Array<{ docId?: string, duration?: number } | null | undefined>,
  resolveTitle: (docId: string) => string,
): DocAggregate[] {
  const map = new Map<string, { duration: number, sessions: number }>()
  for (const log of logs || []) {
    if (!log) continue
    const title = resolveTitle(log.docId || '')
    const agg = map.get(title) || { duration: 0, sessions: 0 }
    agg.duration += Number(log.duration) || 0
    agg.sessions += 1
    map.set(title, agg)
  }
  return Array.from(map.entries())
    .map(([title, agg]) => ({
      title,
      duration: agg.duration,
      sessions: agg.sessions,
    }))
    .sort((a, b) => b.duration - a.duration)
}
