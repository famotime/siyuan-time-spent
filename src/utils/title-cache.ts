import { ref } from 'vue';
import { fetchSyncPost } from 'siyuan';
import { getBlockByID } from '../api';
import { t } from '../i18n';
import { escapeSqlLiteral } from './format';
import Logger from './logger';

export interface DocMetaInfo {
  id: string;
  title: string;
  box: string;
  notebookName: string;
  hpath: string;
  tags: string[];
}

export const docTitles = ref<Record<string, string>>({});
export const docMetas = ref<Record<string, DocMetaInfo>>({});
export const notebookNames = ref<Record<string, string>>({});

let hasLoadedNotebooks = false;
let loadNotebooksPromise: Promise<void> | null = null;
let cacheEpoch = 0;

/**
 * 缓存所有笔记本的 ID 与名称映射（并发去重，带 epoch 隔离）
 */
export async function loadNotebooks(): Promise<void> {
  if (hasLoadedNotebooks) return;
  if (loadNotebooksPromise) return loadNotebooksPromise;
  const epoch = cacheEpoch;
  loadNotebooksPromise = (async () => {
    try {
      const res: any = await fetchSyncPost('/api/notebook/lsNotebooks', {});
      if (epoch !== cacheEpoch) return;
      if (res && res.code === 0 && res.data && Array.isArray(res.data.notebooks)) {
        for (const nb of res.data.notebooks) {
          if (nb && nb.id) {
            notebookNames.value[nb.id] = nb.name || nb.id;
          }
        }
        hasLoadedNotebooks = true;
      }
    } catch (err) {
      Logger.error('Failed to load notebooks:', err);
    } finally {
      loadNotebooksPromise = null;
    }
  })();
  return loadNotebooksPromise;
}

/**
 * 解析思源笔记中存储的 tag 字符串为干净的标签数组
 */
export function parseTags(tagStr?: string): string[] {
  if (!tagStr) return [];
  return tagStr
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+|#+$/g, '').trim())
    .filter(Boolean);
}

// 记录正在排队或请求中的 docId，防止并发重复请求
const pendingDocIds = new Set<string>();
let batchQueue: string[] = [];
let batchTimer: any = null;

function applyDocMeta(
  id: string,
  title: string,
  boxId: string,
  hpath: string,
  tags: string[],
  fallbackNotebook: string = t('defaultNotebook'),
): void {
  const nbName = notebookNames.value[boxId] || boxId || fallbackNotebook;
  docTitles.value[id] = title;
  docMetas.value[id] = {
    id,
    title,
    box: boxId,
    notebookName: nbName,
    hpath,
    tags,
  };
}

async function fetchSingleDocMetaFallback(id: string, epoch: number): Promise<void> {
  try {
    const block = await getBlockByID(id);
    if (epoch !== cacheEpoch) return;
    applyDocMeta(
      id,
      block?.content || id,
      block?.box || '',
      block?.hpath || '',
      parseTags((block as any)?.tag),
    );
  } catch {
    if (epoch !== cacheEpoch) return;
    docTitles.value[id] = id;
    docMetas.value[id] = {
      id,
      title: id,
      box: '',
      notebookName: t('unknownNotebook'),
      hpath: '',
      tags: [],
    };
  }
}

async function flushBatch() {
  if (batchQueue.length === 0) return;
  const currentBatch = [...new Set(batchQueue)];
  batchQueue = [];
  const epoch = cacheEpoch;

  try {
    await loadNotebooks();
    if (epoch !== cacheEpoch) return;

    // 构建 SQL 批量查询，包含 box (笔记本)、hpath (层级路径) 和 tag (标签)
    const CHUNK_SIZE = 100;
    for (let i = 0; i < currentBatch.length; i += CHUNK_SIZE) {
      const chunk = currentBatch.slice(i, i + CHUNK_SIZE);
      const idList = chunk.map((id) => `'${escapeSqlLiteral(id)}'`).join(', ');
      const stmt = `SELECT id, content, box, hpath, tag FROM blocks WHERE id IN (${idList})`;

      const res: any = await fetchSyncPost('/api/query/sql', { stmt });
      if (epoch !== cacheEpoch) return;
      const foundIds = new Set<string>();
      if (res && res.code === 0 && Array.isArray(res.data)) {
        for (const row of res.data) {
          if (row && row.id) {
            applyDocMeta(
              row.id,
              row.content || row.id,
              row.box || '',
              row.hpath || '',
              parseTags(row.tag),
            );
            foundIds.add(row.id);
          }
        }
      }

      // 未匹配到的文档块回退或降级
      for (const id of chunk) {
        if (!foundIds.has(id)) {
          await fetchSingleDocMetaFallback(id, epoch);
        }
        if (epoch === cacheEpoch) {
          pendingDocIds.delete(id);
        }
      }
    }
  } catch (err) {
    Logger.error('Failed to batch fetch titles via SQL:', err);
    // 发生异常时单条降级兜底
    for (const id of currentBatch) {
      if (epoch !== cacheEpoch) return;
      await fetchSingleDocMetaFallback(id, epoch);
      if (epoch === cacheEpoch) {
        pendingDocIds.delete(id);
      }
    }
  }
}

/**
 * 清空标题与元数据缓存（供测试或工作区重置使用）
 */
export function resetTitleCache(): void {
  cacheEpoch += 1;
  docTitles.value = {};
  docMetas.value = {};
  notebookNames.value = {};
  hasLoadedNotebooks = false;
  loadNotebooksPromise = null;
  pendingDocIds.clear();
  batchQueue = [];
  if (batchTimer) {
    clearTimeout(batchTimer);
    batchTimer = null;
  }
}

/**
 * 异步批量请求一组文档标题与元数据（高频循环外优先使用）
 */
export async function fetchDocTitles(docIds: string[]): Promise<void> {
  const neededIds = docIds.filter((id) => id && !docTitles.value[id] && !pendingDocIds.has(id));
  if (neededIds.length === 0) return;

  neededIds.forEach((id) => {
    pendingDocIds.add(id);
    batchQueue.push(id);
  });

  if (batchTimer) clearTimeout(batchTimer);
  await flushBatch();
}

/**
 * 请求单个文档标题与元数据（自动在 10ms 窗口内合并防抖为单次批量 SQL 查询）
 */
export async function fetchDocTitle(docId: string): Promise<void> {
  if (!docId || docTitles.value[docId] || pendingDocIds.has(docId)) return;

  pendingDocIds.add(docId);
  batchQueue.push(docId);

  if (batchTimer) clearTimeout(batchTimer);
  batchTimer = setTimeout(() => {
    flushBatch();
  }, 10);
}

/**
 * 获取文档元数据
 */
export function getDocMeta(docId: string): DocMetaInfo {
  return (
    docMetas.value[docId] || {
      id: docId,
      title: docTitles.value[docId] || docId,
      box: '',
      notebookName: t('otherUnknownNotebook'),
      hpath: '',
      tags: [],
    }
  );
}
