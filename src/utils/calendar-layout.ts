/**
 * 日视图时间块的区间叠加布局算法（纯函数）。
 * 从 CalendarView 抽出：同一时段重叠的日志自动分列，互不重叠的占满整行。
 */
import type { TimeLog } from '../models/TimeLog'

export interface BlockDisplay {
  log: TimeLog;
  top: number;
  height: number;
  leftPercent: number;
  widthPercent: number;
  colIndex: number;
  totalCols: number;
  title: string;
}

export interface LayoutOptions {
  /** 每小时对应的像素高度 */
  hourHeight: number;
  /** 单块最小像素高度（短会话可见性保底） */
  minHeight?: number;
  /** 块标题解析（通常注入标题缓存回退链） */
  resolveTitle?: (docId: string) => string;
}

export function computeLayoutBlocks(
  logs: TimeLog[],
  options: LayoutOptions,
): BlockDisplay[] {
  const { hourHeight, minHeight = 24, resolveTitle } = options;
  if (!logs || logs.length === 0) return [];

  interface TempBlock {
    log: TimeLog;
    top: number;
    height: number;
    end: number;
    title: string;
    colIndex: number;
    totalCols: number;
  }

  const rawBlocks: TempBlock[] = logs.map(log => {
    const d = new Date(log.startTime);
    const startHour = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    const durationHours = Math.max(log.duration / 3600, 0.1);

    const top = startHour * hourHeight;
    let height = durationHours * hourHeight;
    if (height < minHeight) height = minHeight;

    return {
      log,
      top,
      height,
      end: top + height,
      title: resolveTitle ? resolveTitle(log.docId) : '',
      colIndex: 0,
      totalCols: 1
    };
  });

  rawBlocks.sort((a, b) => {
    if (Math.abs(a.top - b.top) > 0.001) {
      return a.top - b.top;
    }
    if (Math.abs(b.height - a.height) > 0.001) {
      return b.height - a.height;
    }
    return a.log.startTime - b.log.startTime;
  });

  const clusters: TempBlock[][] = [];
  let currentCluster: TempBlock[] = [];
  let clusterEnd = -1;

  for (const block of rawBlocks) {
    if (currentCluster.length === 0) {
      currentCluster.push(block);
      clusterEnd = block.end;
    } else {
      if (block.top < clusterEnd) {
        currentCluster.push(block);
        clusterEnd = Math.max(clusterEnd, block.end);
      } else {
        clusters.push(currentCluster);
        currentCluster = [block];
        clusterEnd = block.end;
      }
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const result: BlockDisplay[] = [];

  for (const cluster of clusters) {
    const columns: number[] = [];

    for (const block of cluster) {
      let placed = false;
      for (let c = 0; c < columns.length; c++) {
        if (columns[c] <= block.top) {
          block.colIndex = c;
          columns[c] = block.end;
          placed = true;
          break;
        }
      }
      if (!placed) {
        block.colIndex = columns.length;
        columns.push(block.end);
      }
    }

    const totalCols = columns.length;
    for (const block of cluster) {
      block.totalCols = totalCols;
      result.push({
        log: block.log,
        top: block.top,
        height: block.height,
        leftPercent: (block.colIndex / totalCols) * 100,
        widthPercent: (1 / totalCols) * 100,
        colIndex: block.colIndex,
        totalCols,
        title: block.title
      });
    }
  }

  return result;
}
