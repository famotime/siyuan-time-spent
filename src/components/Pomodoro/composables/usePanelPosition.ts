import {
  onMounted,
  onUnmounted,
  ref,
  type Ref,
} from 'vue'

export function clampPanelCoords(
  rawLeft: number,
  rawTop: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 8,
): { left: number; top: number } {
  const maxX = Math.max(margin, viewportWidth - width - margin)
  const maxY = Math.max(margin, viewportHeight - height - margin)
  return {
    left: Math.max(margin, Math.min(maxX, Math.round(rawLeft))),
    top: Math.max(margin, Math.min(maxY, Math.round(rawTop))),
  }
}

export function usePanelPosition(
  cardEl: Ref<HTMLElement | null>,
  anchorEl: Ref<HTMLElement | null>,
  isOpen: Ref<boolean>,
) {
  const positionStyle = ref<Record<string, string>>({
    right: '16px',
    bottom: '40px',
  })
  const customPosition = ref<{ left: number; top: number } | null>(null)
  const isDragging = ref(false)
  let dragStartPointerX = 0
  let dragStartPointerY = 0
  let dragStartLeft = 0
  let dragStartTop = 0

  function applyFixedCoords(left: number, top: number, widthValue: string) {
    positionStyle.value = {
      left: `${left}px`,
      top: `${top}px`,
      width: widthValue,
      maxHeight: 'calc(100vh - 16px)',
      bottom: 'auto',
      right: 'auto',
    }
  }

  function onPanelPointerMove(e: PointerEvent) {
    if (!isDragging.value || !cardEl.value) return
    e.preventDefault()
    const rect = cardEl.value.getBoundingClientRect()
    const width = rect.width || 360
    const height = rect.height || 400
    const coords = clampPanelCoords(
      dragStartLeft + (e.clientX - dragStartPointerX),
      dragStartTop + (e.clientY - dragStartPointerY),
      width,
      height,
      window.innerWidth,
      window.innerHeight,
    )
    customPosition.value = coords
    applyFixedCoords(coords.left, coords.top, `${width}px`)
  }

  function onPanelPointerUp() {
    if (!isDragging.value) return
    isDragging.value = false
    window.removeEventListener('pointermove', onPanelPointerMove)
    window.removeEventListener('pointerup', onPanelPointerUp)
    window.removeEventListener('pointercancel', onPanelPointerUp)
  }

  function handleHeaderDragStart(e: PointerEvent) {
    if (e.button !== 0 && e.button !== undefined) return
    if (!cardEl.value) return
    const rect = cardEl.value.getBoundingClientRect()
    isDragging.value = true
    dragStartPointerX = e.clientX
    dragStartPointerY = e.clientY
    dragStartLeft = rect.left
    dragStartTop = rect.top

    window.addEventListener('pointermove', onPanelPointerMove)
    window.addEventListener('pointerup', onPanelPointerUp)
    window.addEventListener('pointercancel', onPanelPointerUp)
  }

  function reposition() {
    if (!isOpen.value) return
    if (customPosition.value && cardEl.value) {
      const rect = cardEl.value.getBoundingClientRect()
      const width = rect.width || 360
      const height = rect.height || 400
      const coords = clampPanelCoords(
        customPosition.value.left,
        customPosition.value.top,
        width,
        height,
        window.innerWidth,
        window.innerHeight,
      )
      customPosition.value = coords
      applyFixedCoords(coords.left, coords.top, `${Math.min(360, window.innerWidth - 16)}px`)
      return
    }
    if (!anchorEl.value) return
    const anchor = anchorEl.value.getBoundingClientRect()
    const viewport = window.visualViewport
    const width = viewport?.width ?? window.innerWidth
    const height = viewport?.height ?? window.innerHeight
    const offsetX = viewport?.offsetLeft ?? 0
    const offsetY = viewport?.offsetTop ?? 0
    const margin = 16
    const panelWidth = Math.max(0, Math.min(360, width - margin * 2))
    const left = Math.max(
      offsetX + margin,
      Math.min(anchor.right - panelWidth, offsetX + width - panelWidth - margin),
    )
    const above = anchor.top - offsetY - margin - 8
    const below = offsetY + height - anchor.bottom - margin - 8
    const useAbove = above >= below
    const available = Math.max(0, Math.max(above, below))
    const base = {
      left: `${left}px`,
      width: `${panelWidth}px`,
      maxHeight: `${available}px`,
    }
    positionStyle.value = useAbove
      ? { ...base, bottom: `${offsetY + height - anchor.top + 8}px`, top: 'auto' }
      : { ...base, top: `${anchor.bottom + 8}px`, bottom: 'auto' }
  }

  onMounted(() => {
    window.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('scroll', reposition)
  })

  onUnmounted(() => {
    window.removeEventListener('resize', reposition)
    window.visualViewport?.removeEventListener('resize', reposition)
    window.visualViewport?.removeEventListener('scroll', reposition)
    window.removeEventListener('pointermove', onPanelPointerMove)
    window.removeEventListener('pointerup', onPanelPointerUp)
    window.removeEventListener('pointercancel', onPanelPointerUp)
  })

  return {
    positionStyle,
    isDragging,
    handleHeaderDragStart,
    reposition,
  }
}
