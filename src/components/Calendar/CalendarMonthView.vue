<template>
  <div class="month-view-container flex flex-col h-[560px] lg:h-[680px] overflow-x-auto sy-card-bg">
    <!-- Weekday Headers -->
    <div class="grid grid-cols-7 border-b sy-divider sy-section-header text-center py-2 text-xs font-semibold sy-text-secondary min-w-[500px] lg:min-w-0">
      <div v-for="w in getWeekdayNames(currentLang)" :key="w" class="col-span-1">
        {{ w }}
      </div>
    </div>

    <!-- Month Calendar Matrix Grid -->
    <div class="flex-grow grid grid-cols-7 grid-rows-6 gap-1 p-2 sy-month-matrix overflow-y-auto min-w-[500px] lg:min-w-0">
      <div
        v-for="cell in monthCells"
        :key="cell.key"
        class="month-cell rounded-lg p-2 flex flex-col justify-between border transition-all duration-150 relative cursor-pointer group select-none"
        :class="getCellClasses(cell)"
        @click="emit('select-date', cell.dateObj)"
      >
        <!-- Top Row: Date Number & Badge -->
        <div class="flex justify-between items-center">
          <span
            class="text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full"
            :class="cell.isToday ? 'bg-indigo-600 text-white font-black ring-2 ring-indigo-400/50' : (cell.isCurrentMonth ? 'sy-text-primary' : 'sy-text-tertiary')"
          >
            {{ cell.dayNum }}
          </span>
          <span
            v-if="cell.totalDuration > 0"
            class="text-xs font-mono px-1.5 py-0.5 rounded font-semibold shadow-xs font-tabular"
            :class="getDurationBadgeClasses(cell.totalDuration)"
          >
            {{ formatDurationI18n(cell.totalDuration) }}
          </span>
        </div>

        <!-- Middle: Top Doc Tags / Activity Indicators -->
        <div class="my-1 space-y-1 flex-grow overflow-hidden">
          <div
            v-for="(doc, idx) in cell.topDocs.slice(0, 2)"
            :key="idx"
            class="text-xs truncate px-1.5 py-0.5 rounded sy-doc-tag flex items-center gap-1.5"
          >
            <span class="w-1.5 h-1.5 rounded-full shrink-0" :style="{ backgroundColor: getDocColor(doc.docId) }"></span>
            <span class="truncate">{{ docTitles[doc.docId] || doc.docId || t('calendarFocusDoc') }}</span>
          </div>
          <div v-if="cell.topDocs.length > 2" class="text-xs sy-text-tertiary font-mono pl-1">
            {{ t('calendarMore', { count: cell.topDocs.length - 2 }) }}
          </div>
        </div>

        <!-- Bottom: Session Count / Hint -->
        <div class="flex justify-between items-center text-xs sy-text-tertiary font-mono font-tabular">
          <span v-if="cell.sessionCount > 0">{{ cell.sessionCount }} {{ t('sessionCount') }}</span>
          <span v-else class="text-transparent group-hover:sy-text-tertiary">{{ t('calendarViewAction') }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { TimeLog } from '../../models/TimeLog'
import { currentLang, formatDurationI18n, getWeekdayNames, t } from '../../i18n'
import { buildMonthCells, getDocColor, type MonthCell } from '../../utils/calendar-layout'
import { docTitles } from '../../utils/title-cache'

const props = defineProps<{
  currentDate: Date
  dayMap: Record<string, TimeLog[]>
}>()

const emit = defineEmits<{
  (e: 'select-date', d: Date): void
}>()

const monthCells = computed<MonthCell[]>(() => buildMonthCells(props.currentDate, props.dayMap))

const getCellClasses = (cell: MonthCell) => {
  if (!cell.isCurrentMonth) return 'sy-month-cell-muted'
  if (cell.totalDuration >= 10800) return 'sy-month-cell-high'
  if (cell.totalDuration >= 3600) return 'sy-month-cell-med'
  if (cell.totalDuration > 0) return 'sy-month-cell-active'
  return 'sy-month-cell-default'
}

const getDurationBadgeClasses = (seconds: number) => {
  if (seconds >= 10800) return 'bg-indigo-500/20 text-indigo-500 border border-indigo-500/40'
  if (seconds >= 3600) return 'bg-cyan-500/20 text-cyan-500 border border-cyan-500/40'
  return 'bg-emerald-500/20 text-emerald-500 border border-emerald-500/40'
}
</script>

<style scoped>
.sy-card-bg {
  background-color: var(--st-bg-surface, #161b22);
}
.sy-section-header {
  background-color: var(--st-bg-surface, #161b22);
}
.sy-divider {
  border-color: var(--st-border-subtle, rgba(255, 255, 255, 0.1));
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
.sy-month-matrix {
  background-color: var(--st-bg-base, #0d1117);
}
.sy-month-cell-muted {
  background-color: var(--st-bg-base, #0d1117);
  border-color: var(--st-border-subtle, rgba(255, 255, 255, 0.05));
  opacity: 0.5;
}
.sy-month-cell-default {
  background-color: var(--st-bg-surface, #161b22);
  border-color: var(--st-border-subtle, rgba(255, 255, 255, 0.1));
}
.sy-month-cell-default:hover {
  border-color: var(--st-border-strong, rgba(255, 255, 255, 0.25));
  background-color: var(--st-bg-hover, rgba(148, 163, 184, 0.1));
}
.sy-month-cell-active {
  background-color: var(--st-bg-elevated, #21262d);
  border-color: var(--st-border-subtle, rgba(255, 255, 255, 0.15));
}
.sy-month-cell-active:hover {
  border-color: var(--st-primary, #6366f1);
}
.sy-month-cell-med {
  background-color: rgba(2, 132, 199, 0.12);
  border-color: rgba(2, 132, 199, 0.4);
}
.sy-month-cell-high {
  background-color: rgba(99, 102, 241, 0.16);
  border-color: rgba(99, 102, 241, 0.5);
}
.sy-doc-tag {
  background-color: var(--st-bg-subtle, rgba(148, 163, 184, 0.1));
  border: 1px solid var(--st-border-subtle, rgba(255, 255, 255, 0.08));
  color: var(--st-text-secondary, #8b949e);
}
</style>
