/**
 * Copyright (c) 2023 frostime. All rights reserved.
 * https://github.com/frostime/sy-plugin-template-vite
 *
 * See API Document in [API.md](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md)
 * API 文档见 [API_zh_CN.md](https://github.com/siyuan-note/siyuan/blob/master/docs/API.zh-CN.md)
 */

import { fetchSyncPost, IWebSocketData } from "siyuan";

async function request(url: string, data: any) {
  const response: IWebSocketData = await fetchSyncPost(url, data);
  return response.code === 0 ? response.data : null;
}

// **************************************** Notebook ****************************************

export async function lsNotebooks(): Promise<IReslsNotebooks> {
  return request("/api/notebook/lsNotebooks", "");
}

// **************************************** File Tree ****************************************

export async function createDocWithMd(
  notebook: NotebookId,
  path: string,
  markdown: string
): Promise<DocumentId> {
  return request("/api/filetree/createDocWithMd", {
    notebook,
    path,
    markdown,
  });
}

// **************************************** Block ****************************************

type DataType = "markdown" | "dom";

export async function appendBlock(
  dataType: DataType,
  data: string,
  parentID: BlockId | DocumentId
): Promise<IResdoOperations[]> {
  return request("/api/block/appendBlock", {
    dataType,
    data,
    parentID,
  });
}

export async function updateBlock(
  dataType: DataType,
  data: string,
  id: BlockId
): Promise<IResdoOperations[]> {
  return request("/api/block/updateBlock", {
    dataType,
    data,
    id,
  });
}

// **************************************** SQL ****************************************

export async function sql(sql: string): Promise<any[]> {
  return request("/api/query/sql", { stmt: sql });
}

export async function getBlockByID(blockId: string): Promise<Block> {
  const data = await sql(`select * from blocks where id ='${blockId}'`);
  return data?.[0];
}

// **************************************** File ****************************************

export async function readDir(path: string): Promise<IResReadDir[]> {
  return request("/api/file/readDir", { path });
}
