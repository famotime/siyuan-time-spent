import type { TimeLog } from '../../src/models/TimeLog'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { TimeTracker } from '../../src/utils/tracker'

function createPluginMock() {
  const handlers = new Map<string, Set<(event: any) => void>>()
  return {
    isMobile: false,
    eventBus: {
      on: vi.fn((name: string, handler: (event: any) => void) => {
        if (!handlers.has(name)) {
          handlers.set(name, new Set())
        }
        handlers.get(name)!.add(handler)
      }),
      off: vi.fn((name: string, handler: (event: any) => void) => {
        handlers.get(name)?.delete(handler)
      }),
      emit: (name: string, event: any) => {
        handlers.get(name)?.forEach((handler) => handler(event))
      },
    },
  }
}

function createStorageMock() {
  return {
    appendLog: vi.fn(async (_log: TimeLog) => undefined),
    deleteLog: vi.fn(async () => true),
  }
}

function emitSwitch(plugin: ReturnType<typeof createPluginMock>, docId: string) {
  plugin.eventBus.emit('switch-protyle', {
    detail: { protyle: { block: { rootID: docId } } },
  })
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('TimeTracker listener lifecycle', () => {
  it('响应 switch-protyle 事件并切换追踪会话', () => {
    const plugin = createPluginMock()
    const storage = createStorageMock()
    const tracker = new TimeTracker(plugin as any, storage as any)

    tracker.start()
    vi.advanceTimersByTime(600)

    emitSwitch(plugin, 'doc-a')
    expect(tracker.getCurrentDocId()).toBe('doc-a')

    emitSwitch(plugin, 'doc-b')
    expect(tracker.getCurrentDocId()).toBe('doc-b')
  })

  it('stop 时注销与注册时相同的 switch-protyle 处理器引用', () => {
    const plugin = createPluginMock()
    const storage = createStorageMock()
    const tracker = new TimeTracker(plugin as any, storage as any)

    tracker.start()
    tracker.stop()

    const onCall = plugin.eventBus.on.mock.calls.find(
      (call: any[]) => call[0] === 'switch-protyle',
    )
    const offCall = plugin.eventBus.off.mock.calls.find(
      (call: any[]) => call[0] === 'switch-protyle',
    )
    expect(onCall).toBeDefined()
    expect(offCall).toBeDefined()
    expect(offCall![1]).toBe(onCall![1])
  })

  it('stop 时移除与注册时相同的 window/document 监听引用', () => {
    const addWindow = vi.spyOn(window, 'addEventListener')
    const removeWindow = vi.spyOn(window, 'removeEventListener')
    const addDocument = vi.spyOn(document, 'addEventListener')
    const removeDocument = vi.spyOn(document, 'removeEventListener')

    const plugin = createPluginMock()
    const storage = createStorageMock()
    const tracker = new TimeTracker(plugin as any, storage as any)

    tracker.start()
    tracker.stop()

    for (const type of ['focus', 'blur', 'pagehide']) {
      const added = addWindow.mock.calls.filter((call: any[]) => call[0] === type)
      const removed = removeWindow.mock.calls.filter((call: any[]) => call[0] === type)
      expect(added.length, `window:${type} 应至少注册一次`).toBeGreaterThan(0)
      expect(removed.length, `window:${type} 应在 stop 时移除`).toBeGreaterThan(0)
      for (const [, listener] of removed) {
        expect(
          added.some(([, addedListener]) => addedListener === listener),
          `window:${type} 移除的必须是注册时的同一引用`,
        ).toBe(true)
      }
    }

    const addedVisibility = addDocument.mock.calls.filter(
      (call: any[]) => call[0] === 'visibilitychange',
    )
    const removedVisibility = removeDocument.mock.calls.filter(
      (call: any[]) => call[0] === 'visibilitychange',
    )
    expect(addedVisibility.length).toBeGreaterThan(0)
    expect(removedVisibility.length).toBeGreaterThan(0)
    for (const [, listener] of removedVisibility) {
      expect(
        addedVisibility.some(([, addedListener]) => addedListener === listener),
        'document:visibilitychange 移除的必须是注册时的同一引用',
      ).toBe(true)
    }
  })

  it('stop 后不再响应文档切换且严格模式下失焦不再结清新会话', () => {
    const plugin = createPluginMock()
    const storage = createStorageMock()
    const tracker = new TimeTracker(plugin as any, storage as any, 300, 5, true)

    tracker.start()
    vi.advanceTimersByTime(600)
    emitSwitch(plugin, 'doc-a')
    vi.advanceTimersByTime(60_000)

    tracker.stop()
    expect(tracker.getCurrentDocId()).toBeNull()
    const callsAfterStop = storage.appendLog.mock.calls.length
    expect(callsAfterStop).toBeGreaterThan(0)

    emitSwitch(plugin, 'doc-b')
    expect(tracker.getCurrentDocId()).toBeNull()

    vi.advanceTimersByTime(60_000)
    window.dispatchEvent(new Event('blur'))
    expect(storage.appendLog.mock.calls.length).toBe(callsAfterStop)
  })
})

describe('TimeTracker session settlement (regression guard)', () => {
  it('达到最小浏览阈值的会话在 stop 时结清落盘', () => {
    const plugin = createPluginMock()
    const storage = createStorageMock()
    const tracker = new TimeTracker(plugin as any, storage as any)

    tracker.start()
    vi.advanceTimersByTime(600)
    emitSwitch(plugin, 'doc-a')
    vi.advanceTimersByTime(60_000)
    tracker.stop()

    expect(storage.appendLog).toHaveBeenCalledTimes(1)
    const saved = storage.appendLog.mock.calls[0][0] as TimeLog
    expect(saved.docId).toBe('doc-a')
    expect(saved.duration).toBe(60)
    expect(saved.idleTime).toBe(0)
    expect(saved.type).toBe('passive')
    expect(saved.device).toBe('desktop')
  })

  it('低于最小浏览阈值的会话不落盘', () => {
    const plugin = createPluginMock()
    const storage = createStorageMock()
    const tracker = new TimeTracker(plugin as any, storage as any, 300, 5)

    tracker.start()
    vi.advanceTimersByTime(600)
    emitSwitch(plugin, 'doc-a')
    vi.advanceTimersByTime(2_000)
    tracker.stop()

    expect(storage.appendLog).not.toHaveBeenCalled()
  })

  it('stop 在初始探测定时器触发前调用时不会复活幽灵会话', () => {
    const host = document.createElement('div')
    host.className = 'layout__wnd--active'
    const protyle = document.createElement('div')
    protyle.className = 'protyle'
    const wysiwyg = document.createElement('div')
    wysiwyg.className = 'protyle-wysiwyg'
    wysiwyg.setAttribute('data-doc-type', 'NodeDocument')
    wysiwyg.setAttribute('data-node-id', 'doc-ghost')
    protyle.appendChild(wysiwyg)
    host.appendChild(protyle)
    document.body.appendChild(host)

    try {
      const plugin = createPluginMock()
      const storage = createStorageMock()
      const tracker = new TimeTracker(plugin as any, storage as any)

      tracker.start()
      vi.advanceTimersByTime(100)
      tracker.stop()
      vi.advanceTimersByTime(1000)

      expect(tracker.getCurrentDocId()).toBeNull()
    } finally {
      host.remove()
    }
  })

  it('切后台再唤醒后不会把休眠期间的旧闲置时间倒灌到新会话', () => {
    const plugin = createPluginMock()
    const storage = createStorageMock()
    const tracker = new TimeTracker(plugin as any, storage as any, 300, 5)

    tracker.start()
    vi.advanceTimersByTime(600)
    emitSwitch(plugin, 'doc-before-sleep')
    // 睡前 4 分钟无操作（尚未达到 5 分钟闲置阈值）
    vi.advanceTimersByTime(240_000)

    // 切后台 / 休眠 20 分钟
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(20 * 60_000)

    // 唤醒并开启新文档会话
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(500)
    emitSwitch(plugin, 'doc-after-wake')

    // 唤醒后推进 10 秒并产生一次交互，新会话不应被扣掉睡前/休眠期间的 24 分钟
    vi.advanceTimersByTime(10_000)
    document.dispatchEvent(new Event('mousemove'))
    vi.advanceTimersByTime(20_000)
    tracker.stop()

    expect(storage.appendLog).toHaveBeenCalledTimes(2)
    const afterWake = storage.appendLog.mock.calls[1][0] as TimeLog
    expect(afterWake.docId).toBe('doc-after-wake')
    expect(afterWake.idleTime).toBe(0)
    expect(afterWake.duration).toBe(30)
  })
})
