import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import fg from 'fast-glob'
import {
  expect,
  it,
} from 'vitest'
import en from '../../src/i18n/en_US.json'
import zh from '../../src/i18n/zh_CN.json'

it('defines static UI translation keys across src in both languages', () => {
  const files = fg.sync('src/**/*.{ts,vue}')
  const keys = new Set(files.flatMap((file) => [...readFileSync(resolve(file), 'utf8').matchAll(/\bt\('([^']+)'/g)].map((match) => match[1])))
  const missing = [...keys].filter((key) => !(key in zh) || !(key in en))
  expect(missing).toEqual([])
})

it('keeps zh_CN and en_US dictionary keys aligned', () => {
  expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
})
