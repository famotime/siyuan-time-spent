import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
import postcssConfig from '../postcss.config.js'

async function compileIndexCss() {
  const indexCssPath = resolve(__dirname, '../src/index.css')
  const raw = readFileSync(indexCssPath, 'utf8')
  const result = await postcss(postcssConfig.plugins).process(raw, {
    from: indexCssPath,
  })
  return result.css
}

describe('CSS 宿主隔离（Tailwind utilities 作用域）', () => {
  it('所有 @layer utilities 规则均被限定在插件根容器内，不会生成全局 .table / .block / .flex 等裸规则', async () => {
    const css = await compileIndexCss()
    const root = postcss.parse(css)
    const utilitySelectors: string[] = []

    root.walkAtRules('layer', (layerRule) => {
      if (layerRule.params.trim() !== 'utilities' || !layerRule.nodes?.length) return
      layerRule.walkRules((rule) => {
        utilitySelectors.push(rule.selector)
      })
    })

    expect(utilitySelectors.length).toBeGreaterThan(0)
    for (const selector of utilitySelectors) {
      expect(selector).not.toContain('.table')
      const parts = postcss.list.comma(selector)
      for (const part of parts) {
        expect(part).toMatch(/^:where\(/)
      }
    }
  })

  it('思源文档中的 .protyle-wysiwyg .table 不会被插件的 .table 工具类命中，插件内部工具类仍可命中自身容器与子孙元素', async () => {
    const css = await compileIndexCss()
    const root = postcss.parse(css)

    let tableRuleSelector = ''
    let flexRuleSelector = ''
    root.walkAtRules('layer', (layerRule) => {
      if (layerRule.params.trim() !== 'utilities' || !layerRule.nodes?.length) return
      layerRule.walkRules((rule) => {
        if (!tableRuleSelector && rule.selector.includes('.table')) {
          tableRuleSelector = rule.selector
        }
        if (!flexRuleSelector && rule.selector.includes('is(.flex)')) {
          flexRuleSelector = rule.selector
        }
      })
    })

    document.body.innerHTML = `
      <div class="protyle-wysiwyg">
        <div data-node-id="20261208-table" data-type="NodeTable" class="table">
          <div><table><tbody><tr><td>cell</td></tr></tbody></table></div>
        </div>
        <div class="block flex hidden container"></div>
      </div>
      <div class="time-spent-dashboard flex">
        <div class="flex child-node"></div>
      </div>
      <div class="sy-floating-tooltip flex"></div>
    `

    const hostTable = document.querySelector('.protyle-wysiwyg .table')!
    const hostGeneric = document.querySelector('.protyle-wysiwyg .block')!
    const dashboardRoot = document.querySelector('.time-spent-dashboard')!
    const dashboardChild = document.querySelector('.time-spent-dashboard .child-node')!
    const floatingTooltip = document.querySelector('.sy-floating-tooltip')!

    if (tableRuleSelector) {
      expect(hostTable.matches(tableRuleSelector)).toBe(false)
    }
    expect(flexRuleSelector).not.toBe('')
    expect(hostGeneric.matches(flexRuleSelector)).toBe(false)
    expect(dashboardRoot.matches(flexRuleSelector)).toBe(true)
    expect(dashboardChild.matches(flexRuleSelector)).toBe(true)
    expect(floatingTooltip.matches(flexRuleSelector)).toBe(true)
  })
})
