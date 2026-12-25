import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitize } from './feed.mjs'
function team() {
  const lead = {
    id: 2,
    room: 'review',
    status: 'work',
    assignmentId: 'private-manager',
    sourceRole: 'Run lead',
  }
  const outside = {
    room: 'review',
    task: 'Check answers',
    status: 'work',
    assignmentId: 'private-helper',
    parentAssignmentId: lead.assignmentId,
    sourceRole: 'Worker',
  }
  return {
    source: 'T3',
    connected: true,
    updatedAt: new Date().toISOString(),
    coverage: { scope: 'swarm', unavailableRuns: 1 },
    agents: [],
    offices: [
      {
        id: 't3-private-office',
        state: 'running',
        name: 'Birch',
        agents: [lead],
        unmapped: 1,
        outside: [outside],
      },
      {
        id: 'atlas-other',
        state: 'queued',
        name: 'password',
        agents: [lead],
        outside: [outside],
      },
    ],
  }
}
test('only enrolled, connected offices display activity and safe overflow evidence', () => {
  const data = team(),
    feed = sanitize(data)
  const [one, two] = feed.offices
  assert.equal(feed.coverage.unavailableRuns, 1)
  assert.equal(one.outside[0].parent, one.agents[0].occupant)
  assert.equal(one.outside[0].task, 'Check answers')
  assert.equal(one.agents[0].sourceRole, 'Run lead')
  assert.deepEqual(two.agents, [])
  assert.deepEqual(two.outside, [])
  assert.doesNotMatch(JSON.stringify(feed), /private-|password/)
  data.offices[0].outside[0].parentAssignmentId = 'elsewhere'
  assert(!sanitize(data).offices[0].outside[0].parent)
  data.updatedAt = new Date(0).toISOString()
  assert(!sanitize(data).offices)
})
test('invalid or ambiguous offices fail closed', () => {
  const data = team()
  data.offices[1].id = data.offices[0].id
  assert.throws(() => sanitize(data), /Invalid office/)
  data.coverage.scope = 'active'
  assert(!sanitize(data).offices)
})
