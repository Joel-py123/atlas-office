import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { reportReception } from '../bridge/checkpoint.mjs'
import { server } from '../bridge/server.mjs'

// Each run owns the same 32 seat numbers. Only the first has a vault event.
const projects = ['Cove', 'Fern', 'Loft']
function team(name, run = 1, revision = 1) {
  const key = name + '-' + run
  const at = new Date().toISOString()
  return {
    name,
    id: 't3-' + key,
    state: 'running',
    agents: Array.from({ length: 32 }, (_, id) => ({
      id,
      assignmentId: key + '-' + id,
      project: name,
      task: name + ' task ' + id,
      detail: name + ' run ' + run + ' revision ' + revision,
      room: ['review', 'research', 'build', 'debug', 'video'][id % 5],
      assignedBy:
        id < 2 ? undefined : id < 7 ? 0 : 2 + Math.floor((id - 7) / 5),
      status: 'work',
      updatedAt: at,
      ...(name === 'Cove' && id === 7 ? { source: 'vault', sourceAt: at } : {}),
    })),
  }
}

const dir = mkdtempSync(join(tmpdir(), 'atlas-department-map-'))
const events = join(dir, 'office.json')
const directory = join(dir, 'signals')
const app = server({ events, projects, screenshots: directory })
function publish(offices) {
  const snapshot = {
    source: 'T3',
    connected: true,
    coverage: {
      scope: 'swarm',
      activeRuns: offices.filter((o) => o.state === 'running').length,
    },
    updatedAt: new Date().toISOString(),
    agents: [],
    offices,
  }
  writeFileSync(events + '.tmp', JSON.stringify(snapshot))
  renameSync(events + '.tmp', events)
}

async function layout(page, width, height) {
  await page.setViewportSize({ width, height })
  const result = await page.locator('#campus').evaluate((campus) => {
    const markers = [...campus.querySelectorAll('.seat, .reception')]
    const box = campus.getBoundingClientRect()
    return {
      overflow: campus.scrollWidth - campus.clientWidth,
      controls: markers.length,
      clipped: markers.filter((marker) => {
        const r = marker.getBoundingClientRect()
        return (
          r.width <= 0 ||
          r.height <= 0 ||
          r.left < box.left - 1 ||
          r.right > box.right + 1 ||
          (innerWidth >= 1200 && (r.top < 0 || r.bottom > innerHeight))
        )
      }).length,
    }
  })
  assert.equal(result.controls, 99)
  assert(result.overflow <= 1, 'Horizontal scroll at ' + width)
  assert.equal(result.clipped, 0, 'Clipped controls at ' + width)
}

async function measure(page) {
  const renderer = await page.evaluate(() => {
    const gl = document.querySelector('#canvas').getContext('webgl2')
    const debug = gl?.getExtension('WEBGL_debug_renderer_info')
    return debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
  })
  if (
    !renderer ||
    /swiftshader|llvmpipe|software|basic render/i.test(renderer)
  ) {
    console.log('Skipped hardware timing. Renderer', renderer)
    return
  }
  // Count frames during real browser pointer movement, including a refresh.
  // Input latency ends at the next browser frame, not physical scan-out.
  const targets = await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(requestAnimationFrame)
    const points = [...document.querySelectorAll('#campus .seat')].map((el) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      const px = x + width / 2,
        py = y + height / 2
      if (document.elementFromPoint(px, py)?.closest('.seat') !== el)
        throw Error('Seat is obstructed at ' + px + ', ' + py)
      return [px, py]
    })
    const frames = [],
      events = [],
      seen = new Set()
    let active = true
    function tick(time) {
      if (!active) return
      frames.push(time)
      requestAnimationFrame(tick)
    }
    function hover(event) {
      const target = event.target.closest('.seat')
      if (!target) return
      const bays = [...document.querySelectorAll('#campus .bay')]
      seen.add(bays.indexOf(target.closest('.bay')) + '-' + target.dataset.seat)
      const start = event.timeStamp
      requestAnimationFrame(() => events.push(performance.now() - start))
    }
    document.addEventListener('pointermove', hover)
    requestAnimationFrame(tick)
    window.stopSample = () => {
      active = false
      document.removeEventListener('pointermove', hover)
      return { frames, events, seats: seen.size }
    }
    return points
  })
  const refreshed = page.waitForResponse('**/api/office')
  for (const [x, y] of targets) await page.mouse.move(x, y)
  await refreshed
  const { frames, events, seats } = await page.evaluate(async () => {
    await new Promise(requestAnimationFrame)
    return window.stopSample()
  })
  assert.equal(seats, 96, 'Each of the 96 seats must be reachable')
  assert(frames.length > 10 && events.length >= 96)
  const intervals = frames.slice(1).map((time, i) => time - frames[i])
  const p95 = (values) =>
    Math.round(
      values.sort((a, b) => a - b)[Math.ceil(0.95 * values.length) - 1],
    )
  const fps = (1000 * intervals.length) / (frames.at(-1) - frames[0])
  console.log({
    renderer,
    seats,
    frames: frames.length,
    fps: +fps.toFixed(1),
    p95FrameMs: p95(intervals),
    p95PointerToNextFrameMs: p95(events),
  })
  assert(fps >= 30, 'Below 30 FPS while hovering on the campus')
  const map = page.locator('.district-map')
  const yaw = await map.getAttribute('data-yaw')
  await page.mouse.move(900, 600)
  await page.mouse.down()
  await page.evaluate(() => {
    window.turnFrames = []
  })
  await page.mouse.move(1170, 620, { steps: 60 })
  await page.mouse.up()
  const turns = await page.evaluate(() => window.turnFrames)
  assert(turns.length > 10)
  const renderedFPS = (1000 * (turns.length - 1)) / (turns.at(-1) - turns[0])
  console.log(
    '3D campus orbit FPS',
    renderedFPS.toFixed(1),
    'frames drawn',
    turns.length,
  )
  assert(renderedFPS >= 30)
  assert.notEqual(await map.getAttribute('data-yaw'), yaw)
  await page.getByRole('button', { name: 'Reset campus view' }).click()
  await page.waitForFunction(
    (y) => document.querySelector('.district-map').dataset.yaw === y,
    yaw,
  )
  await page.mouse.move(900, 600)
  await page.mouse.wheel(0, -95)
  await page.waitForFunction(
    () => Number(document.querySelector('.district-map').dataset.zoom) > 100,
  )
  await page.getByRole('button', { name: 'Reset campus view' }).click()
}

let browser
try {
  publish(projects.map((name) => team(name)))
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  const url = 'http://127.0.0.1:' + app.address().port
  browser = await chromium.launch({
    channel: 'chromium',
    args: ['--enable-gpu'],
  })
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  })
  await page.addInitScript(() => {
    const clear = WebGL2RenderingContext.prototype.clear
    WebGL2RenderingContext.prototype.clear = function (...args) {
      if (window.turnFrames && this.canvas.classList.contains('courtyard'))
        window.turnFrames.push(performance.now())
      return clear.apply(this, args)
    }
  })
  page.setDefaultTimeout(16000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push([m.location().url, m.text()])
  })
  const campus = page.locator('#campus')
  const panel = page.locator('#panel')
  const bay = (name) => campus.locator('.bay').filter({ hasText: name })
  const seat = (name) => bay(name).locator('.seat[data-seat="7"]')
  const back = () => page.locator('#campus-button').click()
  const working = '.seat[data-status="work"]'
  await page.goto(url + '/#live')
  await campus.locator('canvas.courtyard').waitFor()
  await campus.locator(working).nth(95).waitFor()
  assert.equal(await campus.locator('.bay').count(), 3)
  assert.equal(await campus.locator('.reception:visible').count(), 3)
  assert(await campus.locator('[data-office="hq"]').isVisible())
  for (const name of projects) {
    const ids = await bay(name)
      .locator(working)
      .evaluateAll((els) => els.map((el) => Number(el.dataset.seat)))
    assert.deepEqual(
      ids.sort((a, b) => a - b),
      Array.from({ length: 32 }, (_, i) => i),
    )
  }
  assert.equal(await campus.locator('.media-door').count(), 1)
  assert.equal(await campus.locator('.seat[data-station=video]').count(), 18)
  await campus.locator('.media-door').click()
  assert.equal(await page.locator('.station-member').count(), 18)
  await page.keyboard.press('Escape')
  await campus.locator('button[data-station=review].station').click()
  assert.match(await page.locator('.station-sheet').innerText(), /Verify/)
  assert.equal(await page.locator('.station-member').count(), 21)
  await page.keyboard.press('Escape')
  await layout(page, 1920, 1080)
  await measure(page)
  assert.equal(
    await campus.locator('.signal').count(),
    0,
    'A vault read is not a conversation',
  )
  reportReception(
    {
      events,
      directory,
      officeId: 't3-Cove-1',
      assignmentId: 'Cove-1-7',
      id: 7,
    },
    'to-desk',
  )
  await campus.locator('.signal').click()
  assert.match(await panel.innerText(), /Remy.*Robin/)
  assert.match(await panel.innerText(), /Reception/)
  await back()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await layout(page, 1280, 800)
  const card = page.locator('#reception-card')
  const desks = new Set()
  for (const desk of await campus.locator('.reception').all()) {
    await desk.press('Enter')
    await card.waitFor()
    const text = await card.innerText()
    const matches = projects.filter((name) => text.includes(name))
    assert.equal(matches.length, 1, 'A desk must show exactly one department')
    desks.add(matches[0])
    assert.equal(
      /Remy|Cove task 7/.test(text),
      matches[0] === 'Cove',
      'Only the Cove desk has a confirmed reader',
    )
    await page.keyboard.press('Escape')
    await card.waitFor({ state: 'hidden' })
  }
  assert.deepEqual(desks, new Set(projects))
  // An unchanged feed must not discard the focused route every two seconds.
  await campus.getByRole('button', { name: 'Cove reception' }).click()
  const reader = card.getByRole('button', { name: /Cove task 7/ })
  await reader.focus()
  await page.waitForResponse('**/api/office')
  await page.waitForResponse('**/api/office')
  assert(
    await reader.evaluate((el) => el === document.activeElement),
    'Reception lost keyboard focus during refresh',
  )
  await page.keyboard.press('Enter')
  await panel.getByText('Cove task 7', { exact: true }).waitFor()
  await back()
  await layout(page, 390, 844)
  await seat('Cove').click()
  await panel.getByText('Cove task 7', { exact: true }).waitFor()
  assert.match(await panel.innerText(), /Obsidian vault/)
  await back()
  await page.setViewportSize({ width: 1280, height: 800 })
  for (const name of ['Fern', 'Loft']) {
    await seat(name).press('Enter')
    await panel.getByText(name + ' task 7', { exact: true }).waitFor()
    const details = await panel.innerText()
    assert.match(details, /Assigned by/)
    assert(details.includes(name + ' task 2'))
    assert(!details.includes('Obsidian vault'))
    for (const other of projects.filter((p) => p !== name))
      assert(!details.includes(other))
    if (name === 'Fern') await back()
  }
  const face = await panel.locator('h1').innerText()
  const receipt = await panel.locator('.receipt').innerText()
  await page.locator('#follow').click()
  publish([team('Loft', 1, 2), team('Fern')])
  await panel.getByText('Loft run 1 revision 2', { exact: true }).waitFor()
  const queued = { ...team('Cove', 2), state: 'queued' }
  publish([queued, team('Fern'), team('Loft', 1, 3)])
  await panel.getByText('Loft run 1 revision 3', { exact: true }).waitFor()
  assert.equal(await panel.locator('h1').innerText(), face)
  assert.equal(await panel.locator('.receipt').innerText(), receipt)
  assert.match(await panel.locator('#follow').innerText(), /Stop following/)
  await back()
  await bay('Cove')
    .filter({ hasText: /queued/i })
    .waitFor()
  assert.equal(await bay('Cove').locator(working).count(), 0)
  assert.equal(await campus.locator(working).count(), 64)
  publish([team('Cove', 2), team('Loft', 1, 3), team('Fern')])
  assert.equal(await campus.locator('.signal').count(), 0)
  await seat('Cove').click()
  await panel.getByText('Cove run 2 revision 1', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Passed 96 seats, 3 desks, keyboard, reduced motion, narrow layout, scoped evidence, queue and replacement.',
  )
} finally {
  await browser?.close()
  app.close()
  rmSync(dir, { recursive: true, force: true })
}
