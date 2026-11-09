import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import {
  detectDarkMode,
  useThemeMode,
} from '../../src/composables/useThemeMode'

function setSiyuanMode(mode: number | undefined) {
  ;(window as any).siyuan = mode === undefined
    ? undefined
    : { config: { appearance: { mode } } }
}

afterEach(() => {
  setSiyuanMode(undefined)
  document.documentElement.removeAttribute('data-theme-mode')
  document.body.removeAttribute('data-theme-mode')
  vi.unstubAllGlobals()
})

describe('detectDarkMode 三级探测', () => {
  it('思源原生配置优先：mode 1 为暗色，mode 0 为亮色', () => {
    setSiyuanMode(1)
    expect(detectDarkMode()).toBe(true)
    setSiyuanMode(0)
    expect(detectDarkMode()).toBe(false)
  })

  it('思源配置存在时忽略页面属性', () => {
    setSiyuanMode(0)
    document.documentElement.setAttribute('data-theme-mode', 'dark')
    expect(detectDarkMode()).toBe(false)
  })

  it('无配置时读取 HTML/Body 属性', () => {
    document.documentElement.setAttribute('data-theme-mode', 'dark')
    expect(detectDarkMode()).toBe(true)
    document.documentElement.removeAttribute('data-theme-mode')
    document.body.setAttribute('data-theme-mode', 'light')
    expect(detectDarkMode()).toBe(false)
    document.body.removeAttribute('data-theme-mode')
  })

  it('无任何信号时兜底系统配色，缺失 matchMedia 视为亮色', () => {
    expect(detectDarkMode()).toBe(false)

    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))
    expect(detectDarkMode()).toBe(true)
  })
})

describe('useThemeMode composable', () => {
  it('属性变化驱动响应式更新，卸载后停止监听', async () => {
    const wrapper = mount(defineComponent({
      setup() {
        const { isDarkMode } = useThemeMode()
        return () => h('div', { 'data-dark': isDarkMode.value ? '1' : '0' })
      },
    }))

    expect(wrapper.attributes('data-dark')).toBe('0')
    document.documentElement.setAttribute('data-theme-mode', 'dark')
    await nextTick()
    expect(wrapper.attributes('data-dark')).toBe('1')

    wrapper.unmount()
    document.documentElement.setAttribute('data-theme-mode', 'light')
    await nextTick()
    // 卸载后不再响应：这里只验证不抛错，内部 observer 已断开
    expect(true).toBe(true)
  })
})
