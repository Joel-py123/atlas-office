import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  writeFileSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  readFileSync,
} from 'node:fs'
import { reporter, attach } from './checkpoint.mjs'
import { sanitize } from './feed.mjs'
import { once } from 'node:events'
import { server } from './server.mjs'
test('bind vault reads, sender reports and screenshots to active assignments only', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'office-sample-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const events = join(root, 'state.json'),
    directory = join(root, 'signals'),
    vault = join(root, 'notes')
  mkdirSync(vault)
  writeFileSync(join(vault, 'private.md'), 'PRIVATE MARKER')
  writeFileSync(join(root, 'other.md'), 'outside')
  const feed = {
    source: 'T3',
    connected: true,
    updatedAt: new Date().toISOString(),
    agents: [7, 9].map((id) => ({
      id,
      room: 'research',
      status: 'work',
      assignmentId: 'key' + id,
      runKey: 'first',
    })),
  }
  writeFileSync(events, JSON.stringify(feed))
  const out = reporter({ events, directory, id: 7, assignmentId: 'key7' })
  assert.throws(() => out.readNote(vault, '../other.md'))
  assert.equal(out.readNote(vault, 'private.md'), 'PRIVATE MARKER')
  out.sentTo(9)
  const capture = await out.capture({
    screenshot: () =>
      readFileSync(new URL('../public/orbit-selected.png', import.meta.url)),
  })
  const fresh = structuredClone(feed)
  attach(fresh, directory)
  assert.equal(fresh.agents[0].screenshot, capture)
  const agent = sanitize(fresh).agents[0]
  assert.equal(agent.source, 'vault')
  assert.equal(agent.to, 9)
  assert.doesNotMatch(JSON.stringify(fresh), /private.md|PRIVATE MARKER/)
  feed.agents[0].runKey = 'next'
  writeFileSync(events, JSON.stringify(feed))
  attach(feed, directory)
  assert.equal(feed.agents[0].source, undefined)
  assert.equal(feed.agents[0].screenshot, undefined)
  assert.throws(() => out.sentTo(9))
})

test('office checkpoints follow local assignments through another office closing', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'office-cues-'))
  const events = join(root, 'state.json')
  const directory = join(root, 'signals')
  const app = server({ events, screenshots: directory })
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  t.after(() => {
    app.close()
    rmSync(root, { recursive: true, force: true })
  })
  const get = (url) => fetch('http://127.0.0.1:' + app.address().port + url)
  const offices = async () => (await (await get('/api/office')).json()).offices
  const floor = (id) => ({
    id,
    name: 'Studio',
    state: 'running',
    agents: [7, 9].map((id) => ({
      id,
      status: 'work',
      room: 'review',
      assignmentId: 'same-' + id,
    })),
  })
  const a = floor('t3-a')
  const b = floor('t3-b')
  const publish = (...offices) =>
    writeFileSync(
      events,
      JSON.stringify({
        source: 'T3',
        connected: true,
        updatedAt: new Date().toISOString(),
        coverage: { scope: 'swarm' },
        agents: [],
        offices,
      }),
    )
  const worker = (officeId) =>
    reporter({
      events,
      directory,
      officeId,
      id: 7,
      assignmentId: 'same-7',
    })
  publish(a, b)
  assert.throws(() => worker('t3-missing'))
  const first = worker(a.id)
  const second = worker(b.id)
  const draft = readFileSync(
    new URL('../public/orbit-draft.png', import.meta.url),
  )
  const selected = readFileSync(
    new URL('../public/orbit-selected.png', import.meta.url),
  )
  await first.capture({ screenshot: () => draft })
  await second.capture({ screenshot: () => selected })
  first.sentTo(9)
  second.sentTo(9)
  writeFileSync(join(root, 'Brief.md'), 'An authorized fixture')
  second.readNote(root, 'Brief.md')
  const [left, right] = (await offices()).map((o) =>
    o.agents.find((agent) => agent.id === 7),
  )
  assert.equal(left.source, null)
  assert.equal(right.source, 'vault')
  assert.equal(left.to, 9)
  assert.equal(right.to, 9)
  assert.deepEqual(
    Buffer.from(await (await get(left.screenshot)).arrayBuffer()),
    draft,
  )
  assert.deepEqual(
    Buffer.from(await (await get(right.screenshot)).arrayBuffer()),
    selected,
  )
  await first.capture({ screenshot: () => selected })
  const identical = (await offices())[0].agents[0].screenshot
  assert.ok(identical)
  assert.notEqual(identical, right.screenshot)
  publish(b)
  assert.throws(() => first.sentTo(9))
  assert.equal((await get(identical)).status, 404)
  assert.equal((await offices())[0].agents[0].screenshot, right.screenshot)
  second.sentTo(9)
  b.agents[1].assignmentId = 'replacement'
  publish(b)
  assert.equal((await offices())[0].agents[0].to, undefined)
  b.agents[0].assignmentId = 'replacement-7'
  publish(b)
  assert.throws(() => second.sentTo(9))
  assert.equal((await get(right.screenshot)).status, 404)
  publish(a, a)
  assert.throws(() => worker(a.id))
  publish({ ...a, state: 'queued' })
  assert.throws(() => worker(a.id))
})
