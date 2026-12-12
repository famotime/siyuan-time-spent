import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DailyNoteArchiver } from '../src/utils/daily-note'
import * as api from '../src/api'
import type { TimeLog } from '../src/models/TimeLog'

vi.mock('../src/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api')>()
  return {
    ...actual,
    sql: vi.fn(),
    appendBlock: vi.fn(),
    updateBlock: vi.fn(),
    lsNotebooks: vi.fn(),
    createDocWithMd: vi.fn(),
  }
})

describe('DailyNoteArchiver', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('查询与更新日记摘要时对 SQL 字符串中的单引号进行转义', async () => {
    vi.mocked(api.sql)
      .mockResolvedValueOnce([{ id: "doc'id-1", box: 'nb1' }] as any)
      .mockResolvedValueOnce([{ id: 'block-1' }] as any)
    vi.mocked(api.updateBlock).mockResolvedValue(undefined as any)

    const logs: TimeLog[] = [
      { id: '1', docId: 'd1', startTime: 1000, endTime: 2000, duration: 120, idleTime: 10, type: 'passive' },
    ]
    const ok = await DailyNoteArchiver.archiveToDailyNote(logs, "2026-12-12' OR '1'='1")

    expect(ok).toBe(true)
    const firstSql = vi.mocked(api.sql).mock.calls[0][0]
    const secondSql = vi.mocked(api.sql).mock.calls[1][0]
    expect(firstSql).toContain("2026-12-12'' OR ''1''=''1")
    expect(secondSql).toContain("root_id='doc''id-1'")
    expect(api.updateBlock).toHaveBeenCalledWith(
      'markdown',
      expect.stringContaining('custom-time-spent-summary="true"'),
      'block-1',
    )
  })

  it('未找到现有日记时自动在首个未关闭笔记本下创建并追加摘要', async () => {
    vi.mocked(api.sql)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
    vi.mocked(api.lsNotebooks).mockResolvedValue({
      notebooks: [
        { id: 'closed-nb', name: 'Closed', closed: true },
        { id: 'open-nb', name: 'Main', closed: false },
      ],
    } as any)
    vi.mocked(api.createDocWithMd).mockResolvedValue('new-daily-id' as any)
    vi.mocked(api.appendBlock).mockResolvedValue(undefined as any)

    const ok = await DailyNoteArchiver.archiveToDailyNote([], '2026-12-12')
    expect(ok).toBe(true)
    expect(api.createDocWithMd).toHaveBeenCalledWith('open-nb', '/Daily Notes/2026-12-12', '# 2026-12-12\n\n')
    expect(api.appendBlock).toHaveBeenCalledWith(
      'markdown',
      expect.stringContaining('2026-12-12'),
      'new-daily-id',
    )
  })
})
