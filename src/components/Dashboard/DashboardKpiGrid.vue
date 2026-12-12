<template>
  <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 mb-5 sm:mb-6">
    <!-- KPI 1: Total Focused Time -->
    <div class="kpi-card sy-card p-3.5 rounded-xl shadow-sm transition-all hover:border-indigo-500/60">
      <div class="flex items-center justify-between text-xs sy-text-secondary mb-1">
        <span>{{ modeName }} {{ t('statTotalDuration') }}</span>
        <span class="text-indigo-500 dark:text-indigo-400 font-mono font-medium">Total</span>
      </div>
      <div class="text-xl md:text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-cyan-600 dark:from-indigo-400 dark:to-cyan-300">
        {{ formatDurationI18n(totalFocusSeconds) }}
      </div>
      <div class="text-xs sy-text-secondary mt-1 truncate">
        {{ scopeFocusSubtitle }}
      </div>
    </div>

    <!-- KPI 2: Daily Average or Pace -->
    <div class="kpi-card sy-card p-3.5 rounded-xl shadow-sm transition-all hover:border-cyan-500/60">
      <div class="flex items-center justify-between text-xs sy-text-secondary mb-1">
        <span>{{ averageMetricLabel }}</span>
        <span class="text-cyan-600 dark:text-cyan-400 font-mono font-medium">Avg</span>
      </div>
      <div class="text-xl md:text-2xl font-black text-cyan-600 dark:text-cyan-400">
        {{ formatDurationI18n(averageFocusSeconds) }}
      </div>
      <div class="text-xs sy-text-secondary mt-1 truncate">
        {{ averageMetricSubtitle }}
      </div>
    </div>

    <!-- KPI 3: Total Sessions -->
    <div class="kpi-card sy-card p-3.5 rounded-xl shadow-sm transition-all hover:border-emerald-500/60">
      <div class="flex items-center justify-between text-xs sy-text-secondary mb-1">
        <span>{{ t('statSessions') }}</span>
        <span class="text-emerald-600 dark:text-emerald-400 font-mono font-medium">Sessions</span>
      </div>
      <div class="text-xl md:text-2xl font-black text-emerald-600 dark:text-emerald-400">
        {{ sessionsCount }} <span class="text-xs font-normal sy-text-secondary">{{ t('statSessionUnit') }}</span>
      </div>
      <div class="text-xs sy-text-secondary mt-1 truncate">
        {{ t('statAvgSessionPrefix') }}{{ formatDurationI18n(sessionAverageSeconds) }}
      </div>
    </div>

    <!-- KPI 4: Idle Time Deducted -->
    <div class="kpi-card sy-card p-3.5 rounded-xl shadow-sm transition-all hover:border-amber-500/60">
      <div class="flex items-center justify-between text-xs sy-text-secondary mb-1">
        <span>{{ t('statIdleDeducted') }}</span>
        <span class="text-amber-600 dark:text-amber-400 font-mono font-medium">Idle Filter</span>
      </div>
      <div class="text-xl md:text-2xl font-black text-amber-600 dark:text-amber-400">
        {{ formatDurationI18n(totalIdleSeconds) }}
      </div>
      <div class="text-xs sy-text-secondary mt-1 truncate">
        {{ t('statIdleDeductedDesc') }}
      </div>
    </div>

    <!-- KPI 5: Top Focus Target -->
    <div class="kpi-card col-span-2 sm:col-span-1 sy-card p-3.5 rounded-xl shadow-sm transition-all hover:border-purple-500/60">
      <div class="flex items-center justify-between text-xs sy-text-secondary mb-1">
        <span>{{ t('statTopFocus') }}</span>
        <span class="text-purple-600 dark:text-purple-400 font-mono font-medium">Top Focus</span>
      </div>
      <div class="text-sm font-bold sy-text-primary truncate mt-0.5" :title="topDocInfo.title">
        {{ topDocInfo.title }}
      </div>
      <div class="text-xs text-purple-600 dark:text-purple-300 mt-1 font-mono font-bold">
        {{ topDocInfo.durationStr }} ({{ t('statTopShare') }} {{ topDocInfo.percent }}%)
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatDurationI18n, t } from '../../i18n'

defineProps<{
  modeName: string
  totalFocusSeconds: number
  scopeFocusSubtitle: string
  averageMetricLabel: string
  averageFocusSeconds: number
  averageMetricSubtitle: string
  sessionsCount: number
  sessionAverageSeconds: number
  totalIdleSeconds: number
  topDocInfo: {
    title: string
    durationStr: string
    percent: number
  }
}>()
</script>

<style scoped>
.sy-card {
  background-color: var(--st-bg-surface, #161b22);
  border: 1px solid var(--st-border-subtle, rgba(255, 255, 255, 0.1));
}
.sy-text-primary {
  color: var(--st-text-primary, #f0f6fc);
}
.sy-text-secondary {
  color: var(--st-text-secondary, #8b949e);
}
</style>
