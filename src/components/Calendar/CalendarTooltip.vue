<template>
  <Teleport to="body">
    <div
      v-if="tooltip.visible"
      class="fixed pointer-events-none z-[9999] transition-opacity duration-150 backdrop-blur-md sy-floating-tooltip rounded-xl p-3 shadow-2xl text-xs max-w-xs flex flex-col gap-1.5"
      :style="{
        top: `${tooltip.y}px`,
        left: `${tooltip.x}px`,
      }"
    >
      <div class="font-bold text-xs sm:text-sm text-white line-clamp-2 flex items-center gap-1.5">
        <span
          v-if="tooltip.hasPomodoro"
          class="shrink-0 select-none inline-flex items-center text-rose-400"
          data-pomodoro-mark
          :title="t('pomodoro')"
        >
          <LucideIcon name="timer" class="w-4 h-4" />
        </span>
        <span class="line-clamp-2">{{ tooltip.title }}</span>
      </div>
      <div v-if="tooltip.device" class="text-xs flex items-center gap-1.5">
        <DeviceBadge :device="tooltip.device" variant="tooltip" show-label />
      </div>
      <div v-if="tooltip.notebook || tooltip.path" class="text-xs text-gray-300 flex items-center gap-1.5 truncate">
        <svg class="w-3.5 h-3.5 text-indigo-400 shrink-0 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
        </svg>
        <span class="text-indigo-300 font-medium truncate">{{ tooltip.notebook }}</span>
        <span v-if="tooltip.path" class="text-gray-400 truncate">> {{ tooltip.path }}</span>
      </div>
      <div v-if="tooltip.tags && tooltip.tags.length > 0" class="flex flex-wrap gap-1 mt-0.5">
        <span v-for="tag in tooltip.tags" :key="tag" class="px-1.5 py-0.5 rounded bg-indigo-900/60 border border-indigo-700/50 text-xs text-indigo-300 font-mono">
          #{{ tag }}
        </span>
      </div>
      <div class="border-t border-white/10 pt-1.5 mt-0.5 flex flex-col gap-1 text-xs font-mono font-tabular">
        <div class="flex justify-between items-center text-gray-300">
          <span class="text-gray-400">{{ tooltip.timeRange }}</span>
          <span class="font-bold text-indigo-300">{{ tooltip.durationStr }}</span>
        </div>
        <div class="flex justify-between items-center text-gray-300 pt-1 border-t border-white/5">
          <span class="text-emerald-400/90 flex items-center gap-1.5 font-medium">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
            {{ tooltip.docTotalLabel }}
          </span>
          <span class="font-bold text-emerald-400 flex items-center gap-1">
            <span>{{ tooltip.docTotalStr }}</span>
            <span class="text-xs text-gray-400 font-normal">{{ tooltip.docCountStr }}</span>
          </span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { CalendarTooltipState } from '../../utils/calendar-layout'
import { t } from '../../i18n'
import DeviceBadge from '../Common/DeviceBadge.vue'
import LucideIcon from '../Common/LucideIcon.vue'

defineProps<{
  tooltip: CalendarTooltipState
}>()
</script>

<style scoped>
.sy-floating-tooltip {
  background-color: rgba(15, 23, 42, 0.95);
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.4);
}
svg.sy-wire-icon {
  fill: none !important;
}
</style>
