/**
 * 日历视图纯计算工具：区间叠加分列布局、月历 42 格构造、文档色彩与番茄标记、滚动目标与范围汇总。
 */
import type { TimeLog } from '../models/TimeLog'
import { formatDateKey } from './format'

export const MORANDI_COLORS = [
  '#6366f1', // Indigo
  '#0284c7', // Sky
  '#0d9488', // Teal
  '#16a34a', // Emerald
  '#d97706', // Amber
  '#e11d48', // Rose
  '#7c3aed', // Violet
  '#475569', // Slate
] as const

export interface MonthCell {
  key: string
  dayNum: number
  dateObj: Date
  isCurrentMonth: boolean
  isToday: boolean
  totalDuration: number
  sessionCount: number
  topDocs: { docId: string; duration: number }[]
}

export interface CalendarTooltipState {
  visible: boolean
  hasPomodoro: boolean
  device: 'desktop' | 'mobile' | null
  x: number
  y: number
  title: string
  notebook: string
  path: string
  tags: string[]
  timeRange: string
  durationStr: string
  docTotalLabel: string
  docTotalStr: string
  docCountStr: string
}

export function getDocColor(docId: string): string {
  if (!docId) return MORANDI_COLORS[0]
  let hash = 0
  for (let i = 0; i < docId.length; i++) {
    hash = (hash << 5) - hash + docId.charCodeAt(i)
    hash |= 0
  }
  return MORANDI_COLORS[Math.abs(hash) % MORANDI_COLORS.length]
}

export function isPomodoroLog(log?: TimeLog | null): boolean {
  if (!log) return false
  return !!(
    log.isPomodoro
    || log.type === 'pomodoro'
    || (log.note && (log.note.includes('番茄') || log.note.toLowerCase().includes('pomodoro')))
  )
}

function buildSingleMonthCell(
  d: Date,
  isCurrentMonth: boolean,
  dayMap: Record<string, TimeLog[]>,
  todayKey: string,
): MonthCell {
  const dateStr = formatDateKey(d)
  const dayLogs = dayMap[dateStr] || []
  const totalDuration = dayLogs.reduce((acc, l) => acc + l.duration, 0)

  let topDocs: { docId: string; duration: number }[] = []
  if (isCurrentMonth && dayLogs.length > 0) {
    const docMap: Record<string, number> = {}
    for (const l of dayLogs) {
      docMap[l.docId] = (docMap[l.docId] || 0) + l.duration
    }
    topDocs = Object.keys(docMap)
      .map((id) => ({ docId: id, duration: docMap[id] }))
      .sort((a, b) => b.duration - a.duration)
  }

  return {
    key: dateStr,
    dayNum: d.getDate(),
    dateObj: d,
    isCurrentMonth,
    isToday: dateStr === todayKey,
    totalDuration,
    sessionCount: dayLogs.length,
    topDocs,
  }
}

export function buildMonthCells(
  currentDate: Date,
  dayMap: Record<string, TimeLog[]>,
  todayKey: string = formatDateKey(new Date()),
): MonthCell[] {
  const cells: MonthCell[] = []
  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)

  let startDayOfWeek = firstDay.getDay()
  if (startDayOfWeek === 0) startDayOfWeek = 7
  const paddingBefore = startDayOfWeek - 1

  for (let i = paddingBefore; i > 0; i--) {
    cells.push(buildSingleMonthCell(new Date(year, month, 1 - i), false, dayMap, todayKey))
  }
  for (let day = 1; day <= lastDay.getDate(); day++) {
    cells.push(buildSingleMonthCell(new Date(year, month, day), true, dayMap, todayKey))
  }
  const remaining = 42 - cells.length
  for (let i = 1; i <= remaining; i++) {
    cells.push(buildSingleMonthCell(new Date(year, month + 1, i), false, dayMap, todayKey))
  }
  return cells
}

export function computeActiveScrollTarget(
  logs: TimeLog[],
  isToday: boolean,
  nowMinutes: number,
  hourHeight: number,
): number {
  let earliestLogMinute: number | null = null
  for (const l of logs) {
    const d = new Date(l.startTime)
    const m = d.getHours() * 60 + d.getMinutes()
    if (earliestLogMinute === null || m < earliestLogMinute) {
      earliestLogMinute = m
    }
  }

  let targetMinute: number
  if (earliestLogMinute !== null) {
    targetMinute = Math.max(0, earliestLogMinute - 30)
  } else if (isToday) {
    targetMinute = Math.max(0, nowMinutes - 45)
  } else {
    targetMinute = 8 * 60
  }
  return (targetMinute / 60) * hourHeight
}

export function computeDocScopeSummary(
  logs: TimeLog[],
  docId: string,
  fallbackDuration: number,
): { totalDuration: number; sessionCount: number } {
  const sameDocLogs = logs.filter((l) => l.docId === docId)
  const total = sameDocLogs.reduce((acc, l) => acc + l.duration, 0)
  return {
    totalDuration: total > 0 ? total : fallbackDuration,
    sessionCount: sameDocLogs.length > 0 ? sameDocLogs.length : 1,
  }
}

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
