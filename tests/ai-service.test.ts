import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AIService } from '../src/utils/ai-service'
import { currentLang } from '../src/i18n'
import { docTitles } from '../src/utils/title-cache'
import type { TimeLog } from '../src/models/TimeLog'

function makeLog(docId: string, duration: number, idleTime = 0): TimeLog {
  return {
    id: `id-${docId}-${duration}`,
    docId,
    startTime: 1000,
    endTime: 1000 + duration * 1000,
    duration,
    idleTime,
    type: 'passive',
  }
}

describe('AIService.normalizeEndpoint', () => {
  it('规范化各类 OpenAI 兼容 URL', () => {
    expect(AIService.normalizeEndpoint('')).toBe('https://api.openai.com/v1/chat/completions')
    expect(AIService.normalizeEndpoint('https://api.example.com/')).toBe('https://api.example.com/v1/chat/completions')
    expect(AIService.normalizeEndpoint('https://api.example.com/v1')).toBe('https://api.example.com/v1/chat/completions')
    expect(AIService.normalizeEndpoint('https://api.example.com/v1/')).toBe('https://api.example.com/v1/chat/completions')
    expect(AIService.normalizeEndpoint('https://api.example.com/v1/chat/completions')).toBe('https://api.example.com/v1/chat/completions')
  })
})

describe('AIService.buildPrompt', () => {
  beforeEach(() => {
    docTitles.value = { d1: '深度学习笔记', d2: '文献综述' }
    currentLang.value = 'zh_CN'
  })

  it('中文模式下正确生成含目标与无目标 Prompt', () => {
    const logs = [makeLog('d1', 3600, 120), makeLog('d2', 1800, 0)]
    const withGoal = AIService.buildPrompt(logs, '2026-12-12', 'day', '完成第三章')
    expect(withGoal.systemPrompt).toContain('深度工作复盘教练')
    expect(withGoal.userPrompt).toContain('【统计周期】: 2026-12-12 (今日)')
    expect(withGoal.userPrompt).toContain('【用户设定的专注目标】: 完成第三章')
    expect(withGoal.userPrompt).toContain('### 目标达成度评估')
    expect(withGoal.userPrompt).toContain('深度学习笔记')

    const withoutGoal = AIService.buildPrompt(logs, '本周', 'week')
    expect(withoutGoal.userPrompt).toContain('(本周)')
    expect(withoutGoal.userPrompt).toContain('### 效率概览')
    expect(withoutGoal.userPrompt).not.toContain('【用户设定的专注目标】')
  })

  it('英文模式下正确生成含目标与无目标 Prompt', () => {
    currentLang.value = 'en_US'
    const logs = [makeLog('d1', 1800, 60)]
    const withGoal = AIService.buildPrompt(logs, 'Dec 2026', 'month', 'Ship v1.0')
    expect(withGoal.systemPrompt).toContain('deep work performance coach')
    expect(withGoal.userPrompt).toContain('[Review Period]: Dec 2026 (This Month)')
    expect(withGoal.userPrompt).toContain('[User Focus Goal]: Ship v1.0')
    expect(withGoal.userPrompt).toContain('### Goal Assessment')

    const withoutGoal = AIService.buildPrompt(logs, 'Today', 'day')
    expect(withoutGoal.userPrompt).toContain('(Today)')
    expect(withoutGoal.userPrompt).toContain('### Efficiency Overview')

    const yearScope = AIService.buildPrompt(logs, '2026', 'year')
    expect(yearScope.userPrompt).toContain('(This Year)')
  })
})

describe('AIService.generateSummary', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    currentLang.value = 'zh_CN'
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('缺少 API Key 或 Base URL 时抛出明确的错误码', async () => {
    const noKeyPlugin = { getActiveAiConfig: () => ({ apiKey: '', baseUrl: 'https://x.test' }) } as any
    await expect(AIService.generateSummary({
      plugin: noKeyPlugin,
      logs: [],
      scopeTitle: 'Today',
      scopeType: 'day',
    })).rejects.toThrow('NO_API_KEY')

    const noUrlPlugin = { getActiveAiConfig: () => ({ apiKey: 'sk-1', baseUrl: '' }) } as any
    await expect(AIService.generateSummary({
      plugin: noUrlPlugin,
      logs: [],
      scopeTitle: 'Today',
      scopeType: 'day',
    })).rejects.toThrow('NO_BASE_URL')
  })

  it('支持 SSE 分块流式累加与 onChunk 回调', async () => {
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"你好"}}]}\n\n'))
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"，世界"}}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(stream, { status: 200 }))

    const chunks: string[] = []
    const plugin = {
      getActiveAiConfig: () => ({
        apiKey: 'sk-test',
        baseUrl: 'https://api.example.com',
        model: 'gpt-4o-mini',
        requestTimeoutSeconds: 10,
      }),
    } as any

    const result = await AIService.generateSummary({
      plugin,
      logs: [makeLog('d1', 600)],
      scopeTitle: 'Today',
      scopeType: 'day',
      onChunk: (delta) => chunks.push(delta),
    })

    expect(result).toBe('你好，世界')
    expect(chunks).toEqual(['你好', '，世界'])
  })

  it('非流式 JSON 响应回退读取并支持外部 AbortSignal 清理监听器', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      body: null,
      json: async () => ({ choices: [{ message: { content: '非流式摘要' } }] }),
    } as any)

    const externalController = new AbortController()
    const removeSpy = vi.spyOn(externalController.signal, 'removeEventListener')
    const plugin = {
      getActiveAiConfig: () => ({ apiKey: 'sk-test', baseUrl: 'https://api.example.com' }),
    } as any

    const result = await AIService.generateSummary({
      plugin,
      logs: [],
      scopeTitle: 'Today',
      scopeType: 'day',
      signal: externalController.signal,
    })

    expect(result).toBe('非流式摘要')
    expect(removeSpy).toHaveBeenCalledTimes(1)
  })

  it('流式响应内容为空时抛出 EMPTY_AI_RESPONSE 而非二次读流崩溃', async () => {
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{}}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(stream, { status: 200 }))

    const plugin = {
      getActiveAiConfig: () => ({ apiKey: 'sk-test', baseUrl: 'https://api.example.com' }),
    } as any

    await expect(AIService.generateSummary({
      plugin,
      logs: [],
      scopeTitle: 'Today',
      scopeType: 'day',
    })).rejects.toThrow('EMPTY_AI_RESPONSE')
  })

  it('区分外部取消与超时 AbortError 提示', async () => {
    const externalController = new AbortController()
    externalController.abort()
    globalThis.fetch = vi.fn().mockImplementation((_url, _init: RequestInit) => {
      return Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
    })

    const plugin = {
      getActiveAiConfig: () => ({ apiKey: 'sk-test', baseUrl: 'https://api.example.com', requestTimeoutSeconds: 15 }),
    } as any

    await expect(AIService.generateSummary({
      plugin,
      logs: [],
      scopeTitle: 'Today',
      scopeType: 'day',
      signal: externalController.signal,
    })).rejects.toThrow('请求已被手动取消')
  })
})
