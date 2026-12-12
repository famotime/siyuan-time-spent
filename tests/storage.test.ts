import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StorageManager } from '../src/utils/storage'
import * as api from '../src/api'
import type { TimeLog } from '../src/models/TimeLog'

vi.mock('../src/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api')>()
  return {
    ...actual,
    readDir: vi.fn(),
  }
})

function makeLog(id: string, startTime: number, duration = 60): TimeLog {
  return {
    id,
    docId: `doc-${id}`,
    startTime,
    endTime: startTime + duration * 1000,
    duration,
    idleTime: 0,
    type: 'passive',
  }
}

describe('StorageManager range loading & deletion', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('按本地日期生成完整闭区间 dayMap 并跳过目录中不存在的日期', async () => {
    vi.mocked(api.readDir).mockResolvedValue([
      { name: '2026-12-01.json', isDir: false, isSymlink: false, updated: 0 },
      { name: '2026-12-03_mobile.json', isDir: false, isSymlink: false, updated: 0 },
    ] as any)

    const log1 = makeLog('a', new Date(2026, 11, 1, 9, 0).getTime())
    const log3 = makeLog('b', new Date(2026, 11, 3, 10, 0).getTime())

    const loadData = vi.fn().mockImplementation(async (file: string) => {
      if (file === '2026-12-01.json') return [log1]
      if (file === '2026-12-03_mobile.json') return [log3]
      return []
    })

    const storage = new StorageManager({ name: 'siyuan-time-spent', loadData } as any)
    const { allLogs, dayMap } = await storage.loadLogsForDateRange('2026-12-01', '2026-12-03')

    expect(Object.keys(dayMap).sort()).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
    expect(dayMap['2026-12-01']).toEqual([log1])
    expect(dayMap['2026-12-02']).toEqual([])
    expect(dayMap['2026-12-03']).toEqual([log3])
    expect(allLogs.map((l) => l.id)).toEqual(['a', 'b'])
    // 2026-12-02 不在目录中，不应触发 loadData 请求
    expect(loadData).not.toHaveBeenCalledWith('2026-12-02.json')
  })

  it('第二次查询同一范围时直接命中内存缓存', async () => {
    vi.mocked(api.readDir).mockResolvedValue([
      { name: '2026-12-05.json', isDir: false, isSymlink: false, updated: 0 },
    ] as any)
    const loadData = vi.fn().mockResolvedValue([makeLog('c', new Date(2026, 11, 5, 8, 0).getTime())])
    const storage = new StorageManager({ name: 'siyuan-time-spent', loadData } as any)

    await storage.loadLogsForDateRange('2026-12-05', '2026-12-05')
    const callsAfterFirst = loadData.mock.calls.length
    await storage.loadLogsForDateRange('2026-12-05', '2026-12-05')
    expect(loadData.mock.calls.length).toBe(callsAfterFirst)
  })

  it('deleteLog 同时刷新缓存并只写回发生变动的分片文件', async () => {
    const l1 = makeLog('keep', 1000)
    const l2 = makeLog('drop', 2000)
    const saveData = vi.fn().mockResolvedValue(undefined)
    const storage = new StorageManager({
      loadData: vi.fn().mockImplementation(async (file: string) => {
        if (file === '2026-12-06.json') return [l1, l2]
        return []
      }),
      saveData,
    } as any)

    const ok = await storage.deleteLog('2026-12-06', 'drop')
    expect(ok).toBe(true)
    expect(saveData).toHaveBeenCalledTimes(1)
    expect(saveData).toHaveBeenCalledWith('2026-12-06.json', [l1])
    expect(storage.getAllCachedLogs().map((l) => l.id)).toEqual(['keep'])

    const notFound = await storage.deleteLog('2026-12-06', 'non-existent')
    expect(notFound).toBe(false)
  })

  it('loadWeekLogs 复用目录过滤并发加载最近 7 天日志', async () => {
    vi.mocked(api.readDir).mockResolvedValue([])
    const loadData = vi.fn().mockResolvedValue([])
    const storage = new StorageManager({ name: 'siyuan-time-spent', loadData } as any)

    const logs = await storage.loadWeekLogs()
    expect(logs).toEqual([])
    expect(api.readDir).toHaveBeenCalledTimes(1)
    expect(loadData).not.toHaveBeenCalled()
  })

  it('loadAllLogs 扫描存储目录并仅加载有日志文件的全部历史日期', async () => {
    vi.mocked(api.readDir).mockResolvedValue([
      { name: '2026-01-10.json', isDir: false, isSymlink: false, updated: 0 },
      { name: '2026-12-01_mobile.json', isDir: false, isSymlink: false, updated: 0 },
    ] as any)
    const loadData = vi.fn(async (filename: string) => {
      if (filename === '2026-01-10.json') return [makeLog('jan', 1000)]
      if (filename === '2026-12-01_mobile.json') return [makeLog('dec', 2000)]
      return []
    })
    const storage = new StorageManager({ name: 'siyuan-time-spent', loadData } as any)

    const allLogs = await storage.loadAllLogs()
    expect(allLogs.map((l) => l.id)).toEqual(['jan', 'dec'])
    expect(api.readDir).toHaveBeenCalledTimes(1)
    expect(loadData).toHaveBeenCalledWith('2026-01-10.json')
    expect(loadData).toHaveBeenCalledWith('2026-12-01_mobile.json')
  })
})
