import { chromium } from 'playwright'
import { officeMotion } from './motion.mjs'
import { swipeCheck } from './swipe.mjs'
import { once } from 'node:events'
import { server } from '../bridge/server.mjs'
import assert from 'node:assert/strict'

const app = server()
app.listen(0, '127.0.0.1')
await once(app, 'listening')
let browser
try {
  browser = await chromium.launch({
    channel: 'chromium',
    args: ['--enable-gpu'],
  })
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    hasTouch: true,
    reducedMotion: 'no-preference',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:' + app.address().port + '/#demo')
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 15000 })
  const graphics = await page.evaluate(() => {
    const gl = document.querySelector('#canvas').getContext('webgl2')
    return gl.getParameter(
      gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL,
    )
  })
  console.log(graphics)
  await page.waitForTimeout(1000)
  await swipeCheck(page)
  const result = await page.evaluate(officeMotion)
  console.log(result)
  assert.deepEqual(errors, [])
  assert(
    result.fps >= 30 && result.orbitFps >= 30,
    'Below 30 FPS during camera motion or interaction',
  )
  assert(
    result.p95Ms <= 34,
    'More than 5% of frame intervals exceeded the 30 FPS target',
  )
} finally {
  await browser?.close()
  app.close()
}
