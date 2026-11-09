import {
  getCurrentInstance,
  onMounted,
  onUnmounted,
  ref,
  type Ref,
} from 'vue'

/**
 * 三级主题探测：思源原生配置 → HTML/Body 的 data-theme-mode 属性 → 系统配色兜底。
 * 纯函数导出，供非组件环境（main.ts 等）复用同一探测口径。
 */
export function detectDarkMode(): boolean {
  // 1. 优先读取思源原生配置
  const siyuanMode = (window as any).siyuan?.config?.appearance?.mode
  if (siyuanMode !== undefined) {
    return siyuanMode === 1
  }
  // 2. 读取 HTML / Body 属性
  const htmlTheme = document.documentElement.getAttribute('data-theme-mode')
  const bodyTheme = document.body.getAttribute('data-theme-mode')
  if (htmlTheme === 'dark' || bodyTheme === 'dark') {
    return true
  }
  if (htmlTheme === 'light' || bodyTheme === 'light') {
    return false
  }
  // 3. 兜底系统配色
  return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
}

export interface ThemeModeBinding {
  isDarkMode: Ref<boolean>
  /** 手动停止监听（组件卸载时自动调用） */
  stopWatching: () => void
}

/**
 * 明暗主题感知 composable：统一此前 Dashboard/Charts 各自维护的
 * 三级探测 + 双节点 MutationObserver，组件卸载自动断开。
 */
export function useThemeMode(): ThemeModeBinding {
  const isDarkMode = ref(detectDarkMode())
  let observer: MutationObserver | null = null

  const startWatching = () => {
    if (observer) return
    observer = new MutationObserver(() => {
      isDarkMode.value = detectDarkMode()
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme-mode', 'class'],
    })
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-theme-mode', 'class'],
    })
  }

  const stopWatching = () => {
    observer?.disconnect()
    observer = null
  }

  if (getCurrentInstance()) {
    onMounted(startWatching)
    onUnmounted(stopWatching)
  } else {
    startWatching()
  }

  return { isDarkMode, stopWatching }
}
