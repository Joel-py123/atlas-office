// OrbitControls owns the entire stage. Allow presses to start on a room
// or person tag while preserving its normal button and keyboard actions.
export function bindSwipe(stage, controls) {
  const active = new Map()
  let suppressClick = false
  let lastTap

  function track(event) {
    const origin = active.get(event.pointerId)
    if (!origin) return
    // Measure maximum travel. A drag can return to its starting point.
    if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 5)
      suppressClick = true
  }
  stage.addEventListener('pointerdown', (event) => {
    suppressClick = active.size > 0
    lastTap = null
    active.set(event.pointerId, { x: event.clientX, y: event.clientY })

    // OrbitControls captures on the stage first. Return capture to the
    // original child so that release reaches the canvas or button.
    const target = event.target.closest('button,canvas,#exchanges path')
    if (target && event.isTrusted) target.setPointerCapture(event.pointerId)
  })
  stage.addEventListener('pointermove', track, true)
  stage.addEventListener(
    'pointerup',
    (event) => {
      track(event)
      const pressed = active.delete(event.pointerId)
      if (pressed && !suppressClick && event.button === 0) lastTap = event
    },
    true,
  )
  stage.addEventListener(
    'pointercancel',
    (event) => {
      active.delete(event.pointerId)
      suppressClick = true
    },
    true,
  )
  stage.addEventListener(
    'click',
    (event) => {
      if (!suppressClick || !event.detail) return
      event.preventDefault()
      event.stopPropagation()
    },
    true,
  )

  // OrbitControls treats all wheels as vertical zoom. Handle horizontal
  // trackpad gestures before its listener while leaving pinch-zoom alone.
  stage.addEventListener(
    'wheel',
    (event) => {
      if (!controls.enabled || !controls.enableRotate || event.ctrlKey) return
      const unit = event.deltaMode
      const dx = event.deltaX || (event.shiftKey ? event.deltaY : 0)
      if (!dx || (!event.shiftKey && Math.abs(dx) <= Math.abs(event.deltaY)))
        return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (active.size) return
      const height = stage.clientHeight
      if (!height) return
      const scale = unit === 1 ? 16 : unit === 2 ? height : 1
      controls.dispatchEvent({ type: 'start' })
      controls.rotateLeft(
        (-2 * Math.PI * dx * scale * controls.rotateSpeed) / height,
      )
      controls.dispatchEvent({ type: 'end' })
    },
    { capture: true, passive: false },
  )
  return (event) => event === lastTap
}
