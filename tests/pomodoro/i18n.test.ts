import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import fg from 'fast-glob'
import {
  expect,
  it,
  vi,
} from 'vitest'
import en from '../../src/i18n/en_US.json'
import zh from '../../src/i18n/zh_CN.json'
import { destroyI18n, initI18n } from '../../src/i18n'

it('defines static UI translation keys across src in both languages', () => {
  const files = fg.sync('src/**/*.{ts,vue}')
  const keys = new Set(files.flatMap((file) => [...readFileSync(resolve(file), 'utf8').matchAll(/\bt\('([^']+)'/g)].map((match) => match[1])))
  const missing = [...keys].filter((key) => !(key in zh) || !(key in en))
  expect(missing).toEqual([])
})

it('keeps zh_CN and en_US dictionary keys aligned', () => {
  expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
})

it('destroyI18n cleans up the window focus listener registered by initI18n', () => {
  const addSpy = vi.spyOn(window, 'addEventListener')
  const removeSpy = vi.spyOn(window, 'removeEventListener')

  initI18n('auto')
  const addedFocus = addSpy.mock.calls.filter(([type]) => type === 'focus')
  expect(addedFocus.length).toBeGreaterThan(0)

  destroyI18n()
  const removedFocus = removeSpy.mock.calls.filter(([type]) => type === 'focus')
  expect(removedFocus.length).toBeGreaterThan(0)
  expect(removedFocus.some(([, fn]) => addedFocus.some(([, afn]) => afn === fn))).toBe(true)

  addSpy.mockRestore()
  removeSpy.mockRestore()
})
