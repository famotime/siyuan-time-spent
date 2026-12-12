import { describe, expect, it } from 'vitest'
import {
  aggregateByTitle,
  escapeSqlLiteral,
  formatDateKey,
  pad2,
  parseDateKeyLocal,
  startOfWeekMonday,
  toMmSs,
} from '../src/utils/format'

describe('formatDateKey', () => {
  it('按本地时区输出补零的 YYYY-MM-DD', () => {
    expect(formatDateKey(new Date(2026, 5, 9))).toBe('2026-06-09')
    expect(formatDateKey(new Date(2026, 11, 31))).toBe('2026-12-31')
    expect(formatDateKey(new Date(2026, 0, 1, 23, 59, 59))).toBe('2026-01-01')
  })
})

describe('pad2', () => {
  it('补零到两位', () => {
    expect(pad2(0)).toBe('00')
    expect(pad2(5)).toBe('05')
    expect(pad2(25)).toBe('25')
    expect(pad2(180)).toBe('180')
  })
})

describe('toMmSs', () => {
  it('输出 mm:ss，分钟不封顶', () => {
    expect(toMmSs(0)).toBe('00:00')
    expect(toMmSs(5)).toBe('00:05')
    expect(toMmSs(65)).toBe('01:05')
    expect(toMmSs(3600)).toBe('60:00')
    expect(toMmSs(25 * 60)).toBe('25:00')
  })

  it('负值与非法输入按 0 处理', () => {
    expect(toMmSs(-1)).toBe('00:00')
    expect(toMmSs(Number.NaN)).toBe('00:00')
  })
})

describe('startOfWeekMonday', () => {
  it('周一当天返回当天零点', () => {
    const monday = startOfWeekMonday(new Date(2026, 5, 15, 10, 30))
    expect(formatDateKey(monday)).toBe('2026-06-15')
    expect(monday.getHours()).toBe(0)
    expect(monday.getMinutes()).toBe(0)
  })

  it('周六与周日归入同一周的周一', () => {
    expect(formatDateKey(startOfWeekMonday(new Date(2026, 5, 20)))).toBe('2026-06-15')
    expect(formatDateKey(startOfWeekMonday(new Date(2026, 5, 21)))).toBe('2026-06-15')
  })

  it('周日跨月跨年归入上一周', () => {
    // 2027-01-03 是周日，所属周的周一是 2026-12-28
    expect(formatDateKey(startOfWeekMonday(new Date(2027, 0, 3)))).toBe('2026-12-28')
  })

  it('不修改传入日期对象', () => {
    const input = new Date(2026, 5, 21, 15, 0)
    const snapshot = input.getTime()
    startOfWeekMonday(input)
    expect(input.getTime()).toBe(snapshot)
  })
})

describe('aggregateByTitle', () => {
  const logs = [
    { docId: 'a', duration: 100 },
    { docId: 'a', duration: 50 },
    { docId: 'b', duration: 300 },
    { docId: undefined, duration: 10 },
    null,
  ]

  it('按解析标题聚合时长与会话数并降序排序', () => {
    const result = aggregateByTitle(logs, (id) => (id ? `标题-${id}` : '未知文档'))
    expect(result).toEqual([
      { title: '标题-b', duration: 300, sessions: 1 },
      { title: '标题-a', duration: 150, sessions: 2 },
      { title: '未知文档', duration: 10, sessions: 1 },
    ])
  })

  it('同标题不同 docId 合并为一项', () => {
    const result = aggregateByTitle(
      [
        { docId: 'a', duration: 100 },
        { docId: 'b', duration: 40 },
      ],
      () => '同名笔记',
    )
    expect(result).toEqual([{ title: '同名笔记', duration: 140, sessions: 2 }])
  })

  it('空输入与非正时长安全处理', () => {
    expect(aggregateByTitle([], () => 'x')).toEqual([])
    expect(
      aggregateByTitle([{ docId: 'a', duration: Number.NaN }], () => 'x'),
    ).toEqual([{ title: 'x', duration: 0, sessions: 1 }])
  })
})

describe('parseDateKeyLocal', () => {
  it('按本地时区零点解析 YYYY-MM-DD，不受 UTC 解析偏差影响', () => {
    const d = parseDateKeyLocal('2026-12-12')
    expect(d.getFullYear()).toBe(2026)
    expect(d.getMonth()).toBe(11)
    expect(d.getDate()).toBe(12)
    expect(d.getHours()).toBe(0)
    expect(d.getMinutes()).toBe(0)
    expect(d.getSeconds()).toBe(0)
    expect(formatDateKey(d)).toBe('2026-12-12')
  })

  it('正确处理闰年与跨年边界日期', () => {
    expect(formatDateKey(parseDateKeyLocal('2024-02-29'))).toBe('2024-02-29')
    expect(formatDateKey(parseDateKeyLocal('2026-01-01'))).toBe('2026-01-01')
    expect(formatDateKey(parseDateKeyLocal('2026-12-31'))).toBe('2026-12-31')
  })

  it('首尾带空白的 YYYY-MM-DD 也能正确解析', () => {
    expect(formatDateKey(parseDateKeyLocal(' 2026-03-05 '))).toBe('2026-03-05')
  })
})

describe('escapeSqlLiteral', () => {
  it('将单引号转义为双单引号以防 SQL 注入与语法错误', () => {
    expect(escapeSqlLiteral("doc'123")).toBe("doc''123")
    expect(escapeSqlLiteral("a'b'c")).toBe("a''b''c")
    expect(escapeSqlLiteral('normal-id')).toBe('normal-id')
  })
})
