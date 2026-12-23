import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitize } from './feed.mjs'
test('seat replacement can be detected without sending private identifiers', () => {
  const updatedAt = new Date().toISOString()
  const key = (assignmentId) =>
    sanitize({
      source: 'T3',
      connected: true,
      updatedAt,
      agents: [{ id: 7, room: 'build', assignmentId }],
    }).agents[0].occupant
  assert.notEqual(key('private-a'), key('private-b'))
  assert.equal(key('private-a'), key('private-a'))
  assert(!key('private-a').includes('private'))
})

test('T3 child evidence is bounded, filtered and only current while connected', () => {
  const updatedAt = new Date().toISOString()
  const report = {
    source: 'T3',
    connected: true,
    updatedAt,
    agents: [],
    coverage: {
      scope: 'active',
      runningChildren: 2,
      waitingChildren: -1,
      recent: [
        {
          task: 'Check motion',
          status: 'completed',
          updatedAt,
          private: 'forbidden',
        },
        { task: 'C:/notes', status: 'failed', updatedAt },
        { task: 'Still running', status: 'running', updatedAt },
      ],
    },
  }
  assert.deepEqual(sanitize(report).coverage, {
    scope: 'active',
    runningChildren: 2,
    waitingChildren: 0,
    recent: [{ task: 'Check motion', status: 'completed', updatedAt }],
  })
  assert.equal(sanitize({ ...report, connected: false }).coverage, undefined)
  assert.equal(sanitize({ ...report, source: 'Atlas' }).coverage, undefined)
})
