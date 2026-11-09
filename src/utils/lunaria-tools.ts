/**
 * 思源灵犀中枢（siyuanLunariaBus）工具的纯逻辑层。
 * SQL 查询经 SqlQueryFn 注入，聚合与标题解析均可脱离思源环境单测。
 */

/** 思源块 ID 状内容（14 位时间戳前缀），严禁作为文档名裸露 */
const ID_LIKE_PATTERN = /^\d{14}-[a-zA-Z0-9_-]+$/

export type SqlQueryFn = (
  stmt: string,
) => Promise<{ code?: number, data?: any[] } | null>

export interface ActivityLogLike {
  docId?: string
  duration?: number
  startTime?: number
  endTime?: number
  isPomodoro?: boolean
  type?: string
}

export interface ActivityAggregation {
  /** 全部日志的有效时长合计（秒，含无效 docId 之外的记录） */
  totalSeconds: number
  /** 有时长的文档数 */
  docCount: number
  /** [docId, 累计秒数]，按时长降序 */
  sortedDocs: Array<[string, number]>
  /** docId -> 最后操作时间（endTime 优先，缺失回退 startTime） */
  docLastTimes: Map<string, number>
}

/** 聚合日志：总时长、文档数、按时长排序的文档列表与各文档最后操作时间 */
export function aggregateActivityLogs(
  logs: ActivityLogLike[],
): ActivityAggregation {
  const docDurationMap = new Map<string, number>()
  const docLastTimeMap = new Map<string, number>()
  let totalSeconds = 0

  for (const log of logs) {
    if (!log?.docId) continue
    const dur = Number(log.duration) || 0
    totalSeconds += dur
    docDurationMap.set(log.docId, (docDurationMap.get(log.docId) || 0) + dur)
    const end = Number(log.endTime) || Number(log.startTime) || 0
    if (!docLastTimeMap.has(log.docId) || end > docLastTimeMap.get(log.docId)!) {
      docLastTimeMap.set(log.docId, end)
    }
  }

  const sortedDocs = Array.from(docDurationMap.entries()).sort(
    (a, b) => b[1] - a[1],
  )
  return {
    totalSeconds,
    docCount: docDurationMap.size,
    sortedDocs,
    docLastTimes: docLastTimeMap,
  }
}

/**
 * 从标题查询行解析可读文档名：优先 content，次选 hpath 末段，
 * 两级都命中 ID 状内容时返回 null（由调用方过滤）
 */
export function resolveDocTitleFromRow(row: {
  id?: string
  content?: string
  hpath?: string
}): string | null {
  if (!row?.id) return null
  const rawContent = (row.content || '').trim()
  if (rawContent && !ID_LIKE_PATTERN.test(rawContent)) {
    return rawContent
  }
  if (row.hpath) {
    const hTitle = row.hpath.split('/').filter(Boolean).pop()
    if (hTitle && !ID_LIKE_PATTERN.test(hTitle)) {
      return hTitle
    }
  }
  return null
}

/** 批量解析文档标题（单次 SQL 最多 30 个 ID），返回 docId -> 标题 */
export async function resolveDocTitles(
  docIds: string[],
  query: SqlQueryFn,
): Promise<Map<string, string>> {
  const titlesMap = new Map<string, string>()
  if (docIds.length === 0) return titlesMap

  const idList = docIds
    .slice(0, 30)
    .map((id) => `'${id.replace(/'/g, '')}'`)
    .join(', ')
  const stmt = `SELECT id, content, hpath FROM blocks WHERE id IN (${idList})`

  try {
    const res = await query(stmt)
    if (res && res.code === 0 && Array.isArray(res.data)) {
      for (const row of res.data) {
        const title = resolveDocTitleFromRow(row)
        if (title) {
          titlesMap.set(row.id, title)
        }
      }
    }
  } catch (e) {
    // 查询失败时返回已解析的部分，调用方按无标题处理
  }
  return titlesMap
}

/** 按最近操作时间倒序，挑第一个有可读标题的文档 */
export function pickLastEditedDoc(
  docLastTimes: Map<string, number>,
  titles: Map<string, string>,
): { docId: string, title: string } | undefined {
  const sortedRecentDocs = Array.from(docLastTimes.entries()).sort(
    (a, b) => b[1] - a[1],
  )
  for (const [docId] of sortedRecentDocs) {
    const resolvedTitle = titles.get(docId)
    if (resolvedTitle) {
      return { docId, title: resolvedTitle }
    }
  }
  return undefined
}

/** 兜底：从思源数据库拉取最近编辑的真实文档 */
export async function fetchLatestEditedDoc(
  query: SqlQueryFn,
): Promise<{ docId: string, title: string } | null> {
  const stmt =
    "SELECT id, content, hpath FROM blocks WHERE type = 'd' AND content != '' ORDER BY updated DESC LIMIT 1"
  try {
    const res = await query(stmt)
    if (res && res.code === 0 && Array.isArray(res.data) && res.data.length > 0) {
      const row = res.data[0]
      const docTitle =
        row.content || row.hpath?.split('/').filter(Boolean).pop() || '未命名文档'
      return { docId: row.id, title: docTitle }
    }
  } catch (e) {
    // 查询失败按无兜底处理
  }
  return null
}

export interface RecentActivitySummary {
  days: number
  totalMinutes: number
  docCount: number
  topDocs: Array<{ docId: string, title: string, minutes: number }>
  lastEditedDoc?: { docId: string, title: string }
}

/** 汇总近 N 天活动摘要：Top 文档 + 最后编辑文档（无记录时回退最新编辑文档） */
export async function buildRecentActivitySummary(input: {
  days: number
  logs: ActivityLogLike[]
  query: SqlQueryFn
}): Promise<RecentActivitySummary> {
  const { days, logs, query } = input
  const aggregation = aggregateActivityLogs(logs)
  const docIds = aggregation.sortedDocs.map(([id]) => id)
  const titlesMap = await resolveDocTitles(docIds, query)

  const topDocs = aggregation.sortedDocs
    .map(([id, dur]) => ({
      docId: id,
      title: titlesMap.get(id),
      minutes: Math.round(dur / 60),
    }))
    .filter((d): d is { docId: string, title: string, minutes: number } =>
      Boolean(d.title),
    )
    .slice(0, 3)

  const lastEditedDoc = pickLastEditedDoc(aggregation.docLastTimes, titlesMap)
    ?? (await fetchLatestEditedDoc(query)) ?? undefined

  return {
    days,
    totalMinutes: Math.round(aggregation.totalSeconds / 60),
    docCount: aggregation.docCount,
    topDocs,
    lastEditedDoc,
  }
}

export interface FocusStats {
  range: 'day' | 'week'
  totalMinutes: number
  /** 番茄专注会话数 */
  sessionCount: number
  /** 有有效时长的文档数 */
  docCount: number
}

/** 深度专注统计：累计时长与番茄会话数 */
export function summarizeFocusStats(
  logs: ActivityLogLike[],
  range: 'day' | 'week',
): FocusStats {
  let totalSeconds = 0
  let sessionCount = 0
  const docIds = new Set<string>()

  for (const log of logs) {
    if (!log) continue
    const dur = Number(log.duration) || 0
    if (dur <= 0) continue
    totalSeconds += dur
    if (log.isPomodoro === true || log.type === 'pomodoro') {
      sessionCount += 1
    }
    if (log.docId) docIds.add(log.docId)
  }

  return {
    range,
    totalMinutes: Math.round(totalSeconds / 60),
    sessionCount,
    docCount: docIds.size,
  }
}
