<template>
  <div 
    class="calendar-component isolate relative z-0 flex flex-col sy-calendar-container rounded-xl overflow-hidden shadow-xl transition-opacity duration-200"
    :class="{ 'opacity-70 pointer-events-none select-none': isLoading }"
  >
    
    <!-- ==================== DAY VIEW ==================== -->
    <div v-if="mode === 'day'" class="day-view-container grid grid-cols-1 lg:grid-cols-12 h-auto lg:h-[680px]">
      <!-- 24-Hour Vertical Grid Schedule (7-8 cols on lg) -->
      <div class="lg:col-span-8 flex flex-col border-r sy-divider sy-grid-bg overflow-hidden h-[420px] lg:h-full">
        <div class="p-3 sy-section-header border-b sy-divider flex justify-between items-center text-xs sm:text-sm font-semibold sy-text-primary">
          <span class="flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-indigo-500"></span>
            {{ t('calendarActivitySlots', { date: formattedSelectedDate }) }}
          </span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              @click="showPlannedBlocks = !showPlannedBlocks"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs border transition-colors cursor-pointer"
              :class="showPlannedBlocks ? 'border-amber-500/50 bg-amber-500/15 text-amber-400' : 'sy-divider sy-text-tertiary'"
              :title="t('calendarTogglePlannedTooltip')"
            >
              <LucideIcon name="clipboard-list" class="w-3.5 h-3.5 shrink-0" />
              <span>{{ t('calendarPlannedLabel') }}</span>
            </button>
            <span class="text-xs sy-text-secondary font-mono font-tabular">{{ t('calendarTotalRecords', { count: currentDayLogs.length }) }}</span>
          </div>
        </div>
        
        <div class="flex-grow overflow-y-auto relative isolate sy-timeline-canvas" ref="dayScrollContainer">
          <div class="relative" :style="{ height: `${24 * hourHeight}px` }">
            <!-- Hour Lines & Labels -->
            <div v-for="h in 24" :key="h" 
                 class="absolute w-full border-b sy-hour-border flex items-start text-xs sy-text-tertiary select-none"
                 :style="{ top: `${(h - 1) * hourHeight}px`, height: `${hourHeight}px` }">
              <span class="w-14 text-right pr-3 -mt-2.5 font-mono font-medium font-tabular sy-text-tertiary">
                {{ String(h - 1).padStart(2, '0') }}:00
              </span>
              <div class="flex-grow border-t sy-hour-sub-border h-full"></div>
            </div>

            <!-- Planned Time Blocks from Task List (虚线计划块叠加层) -->
            <div v-if="showPlannedBlocks" class="absolute left-16 right-4 top-0 bottom-0 pointer-events-none">
              <div v-for="pBlock in dayPlannedBlocks" :key="`plan-${pBlock.plan.taskId}`"
                   class="absolute left-0 right-0 rounded-lg border-2 border-dashed border-amber-500/70 bg-amber-500/10 hover:bg-amber-500/20 px-2 py-0.5 cursor-pointer pointer-events-auto transition-colors z-[1] overflow-hidden"
                   :class="{ 'opacity-50 line-through': pBlock.plan.done }"
                   :style="{ top: `${pBlock.top}px`, height: `${pBlock.height}px` }"
                   :title="`${pBlock.timeLabel} · ${pBlock.plan.content} (${pBlock.plan.durationMin}m)`"
                   @click="handlePlanClick(pBlock.plan)">
                <div class="flex items-center justify-between text-xs text-amber-500 dark:text-amber-300 font-medium truncate">
                  <span class="truncate flex items-center gap-1 min-w-0">
                    <LucideIcon name="clipboard-list" class="w-3.5 h-3.5 shrink-0" />
                    <span class="truncate">{{ pBlock.plan.content }}</span>
                  </span>
                  <span class="text-[11px] font-mono shrink-0 ml-2 opacity-80">{{ pBlock.timeLabel }} · {{ pBlock.plan.durationMin }}m</span>
                </div>
              </div>
            </div>

            <!-- Time Blocks (支持双向高亮联动与防污染线框) -->
            <div class="absolute left-16 right-4 top-0 bottom-0 pointer-events-none">
              <CalendarTimeBlock
                v-for="block in dayBlocks"
                :key="block.log.id"
                :block="block"
                :color="getDocColor(block.log.docId)"
                :hovered-doc-id="hoveredDocId"
                :has-pomodoro="hasPomodoroMark(block.log)"
                :show-device="canShowDeviceOnBlock(block)"
                :start-time-text="formatTime(block.log.startTime)"
                :time-range-text="`${formatTime(block.log.startTime)} - ${formatTime(block.log.endTime)}`"
                @open-doc="openDoc"
                @block-enter="handleBlockMouseEnter"
                @block-move="updateBlockTooltip"
                @block-leave="handleBlockMouseLeave"
              />
            </div>

            <!-- Current Time Line (if viewing today) -->
            <div v-if="isToday" class="absolute left-0 right-0 z-[5] pointer-events-none"
                 :style="{ top: `${currentTimeTop}px` }">
              <div class="flex items-center">
                <span class="w-14 text-right pr-2 text-xs font-bold text-red-500 font-mono font-tabular -mt-2.5 bg-inherit rounded-sm">
                  {{ currentTimeStr }}
                </span>
                <div class="flex-grow border-t-2 border-red-500 relative">
                  <div class="w-2.5 h-2.5 rounded-full bg-red-500 absolute -top-[5px] -left-1 shadow-[0_0_8px_rgba(239,68,68,0.8)]"></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Right Column: Day Timeline & Doc Ranking (4-5 cols on lg) -->
      <div class="lg:col-span-4 flex flex-col sy-card-bg overflow-hidden max-h-[420px] lg:max-h-none lg:h-full">
        <div class="p-3 sy-section-header border-b sy-divider text-xs sm:text-sm font-semibold sy-text-primary flex justify-between items-center">
          <div class="flex items-center gap-2">
            <span>{{ t('calendarTodayList') }}</span>
            <button 
              @click="$emit('open-manual-log')"
              class="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-xs shadow-indigo-600/30 flex items-center gap-1.5 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
              :title="t('manualLogModalTitle')"
            >
              <svg class="w-3.5 h-3.5 sy-wire-icon text-white" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>{{ t('manualLogAddBtn') }}</span>
            </button>
          </div>
          <span class="text-xs text-indigo-500 font-mono font-semibold font-tabular">{{ t('calendarDayTotal', { duration: formatDuration(currentDayTotalSec) }) }}</span>
        </div>
        <div class="flex-grow overflow-y-auto p-3.5 space-y-2.5">
          <div v-if="currentDayLogs.length === 0" class="flex flex-col items-center justify-center py-16 sy-text-tertiary text-xs gap-3">
            <div class="w-10 h-10 rounded-2xl bg-indigo-500/10 flex items-center justify-center text-indigo-500/60 mb-0.5">
              <svg class="w-5 h-5 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </div>
            <span>{{ t('calendarNoRecords') }}</span>
            <button 
              @click="$emit('open-manual-log')"
              class="px-3 py-1.5 rounded-xl bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 font-medium transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs hover:scale-[1.02] active:scale-[0.98]"
            >
              <svg class="w-3.5 h-3.5 sy-wire-icon text-indigo-500" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>{{ t('manualLogModalTitle') }}</span>
            </button>
          </div>
          <div v-for="log in sortedCurrentDayLogs" :key="log.id"
               class="p-3 rounded-xl sy-list-item-card transition-all cursor-pointer group"
               :class="[
                 hoveredDocId === log.docId ? 'is-hovered' : '',
                 hoveredDocId && hoveredDocId !== log.docId ? 'opacity-40 transition-opacity' : ''
               ]"
               @click="openDoc(log.docId)"
               @mouseenter="handleListMouseEnter($event, log)"
               @mousemove="updateBlockTooltip($event)"
               @mouseleave="handleListMouseLeave">
            <div class="flex justify-between items-start mb-1">
              <div class="font-semibold text-xs sy-text-primary group-hover:text-indigo-400 transition-colors line-clamp-1 flex items-center gap-1.5 min-w-0">
                <span class="w-2.5 h-2.5 rounded-full shrink-0 shadow-xs" :style="{ backgroundColor: getDocColor(log.docId) }"></span>
                <span
                  v-if="hasPomodoroMark(log)"
                  class="shrink-0 select-none inline-flex items-center text-rose-600 dark:text-rose-400"
                  data-pomodoro-mark
                  :title="t('pomodoro')"
                >
                  <LucideIcon name="timer" class="w-3.5 h-3.5" />
                </span>
                <span v-if="log.type === 'offline'" class="text-xs px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-500 font-mono shrink-0 select-none">{{ t('logBadgeOffline') }}</span>
                <span v-else-if="log.type === 'manual'" class="text-xs px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-500 font-mono shrink-0 select-none">{{ t('logBadgeManual') }}</span>
                <DeviceBadge :device="log.device" variant="list" />
                <span class="truncate">{{ log.taskTitle ? `${log.taskTitle} · ${docTitles[log.docId] || log.docId}` : (docTitles[log.docId] || log.docId || t('timelineUnknownDoc')) }}</span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0 ml-2">
                <span class="text-xs sy-text-secondary font-mono font-tabular">
                  {{ formatTime(log.startTime) }} - {{ formatTime(log.endTime) }}
                </span>
                <span v-if="log.id === '__live_session__'" class="px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center gap-1 shrink-0" :title="t('liveSessionTooltip')">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  {{ t('liveSessionBadge') }}
                </span>
                <button 
                  v-else
                  @click.stop="handleDeleteClick(log)" 
                  class="opacity-0 group-hover:opacity-100 hover:text-rose-500 text-slate-400 transition-all p-0.5 rounded cursor-pointer"
                  :title="t('deleteLogConfirm')"
                >
                  <svg class="w-3.5 h-3.5 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  </svg>
                </button>
              </div>
            </div>
            <div class="flex justify-between items-center text-xs mt-1 sy-text-secondary">
              <span class="text-indigo-500 font-mono font-semibold font-tabular">{{ t('calendarFocus') }}: {{ formatDuration(log.duration) }}</span>
              <span v-if="log.note" class="text-xs text-indigo-400/80 font-mono truncate max-w-[120px]">{{ log.note }}</span>
              <span v-else-if="log.idleTime > 0" class="sy-text-tertiary text-xs font-tabular">{{ t('calendarIdleDeducted', { duration: formatDuration(log.idleTime), seconds: log.idleTime }) }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>


    <!-- ==================== WEEK VIEW ==================== -->
    <div v-else-if="mode === 'week'" class="week-view-container flex flex-col h-[560px] lg:h-[680px] overflow-x-auto">
      <!-- 7 Day Header -->
      <div class="grid grid-cols-8 border-b sy-divider sy-section-header text-center text-xs font-semibold sy-text-secondary select-none min-w-[620px] lg:min-w-0">
        <div class="col-span-1 p-2.5 border-r sy-divider flex items-center justify-center sy-text-tertiary">
          {{ t('calendarTime') }}
        </div>
        <div v-for="day in weekDays" :key="day.dateStr"
             class="col-span-1 p-2 border-r sy-divider last:border-r-0 cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
             :class="{ 'sy-header-today': day.isToday }"
             @click="emitSelectDate(day.dateObj)">
          <div class="text-xs sy-text-secondary uppercase tracking-wider font-medium">{{ day.dayName }}</div>
          <div class="text-xs sm:text-sm font-bold mt-0.5" :class="day.isToday ? 'text-indigo-500 font-black' : 'sy-text-primary'">{{ day.displayDate }}</div>
          <div class="text-xs mt-0.5 font-mono font-tabular" :class="day.totalDuration > 0 ? 'text-emerald-500 font-semibold' : 'sy-text-tertiary'">
            {{ day.totalDuration > 0 ? formatDuration(day.totalDuration) : '-' }}
          </div>
        </div>
      </div>

      <!-- 7 Day 24h Grid Body -->
      <div class="flex-grow overflow-y-auto relative isolate sy-timeline-canvas" ref="weekScrollContainer">
        <div class="grid grid-cols-8 relative min-w-[620px] lg:min-w-0" :style="{ height: `${24 * hourHeight}px` }">
          <!-- Time Labels Column -->
          <div class="col-span-1 relative border-r sy-divider sy-time-col-bg select-none">
            <div v-for="h in 24" :key="h"
                 class="absolute w-full border-b sy-hour-border text-right pr-2 text-xs sy-text-tertiary font-mono font-medium font-tabular"
                 :style="{ top: `${(h-1) * hourHeight}px`, height: `${hourHeight}px` }">
              <span class="-mt-2.5 inline-block">{{ String(h - 1).padStart(2, '0') }}:00</span>
            </div>
          </div>

          <!-- 7 Columns for Days -->
          <div v-for="day in weekDays" :key="day.dateStr"
               class="col-span-1 relative border-r sy-hour-sub-border last:border-r-0">
            <!-- Hour Lines -->
            <div v-for="h in 24" :key="h"
                 class="absolute w-full border-b sy-hour-sub-border"
                 :style="{ top: `${(h-1) * hourHeight}px`, height: `${hourHeight}px` }">
            </div>

            <!-- Planned Time Blocks (Week View) -->
            <template v-if="showPlannedBlocks">
              <div v-for="pBlock in getPlannedBlocksForDate(day.dateStr)" :key="`wplan-${pBlock.plan.taskId}`"
                   class="absolute left-0.5 right-0.5 rounded-md border border-dashed border-amber-500/70 bg-amber-500/10 px-1 py-0.5 text-[11px] text-amber-500 dark:text-amber-300 cursor-pointer overflow-hidden z-[1]"
                   :class="{ 'opacity-50 line-through': pBlock.plan.done }"
                   :style="{ top: `${pBlock.top}px`, height: `${pBlock.height}px` }"
                   :title="`${pBlock.timeLabel} · ${pBlock.plan.content}`"
                   @click="handlePlanClick(pBlock.plan)">
                <div class="truncate font-medium flex items-center gap-1 min-w-0">
                  <LucideIcon name="clipboard-list" class="w-3 h-3 shrink-0" />
                  <span class="truncate">{{ pBlock.plan.content }}</span>
                </div>
              </div>
            </template>

            <!-- Time Blocks -->
            <CalendarTimeBlock
              v-for="block in getBlocksForDate(day.dateStr)"
              :key="block.log.id"
              compact
              :block="block"
              :color="getDocColor(block.log.docId)"
              :hovered-doc-id="hoveredDocId"
              :has-pomodoro="hasPomodoroMark(block.log)"
              :show-device="canShowDeviceOnBlock(block)"
              :start-time-text="formatTime(block.log.startTime)"
              :time-range-text="`${formatTime(block.log.startTime)} - ${formatTime(block.log.endTime)}`"
              @open-doc="openDoc"
              @block-enter="handleBlockMouseEnter"
              @block-move="updateBlockTooltip"
              @block-leave="handleBlockMouseLeave"
            />

            <!-- Red Time Dot for Today -->
            <div v-if="day.isToday" class="absolute left-0 right-0 z-[5] pointer-events-none"
                 :style="{ top: `${currentTimeTop}px` }">
              <div class="border-t-2 border-red-500 relative">
                <div class="w-2 h-2 rounded-full bg-red-500 absolute -top-[4px] -left-1 shadow-[0_0_6px_rgba(239,68,68,0.8)]"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>


    <!-- ==================== MONTH VIEW ==================== -->
    <CalendarMonthView
      v-else-if="mode === 'month'"
      :current-date="currentDate"
      :day-map="dayMap"
      @select-date="emitSelectDate"
    />

    <!-- Glassmorphism Floating Tooltip (显式线框与主题自适应) -->
    <CalendarTooltip :tooltip="hoverTooltip" />

  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue';
import type { TimeLog } from '../models/TimeLog';
import { docMetas, docTitles, getDocMeta } from '../utils/title-cache';
import { escapeSqlLiteral, formatDateKey, startOfWeekMonday } from '../utils/format';
import {
  computeActiveScrollTarget,
  computeDocScopeSummary,
  computeLayoutBlocks,
  getDocColor,
  isPomodoroLog,
  type BlockDisplay,
  type CalendarTooltipState,
} from '../utils/calendar-layout';
import CalendarMonthView from './Calendar/CalendarMonthView.vue';
import CalendarTimeBlock from './Calendar/CalendarTimeBlock.vue';
import CalendarTooltip from './Calendar/CalendarTooltip.vue';
import {
  buildPlannedTasksSql,
  computePlannedDisplayBlocks,
  parsePlannedTaskRow,
  type PlannedDisplayBlock,
  type PlannedTaskBlock,
} from '../utils/task-plan';
import { sql } from '../api';
import { t, formatDurationI18n, currentLang, getWeekdayNames } from '../i18n';
import { openSiYuanDoc } from '../utils';
import DeviceBadge from './Common/DeviceBadge.vue';
import LucideIcon from './Common/LucideIcon.vue';

const props = withDefaults(
  defineProps<{
    logs: TimeLog[];
    dayMap: Record<string, TimeLog[]>;
    mode: 'day' | 'week' | 'month';
    currentDate: Date;
    isLoading?: boolean;
  }>(),
  {
    isLoading: false,
  }
);

const emit = defineEmits<{
  (e: 'select-date', d: Date): void;
  (e: 'switch-mode', mode: 'day' | 'week' | 'month' | 'year'): void;
  (e: 'open-manual-log'): void;
  (e: 'delete-log', log: TimeLog): void;
}>();

const handleDeleteClick = (log: TimeLog) => {
  if (confirm(t('deleteLogConfirm'))) {
    emit('delete-log', log);
  }
};

// ==================== CONFIG & CONSTANTS ====================
const hourHeight = 56; // 每小时高度像素

// 双向高亮联动状态
const hoveredDocId = ref<string | null>(null);

const dayScrollContainer = ref<HTMLElement | null>(null);
const weekScrollContainer = ref<HTMLElement | null>(null);

// Hover Tooltip State
const hoverTooltip = ref<CalendarTooltipState>({
  visible: false,
  hasPomodoro: false,
  device: null,
  x: 0,
  y: 0,
  title: '',
  notebook: '',
  path: '',
  tags: [],
  timeRange: '',
  durationStr: '',
  docTotalLabel: '',
  docTotalStr: '',
  docCountStr: ''
});

/** 色块过矮或过窄时隐藏设备图标，信息留给悬浮窗 */
const canShowDeviceOnBlock = (block: { height: number; widthPercent: number }) => {
  if (block.height < 32) return false;
  // 日视图列较宽，18% 通常够放 12px 图标；周视图 8 列约 ~78px/天，18%≈14px 会裁切图标与标题
  const minWidthPercent = props.mode === 'week' ? 42 : 18;
  return block.widthPercent >= minWidthPercent;
};

// Formatters：formatDurationI18n 未传语言时回退当前语言
const formatTime = (ts: number): string => {
  const d = new Date(ts);
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
};

const formatDuration = (seconds: number) => {
  return formatDurationI18n(seconds);
};

// Pomodoro 标记与文档配色已抽至 utils/calendar-layout.ts
const docsWithCompletedPomodoro = computed(() => {
  const set = new Set<string>();
  if (Array.isArray(props.logs)) {
    for (const l of props.logs) {
      if (l.docId && isPomodoroLog(l)) {
        set.add(l.docId);
      }
    }
  }
  if (props.dayMap) {
    for (const list of Object.values(props.dayMap)) {
      if (Array.isArray(list)) {
        for (const l of list) {
          if (l.docId && isPomodoroLog(l)) {
            set.add(l.docId);
          }
        }
      }
    }
  }
  return set;
});

const hasPomodoroMark = (log?: TimeLog | null): boolean => {
  if (!log) return false;
  if (isPomodoroLog(log)) return true;
  if (log.docId && docsWithCompletedPomodoro.value.has(log.docId)) return true;
  return false;
};

// 打开思源笔记对应文档
const openDoc = (docId: string) => {
  openSiYuanDoc(docId);
};

// ==================== 拾事时间块联动 (PLANNED VS ACTUAL) ====================
const showPlannedBlocks = ref(true);
const plannedTasks = ref<PlannedTaskBlock[]>([]);
let plannedTasksReqSeq = 0;

const loadPlannedTasks = async () => {
  const reqId = ++plannedTasksReqSeq;
  if (!showPlannedBlocks.value) {
    plannedTasks.value = [];
    return;
  }
  try {
    const dates = props.mode === 'week'
      ? weekDays.value.map((d) => d.dateStr)
      : [selectedDateKey.value];
    const rows = await sql(buildPlannedTasksSql(dates));
    if (reqId !== plannedTasksReqSeq) return;
    const parsed: PlannedTaskBlock[] = [];
    for (const row of rows || []) {
      const item = parsePlannedTaskRow(row);
      if (item) {
        parsed.push(item);
      }
    }
    plannedTasks.value = parsed;
  } catch {
    if (reqId === plannedTasksReqSeq) {
      plannedTasks.value = [];
    }
  }
};

const dayPlannedBlocks = computed<PlannedDisplayBlock[]>(() => {
  if (!showPlannedBlocks.value) return [];
  const dayPlans = plannedTasks.value.filter((p) => p.date === selectedDateKey.value);
  return computePlannedDisplayBlocks(dayPlans, hourHeight, 24);
});

const getPlannedBlocksForDate = (dateStr: string): PlannedDisplayBlock[] => {
  if (!showPlannedBlocks.value) return [];
  const dayPlans = plannedTasks.value.filter((p) => p.date === dateStr);
  return computePlannedDisplayBlocks(dayPlans, hourHeight, 20);
};

const handlePlanClick = (plan: PlannedTaskBlock) => {
  openSiYuanDoc(plan.taskId || plan.docId);
};

const onTaskListPlanChanged = () => {
  void loadPlannedTasks();
};

// ==================== TOOLTIP & HOVER LINKING ====================
const handleBlockMouseEnter = (event: MouseEvent, log: TimeLog) => {
  hoveredDocId.value = log.docId;
  showBlockTooltip(event, log);
};

const handleBlockMouseLeave = () => {
  hoveredDocId.value = null;
  hideBlockTooltip();
};

const handleListMouseEnter = (event: MouseEvent, log: TimeLog) => {
  hoveredDocId.value = log.docId;
  showBlockTooltip(event, log);
};

const handleListMouseLeave = () => {
  hoveredDocId.value = null;
  hideBlockTooltip();
};

let tooltipRequestSeq = 0;

const showBlockTooltip = async (event: MouseEvent, log: TimeLog) => {
  const reqId = ++tooltipRequestSeq;
  const cachedMeta = log.docId && docMetas.value[log.docId] ? getDocMeta(log.docId) : null;
  hoverTooltip.value.visible = true;
  hoverTooltip.value.hasPomodoro = hasPomodoroMark(log);
  hoverTooltip.value.device = log.device === 'desktop' || log.device === 'mobile' ? log.device : null;
  hoverTooltip.value.notebook = cachedMeta?.notebookName || '';
  hoverTooltip.value.path = cachedMeta?.hpath || '';
  hoverTooltip.value.tags = cachedMeta?.tags || [];
  hoverTooltip.value.title = docTitles.value[log.docId] || log.docId || t('unknownDoc');
  hoverTooltip.value.timeRange = `${formatTime(log.startTime)} - ${formatTime(log.endTime)}`;
  const idleStr = log.idleTime > 0 ? ` (${t('calendarIdleDeducted', { duration: formatDuration(log.idleTime), seconds: log.idleTime })})` : '';
  hoverTooltip.value.durationStr = `${t('calendarFocus')}: ${formatDuration(log.duration)}${idleStr}`;

  // 统计同一文档的累计时间与频次：周视图统计当周，日视图统计当日
  if (props.mode === 'week') {
    const isThisWeek = weekDays.value.some(d => d.isToday);
    const weekLogs: TimeLog[] = [];
    for (const day of weekDays.value) {
      const logs = props.dayMap[day.dateStr] || props.logs.filter(l => formatDateKey(new Date(l.startTime)) === day.dateStr);
      weekLogs.push(...logs);
    }
    const summary = computeDocScopeSummary(weekLogs, log.docId, log.duration);
    hoverTooltip.value.docTotalLabel = isThisWeek ? t('calendarDocThisWeekTotal') : t('calendarDocWeekTotal');
    hoverTooltip.value.docTotalStr = formatDuration(summary.totalDuration);
    hoverTooltip.value.docCountStr = t('calendarDocSessionTimes', { count: summary.sessionCount });
  } else {
    // 统计该卡片对应所属日期下，同一文档的全天总计投入时间与频次
    const logDateKey = formatDateKey(new Date(log.startTime));
    const isLogToday = logDateKey === formatDateKey(new Date());
    const dayLogs = props.dayMap[logDateKey] || props.logs.filter(l => formatDateKey(new Date(l.startTime)) === logDateKey);
    const summary = computeDocScopeSummary(dayLogs, log.docId, log.duration);

    hoverTooltip.value.docTotalLabel = isLogToday ? t('calendarDocTodayTotal') : t('calendarDocDayTotal');
    hoverTooltip.value.docTotalStr = formatDuration(summary.totalDuration);
    hoverTooltip.value.docCountStr = t('calendarDocSessionTimes', { count: summary.sessionCount });
  }

  updateBlockTooltip(event);

  // 优先使用 title-cache 缓存路径，未命中时再带竞态守卫异步查询
  if (!hoverTooltip.value.path && log.docId) {
    try {
      const safeDocId = escapeSqlLiteral(log.docId);
      const res = await sql(`SELECT root_id, hpath FROM blocks WHERE id = '${safeDocId}' LIMIT 1`);
      if (reqId === tooltipRequestSeq && hoverTooltip.value.visible && res && res.length > 0) {
        hoverTooltip.value.path = res[0].hpath || '';
      }
    } catch (err) {
      // 忽略异常
    }
  }
};

const updateBlockTooltip = (event: MouseEvent) => {
  const padding = 16;
  let x = event.clientX + padding;
  let y = event.clientY + padding;

  if (x + 280 > window.innerWidth) {
    x = event.clientX - 280 - padding;
  }
  if (y + 160 > window.innerHeight) {
    y = event.clientY - 160 - padding;
  }

  hoverTooltip.value.x = x;
  hoverTooltip.value.y = y;
};

const hideBlockTooltip = () => {
  hoverTooltip.value.visible = false;
};

// ==================== DAY VIEW COMPUTED ====================
const selectedDateKey = computed(() => formatDateKey(props.currentDate));

const formattedSelectedDate = computed(() => {
  const d = props.currentDate;
  if (currentLang.value === 'en_US') {
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
});

const currentDayLogs = computed(() => {
  return props.dayMap[selectedDateKey.value] || props.logs.filter(log => {
    return formatDateKey(new Date(log.startTime)) === selectedDateKey.value;
  });
});

const currentDayTotalSec = computed(() => {
  return currentDayLogs.value.reduce((acc, log) => acc + log.duration, 0);
});

const sortedCurrentDayLogs = computed(() => {
  return [...currentDayLogs.value].sort((a, b) => b.startTime - a.startTime);
});
const dayBlocks = computed<BlockDisplay[]>(() => {
  return computeLayoutBlocks(currentDayLogs.value, {
    hourHeight,
    minHeight: 26,
    resolveTitle: (id) => docTitles.value[id] || '',
  });
});

// ==================== WEEK VIEW COMPUTED ====================
const weekDays = computed(() => {
  const days = [];
  const curr = new Date(props.currentDate);
  const monday = startOfWeekMonday(curr);

  const todayKey = formatDateKey(new Date());

  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const dateStr = formatDateKey(d);
    const dayLogs = props.dayMap[dateStr] || [];
    const totalDuration = dayLogs.reduce((acc, log) => acc + log.duration, 0);

    days.push({
      dateStr,
      displayDate: `${d.getMonth() + 1}/${d.getDate()}`,
      dayName: getWeekdayNames(currentLang.value)[i],
      isToday: dateStr === todayKey,
      dateObj: d,
      totalDuration
    });
  }
  return days;
});

const getBlocksForDate = (dateStr: string): BlockDisplay[] => {
  const logs = props.dayMap[dateStr] || props.logs.filter(log => formatDateKey(new Date(log.startTime)) === dateStr);
  return computeLayoutBlocks(logs, {
    hourHeight,
    minHeight: 22,
    resolveTitle: (id) => docTitles.value[id] || '',
  });
};

// ==================== MONTH VIEW (已抽离至 CalendarMonthView.vue) ====================
const emitSelectDate = (d: Date) => {
  emit('select-date', d);
};

// ==================== LIVE TIME TICKER ====================
const now = ref(new Date());
let timer: any = null;

const isToday = computed(() => selectedDateKey.value === formatDateKey(now.value));

const currentTimeTop = computed(() => {
  const d = now.value;
  return (d.getHours() + d.getMinutes() / 60) * hourHeight;
});

const currentTimeStr = computed(() => formatTime(now.value.getTime()));

// ==================== 智能对齐活跃时段算法 (AUTO-SCROLL) ====================
const autoScrollToActiveTime = () => {
  nextTick(() => {
    const container = props.mode === 'day' ? dayScrollContainer.value : weekScrollContainer.value;
    if (!container) return;

    const nowMinutes = now.value.getHours() * 60 + now.value.getMinutes();
    const targetLogs = props.mode === 'week'
      ? weekDays.value.flatMap((d) => props.dayMap[d.dateStr] || [])
      : currentDayLogs.value;
    const viewingToday = props.mode === 'week'
      ? weekDays.value.some((d) => d.isToday)
      : isToday.value;

    const targetTop = computeActiveScrollTarget(targetLogs, viewingToday, nowMinutes, hourHeight);
    container.scrollTo({
      top: targetTop,
      behavior: 'smooth'
    });
  });
};

onMounted(() => {
  timer = setInterval(() => {
    now.value = new Date();
  }, 30000);

  window.addEventListener('siyuan-task-list:plan-changed', onTaskListPlanChanged);
  void loadPlannedTasks();

  setTimeout(() => {
    autoScrollToActiveTime();
  }, 120);
});

watch([() => props.mode, () => props.currentDate, showPlannedBlocks], () => {
  void loadPlannedTasks();
  setTimeout(() => {
    autoScrollToActiveTime();
  }, 100);
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
  window.removeEventListener('siyuan-task-list:plan-changed', onTaskListPlanChanged);
});
</script>

<style scoped>
.sy-calendar-container {
  background-color: var(--st-bg-surface, #161b22);
  border: 1px solid var(--st-border-subtle, rgba(255, 255, 255, 0.1));
}

.sy-card-bg {
  background-color: var(--st-bg-surface, #161b22);
}

.sy-grid-bg {
  background-color: var(--st-bg-surface, #161b22);
}

.sy-timeline-canvas {
  background-color: var(--st-bg-base, #0d1117);
}

.sy-section-header {
  background-color: var(--st-bg-surface, #161b22);
}

.sy-time-col-bg {
  background-color: var(--st-bg-surface, #161b22);
}

.sy-divider {
  border-color: var(--st-border-subtle, rgba(255, 255, 255, 0.1));
}

.sy-hour-border {
  border-color: var(--st-border-subtle, rgba(255, 255, 255, 0.1));
}

.sy-hour-sub-border {
  border-color: var(--st-border-subtle, rgba(255, 255, 255, 0.06));
}

.sy-text-primary {
  color: var(--st-text-primary, #f0f6fc);
}

.sy-text-secondary {
  color: var(--st-text-secondary, #8b949e);
}

.sy-text-tertiary {
  color: var(--st-text-tertiary, #6e7681);
}

.sy-header-today {
  background-color: var(--st-primary-subtle, rgba(99, 102, 241, 0.12));
  color: var(--st-primary, #818cf8);
}

.sy-list-item-card {
  background-color: var(--st-bg-elevated, #21262d);
  border: 1px solid var(--st-border-subtle, rgba(255, 255, 255, 0.1));
}

.sy-list-item-card:hover,
.sy-list-item-card.is-hovered {
  border-color: var(--st-primary, #6366f1);
  background-color: var(--st-bg-hover, rgba(148, 163, 184, 0.16));
}

/* 核心线框防御 */
:deep(svg),
svg.sy-wire-icon {
  fill: none !important;
}
</style>
