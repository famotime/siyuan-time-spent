import tailwindcss from '@tailwindcss/postcss'
import autoprefixer from 'autoprefixer'
import postcss from 'postcss'

const PLUGIN_SCOPE = ':where(.siyuan-time-spent-app, .time-spent-dashboard, .plugin-time-spent-status-item, .st-pomo-ui, .siyuan-pomodoro-mini-fallback-host, .sy-floating-tooltip, .sy-summary-modal-mask)'

function scopeSelector(selector) {
  const match = selector.match(/^(.*?)(::[a-zA-Z-]+)$/)
  const base = match ? match[1].trim() : selector.trim()
  const pseudoElement = match ? match[2] : ''

  if (!base) {
    return `${PLUGIN_SCOPE}${pseudoElement}, ${PLUGIN_SCOPE} ${pseudoElement}`
  }
  return `${PLUGIN_SCOPE}:is(${base})${pseudoElement}, ${PLUGIN_SCOPE} ${base}${pseudoElement}`
}

function hasRuleOrKeyframesAncestor(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'rule') return true
    if (parent.type === 'atrule' && /keyframes$/i.test(parent.name)) return true
  }
  return false
}

const scopeTailwindUtilities = () => ({
  postcssPlugin: 'scope-tailwind-utilities',
  Once(root) {
    root.walkAtRules('layer', (layerRule) => {
      if (layerRule.params.trim() !== 'utilities' || !layerRule.nodes?.length) {
        return
      }
      layerRule.walkRules((rule) => {
        if (hasRuleOrKeyframesAncestor(rule)) return
        const parts = postcss.list.comma(rule.selector)
        rule.selector = parts.map(scopeSelector).join(', ')
      })
    })
  },
})
scopeTailwindUtilities.postcss = true

export default {
  plugins: [
    tailwindcss(),
    scopeTailwindUtilities(),
    autoprefixer(),
  ],
}
