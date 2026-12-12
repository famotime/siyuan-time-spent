import { describe, expect, it } from 'vitest'
import { clampPanelCoords } from '../../src/components/Pomodoro/composables/usePanelPosition'

describe('clampPanelCoords', () => {
  it('将面板坐标夹紧在视口 8px 安全边距内', () => {
    expect(clampPanelCoords(-50, -10, 360, 400, 1200, 800)).toEqual({ left: 8, top: 8 })
    expect(clampPanelCoords(1000, 700, 360, 400, 1200, 800)).toEqual({ left: 832, top: 392 })
    expect(clampPanelCoords(300, 200, 360, 400, 1200, 800)).toEqual({ left: 300, top: 200 })
  })

  it('视口小于面板尺寸时退回安全左上角 minX/minY', () => {
    expect(clampPanelCoords(100, 100, 360, 400, 300, 300)).toEqual({ left: 8, top: 8 })
  })
})
