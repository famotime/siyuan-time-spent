<template>
  <nav class="mobile-bottom-nav fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around py-1.5 px-3 backdrop-blur-md">
    <button
      @click="emit('switch', 'today')"
      class="flex flex-col items-center gap-0.5 flex-1 py-1 rounded-xl transition-colors cursor-pointer"
      :class="activeTab === 'today' ? 'text-indigo-500 font-bold' : 'sy-text-secondary hover:sy-text-primary'"
    >
      <svg class="w-5 h-5 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
      <span class="text-[11px] leading-tight">{{ t('mobileTabToday') }}</span>
    </button>

    <button
      @click="emit('switch', 'calendar')"
      class="flex flex-col items-center gap-0.5 flex-1 py-1 rounded-xl transition-colors cursor-pointer"
      :class="activeTab === 'calendar' ? 'text-indigo-500 font-bold' : 'sy-text-secondary hover:sy-text-primary'"
    >
      <svg class="w-5 h-5 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
      <span class="text-[11px] leading-tight">{{ t('mobileTabCalendar') }}</span>
    </button>

    <button
      @click="emit('switch', 'stats')"
      class="flex flex-col items-center gap-0.5 flex-1 py-1 rounded-xl transition-colors cursor-pointer"
      :class="activeTab === 'stats' ? 'text-indigo-500 font-bold' : 'sy-text-secondary hover:sy-text-primary'"
    >
      <svg class="w-5 h-5 sy-wire-icon" style="fill: none !important;" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
      <span class="text-[11px] leading-tight">{{ t('mobileTabStats') }}</span>
    </button>
  </nav>
</template>

<script setup lang="ts">
import { t } from '../../i18n'

defineProps<{
  activeTab: 'today' | 'calendar' | 'stats'
}>()

const emit = defineEmits<{
  (e: 'switch', tab: 'today' | 'calendar' | 'stats'): void
}>()
</script>

<style scoped>
.mobile-bottom-nav {
  padding-bottom: calc(0.375rem + env(safe-area-inset-bottom, 0px));
  box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.12);
  background-color: var(--st-bg-surface, var(--b3-theme-background, #161b22));
  border-top: 1px solid var(--st-border-subtle, rgba(255, 255, 255, 0.1));
}
:root[data-theme-mode="light"] .mobile-bottom-nav,
.theme--light .mobile-bottom-nav,
[data-theme-mode="light"] .mobile-bottom-nav {
  background-color: #ffffff;
  border-top: 1px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.06);
}
.sy-text-primary {
  color: var(--st-text-primary, #f0f6fc);
}
.sy-text-secondary {
  color: var(--st-text-secondary, #8b949e);
}
svg.sy-wire-icon {
  fill: none !important;
}
</style>
