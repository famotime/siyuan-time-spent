<template>
  <div
    class="absolute overflow-hidden cursor-pointer pointer-events-auto transition-all duration-150 group border border-black/20 select-none"
    :class="[
      compact ? 'rounded-md shadow-xs text-xs' : 'rounded-lg shadow-md backdrop-blur-xs',
      hoveredDocId === block.log.docId ? 'ring-2 ring-indigo-400 scale-[1.02] shadow-xl z-20 brightness-110' : '',
      hoveredDocId && hoveredDocId !== block.log.docId ? 'opacity-35 transition-opacity' : 'hover:ring-2 hover:ring-white/90 hover:z-10',
    ]"
    :style="{
      top: `${block.top}px`,
      height: `${block.height}px`,
      left: `calc(${block.leftPercent}% + ${compact ? 1 : 2}px)`,
      width: `calc(${block.widthPercent}% - ${compact ? 2 : 4}px)`,
      backgroundColor: color,
      zIndex: block.colIndex + (block.height < (compact ? 28 : 32) ? (compact ? 3 : 4) : (compact ? 1 : 2)),
    }"
    @click="emit('open-doc', block.log.docId)"
    @mouseenter="emit('block-enter', $event, block.log)"
    @mousemove="emit('block-move', $event)"
    @mouseleave="emit('block-leave')"
  >
    <div
      v-if="!compact"
      class="px-2.5 py-1 flex items-center justify-between text-white drop-shadow font-semibold text-xs truncate"
    >
      <span class="truncate flex items-center gap-1 min-w-0">
        <span
          v-if="hasPomodoro"
          class="shrink-0 select-none inline-flex items-center text-white/95 drop-shadow-xs"
          data-pomodoro-mark
          :title="t('pomodoro')"
        >
          <LucideIcon name="timer" class="w-3.5 h-3.5" />
        </span>
        <DeviceBadge v-if="showDevice" :device="block.log.device" variant="on-block" />
        <span class="truncate">{{ block.title || t('calendarLoading') }}</span>
      </span>
      <span class="text-xs opacity-90 font-mono ml-2 shrink-0 font-tabular">{{ formatDurationI18n(block.log.duration) }}</span>
    </div>

    <div
      v-else
      class="px-1.5 py-0.5 font-semibold text-white/95 truncate leading-tight drop-shadow-xs text-xs flex items-center gap-1 min-w-0"
    >
      <span
        v-if="hasPomodoro"
        class="shrink-0 select-none inline-flex items-center text-white/95 drop-shadow-xs"
        data-pomodoro-mark
        :title="t('pomodoro')"
      >
        <LucideIcon name="timer" class="w-3 h-3" />
      </span>
      <DeviceBadge v-if="showDevice" :device="block.log.device" variant="on-block" />
      <span class="truncate">{{ block.title || t('calendarLoading') }}</span>
    </div>

    <div
      v-if="!compact && block.height >= 38"
      class="px-2.5 text-xs text-white/90 truncate opacity-0 group-hover:opacity-100 transition-opacity font-tabular"
    >
      {{ timeRangeText }}
      <span v-if="block.log.idleTime > 0" class="ml-1 text-amber-300 font-normal">(-{{ formatDurationI18n(block.log.idleTime) }} {{ t('idleDeducted') }})</span>
    </div>
    <div
      v-else-if="compact && block.height >= 34"
      class="px-1.5 text-xs text-white/80 truncate opacity-0 group-hover:opacity-100 transition-opacity font-tabular"
    >
      {{ startTimeText }} ({{ formatDurationI18n(block.log.duration) }})
    </div>
  </div>
</template>

<script setup lang="ts">
import type { TimeLog } from '../../models/TimeLog'
import type { BlockDisplay } from '../../utils/calendar-layout'
import { formatDurationI18n, t } from '../../i18n'
import DeviceBadge from '../Common/DeviceBadge.vue'
import LucideIcon from '../Common/LucideIcon.vue'

defineProps<{
  block: BlockDisplay
  color: string
  hoveredDocId: string | null
  hasPomodoro: boolean
  showDevice: boolean
  compact?: boolean
  startTimeText: string
  timeRangeText: string
}>()

const emit = defineEmits<{
  (e: 'open-doc', docId: string): void
  (e: 'block-enter', event: MouseEvent, log: TimeLog): void
  (e: 'block-move', event: MouseEvent): void
  (e: 'block-leave'): void
}>()
</script>
