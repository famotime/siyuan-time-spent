/**
 * 看板统计范围数据加载 composable：按 日/周/月/年 范围加载日志，
 * 带请求序号竞态守卫与实时会话合并（从 Dashboard 抽出，行为不变）。
 */
import { ref, type Ref } from 'vue'
import { showMessage } from 'siyuan'
import type TimeSpentPlugin from '../index'
import type { TimeLog } from '../models/TimeLog'
import { formatDateKey, startOfWeekMonday } from '../utils/format'
import { docTitles, fetchDocTitle } from '../utils/title-cache'
import Logger from '../utils/logger'
import { t } from '../i18n'

export type ScopeMode = 'day' | 'week' | 'month' | 'year'

export interface UseScopeDataOptions {
  plugin: TimeSpentPlugin | null;
  currentDate: Ref<Date>;
  calendarMode: Ref<ScopeMode>;
  /** 加载失败提示通道（宿主组件注入本地 Toast；缺省用思源 showMessage） */
  toast?: (msg: string) => void;
}

export interface ScopeDataBinding {
  activeLogs: Ref<TimeLog[]>;
  scopeDayMap: Ref<Record<string, TimeLog[]>>;
  isScopeLoading: Ref<boolean>;
  loadDataForCurrentScope: () => Promise<void>;
}

/**
 * 把未落盘的实时专注会话合并进当日分片与总列表（纯函数，供单测）。
 * 仅当日志范围覆盖今天（dayMap 中存在今日键）时才合并，与历史门控一致。
 */
export function mergeLiveSession(
  logs: TimeLog[],
  dayMap: Record<string, TimeLog[]>,
  liveLog: TimeLog | null | undefined,
  todayStr: string,
): { logs: TimeLog[], dayMap: Record<string, TimeLog[]> } {
  if (!liveLog || dayMap[todayStr] === undefined) {
    return { logs, dayMap };
  }
  const todayLogs = [...(dayMap[todayStr] || []), liveLog]
    .sort((a: any, b: any) => a.startTime - b.startTime);
  return {
    logs: [...logs, liveLog].sort((a: any, b: any) => a.startTime - b.startTime),
    dayMap: { ...dayMap, [todayStr]: todayLogs },
  };
}

export function useScopeData(options: UseScopeDataOptions): ScopeDataBinding {
  const { plugin, currentDate, calendarMode, toast = showMessage } = options;

  const activeLogs = ref<TimeLog[]>([]);
  const scopeDayMap = ref<Record<string, TimeLog[]>>({});
  const isScopeLoading = ref(false);
  let scopeRequestId = 0;

  const loadDataForCurrentScope = async () => {
    if (!plugin || !(plugin as any).storageManager) return;
    const sm = (plugin as any).storageManager;

    const currentReqId = ++scopeRequestId;
    isScopeLoading.value = true;

    const d = currentDate.value;
    const year = d.getFullYear();
    const month = d.getMonth();
    const mode = calendarMode.value;

    try {
      let newLogs: TimeLog[] = [];
      let newDayMap: Record<string, TimeLog[]> = {};

      if (mode === 'day') {
        const dateStr = formatDateKey(d);
        const logs = await sm.loadLogsForDate(dateStr);
        newLogs = logs;
        newDayMap = { [dateStr]: logs };
      } else if (mode === 'week') {
        const res = await sm.loadLogsForWeek(startOfWeekMonday(d));
        newLogs = res.allLogs;
        newDayMap = res.dayMap;
      } else if (mode === 'month') {
        const res = await sm.loadLogsForMonth(year, month + 1);
        newLogs = res.allLogs;
        newDayMap = res.dayMap;
      } else {
        const res = await sm.loadLogsForYear(year);
        newLogs = res.allLogs;
        newDayMap = res.dayMap;
      }

      // 竞态守卫：如果期间用户触发了新的切换或翻页，则丢弃过期的异步响应
      if (currentReqId !== scopeRequestId) {
        return;
      }

      // 动态合并当前未落盘的实时专注会话（消除未切换文档前少算时间的观感偏差）
      try {
        const todayStr = sm.getTodayString();
        const liveLog = (plugin as any)?.timeTracker?.getCurrentSessionLog?.();
        const merged = mergeLiveSession(newLogs, newDayMap, liveLog, todayStr);
        newLogs = merged.logs;
        newDayMap = merged.dayMap;
      } catch (e) {
        Logger.error('Failed to merge live session into dashboard:', e);
      }

      activeLogs.value = newLogs;
      scopeDayMap.value = newDayMap;

      // 智能去重并按需批量预取文档标题（避免海量 SQL 标题风暴）
      const uniqueDocIds = Array.from(new Set(newLogs.map((l) => l.docId).filter(Boolean)));
      for (const docId of uniqueDocIds) {
        if (!docTitles.value[docId]) {
          fetchDocTitle(docId);
        }
      }
    } catch (err) {
      Logger.error('Failed to load data for scope:', err);
      if (currentReqId === scopeRequestId) {
        toast(t('loadDataFailed') || '加载数据失败，请重试');
      }
    } finally {
      if (currentReqId === scopeRequestId) {
        isScopeLoading.value = false;
      }
    }
  };

  return {
    activeLogs,
    scopeDayMap,
    isScopeLoading,
    loadDataForCurrentScope,
  };
}
