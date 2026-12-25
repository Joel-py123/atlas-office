import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  mkdtempSync,
  writeFileSync,
  rmSync,
  utimesSync,
  linkSync,
} from 'node:fs'
import { legacy } from './legacy.mjs'

const empty = { agents: [], unmapped: 0 }

function fixture(t, id = 'L2 W4', action = 'edit', mode = 'full') {
  const dir = mkdtempSync(join(tmpdir(), 'office-legacy-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const state = {
    index: 8,
    receipt: { end: false, next: id },
    budget: { left: 11, tokens: 5632, deadline: Date.now() + 320000 },
    session: {
      state: 'active',
      mode,
      actions: [{ id, action, task: 'Private draft' }],
      turns: [{ note: 'Private note' }],
    },
  }
  const reservation = {
    id,
    model: 'fixture',
    hash: 'a'.repeat(64),
    budget: { ...state.budget, left: 10, tokens: 5120 },
  }
  const write = (file, value) =>
    writeFileSync(join(dir, file), JSON.stringify(value))
  const checkpoint = () => write('state.json', state)
  const reserve = () => write('reserved-9.json', reservation)
  const read = () => legacy(dir, 'Orchard')
  return { dir, write, checkpoint, reserve, read, state, reservation }
}

test('legacy requires a matching reservation, keeps private data local and drops finished work', (t) => {
  const { read, state, checkpoint, reserve } = fixture(t)
  assert.deepEqual(read(), empty)
  checkpoint()
  assert.deepEqual(read(), empty)
  reserve()
  const result = read()
  assert.equal(result.agents.length, 1)
  const [worker] = result.agents
  assert.equal(worker.id, 15)
  assert.equal(worker.reportsTo, 3)
  assert.equal(worker.status, 'work')
  assert.equal(worker.assignedBy, undefined)
  assert.equal(worker.project, 'Orchard')
  assert.doesNotMatch(JSON.stringify(result), /Private|aaaaaa/)
  state.index++
  checkpoint()
  assert.deepEqual(read(), empty)
})

test('legacy excludes solo and does not invent an unrecorded role', (t) => {
  const { read, state, checkpoint, reserve } = fixture(
    t,
    'Delivery plan',
    'plan',
    'solo',
  )
  checkpoint()
  reserve()
  assert.deepEqual(read(), empty)
  state.session.mode = 'small'
  checkpoint()
  reserve()
  assert.equal(read().agents[0].id, 2)
  state.session.actions[0].id = state.receipt.next = 'Implementer'
  checkpoint()
  assert.deepEqual(read(), empty)
})

test('legacy ignores expired reservations, mismatched records and terminal markers', (t) => {
  const { dir, read, state, reservation, checkpoint, reserve, write } =
    fixture(t)
  checkpoint()
  reserve()
  const stale = new Date(Date.now() - 100000)
  utimesSync(join(dir, 'reserved-9.json'), stale, stale)
  assert.deepEqual(read(), empty)
  reservation.budget.left = 2
  reserve()
  assert.deepEqual(read(), empty)
  reservation.budget.left = 10
  reservation.id = 'L2 W3'
  reserve()
  assert.deepEqual(read(), empty)
  reservation.id = 'L2 W4'
  reserve()
  assert.equal(read().agents.length, 1)
  state.receipt.end = true
  checkpoint()
  assert.deepEqual(read(), empty)
  state.receipt.end = false
  checkpoint()
  for (const name of ['STOP', 'hold.json', 'summary.json']) {
    write(name, {})
    assert.deepEqual(read(), empty)
    rmSync(join(dir, name))
  }
})

test('legacy never follows a linked or oversized reservation', (t) => {
  const { dir, read, checkpoint, write, reservation } = fixture(t)
  checkpoint()
  write('another.json', reservation)
  linkSync(join(dir, 'another.json'), join(dir, 'reserved-9.json'))
  assert.throws(read, /Invalid/)
  rmSync(join(dir, 'reserved-9.json'))
  write('reserved-9.json', { ...reservation, extra: 'a'.repeat(65536) })
  assert.throws(read, /Invalid/)
})
