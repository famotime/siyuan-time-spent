import { createDocWithMd, lsNotebooks } from '../api';

export function openSiYuanDoc(docId: string): void {
  if (!docId) return;
  const url = `siyuan://blocks/${docId}`;
  if (typeof (window as any).openFileByURL === 'function') {
    (window as any).openFileByURL(url);
  } else {
    window.open(url);
  }
}

/**
 * 在首个未关闭（或兜底第一个）笔记本中创建文档
 */
export async function createDocInOpenNotebook(
  docPath: string,
  markdown: string,
): Promise<{ docId: string; notebookId: string } | null> {
  const notebooksRes = await lsNotebooks();
  const notebooks = notebooksRes?.notebooks || [];
  const openNotebook = notebooks.find((nb) => !nb.closed) || notebooks[0];
  if (!openNotebook) return null;

  const docId = await createDocWithMd(openNotebook.id, docPath, markdown);
  if (!docId) return null;
  return { docId, notebookId: openNotebook.id };
}
