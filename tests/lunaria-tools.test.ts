import { describe, expect, it, vi } from 'vitest'
import {
  aggregateActivityLogs,
  buildRecentActivitySummary,
  fetchLatestEditedDoc,
  pickLastEditedDoc,
  resolveDocTitleFromRow,
  resolveDocTitles,
  summarizeFocusStats,
  type SqlQueryFn,
} from '../src/utils/lunaria-tools'

const okQuery = (rows: any[]): SqlQueryFn => async () => ({ code: 0, data: rows })

describe('aggregateActivityLogs', () => {
  it('跳过无 docId 的日志并累计时长与最后操作时间', () => {
    const agg = aggregateActivityLogs([
      { docId: 'a', duration: 60, endTime: 100 },
      { docId: 'a', duration: 30, endTime: 50 },
      { duration: 999 },
      { docId: 'b', duration: 45, startTime: 70 },
      { docId: 'b', duration: 0, endTime: 200 },
      null as any,
    ])
    expect(agg.totalSeconds).toBe(135)
    expect(agg.docCount).toBe(2)
    expect(agg.sortedDocs).toEqual([
      ['a', 90],
      ['b', 45],
    ])
    expect(agg.docLastTimes.get('a')).toBe(100)
    expect(agg.docLastTimes.get('b')).toBe(200)
  })

  it('按时长降序排序', () => {
    const agg = aggregateActivityLogs([
      { docId: 'small', duration: 10 },
      { docId: 'big', duration: 500 },
      { docId: 'mid', duration: 100 },
    ])
    expect(agg.sortedDocs.map(([id]) => id)).toEqual(['big', 'mid', 'small'])
  })

  it('空输入返回零值', () => {
    const agg = aggregateActivityLogs([])
    expect(agg.totalSeconds).toBe(0)
    expect(agg.docCount).toBe(0)
    expect(agg.sortedDocs).toEqual([])
  })
})

describe('resolveDocTitleFromRow', () => {
  it('优先 content，ID 状 content 回退 hpath 末段', () => {
    expect(resolveDocTitleFromRow({ id: 'x', content: '读书笔记' })).toBe('读书笔记')
    expect(
      resolveDocTitleFromRow({
        id: 'x',
        content: '20260101120000-abcdef',
        hpath: '/日记/2026/随想',
      }),
    ).toBe('随想')
  })

  it('两级都命中 ID 状内容时返回 null', () => {
    expect(
      resolveDocTitleFromRow({
        id: 'x',
        content: ' 20260101120000-abcdef ',
        hpath: '/inbox/20260101120000-abcdef',
      }),
    ).toBeNull()
  })

  it('无 id 或全空时返回 null', () => {
    expect(resolveDocTitleFromRow({ content: '标题' })).toBeNull()
    expect(resolveDocTitleFromRow({ id: 'x' })).toBeNull()
    expect(resolveDocTitleFromRow(null)).toBeNull()
  })
})

describe('resolveDocTitles', () => {
  it('仅查询前 30 个 ID 且剥离 ID 中的单引号', async () => {
    const query = vi.fn(async () => ({ code: 0, data: [] }))
    const ids = Array.from({ length: 35 }, (_, i) => `2026010100000${i}`.slice(0, 14) + `-d${i}`)
    ids[0] = "20260101000000-it's"
    await resolveDocTitles(ids, query)
    expect(query).toHaveBeenCalledTimes(1)
    const stmt = query.mock.calls[0][0]
    // SELECT 两列逗号 + 30 个 ID 之间的 29 个分隔逗号
    expect((stmt.match(/,/g) ?? []).length).toBe(31)
    // ID 内部的单引号被整体剥离，只剩每项两侧的包裹引号
    expect((stmt.match(/'/g) ?? []).length).toBe(60)
    expect(stmt).toContain("'20260101000000-its'")
  })

  it('聚合查询行为 docId 到标题的映射', async () => {
    const titles = await resolveDocTitles(
      ['a', 'b'],
      okQuery([
        { id: 'a', content: '甲文档' },
        { id: 'b', content: '20260101120000-x', hpath: '/日/乙' },
        { id: 'c', content: '查询结果额外返回的行' },
      ]),
    )
    expect(titles.get('a')).toBe('甲文档')
    expect(titles.get('b')).toBe('乙')
    // 与原实现一致：SQL 返回的行不按请求列表过滤
    expect(titles.get('c')).toBe('查询结果额外返回的行')
    expect(titles.size).toBe(3)
  })

  it('空 ID 列表不发起查询', async () => {
    const query = vi.fn(async () => ({ code: 0, data: [] }))
    const titles = await resolveDocTitles([], query)
    expect(query).not.toHaveBeenCalled()
    expect(titles.size).toBe(0)
  })

  it('查询抛错时静默返回空映射', async () => {
    const titles = await resolveDocTitles(['a'], async () => {
      throw new Error('boom')
    })
    expect(titles.size).toBe(0)
  })
})

describe('pickLastEditedDoc', () => {
  it('按最近操作时间倒序取第一个有标题的文档', () => {
    const picked = pickLastEditedDoc(
      new Map([
        ['gone', 300],
        ['b', 200],
        ['a', 100],
      ]),
      new Map([
        ['a', '甲'],
        ['b', '乙'],
      ]),
    )
    expect(picked).toEqual({ docId: 'b', title: '乙' })
  })

  it('全部无标题时返回 undefined', () => {
    expect(pickLastEditedDoc(new Map([['a', 1]]), new Map())).toBeUndefined()
    expect(pickLastEditedDoc(new Map(), new Map())).toBeUndefined()
  })
})

describe('fetchLatestEditedDoc', () => {
  it('返回最新编辑文档，content 优先于 hpath', async () => {
    const doc = await fetchLatestEditedDoc(
      okQuery([{ id: 'doc1', content: '标题', hpath: '/日/别名' }]),
    )
    expect(doc).toEqual({ docId: 'doc1', title: '标题' })
  })

  it('content 为空时回退 hpath 末段，再回退未命名文档', async () => {
    expect(
      await fetchLatestEditedDoc(okQuery([{ id: 'doc1', content: '', hpath: '/a/b' }])),
    ).toEqual({ docId: 'doc1', title: 'b' })
    expect(
      await fetchLatestEditedDoc(okQuery([{ id: 'doc1', content: '', hpath: '' }])),
    ).toEqual({ docId: 'doc1', title: '未命名文档' })
  })

  it('无数据或查询失败返回 null', async () => {
    expect(await fetchLatestEditedDoc(okQuery([]))).toBeNull()
    expect(
      await fetchLatestEditedDoc(async () => ({ code: 1, data: [] })),
    ).toBeNull()
    expect(
      await fetchLatestEditedDoc(async () => {
        throw new Error('boom')
      }),
    ).toBeNull()
  })
})

describe('buildRecentActivitySummary', () => {
  it('输出 Top 文档与最后编辑文档', async () => {
    const summary = await buildRecentActivitySummary({
      days: 7,
      logs: [
        { docId: 'a', duration: 3600, endTime: 100 },
        { docId: 'b', duration: 1200, endTime: 300 },
        { docId: 'a', duration: 600, endTime: 50 },
      ],
      query: okQuery([
        { id: 'a', content: '甲' },
        { id: 'b', content: '乙' },
      ]),
    })
    expect(summary.days).toBe(7)
    expect(summary.totalMinutes).toBe(90)
    expect(summary.docCount).toBe(2)
    expect(summary.topDocs).toEqual([
      { docId: 'a', title: '甲', minutes: 70 },
      { docId: 'b', title: '乙', minutes: 20 },
    ])
    expect(summary.lastEditedDoc).toEqual({ docId: 'b', title: '乙' })
  })

  it('日志中标题全部失效时回退到最新编辑文档', async () => {
    const summary = await buildRecentActivitySummary({
      days: 1,
      logs: [{ docId: 'dead', duration: 60, endTime: 100 }],
      query: async (stmt) => {
        if (stmt.includes("type = 'd'")) {
          return { code: 0, data: [{ id: 'fresh', content: '新文档' }] }
        }
        return { code: 0, data: [] }
      },
    })
    expect(summary.topDocs).toEqual([])
    expect(summary.lastEditedDoc).toEqual({ docId: 'fresh', title: '新文档' })
  })

  it('无任何记录且兜底也失败时 lastEditedDoc 为 undefined', async () => {
    const summary = await buildRecentActivitySummary({
      days: 1,
      logs: [],
      query: okQuery([]),
    })
    expect(summary.totalMinutes).toBe(0)
    expect(summary.lastEditedDoc).toBeUndefined()
  })
})

describe('summarizeFocusStats', () => {
  it('统计总时长与番茄会话数', () => {
    const stats = summarizeFocusStats(
      [
        { docId: 'a', duration: 1500, isPomodoro: true, type: 'pomodoro' },
        { docId: 'a', duration: 600, type: 'passive' },
        { docId: 'b', duration: 900, isPomodoro: true },
      ],
      'day',
    )
    expect(stats).toEqual({
      range: 'day',
      totalMinutes: 50,
      sessionCount: 2,
      docCount: 2,
    })
  })

  it('忽略非正时长', () => {
    const stats = summarizeFocusStats(
      [
        { docId: 'a', duration: 0, isPomodoro: true },
        { docId: 'b', duration: -5, isPomodoro: true },
        { docId: 'c', duration: 30 },
      ],
      'week',
    )
    expect(stats.totalMinutes).toBe(1)
    expect(stats.sessionCount).toBe(0)
    expect(stats.docCount).toBe(1)
  })
})
