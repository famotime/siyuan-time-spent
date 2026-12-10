<template>
  <span
    v-if="device === 'desktop' || device === 'mobile'"
    class="device-badge inline-flex items-center gap-1 shrink-0 select-none"
    :class="badgeClass"
    :title="label"
  >
    <!-- Lucide Monitor / Smartphone paths (ISC), stroke aligned with sy-wire-icon -->
    <svg
      class="sy-wire-icon"
      :class="iconSizeClass"
      style="fill: none !important;"
      viewBox="0 0 24 24"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <template v-if="device === 'desktop'">
        <rect width="20" height="14" x="2" y="3" rx="2" />
        <line x1="8" x2="16" y1="21" y2="21" />
        <line x1="12" x2="12" y1="17" y2="21" />
      </template>
      <template v-else>
        <rect width="14" height="20" x="5" y="2" rx="2" ry="2" />
        <path d="M12 18h.01" />
      </template>
    </svg>
    <span v-if="showLabel" class="leading-none">{{ label }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { t } from '../../i18n'

const props = withDefaults(
  defineProps<{
    device?: 'desktop' | 'mobile' | null
    /** list: 列表轻量色标；on-block: 彩色色块上的白描边；tooltip: 悬浮窗图标+文案 */
    variant?: 'list' | 'on-block' | 'tooltip'
    showLabel?: boolean
  }>(),
  {
    device: null,
    variant: 'list',
    showLabel: false,
  }
)

const label = computed(() => {
  if (props.device === 'mobile') return t('deviceMobile')
  if (props.device === 'desktop') return t('deviceDesktop')
  return ''
})

const badgeClass = computed(() => {
  if (props.variant === 'on-block') {
    return 'text-white/90 drop-shadow'
  }
  if (props.variant === 'tooltip') {
    return props.device === 'mobile'
      ? 'text-purple-300'
      : 'text-sky-300'
  }
  // list：跟随 data-theme-mode，避免 light 下 *-400 在 elevated 底上对比过低
  return props.device === 'mobile'
    ? 'px-1 py-0.5 rounded device-badge--list device-badge--mobile'
    : 'px-1 py-0.5 rounded device-badge--list device-badge--desktop'
})

const iconSizeClass = computed(() => {
  if (props.variant === 'tooltip') return 'w-3.5 h-3.5'
  if (props.variant === 'on-block') return 'w-3 h-3'
  return 'w-3 h-3'
})
</script>

<style scoped>
/* 列表色标跟随 data-theme-mode（与 --st-* 一致：默认暗色，light 提高对比） */
.device-badge--list.device-badge--desktop {
  background-color: rgba(14, 165, 233, 0.15);
  color: #38bdf8;
}

.device-badge--list.device-badge--mobile {
  background-color: rgba(168, 85, 247, 0.15);
  color: #c084fc;
}

:global([data-theme-mode="light"]) .device-badge--list.device-badge--desktop {
  background-color: color-mix(in srgb, #0284c7 12%, transparent);
  color: #0369a1;
}

:global([data-theme-mode="light"]) .device-badge--list.device-badge--mobile {
  background-color: color-mix(in srgb, #9333ea 12%, transparent);
  color: #7e22ce;
}
</style>
