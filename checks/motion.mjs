// Run in a foreground, motion-enabled browser via page.evaluate(officeMotion).
// Exercise the actual canvas, its controls and the details panel in one pass.
export async function officeMotion() {
  const box = document.querySelector('#canvas')
  const frames = []
  const gestures = []
  const next = () => new Promise(requestAnimationFrame)
  const frame = async () => {
    await next()
    const time = performance.now()
    frames.push(time - last)
    last = time
  }
  let last = performance.now()
  const send = (type, x, y) =>
    box.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: x,
        clientY: y,
      }),
    )
  const start = performance.now()
  const marker = document.querySelector('.room')
  const initial = marker.getBoundingClientRect()
  let distance = 0
  send('pointerdown', 380, 380)
  while (last - start < 2400) {
    const t = ((last - start) / 2400) * Math.PI * 2
    send('pointermove', 380 + 220 * Math.sin(t), 380 + 70 * Math.sin(2 * t))
    await frame()
    const current = marker.getBoundingClientRect()
    if (!marker.hidden)
      distance = Math.max(
        distance,
        Math.hypot(current.x - initial.x, current.y - initial.y),
      )
  }
  send('pointerup', 380, 380)
  const end = last
  if (!document.querySelector('#panel').hidden)
    throw Error('A returning swipe selected a room')
  if (distance < 40) throw Error('Drag did not move the camera')
  const orbitFrames = frames.length
  for (let n = 0; n < 20; n++) {
    box.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        clientX: 480,
        clientY: 360,
        deltaY: n < 10 ? -40 : 40,
        cancelable: true,
      }),
    )
    await frame()
  }
  for (const selector of [
    '#roster',
    '[data-id="7"]',
    '#home',
    '#plus',
    '#minus',
    '#home',
  ]) {
    const t = performance.now()
    document.querySelector(selector).click()
    await frame()
    if (
      selector.includes('data-id') &&
      (document.querySelector('#panel').hidden ||
        document.querySelector('#panel h1').textContent !== 'Remy')
    )
      throw Error('Selection failed')
    gestures.push(Math.round(last - t))
    while (last - t < 900) await frame()
  }
  const elapsed = last - start
  const times = frames.sort((a, b) => a - b)
  return {
    orbitFps: +((1000 * orbitFrames) / (end - start)).toFixed(1),
    fps: +((1000 * frames.length) / elapsed).toFixed(1),
    p95Ms: Math.round(times[Math.floor(times.length * 0.95)]),
    over50ms: times.filter((t) => t > 50).length,
    frames: frames.length,
    nextFrameMs: gestures,
  }
}
