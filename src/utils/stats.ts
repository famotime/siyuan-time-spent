/**
 * 看板 KPI 统计纯函数。从 Dashboard 抽出，口径与历史实现逐字段一致。
 */
import type { TimeLog } from '../models/TimeLog'

export type CalendarMode = 'day' | 'week' | 'month' | 'year'

export interface ScopeKpi {
  /** 有效专注总时长（秒，duration 原值累加） */
  totalFocusSeconds: number;
  /** 闲置留痕总时长（秒） */
  totalIdleSeconds: number;
  /** 平均单会话时长（秒，四舍五入；无会话为 0） */
  sessionAverageSeconds: number;
}

export function computeScopeKpi(
  logs: Array<Pick<TimeLog, 'duration' | 'idleTime'>>,
): ScopeKpi {
  let totalFocusSeconds = 0;
  let totalIdleSeconds = 0;
  for (const log of logs) {
    totalFocusSeconds += log.duration;
    totalIdleSeconds += log.idleTime;
  }
  return {
    totalFocusSeconds,
    totalIdleSeconds,
    sessionAverageSeconds: logs.length === 0
      ? 0
      : Math.round(totalFocusSeconds / logs.length),
  };
}

/** 日模式的"峰值小时"：按会话开始时刻的小时桶累加，取最大桶（秒） */
export function computePeakHourSeconds(
  logs: Array<Pick<TimeLog, 'startTime' | 'duration'>>,
): number {
  const hourly = Array(24).fill(0);
  logs.forEach(l => {
    const h = new Date(l.startTime).getHours();
    hourly[h] += l.duration;
  });
  return Math.max(...hourly, 0);
}

/**
 * 周期感知的平均专注口径：
 * 日=峰值小时；周=总量/7；月=总量/当月天数；年=总量/365
 */
export function computeAverageFocusSeconds(
  mode: CalendarMode,
  logs: Array<Pick<TimeLog, 'startTime' | 'duration'>>,
  totalFocusSeconds: number,
  anchorDate: Date,
): number {
  if (mode === 'day') {
    return computePeakHourSeconds(logs);
  }
  if (mode === 'week') {
    return Math.round(totalFocusSeconds / 7);
  }
  if (mode === 'month') {
    const daysInMonth = new Date(
      anchorDate.getFullYear(),
      anchorDate.getMonth() + 1,
      0,
    ).getDate();
    return Math.round(totalFocusSeconds / daysInMonth);
  }
  return Math.round(totalFocusSeconds / 365);
}
