import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import {
  mergeLiveSession,
  useScopeData,
} from '../../src/composables/useScopeData'
import type { TimeLog } from '../../src/models/TimeLog'

const baseLog = (id: string, startTime: number, duration = 600): TimeLog => ({
  id,
  docId: 'doc-1',
  startTime,
  endTime: startTime + duration * 1000,
  duration,
  idleTime: 0,
  type: 'passive',
})

function deferred<T>() {
  let resolve!: (v: T) => void
  return { promise: new Promise<T>((r) => (resolve = r)), resolve }
}

function makePlugin(storage: Record<string, any>, timeTracker?: any) {
  return {
    storageManager: storage,
    timeTracker,
  } as any
}

describe('mergeLiveSession', () => {
  const todayStr = '2026-06-15'
  const liveLog = baseLog('live', 100, 300)

  it('范围覆盖今日时合并实时会话并按开始时间排序', () => {
    const result = mergeLiveSession(
      [baseLog('a', 200), baseLog('b', 50)],
      { [todayStr]: [baseLog('b', 50)] },
      liveLog,
      todayStr,
    )
    expect(result.logs.map((l) => l.id)).toEqual(['b', 'live', 'a'])
    expect(result.dayMap[todayStr].map((l) => l.id)).toEqual(['b', 'live'])
  })

  it('范围不含今日时不合并', () => {
    const logs = [baseLog('a', 200)]
    const dayMap = { '2026-06-14': logs }
    const result = mergeLiveSession(logs, dayMap, liveLog, todayStr)
    expect(result.logs).toBe(logs)
    expect(result.dayMap).toBe(dayMap)
  })

  it('无实时会话时原样返回', () => {
    const logs = [baseLog('a', 200)]
    const dayMap = { [todayStr]: logs }
    expect(mergeLiveSession(logs, dayMap, null, todayStr)).toEqual({ logs, dayMap })
  })
})

describe('useScopeData', () => {
  it('日模式加载当日日志', async () => {
    const dateLogs = [baseLog('a', 1000)]
    const plugin = makePlugin({
      getTodayString: () => '2026-06-15',
      loadLogsForDate: vi.fn(async () => dateLogs),
    })
    const binding = useScopeData({
      plugin,
      currentDate: ref(new Date(2026, 5, 15)),
      calendarMode: ref('day'),
    })
    await binding.loadDataForCurrentScope()
    expect(binding.activeLogs.value).toEqual(dateLogs)
    expect(binding.scopeDayMap.value['2026-06-15']).toEqual(dateLogs)
    expect(binding.isScopeLoading.value).toBe(false)
  })

  it('周/月/年模式透传 dayMap 并以周一为起点请求', async () => {
    const plugin = makePlugin({
      getTodayString: () => '2026-06-15',
      loadLogsForWeek: vi.fn(async () => ({
        allLogs: [baseLog('w', 1)],
        dayMap: { '2026-06-15': [baseLog('w', 1)] },
      })),
      loadLogsForMonth: vi.fn(async () => ({ allLogs: [], dayMap: {} })),
      loadLogsForYear: vi.fn(async () => ({ allLogs: [], dayMap: {} })),
    })
    // 2026-06-17 是周三，所在周的周一是 2026-06-15
    const binding = useScopeData({
      plugin,
      currentDate: ref(new Date(2026, 5, 17)),
      calendarMode: ref('week'),
    })
    await binding.loadDataForCurrentScope()
    expect(plugin.storageManager.loadLogsForWeek).toHaveBeenCalledTimes(1)
    const monday = plugin.storageManager.loadLogsForWeek.mock.calls[0][0] as Date
    expect(monday.getFullYear()).toBe(2026)
    expect(monday.getMonth()).toBe(5)
    expect(monday.getDate()).toBe(15)

    binding.loadDataForCurrentScope()
    expect(plugin.storageManager.loadLogsForMonth).not.toHaveBeenCalled()
  })

  it('竞态守卫：慢响应被丢弃，最终状态来自最后一次请求', async () => {
    const first = deferred<TimeLog[]>()
    const second = deferred<TimeLog[]>()
    const loadLogsForDate = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const plugin = makePlugin({
      getTodayString: () => '2026-06-15',
      loadLogsForDate,
    })
    const currentDate = ref(new Date(2026, 5, 15))
    const binding = useScopeData({ plugin, currentDate, calendarMode: ref('day') })

    const p1 = binding.loadDataForCurrentScope()
    const logsA = [baseLog('slow', 1)]
    const logsB = [baseLog('fast', 2)]
    // 第一笔请求未返回前又发起第二笔（模拟翻页）
    currentDate.value = new Date(2026, 5, 16)
    await nextTick()
    const p2 = binding.loadDataForCurrentScope()

    first.resolve(logsA)
    await p1
    second.resolve(logsB)
    await p2

    expect(binding.activeLogs.value.map((l) => l.id)).toEqual(['fast'])
    expect(binding.isScopeLoading.value).toBe(false)
  })

  it('合并实时会话：今日在范围内时计入未落盘会话', async () => {
    const stored = [baseLog('stored', 500)]
    const live = baseLog('live', 100, 300)
    const plugin = makePlugin(
      {
        getTodayString: () => '2026-06-15',
        loadLogsForDate: vi.fn(async () => stored),
      },
      { getCurrentSessionLog: () => live },
    )
    const binding = useScopeData({
      plugin,
      currentDate: ref(new Date(2026, 5, 15)),
      calendarMode: ref('day'),
    })
    await binding.loadDataForCurrentScope()
    expect(binding.activeLogs.value.map((l) => l.id)).toEqual(['live', 'stored'])
  })

  it('加载失败时提示且复位加载态', async () => {
    const plugin = makePlugin({
      getTodayString: () => '2026-06-15',
      loadLogsForDate: vi.fn(async () => {
        throw new Error('boom')
      }),
    })
    const binding = useScopeData({
      plugin,
      currentDate: ref(new Date(2026, 5, 15)),
      calendarMode: ref('day'),
    })
    await binding.loadDataForCurrentScope()
    expect(binding.isScopeLoading.value).toBe(false)
    expect(binding.activeLogs.value).toEqual([])
  })
})
