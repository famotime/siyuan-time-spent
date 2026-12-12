<template>
  <div class="focus-goal-hero-card rounded-2xl p-4 sm:p-5 transition-all shadow-md mt-2 sm:mt-3">
    <!-- Mode 1: Display Mode (已设定目标且非编辑态) -->
    <div v-if="focusGoal && !isEditing" class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 w-full">
      <div
        @click="emit('start-edit')"
        class="flex items-center gap-3.5 cursor-pointer group flex-1 min-w-0"
        :title="t('focusGoalClickToEdit')"
      >
        <div class="w-11 h-11 sm:w-12 sm:h-12 rounded-xl sy-goal-icon-badge flex items-center justify-center shrink-0 shadow-inner transition-transform group-hover:scale-105">
          <LucideIcon name="target" class="w-6 h-6 sm:w-7 sm:h-7 text-indigo-400" :stroke-width="2" />
        </div>

        <div class="flex flex-col min-w-0">
          <div class="flex items-center gap-2">
            <span class="text-xs font-mono font-bold uppercase tracking-wider text-indigo-400">
              {{ t('focusGoalHeroBadge') }}
            </span>
            <span class="text-xs text-indigo-400/60">·</span>
            <span class="text-xs text-indigo-300 font-medium">{{ t('focusGoalCurrent') }}</span>
          </div>
          <div class="text-base sm:text-lg md:text-xl font-black sy-goal-title group-hover:text-indigo-300 transition-colors truncate tracking-wide mt-0.5" :title="focusGoal">
            {{ focusGoal }}
          </div>
        </div>
      </div>

      <div class="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <span v-if="savedTip" class="text-xs text-emerald-400 font-medium flex items-center gap-1 animate-fadeIn mr-1">
          <svg class="w-4 h-4 text-emerald-400 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span>{{ t('saved') }}</span>
        </span>

        <SyTooltip :content="t('focusGoalEditing')" placement="top">
          <button
            @click.stop="emit('start-edit')"
            class="sy-btn-goal-action h-8.5 px-3 flex items-center gap-1.5 text-xs font-medium rounded-xl transition-all cursor-pointer shadow-xs"
          >
            <svg class="w-3.5 h-3.5 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            <span>{{ t('edit') }}</span>
          </button>
        </SyTooltip>

        <SyTooltip :content="t('clearGoal')" placement="top">
          <button
            @click.stop="emit('clear')"
            class="sy-btn-goal-action h-8.5 w-8.5 flex items-center justify-center rounded-xl transition-all cursor-pointer shadow-xs hover:text-red-400"
          >
            <svg class="w-3.5 h-3.5 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
            </svg>
          </button>
        </SyTooltip>
      </div>
    </div>

    <!-- Mode 2: Edit / Empty Mode (未设定目标或正在编辑) -->
    <div v-else class="flex flex-col gap-2.5 w-full">
      <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full">
        <div class="flex items-center gap-2.5 shrink-0">
          <span class="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sy-goal-icon-badge flex items-center justify-center shrink-0 shadow-inner">
            <LucideIcon name="target" class="w-5 h-5 sm:w-6 sm:h-6 text-indigo-400" :stroke-width="2" />
          </span>
          <div class="flex flex-col">
            <span class="text-xs font-mono uppercase tracking-wider text-indigo-400 font-bold">
              {{ t('focusGoalHeroBadge') }}
            </span>
            <span class="text-xs font-bold sy-goal-title tracking-wide">
              {{ t('focusGoalTitle') }}
            </span>
          </div>
        </div>

        <div class="relative flex-1 flex items-center">
          <input
            ref="localInputRef"
            type="text"
            :value="editInput"
            @input="emit('update:editInput', ($event.target as HTMLInputElement).value)"
            @keydown.enter="emit('confirm')"
            @keydown.esc="emit('cancel')"
            :placeholder="placeholder"
            class="sy-input-field w-full h-10 pl-3.5 pr-8 text-xs sm:text-sm rounded-xl transition-all outline-none"
          />
          <button
            v-if="editInput"
            @click="emit('update:editInput', '')"
            class="absolute right-2.5 sy-text-tertiary hover:sy-text-primary transition-colors cursor-pointer"
            :title="t('emptyInputHint')"
          >
            <svg class="w-4 h-4 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="15" y1="9" x2="9" y2="15" />
              <line x1="9" y1="9" x2="15" y2="15" />
            </svg>
          </button>
        </div>

        <div class="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
          <button
            @click="emit('confirm')"
            class="h-10 px-4 bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold rounded-xl transition-all shadow-md shadow-indigo-600/30 cursor-pointer flex items-center gap-1.5"
            :title="t('saveGoalHint')"
          >
            <svg class="w-4 h-4 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span>{{ t('save') }}</span>
          </button>

          <button
            v-if="focusGoal"
            @click="emit('cancel')"
            class="sy-btn-goal-action h-10 px-3.5 text-xs sm:text-sm rounded-xl transition-all cursor-pointer"
            :title="t('cancelGoalHint')"
          >
            {{ t('cancel') }}
          </button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-indigo-500/20">
        <span class="text-xs text-indigo-600 dark:text-indigo-300/80 shrink-0 select-none flex items-center gap-1.5 font-medium">
          <svg class="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
          </svg>
          {{ recommendedLabel }}
        </span>
        <button
          v-for="(candidate, index) in candidates"
          :key="index"
          @click="emit('select-candidate', candidate)"
          class="text-xs px-2.5 py-1 rounded-lg sy-candidate-pill transition-all cursor-pointer flex items-center gap-1"
          :class="{ 'is-selected': editInput === candidate }"
        >
          {{ candidate }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { ScopeMode } from '../../composables/useScopeData'
import { t } from '../../i18n'
import LucideIcon from '../Common/LucideIcon.vue'
import SyTooltip from '../Common/SyTooltip.vue'

const props = defineProps<{
  focusGoal: string
  isEditing: boolean
  editInput: string
  savedTip: boolean
  placeholder: string
  candidates: string[]
  calendarMode: ScopeMode
}>()

const emit = defineEmits<{
  (e: 'start-edit'): void
  (e: 'clear'): void
  (e: 'confirm'): void
  (e: 'cancel'): void
  (e: 'select-candidate', candidate: string): void
  (e: 'update:editInput', value: string): void
}>()

const localInputRef = ref<HTMLInputElement | null>(null)

const recommendedLabel = computed(() => {
  if (props.calendarMode === 'day') return t('recommendedDay')
  if (props.calendarMode === 'week') return t('recommendedWeek')
  return t('recommendedMonth')
})

watch(
  () => [props.isEditing, props.focusGoal] as const,
  ([editing]) => {
    if (editing) {
      void nextTick(() => {
        localInputRef.value?.focus()
        if (props.editInput) {
          localInputRef.value?.select()
        }
      })
    }
  },
)
</script>

<style scoped>
.focus-goal-hero-card {
  background: linear-gradient(135deg, rgba(30, 27, 75, 0.5) 0%, rgba(15, 23, 42, 0.75) 100%);
  border: 1px solid rgba(99, 102, 241, 0.35);
  box-shadow: 0 4px 20px -2px rgba(99, 102, 241, 0.12), inset 0 1px 0 0 rgba(255, 255, 255, 0.06);
}
:root[data-theme-mode="light"] .focus-goal-hero-card,
.theme--light .focus-goal-hero-card,
[data-theme-mode="light"] .focus-goal-hero-card {
  background: linear-gradient(135deg, #eef2ff 0%, #f8fafc 100%);
  border: 1px solid #c7d2fe;
  box-shadow: 0 4px 15px -2px rgba(99, 102, 241, 0.08), inset 0 1px 0 0 #ffffff;
}
.sy-goal-title {
  color: #ffffff;
}
:root[data-theme-mode="light"] .sy-goal-title,
.theme--light .sy-goal-title,
[data-theme-mode="light"] .sy-goal-title {
  color: #1e1b4b;
}
.sy-btn-goal-action {
  background-color: rgba(99, 102, 241, 0.15);
  border: 1px solid rgba(99, 102, 241, 0.3);
  color: #c7d2fe;
}
.sy-btn-goal-action:hover {
  background-color: rgba(99, 102, 241, 0.28);
  color: #ffffff;
  border-color: rgba(99, 102, 241, 0.5);
}
:root[data-theme-mode="light"] .sy-btn-goal-action,
.theme--light .sy-btn-goal-action,
[data-theme-mode="light"] .sy-btn-goal-action {
  background-color: #e0e7ff;
  border: 1px solid #c7d2fe;
  color: #3730a3;
}
:root[data-theme-mode="light"] .sy-btn-goal-action:hover,
.theme--light .sy-btn-goal-action:hover,
[data-theme-mode="light"] .sy-btn-goal-action:hover {
  background-color: #c7d2fe;
  color: #1e1b4b;
}
.sy-goal-icon-badge {
  background-color: rgba(99, 102, 241, 0.2);
  border: 1px solid rgba(99, 102, 241, 0.35);
}
:root[data-theme-mode="light"] .sy-goal-icon-badge,
.theme--light .sy-goal-icon-badge,
[data-theme-mode="light"] .sy-goal-icon-badge {
  background-color: #e0e7ff;
  border: 1px solid #c7d2fe;
}
.sy-input-field {
  background-color: var(--st-bg-elevated, #0d1117);
  border: 1px solid var(--st-border-subtle, rgba(255, 255, 255, 0.15));
  color: var(--st-text-primary, #f0f6fc);
}
.sy-input-field:focus {
  border-color: var(--st-primary, #6366f1);
  box-shadow: 0 0 0 1px var(--st-primary, #6366f1);
}
.sy-candidate-pill {
  background-color: var(--st-bg-subtle, rgba(148, 163, 184, 0.08));
  border: 1px solid var(--st-border-subtle, rgba(255, 255, 255, 0.1));
  color: var(--st-text-secondary, #8b949e);
}
.sy-candidate-pill:hover {
  background-color: var(--st-primary-subtle, rgba(99, 102, 241, 0.14));
  color: var(--st-primary, #818cf8);
  border-color: var(--st-primary-border, rgba(99, 102, 241, 0.4));
}
.sy-candidate-pill.is-selected {
  background-color: var(--st-primary-subtle, rgba(99, 102, 241, 0.18));
  border-color: var(--st-primary, #6366f1);
  color: var(--st-primary, #818cf8);
  font-weight: 600;
}
.sy-text-primary {
  color: var(--st-text-primary, #f0f6fc);
}
.sy-text-tertiary {
  color: var(--st-text-tertiary, #6e7681);
}
svg.sy-wire-icon {
  fill: none !important;
}
</style>
