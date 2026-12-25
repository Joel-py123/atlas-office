import { chromium } from 'playwright'
import { server } from '../bridge/server.mjs'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { demo, roster, names, rank } from '../src/data.js'
const app = server()
app.listen(0, '127.0.0.1')
await once(app, 'listening')
const agentURL = 'http://127.0.0.1:' + app.address().port
let b
try {
  assert.equal(new Set(names).size, 35)
  for (let s = 0; s < 5; s++) {
    const a = demo(s)
    assert.deepEqual(
      a.slice(32, 34).map((r) => r.status),
      ['idle', 'idle'],
    )
    assert.deepEqual(
      ['chief', 'lead', 'worker'].map(
        (k) => a.slice(0, 32).filter((p) => rank(p.id) === k).length,
      ),
      [2, 5, 25],
    )
  }
  assert.equal(roster([], true)[0].status, 'unknown')
  assert.deepEqual(
    [3, 4, 0].map((i) => demo(i)[10].project),
    ['Grove', 'Orbit', ''],
  )
  b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({
    viewport: { width: 1180, height: 740 },
    reducedMotion: 'reduce',
  })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.goto(agentURL + '/#demo')
  p.setDefaultTimeout(16000)
  await p.locator('#loading').waitFor({ state: 'hidden' })
  const click = async (selector) => p.locator(selector).click()
  const text = async (s) => p.locator(s).innerText()
  await click('.exchange[title*="Remy"]')
  assert.equal(await p.locator('.conversation').count(), 2)
  assert.match(
    await p.locator('.conversation').first().innerText(),
    /Robin → Remy/,
  )
  await click('#close')
  const pt = await p
    .locator('#exchanges path')
    .first()
    .evaluate((path) => {
      for (let i = 2; i < 9; i++) {
        const { x, y } = path.getPointAtLength((path.getTotalLength() * i) / 10)
        if (document.elementFromPoint(x, y) === path) return { x, y }
      }
    })
  assert(pt, 'Exchange arc can be clicked')
  await p.mouse.click(pt.x, pt.y)
  assert.equal(await text('#panel h1'), 'Exchange')
  await click('#close')
  await p.getByRole('button', { name: 'AI Brain', exact: true }).click()
  await click('[data-id="34"]')
  assert.match(await text('#panel'), /AI Brain receptionist/)
  await click('#close')
  await click('#roster')
  await click('#assignments summary')
  await click('[data-child="12"]')
  assert.match(await text('#panel'), /Assigned by/)
  await click('#close')
  await click('#tour')
  assert.match(await text('#notice'), /rests/)
  await click('#tour')
  assert.match(await text('#notice'), /retrieve/)
  await click('#home')
  await click('#demo')
  await click('[data-office="hq"]')
  await click('#roster')
  assert.equal(await p.locator('.row').count(), 35)
  await click('[data-id="32"]')
  assert.match(await text('#panel'), /Cross-project coordination/)
  await click('#back')
  await p.locator('input').fill('Date picker')
  await click('.row:visible')
  await p.locator('details').click()
  await p.waitForFunction(
    () =>
      [...document.images].length === 2 &&
      [...document.images].every((i) => i.naturalWidth === 720),
  )
  await click('#close')
  await p.getByRole('button', { name: 'Research', exact: true }).click()
  assert.equal(await p.locator('.row').count(), 3)
  await click('[data-id="7"]')
  assert.match(await text('#panel'), /Obsidian vault/)
  await click('#follow')
  await click('#back')
  await click('#home')
  await click('#next')
  await click('#roster')
  await click('[data-id="9"]')
  assert.match(await text('#panel'), /Find policy/)
  await click('#live')
  await p.getByText(/No feed configured/).waitFor()
  await click('#roster')
  assert.equal(
    await p.locator('.row').filter({ hasText: 'Unconfirmed' }).count(),
    33,
  )
  let replacement = false
  await p.route('**/api/office', (route) =>
    route.fulfill({
      json: {
        source: 'T3',
        connected: true,
        updatedAt: new Date().toISOString(),
        coverage: {
          scope: 'active',
          runningChildren: 25,
          waitingChildren: 0,
          recent: [],
        },
        agents: Array.from({ length: 32 }, (_, id) => ({
          id,
          project: 'Grove',
          room: 'build',
          task: 'Sample ' + id,
          status: 'work',
          occupant: replacement && id === 7 ? 'next' : String(id),
        })),
      },
    }),
  )
  await click('#live')
  await p.locator('#notice').filter({ hasText: '25 helpers' }).waitFor()
  await click('#notice')
  assert.equal(
    await p.locator('.row').filter({ hasText: 'Working' }).count(),
    32,
  )
  await click('[data-id="7"]')
  await click('#follow')
  replacement = true
  await p.locator('h1').filter({ hasText: 'People' }).waitFor()
  assert.equal(await p.locator('#follow').count(), 0)
  await p.setViewportSize({ width: 390, height: 844 })
  await click('#demo')
  await click('[data-office="hq"]')
  await click('#roster')
  await click('[data-id="33"]')
  assert.match(await text('#panel h1'), /Opus/)
  await click('#close')
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log(
    'Passed desktop, mobile, selection, comparison, role counts, transfer, full room, seat replacement, unavailable feed and reduced motion.',
  )
} finally {
  await b?.close()
  app.close()
}
