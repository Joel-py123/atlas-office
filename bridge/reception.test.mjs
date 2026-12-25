import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readdirSync,
  readFileSync,
} from 'node:fs'
import { attach, reportReception, reporter } from './checkpoint.mjs'
import { sanitize } from './feed.mjs'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'office-reception-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const opts = {
    events: join(root, 'state.json'),
    directory: join(root, 'signals'),
    officeId: 't3-A',
    id: 7,
    assignmentId: 'same',
  }
  const feed = {
    source: 'T3',
    connected: true,
    updatedAt: new Date().toISOString(),
    coverage: { scope: 'swarm' },
    agents: [],
    offices: ['t3-A', 't3-B'].map((id) => ({
      id,
      state: 'running',
      agents: [
        {
          id: 7,
          status: 'work',
          room: 'research',
          assignmentId: 'same',
          runKey: 'first',
          source: 'vault',
          task: 'Reception',
          assignedBy: 2,
        },
      ],
    })),
  }
  const publish = () => writeFileSync(opts.events, JSON.stringify(feed))
  publish()
  function read() {
    const data = structuredClone(feed)
    for (const o of data.offices)
      attach({ ...o, connected: data.connected }, opts.directory)
    return sanitize(data).offices?.map((o) => o.agents[0]) ?? []
  }
  return { opts, feed, publish, read }
}

test('only an explicit and current office checkpoint supplies a reception direction', (t) => {
  const { opts, feed, read, publish } = fixture(t)
  const [office] = feed.offices
  const a = office.agents[0]
  a.reception = 'from-desk'
  a.receptionAt = feed.updatedAt
  assert.equal(read()[0].reception, undefined)
  reportReception(opts, 'to-desk')
  const [first, other] = read()
  assert.equal(first.reception, 'to-desk')
  assert.equal(first.receptionAt, new Date(first.receptionAt).toISOString())
  assert.equal(other.reception, undefined)
  office.state = 'pending'
  a.status = 'waiting'
  publish()
  reportReception(opts, 'from-desk')
  assert.equal(read()[0].reception, 'from-desk')
  assert.throws(() => reporter(opts))
  a.runKey = 'next'
  assert.equal(read()[0].reception, undefined)
  a.runKey = 'first'
  a.assignmentId = 'replacement'
  assert.equal(read()[0].reception, undefined)
  publish()
  assert.throws(() => reportReception(opts, 'to-desk'))
})

test('reception rejects missing office, invalid direction, queued, disconnected, idle, stale or conflicting assignments', (t) => {
  const { opts, feed, read, publish } = fixture(t)
  const [office] = feed.offices
  assert.throws(() =>
    reportReception({ ...opts, officeId: undefined }, 'to-desk'),
  )
  assert.throws(() => reportReception(opts, 'message text'))
  reportReception(opts, 'to-desk')
  for (const [object, key, value] of [
    [office, 'state', 'queued'],
    [feed, 'connected', false],
    [office.agents[0], 'status', 'idle'],
    [feed, 'updatedAt', '2000-01-01T00:00:00.000Z'],
    [office, 'agents', [...office.agents, ...office.agents]],
    [office, 'agents', [...office.agents, { ...office.agents[0], id: 8 }]],
  ]) {
    const before = object[key]
    object[key] = value
    publish()
    assert.throws(() => reportReception(opts, 'to-desk'))
    assert.equal(read()[0]?.reception, undefined)
    object[key] = before
  }
})

test('invalid or replayed reception files supply neither messages nor timestamps', (t) => {
  const { opts, read } = fixture(t)
  reportReception(opts, 'to-desk')
  const file = join(opts.directory, readdirSync(opts.directory)[0])
  const cue = JSON.parse(readFileSync(file, 'utf8'))
  for (const invalid of [
    { at: new Date(Date.now() + 3000).toISOString() },
    { at: new Date(Date.now() - 30000).toISOString() },
    { at: 'bad' },
    { at: Date.now() },
    { binding: 'wrong' },
    { reception: 'invalid' },
  ]) {
    writeFileSync(file, JSON.stringify({ ...cue, ...invalid }))
    const [row] = read()
    assert.equal(row.reception, undefined)
    assert.equal(row.receptionAt, undefined)
  }
  writeFileSync(file, JSON.stringify({ ...cue, body: 'PRIVATE' }))
  assert(!JSON.stringify(read()).includes('PRIVATE'))
})
