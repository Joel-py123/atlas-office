import test from 'node:test'
import assert from 'node:assert/strict'
import { atlas } from './atlas.mjs'
import { sanitize } from './feed.mjs'
const now = Date.now()
const updatedAt = new Date(now).toISOString()
const row = (id, extra = {}) => ({
  id,
  room: 'research',
  status: 'work',
  ...extra,
})
test('recorded parent links survive, missing and conflicting parents cannot be guessed', () => {
  const feed = {
    source: 'T3',
    connected: true,
    updatedAt,
    coverage: { scope: 'swarm', activeRuns: 1 },
    agents: [row(0), row(7, { assignedBy: 0 }), row(8, { assignedBy: 4 })],
  }
  const view = sanitize(feed)
  assert.equal(view.agents[1].assignedBy, 0)
  assert.equal(view.coverage.activeRuns, 1)
  assert.equal(view.agents[2].assignedBy, undefined)
  assert.equal(
    sanitize({ ...feed, connected: false }).agents[1].assignedBy,
    undefined,
  )
  feed.agents.push(row(0, { task: 'different' }))
  assert.equal(
    sanitize(feed).agents.find((a) => a.id === 7).assignedBy,
    undefined,
  )
})
test('Atlas inputs distinguish supervisor routing from direct assignment and expire', () => {
  const log = [
    {
      role: 'Delivery plan',
      kind: 'plan',
      start: now - 400,
      end: now - 340,
      n: 1,
    },
    { role: 'Lead 1', kind: 'lead', start: now - 300, end: now - 240, n: 2 },
    {
      role: 'L1 W1',
      kind: 'edit',
      start: now - 200,
      n: 3,
      packet: {
        incoming: [
          { from: 'Delivery plan', note: 'Scope agreed' },
          { from: 'Lead 1', note: 'Check layout' },
        ],
      },
    },
  ]
    .map((x) => JSON.stringify(x))
    .join('\n')
  const view = (options) =>
    sanitize(atlas(log, 'Project', false, options)).agents.find(
      (a) => a.id === 7,
    )
  const worker = view({ includeReports: true })
  assert.equal(worker.reportsTo, 2)
  assert.equal(worker.assignedBy, undefined)
  assert.deepEqual(
    worker.reports.map((r) => r.from),
    [0, 2],
  )
  assert.equal(worker.reports[1].note, 'Check layout')
  assert(!JSON.stringify(view()).includes('Check layout'))
  assert.equal(
    sanitize(atlas(log, 'Project', true)).agents[2].reports,
    undefined,
  )
})
