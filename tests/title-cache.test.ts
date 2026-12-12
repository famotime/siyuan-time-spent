import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as siyuan from 'siyuan'
import * as api from '../src/api'
import {
  docMetas,
  docTitles,
  fetchDocTitle,
  fetchDocTitles,
  getDocMeta,
  parseTags,
  resetTitleCache,
} from '../src/utils/title-cache'

vi.mock('../src/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api')>()
  return {
    ...actual,
    getBlockByID: vi.fn(),
  }
})

describe('title-cache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetTitleCache()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('parseTags 清洗空白、逗号与前后井号', () => {
    expect(parseTags('')).toEqual([])
    expect(parseTags('#科研#, #学习/Vue#   ##笔记##')).toEqual(['科研', '学习/Vue', '笔记'])
  })

  it('fetchDocTitles 批量查询笔记本与 SQL 并将未命中项单条降级到 getBlockByID', async () => {
    const fetchSpy = vi.spyOn(siyuan, 'fetchSyncPost').mockImplementation(async (url: string, data: any) => {
      if (url === '/api/notebook/lsNotebooks') {
        return { code: 0, data: { notebooks: [{ id: 'nb1', name: '工作笔记' }] } } as any
      }
      if (url === '/api/query/sql') {
        expect(data.stmt).toContain("''") // 单引号应被转义为 ''
        return {
          code: 0,
          data: [
            { id: 'doc-1', content: '架构设计', box: 'nb1', hpath: '/架构设计', tag: '#arch#' },
          ],
        } as any
      }
      return { code: 0, data: [] } as any
    })

    vi.mocked(api.getBlockByID).mockImplementation(async (id: string) => {
      if (id === "doc'2") {
        return { id, content: '回退文档', box: 'nb1', hpath: '/回退文档', tag: 'fallback' } as any
      }
      throw new Error('not found')
    })

    await fetchDocTitles(['doc-1', "doc'2", 'doc-missing'])

    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(docTitles.value['doc-1']).toBe('架构设计')
    expect(getDocMeta('doc-1')).toMatchObject({
      notebookName: '工作笔记',
      hpath: '/架构设计',
      tags: ['arch'],
    })

    expect(docTitles.value["doc'2"]).toBe('回退文档')
    expect(docTitles.value['doc-missing']).toBe('doc-missing')
    expect(getDocMeta('doc-missing').notebookName).toBe('未知笔记本')
  })

  it('SQL 异常时整批降级到 getBlockByID', async () => {
    vi.spyOn(siyuan, 'fetchSyncPost').mockImplementation(async (url: string) => {
      if (url === '/api/notebook/lsNotebooks') {
        return { code: 0, data: { notebooks: [{ id: 'nb1', name: '默认' }] } } as any
      }
      throw new Error('sql down')
    })
    vi.mocked(api.getBlockByID).mockResolvedValue({
      id: 'd1',
      content: '单条恢复标题',
      box: 'nb1',
      hpath: '/单条恢复标题',
    } as any)

    await fetchDocTitles(['d1'])
    expect(docTitles.value.d1).toBe('单条恢复标题')
    expect(docMetas.value.d1.notebookName).toBe('默认')
  })

  it('fetchDocTitle 在 10ms 防抖窗口内合并去重为单次 SQL 请求', async () => {
    vi.useFakeTimers()
    const fetchSpy = vi.spyOn(siyuan, 'fetchSyncPost').mockImplementation(async (url: string) => {
      if (url === '/api/notebook/lsNotebooks') {
        return { code: 0, data: { notebooks: [] } } as any
      }
      return {
        code: 0,
        data: [
          { id: 'a', content: 'Doc A', box: '', hpath: '/A', tag: '' },
          { id: 'b', content: 'Doc B', box: '', hpath: '/B', tag: '' },
        ],
      } as any
    })

    void fetchDocTitle('a')
    void fetchDocTitle('b')
    void fetchDocTitle('a')

    await vi.advanceTimersByTimeAsync(15)
    expect(fetchSpy).toHaveBeenCalledTimes(2) // 1 lsNotebooks + 1 sql
    expect(docTitles.value.a).toBe('Doc A')
    expect(docTitles.value.b).toBe('Doc B')
  })

  it('resetTitleCache 递增 epoch 后丢弃在途旧请求的回写并去重并发 loadNotebooks', async () => {
    let resolveSql!: (v: any) => void
    let notebooksCalls = 0
    vi.spyOn(siyuan, 'fetchSyncPost').mockImplementation(async (url: string) => {
      if (url === '/api/notebook/lsNotebooks') {
        notebooksCalls++
        return { code: 0, data: { notebooks: [{ id: 'nb1', name: 'NB1' }] } } as any
      }
      return await new Promise((r) => {
        resolveSql = r
      }) as any
    })

    const p1 = fetchDocTitles(['stale-doc'])
    await vi.waitFor(() => expect(resolveSql).toBeTypeOf('function'))
    // 在途 SQL 查询未完成时触发 resetTitleCache
    resetTitleCache()

    resolveSql({
      code: 0,
      data: [{ id: 'stale-doc', content: '过期标题', box: 'nb1', hpath: '/过期', tag: '' }],
    })
    await p1

    expect(notebooksCalls).toBe(1)
    expect(docTitles.value['stale-doc']).toBeUndefined()
  })
})
