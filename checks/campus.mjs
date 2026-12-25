import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { server } from '../bridge/server.mjs'

// Drive the actual loopback bridge through a disposable, fictional event file.
// All three teams deliberately reuse the same local seats and report endpoints.
const dir = mkdtempSync(join(tmpdir(), 'atlas-campus-'))
const events = join(dir, 'office.json')
const app = server({ events })
const teams = ['Birch', 'Cedar', 'Maple']
function office(name, state = 'running', revision = 1) {
  const id = 'atlas-' + 'abc'[teams.indexOf(name)].repeat(32)
  const at = new Date().toISOString()
  const agents = []
  if (state === 'running') {
    for (const seat of [
      2,
      3,
      4,
      ...Array.from({ length: 15 }, (_, i) => 7 + i),
    ]) {
      agents.push({
        id: seat,
        assignmentId: id + '-' + seat,
        project: name,
        task: name + (seat < 7 ? ' lead ' : ' worker ') + seat,
        detail: name + ' revision ' + revision,
        status: 'work',
        room: seat < 7 ? 'review' : 'build',
        updatedAt: at,
        ...(seat >= 7 ? { reportsTo: 2 + Math.floor((seat - 7) / 5) } : {}),
        ...(seat === 2
          ? { reports: [{ from: 7, note: name + ' findings', at }] }
          : {}),
      })
    }
  }
  return { id, name, state, agents, unmapped: 0 }
}
function publish(offices, connected = true) {
  const data = {
    source: 'T3',
    connected,
    updatedAt: new Date().toISOString(),
    coverage: {
      scope: 'swarm',
      activeRuns: offices.filter((o) => o.state === 'running').length,
    },
    agents: [],
    offices,
  }
  writeFileSync(events + '.tmp', JSON.stringify(data))
  renameSync(events + '.tmp', events)
}

let browser
try {
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  const base = 'http://127.0.0.1:' + app.address().port
  const original = teams.map((name) => office(name))
  publish(original)
  const response = await (await fetch(base + '/api/office')).json()
  assert.equal(
    response.offices?.length,
    3,
    'Bridge must preserve three offices',
  )
  assert.equal(new Set(response.offices.map((o) => o.id)).size, 3)
  for (const o of original) assert(!JSON.stringify(response).includes(o.id))

  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  const p = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(16000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const campus = p.locator('#campus')
  const buildings = campus.locator('[data-office]')
  const building = (name) => buildings.filter({ hasText: name })
  const panel = p.locator('#panel')
  const click = (selector) => p.locator(selector).click()
  const enter = async (name) => {
    await building(name).click()
    await campus.waitFor({ state: 'hidden' })
    await click('#roster')
    const workers = panel.locator('.row').filter({ hasText: name + ' worker ' })
    assert.equal(await workers.count(), 15)
    assert.equal(await workers.filter({ hasText: 'Working' }).count(), 15)
    for (const other of teams.filter((t) => t !== name))
      assert(!(await panel.innerText()).includes(other))
    await click('#recent-exchanges summary')
    await click('#recent-exchanges [data-pair]')
    assert.equal(
      await panel.locator('.conversation p').innerText(),
      name + ' findings',
    )
    await click('#close')
  }
  await p.goto(base + '/#live')
  await campus.waitFor()
  for (const name of ['Birch', 'Maple', 'Cedar']) {
    await enter(name)
    if (name !== 'Cedar') await click('#campus-button')
  }
  await click('#roster')
  await click('#panel [data-id="7"]')
  const face = await panel.locator('h1').innerText()
  assert.match(await panel.innerText(), /Cedar worker 7/)
  assert.match(await panel.innerText(), /Reports to/)
  assert.doesNotMatch(await panel.innerText(), /Assigned by/)
  await click('#follow')
  publish([office('Maple'), office('Cedar', 'running', 2)])
  await panel.getByText('Cedar revision 2', { exact: true }).waitFor()
  assert.equal(await panel.locator('h1').innerText(), face)
  assert.match(await panel.locator('#follow').innerText(), /Stop following/)
  assert.doesNotMatch(await panel.innerText(), /Birch|Maple/)

  // Stale worker data on a queued job cannot establish that it has started.
  publish([office('Maple'), { ...office('Birch'), state: 'queued' }])
  const queueFeed = await (await fetch(base + '/api/office')).json()
  assert.deepEqual(queueFeed.offices.find((o) => o.name === 'Birch').agents, [])
  await campus.waitFor()
  await building('Birch')
    .filter({ hasText: /queued|waiting/i })
    .waitFor()
  assert.equal(await building('Cedar').count(), 0)
  assert(await building('Birch').isDisabled())
  assert(!(await panel.isVisible()))
  assert.doesNotMatch(await building('Birch').innerText(), /working|worker/i)
  await building('Headquarters').click()
  await click('#roster')
  assert.equal(
    await panel.locator('.row').filter({ hasText: 'Working' }).count(),
    0,
  )
  await click('#panel [data-id="32"]')
  assert(
    await panel
      .locator('.assignment')
      .filter({ hasText: 'Birch' })
      .isDisabled(),
  )
  await panel.locator('.assignment').filter({ hasText: 'Maple' }).click()
  await click('#roster')
  assert.match(
    await panel.locator('[data-id="7"]').innerText(),
    /Maple worker 7/,
  )
  await click('#close')
  await click('#campus-button')
  const birch = office('Birch')
  publish([office('Maple'), birch])
  await building('Birch')
    .filter({ hasNotText: /queued|waiting/i })
    .waitFor()
  await enter('Birch')

  // A change elsewhere must reach the portfolio view even if this floor
  // remains byte-for-byte identical during several polls.
  await click('#roster')
  await click('#panel [data-id="33"]')
  const peer = panel.locator('.assignment').filter({ hasText: 'Maple' })
  await peer.waitFor()
  await p.waitForResponse('**/api/office')
  publish([birch])
  await peer.waitFor({ state: 'detached' })
  assert.match(await panel.innerText(), /Birch/)
  await click('#close')

  // Two simultaneous cases can use the same project alias. Their labels must
  // stay distinguishable and point to the same run after a feed reordering.
  await click('#campus-button')
  const twins = ['Birch', 'Maple'].map((name) => ({
    ...office(name),
    name: 'Shared studio',
  }))
  publish(twins)
  const sameName = building('Shared studio')
  await sameName.nth(1).waitFor()
  const labels = await sameName.allTextContents()
  assert.equal(new Set(await sameName.allInnerTexts()).size, 2)
  const seen = new Set()
  for (const [index, label] of labels.entries()) {
    const door = sameName.filter({ hasText: label })
    await door.click()
    await click('#roster')
    const current = await panel.locator('[data-id="7"]').innerText()
    const name = ['Birch', 'Maple'].find((s) =>
      current.includes(s + ' worker 7'),
    )
    assert(name)
    seen.add(name)
    await click('#close')
    if (index === 0) {
      await click('#campus-button')
      publish([...twins].reverse().concat(office('Cedar', 'queued')))
      await building('Cedar').waitFor()
    }
  }
  assert.equal(seen.size, 2)

  // An assignment without a chair is still discoverable with its parent.
  await click('#campus-button')
  const crowded = office('Cedar')
  crowded.outside = [
    {
      ...crowded.agents[5],
      id: undefined,
      assignmentId: 'spare',
      task: 'Review archive',
      parentAssignmentId: crowded.agents[0].assignmentId,
      sourceRole: 'Worker',
    },
  ]
  crowded.unmapped = 1
  publish([crowded])
  await building('Cedar').filter({ hasText: 'off floor' }).waitFor()
  await building('Cedar').press('Enter')
  await click('#roster')
  await click('#outside summary')
  assert.match(await panel.locator('#outside').innerText(), /Review archive/)
  assert.match(await panel.locator('#outside').innerText(), /Assigned by Jules/)
  await click('#close')
  await p.keyboard.press('Escape')
  await campus.waitFor()
  await building('Cedar').click()

  publish([], false)
  await campus
    .filter({ hasText: /offline|unconfirmed|disconnected|unavailable/i })
    .waitFor()
  assert.equal(await p.locator('.exchange:visible').count(), 0)
  assert.equal(
    await buildings.filter({ hasText: /Birch|Maple|Cedar/ }).count(),
    0,
  )
  await building('Headquarters').click()
  await campus.waitFor({ state: 'hidden' })
  const notice = p.locator('#notice')
  assert.match(await notice.innerText(), /Feed offline · Activity unconfirmed/i)
  assert.equal(await p.locator('.exchange:visible').count(), 0)
  // Reach a second refresh so the first reply has been applied.
  await p.waitForResponse('**/api/office')
  await p.waitForResponse('**/api/office')
  assert(await notice.isVisible())
  assert(!(await campus.isVisible()))
  await click('#campus-button')
  await campus.waitFor()

  await click('#demo')
  for (const width of [1280, 390]) {
    await p.setViewportSize({ width, height: 844 })
    await campus.waitFor()
    assert.equal(await buildings.count(), 4)
    assert.doesNotMatch(await campus.innerText(), /Birch|Maple|Cedar/)
    assert(await campus.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    const models = await buildings.locator('.model').evaluateAll((els) =>
      Promise.all(
        els.map(async (el) => {
          const image = new Image()
          image.src =
            getComputedStyle(el).backgroundImage.match(/^url\("(.+)"\)$/)[1]
          await image.decode()
          const rect = el.getBoundingClientRect()
          return image.naturalWidth > 0 && rect.width > 80 && rect.height > 70
        }),
      ),
    )
    assert.deepEqual(models, [true, true, true, true])
    const grove = building('Grove')
    const active = Number((await grove.innerText()).match(/(\d+) working/)[1])
    await grove.click()
    await campus.waitFor({ state: 'hidden' })
    await click('#roster')
    assert.equal(
      await panel.locator('.row').filter({ hasText: 'Working' }).count(),
      active,
    )
    await click('#close')
    await click('#campus-button')
    await campus.waitFor()
  }
  await p.goto(base + '/?direct#demo')
  await p.locator('#loading').waitFor({ state: 'hidden' })
  assert(await p.locator('#campus-button').isVisible())
  assert(!(await campus.isVisible()))
  assert.deepEqual(errors, [])
  console.log(
    'Verified 3 × 15 workers, reports, identity, team removal, queue, duplicate labels, offline HQ and desktop/mobile demo navigation.',
  )
} finally {
  await browser?.close()
  app.close()
  rmSync(dir, { recursive: true, force: true })
}
