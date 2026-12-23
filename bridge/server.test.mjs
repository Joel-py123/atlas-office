import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import { server } from './server.mjs'

async function openOffice(t, mode) {
  const dir = await mkdtemp(join(tmpdir(), 'office-'))
  const dist = join(dir, 'dist')
  const events = join(dir, 'office.json')
  await mkdir(dist)
  const app = server({
    dist,
    defaultLive: mode === 'live',
    events: ['events', 'live'].includes(mode) ? events : undefined,
    run: mode === 'atlas' ? dir : undefined,
    screenshots: dir,
  })
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  t.after(async () => {
    app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const port = app.address().port
  const get = (path) => fetch('http://127.0.0.1:' + port + path)
  const office = async () => (await get('/api/office')).json()
  const publish = (snapshot) => writeFile(events, JSON.stringify(snapshot))
  return { dir, dist, get, port, office, publish }
}

test('demo still loads without private data and never reports a live connection', async (t) => {
  const { dist, get, office } = await openOffice(t)
  await writeFile(join(dist, 'index.html'), 'demo')
  await writeFile(join(dist, 'desk.glb'), 'model')
  assert.equal(await (await get('/?demo')).text(), 'demo')
  assert.equal(
    (await get('/desk.glb')).headers.get('content-type'),
    'model/gltf-binary',
  )
  const data = await office()
  assert.equal(data.connected, false)
  assert.deepEqual(data.agents, [])
  assert.deepEqual(await (await get('/api/mode')).json(), { live: false })
  assert.deepEqual(await (await get('/api/review')).json(), [])
})
test('only explicitly saved review fields are available from the live launcher', async (t) => {
  const { dir, get } = await openOffice(t, 'live')
  const note = {
    role: 'Quality',
    question: 'Which view?',
    answer: 'The lounge.',
  }
  await writeFile(
    join(dir, 'review.json'),
    JSON.stringify([
      { ...note, private: true },
      { ...note, role: 'other' },
    ]),
  )
  assert.deepEqual(await (await get('/api/mode')).json(), { live: true })
  assert.deepEqual(await (await get('/api/review')).json(), [note])
})

test('rejects foreign hosts, origins, cross-site requests, writes and private files', async (t) => {
  const { port, dir, dist, get } = await openOffice(t)
  const status = (headers, method = 'GET') =>
    new Promise((resolve, reject) => {
      request(
        { hostname: '127.0.0.1', port, path: '/api/office', headers, method },
        (response) => {
          response.resume()
          resolve(response.statusCode)
        },
      )
        .on('error', reject)
        .end()
    })
  assert.equal(await status({ host: 'attacker.invalid' }), 403)
  assert.equal(await status({ origin: 'http://localhost:3000' }), 403)
  assert.equal(await status({ 'sec-fetch-site': 'cross-site' }), 403)
  assert.equal(await status({}, 'POST'), 405)
  assert.equal(await status({ origin: 'http://127.0.0.1:' + port }), 200)
  const headers = (await get('/api/office')).headers
  assert.equal(headers.get('cache-control'), 'no-store')
  assert.match(headers.get('content-security-policy'), /script-src 'self'/)
  await writeFile(join(dist, 'config.json'), 'private')
  await writeFile(join(dir, 'private.js'), 'private')
  await symlink(dir, join(dist, 'escape'), 'junction')
  for (const path of [
    '/config.json',
    '/escape/private.js',
    '/..%2fprivate.js',
    '/.env',
    '//elsewhere',
  ]) {
    assert.equal((await get(path)).status, 404, path)
  }
})

const thread =
  'https://app.t3.codes/threads/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002'
const person = {
  id: 8,
  status: 'work',
  room: 'review',
  project: 'Bird',
  task: 'Review',
  detail: 'Opened guide',
  source: 'vault',
}
const snapshot = (agents) => ({
  connected: true,
  source: 'T3',
  updatedAt: new Date().toISOString(),
  agents,
})

test('snapshot includes only approved fields, exact roster IDs and valid T3 destinations', async (t) => {
  const { office, publish } = await openOffice(t, 'events')
  const good = { ...person, to: 0, viaLead: true, thread }
  const data = snapshot([
    { ...good, private: 'forbidden' },
    {
      ...person,
      id: 0,
      source: 'web',
      detail: 'C:\\private\\forbidden',
      task: 'Bearer forbidden',
      project: 'sk-forbidden0123456789',
      thread: thread + '?token=forbidden',
      screenshot: '../forbidden.png',
    },
    { ...person, id: 32 },
    { ...person, id: '8' },
  ])
  await publish(data)
  const result = await office()
  assert.equal(result.connected, true)
  assert.equal(result.unmapped, 2)
  assert.equal(result.agents.length, 2)
  assert.deepEqual(
    result.agents.find((a) => a.id === 8),
    { ...good, updatedAt: data.updatedAt },
  )
  assert.doesNotMatch(JSON.stringify(result), /forbidden/)
})

test('stale or disconnected feeds stop activity and retain only last confirmed timing', async (t) => {
  const { office, publish } = await openOffice(t, 'events')
  const data = snapshot([
    { ...person, to: 5 },
    { ...person, id: 5, status: 'idle' },
  ])
  const past = new Date(Date.now() - 186000).toISOString()
  for (const change of [
    { connected: false },
    { updatedAt: past },
    { updatedAt: 'bad' },
    { updatedAt: null },
    { updatedAt: new Date(Date.now() + 60000).toISOString() },
  ]) {
    await publish({ ...data, ...change })
    const result = await office()
    assert.equal(result.connected, false)
    assert.ok(
      result.agents.every(
        (a) => a.status === 'unknown' && !a.source && a.to === undefined,
      ),
    )
    if (change.updatedAt === past) {
      assert.equal(result.updatedAt, past)
      assert.match(result.source, /stale/)
    }
  }
  await publish(data)
  assert.equal((await office()).connected, true)
})

test('de-duplicates repeated events, surfaces conflicting assignments and suppresses ambiguous cues', async (t) => {
  const { office, publish } = await openOffice(t, 'events')
  const a = { ...person, assignmentId: 'private-a' }
  const b = { ...person, assignmentId: 'private-b' }
  await publish(snapshot([a, a]))
  assert.deepEqual(
    (await office()).agents.map((row) => row.status),
    ['work'],
  )
  await publish(snapshot([a, a, b, { ...person, id: 4, to: 8 }]))
  const data = await office()
  assert.equal(data.conflicts[0].records.length, 2)
  assert.equal(data.agents.length, 2)
  assert.equal(data.agents.find((row) => row.id === 8).status, 'unknown')
  assert.equal(data.agents.find((row) => row.id === 4).to, undefined)
  assert.doesNotMatch(JSON.stringify(data), /private-/)
})

test('only approved current local PNGs are accessible, and old links stop working', async (t) => {
  const { dir, get, publish, office } = await openOffice(t, 'events')
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  )
  await writeFile(join(dir, 'private.png'), png)
  await writeFile(join(dir, 'bad.png'), '<svg/>')
  const record = (screenshot) => ({ ...person, screenshot })
  await publish(snapshot([record('private.png')]))
  const path = (await office()).agents[0].screenshot
  assert.match(path, /^\/api\/screenshot\/8\/[a-f0-9]+$/)
  const response = await get(path)
  assert.equal(response.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), png)
  for (const invalid of [
    'bad.png',
    '../private.png',
    'http://example.org/a.png',
    'private.png:stream',
    'missing.png',
  ]) {
    await publish(snapshot([record(invalid)]))
    assert.equal((await office()).agents[0].screenshot, undefined)
    assert.equal((await get(path)).status, 404)
  }
})

test('Atlas resolves exact full-team roles, distinguishes forwarded reports and never replays private text', async (t) => {
  const { dir, office } = await openOffice(t, 'atlas')
  const start = Date.now() - 1500
  const lead = { n: 1, start, role: 'Lead 5', kind: 'review' }
  const done = {
    ...lead,
    end: start + 500,
    response: { note: 'forbidden', vote: 'ACCEPT' },
  }
  const worker = {
    n: 2,
    start: start + 1000,
    role: 'L5 W5',
    kind: 'inspect',
    packet: { incoming: [{ from: 'Lead 5', note: 'forbidden' }] },
    sources: [{ kind: 'research' }],
  }
  await writeFile(
    join(dir, 'calls.jsonl'),
    [lead, done, done, lead, worker, { ...worker, n: 3, role: 'Verifier' }]
      .map((row) => JSON.stringify(row))
      .join('\n'),
  )
  const data = await office()
  assert.equal(data.connected, true)
  assert.equal(data.unmapped, 1)
  assert.deepEqual(
    data.agents.map((row) => [row.id, row.status, row.source]),
    [
      [6, 'unknown', null],
      [31, 'work', null],
    ],
  )
  assert.match(data.agents[1].detail, /Lead 5/)
  assert.match(data.agents[0].detail, /ACCEPT/)
  assert.doesNotMatch(JSON.stringify(data), /forbidden/)
})

test('Atlas history collapses by seat without hiding unfinished calls or marking them idle', async (t) => {
  const { dir, office } = await openOffice(t, 'atlas')
  const start = Date.now() - 3000
  const plan = { n: 1, start, role: 'Delivery plan', kind: 'plan' }
  const decision = {
    n: 2,
    start: start + 500,
    role: 'Delivery decision',
    kind: 'vote',
  }
  const unresolved = {
    n: 3,
    start: start - 186000,
    role: 'Lead 2',
    kind: 'lead',
  }
  const write = (...rows) =>
    writeFile(
      join(dir, 'calls.jsonl'),
      rows.map((row) => JSON.stringify(row)).join('\n'),
    )
  await write({ ...plan, end: start + 200 }, decision, unresolved)
  const data = await office()
  assert.equal(data.conflicts.length, 0)
  assert.deepEqual(
    data.agents.map((row) => [row.id, row.status]),
    [
      [0, 'work'],
      [3, 'unknown'],
    ],
  )
  assert.match(data.agents[1].detail, /unresolved/i)
  await write(plan, decision)
  assert.equal((await office()).conflicts.length, 1)
  await write(decision)
  await writeFile(join(dir, 'STOP'), '')
  assert.ok((await office()).agents.every((row) => row.status === 'unknown'))
  await rm(join(dir, 'STOP'))
  await writeFile(join(dir, 'summary.json'), '{}')
  assert.ok((await office()).agents.every((row) => row.status === 'unknown'))
})

test('an exporter heartbeat cannot refresh old activity cues or repair ambiguous conversation routes', async (t) => {
  const { office, publish } = await openOffice(t, 'events')
  const old = new Date(Date.now() - 300000).toISOString()
  await publish(
    snapshot([{ ...person, updatedAt: old, to: 0, thread, viaLead: 'yes' }]),
  )
  const [agent] = (await office()).agents
  assert.equal(agent.updatedAt, old)
  assert.equal(agent.status, 'work')
  assert.equal(agent.source, null)
  assert.equal(agent.to, undefined)
  assert.equal(agent.thread, undefined)
})

test('unreadable, malformed, oversized and conflicting feeds fail closed without leaking paths', async (t) => {
  const { dir, office, publish } = await openOffice(t, 'events')
  for (const bad of [
    undefined,
    '{',
    JSON.stringify(snapshot(Array(129).fill(person))),
    ' '.repeat(1048577),
  ]) {
    if (bad) await writeFile(join(dir, 'office.json'), bad)
    const result = await office()
    assert.equal(result.connected, false)
    assert.equal(result.source, 'Feed unavailable')
    assert.deepEqual(result.agents, [])
  }
  await publish(
    snapshot([
      { ...person, screenshot: 'one.png' },
      { ...person, screenshot: 'two.png' },
    ]),
  )
  const data = await office()
  assert.equal(data.conflicts.length, 1)
  assert.doesNotMatch(JSON.stringify(data), /\.png/)
})
