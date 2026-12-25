import assert from 'node:assert/strict'

// Use trusted events. The synthetic orbit loop alone misses hit testing,
// pointer capture, mixed input and drags that finish back at the starting point.
export async function swipeCheck(page) {
  const marker = page.locator('.room').first()
  await marker.waitFor({ state: 'visible' })
  const panel = page.locator('#panel')
  const bounds = await marker.boundingBox()
  const x = Math.round(bounds.x + bounds.width / 2)
  const y = Math.round(bounds.y + bounds.height / 2)
  const latency = []
  const queue = []
  async function motion(type, send) {
    await page.evaluate((type) => {
      const marker = document.querySelector('.room')
      window.motionResult = new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), 2000)
        function measure(event) {
          if (!event.isTrusted) return
          const queued = performance.now() - event.timeStamp
          const transform = marker.style.transform
          const before = marker.getBoundingClientRect().x
          function check() {
            const ms = performance.now() - event.timeStamp
            const dx = marker.getBoundingClientRect().x - before
            if (
              !marker.hidden &&
              marker.style.transform !== transform &&
              Math.abs(dx) >= 1
            ) {
              clearTimeout(timer)
              resolve({ ms, dx, queued })
            } else if (ms > 750) resolve({ ms, dx: 0, queued })
            else requestAnimationFrame(check)
          }
          requestAnimationFrame(check)
        }
        window.addEventListener(type, measure, { once: true, capture: true })
      })
    }, type)
    await send()
    const result = await page.evaluate(() => window.motionResult)
    assert(result, 'No trusted input or frame within two seconds')
    latency.push(Math.round(result.ms))
    queue.push(Math.round(result.queued))
    return result.dx
  }

  await page.mouse.move(x, y)
  await page.mouse.down()
  let previous = 0
  for (let i = 0; i < 12; i++) {
    const dx = await motion('pointermove', () =>
      page.mouse.move(x + (i % 2 === 0 ? 56 : 0), y),
    )
    assert(
      Math.abs(dx) > 5,
      'Horizontal drag starting on a label did not move the camera',
    )
    if (i) assert(previous * dx < 0, 'Camera did not follow swipe reversal')
    previous = dx
  }
  await page.mouse.up()
  assert(await panel.isHidden(), 'Returning to the drag origin opened a label')
  const left = await motion('wheel', () => page.mouse.wheel(-72, 0))
  const right = await motion('wheel', () => page.mouse.wheel(72, 0))
  assert(
    left * right < 0,
    'Horizontal wheel motion should move the camera in both directions',
  )
  const touch = await page.context().newCDPSession(page)
  const finger = (type, offset = 0) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: x + offset, y, id: 1 }],
    })
  try {
    await finger('touchStart')
    const before = await motion('pointermove', () => finger('touchMove', 56))
    const after = await motion('pointermove', () => finger('touchMove', 0))
    assert(before * after < 0, 'Touch swipe reversal did not move the camera')
    await finger('touchEnd')
    assert(
      await panel.isHidden(),
      'Touch drag ending over the label opened its panel',
    )
  } finally {
    await touch.detach()
  }
  await marker.click()
  assert(
    await panel.isVisible(),
    'An ordinary click on the label should still work',
  )
  await page.locator('#home').click()
  await page.waitForTimeout(400)
  const sorted = [...latency].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  const dispatchToMarker = latency.map((ms, i) => ms - queue[i])
  console.log({
    swipeToMarkerMs: latency,
    preDispatchMs: queue,
    maxDispatchToMarkerMs: Math.max(...dispatchToMarker),
    medianMs: median,
  })
  // Event timestamps include the browser's input queue. Keep that visible
  // separately from the work the office controls once the event arrives.
  assert(
    median <= 34 && Math.max(...dispatchToMarker) < 50 && sorted.at(-1) < 100,
    'Slow input to projected marker response',
  )
}
