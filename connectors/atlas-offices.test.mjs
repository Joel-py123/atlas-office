import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { attachAtlas } from './swarms.mjs'

const ids = ['a', 'b', 'c'].map((digit) => digit.repeat(32))
const names = ['Alpine', 'Boreal', 'Coastal']
function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'atlas-offices-'))
  const db = new DatabaseSync(':memory:')
  t.after(() => {
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  db.exec(`
    CREATE TABLE workflow_runs(run_id TEXT,workflow TEXT,status TEXT,started_at TEXT,ended_at TEXT);
    CREATE TABLE workflow_steps(run_id TEXT,name TEXT,kind TEXT,status TEXT,started_at TEXT,ended_at TEXT);
  `)
  const time = new Date(Date.now() - 1500).toISOString()
  for (const id of ids) {
    db.prepare(
      "INSERT INTO workflow_runs VALUES(?, 'atlas-parallel', 'running', ?, NULL)",
    ).run(id, time)
    mkdirSync(join(root, id))
  }
  function write(id, rows) {
    const calls = rows.map((row, i) =>
      JSON.stringify({
        n: i + 1,
        start: Date.parse(time) + i,
        ...row,
      }),
    )
    writeFileSync(join(root, id, 'calls.jsonl'), calls.join('\n'))
  }
  function read(options = {}) {
    const data = {
      agents: [],
      unmapped: 0,
      coverage: { activeRuns: 0, runningChildren: 0, waitingChildren: 0 },
    }
    attachAtlas(
      data,
      {
        atlasResults: root,
        legacyResults: root,
        officeNames: Object.fromEntries(ids.map((id, i) => [id, names[i]])),
        ...options,
      },
      db,
    )
    return data
  }
  return { db, time, write, read }
}

for (const size of [15, 32]) {
  test(
    'three Atlas offices retain ' + size + ' roles each when the first closes',
    (t) => {
      const { db, write, read } = setup(t)
      for (const id of ids) {
        const rows = Array.from({ length: size === 15 ? 15 : 25 }, (_, i) => ({
          role: 'L' + (1 + Math.floor(i / 5)) + ' W' + (1 + (i % 5)),
          kind: 'inspect',
          packet: { incoming: [{ from: 'Lead 1', note: 'Fixture ' + id[0] }] },
        }))
        if (size === 32) {
          rows.push(
            { role: 'Delivery plan', kind: 'plan' },
            { role: 'Quality plan', kind: 'plan' },
          )
          for (let i = 1; i <= 5; i++)
            rows.push({ role: 'Lead ' + i, kind: 'lead' })
        }
        write(id, rows)
      }
      const { offices, agents } = read({ includeReports: true })
      assert.deepEqual(
        offices.map((o) => o.name),
        names,
      )
      assert.equal(agents.length, size === 15 ? 25 : 32)
      const keys = new Set()
      for (const [i, office] of offices.entries()) {
        assert.equal(office.id, 'atlas-' + ids[i])
        assert.equal(office.state, 'running')
        assert.equal(office.unmapped, 0)
        assert.equal(office.agents.length, size)
        for (const person of office.agents) {
          assert.equal(person.project, names[i])
          assert.equal(person.status, 'work')
          assert.ok(person.assignmentId.startsWith(office.id + '-'))
          keys.add(person.assignmentId)
          assert.equal(person.assignedBy, undefined)
        }
        const worker = office.agents.find((a) => a.id === 7)
        assert.equal(worker.task, 'L1 W1 · inspect')
        assert.equal(worker.reportsTo, size === 32 ? 2 : undefined)
        if (size === 32) {
          assert.equal(worker.reports[0].from, 2)
          assert.equal(worker.reports[0].note, 'Fixture ' + ids[i][0])
          assert.equal(
            office.agents.find((a) => a.id === 0).task,
            'Delivery plan · plan',
          )
        }
      }
      assert.equal(keys.size, 3 * size)
      db.prepare(
        "UPDATE workflow_runs SET status='completed' WHERE run_id=?",
      ).run(ids[0])
      assert.deepEqual(read({ includeReports: true }).offices, offices.slice(1))
      assert.ok(!JSON.stringify(read()).includes('Fixture '))
    },
  )
}

test('only an open matching T3 queue step can make a waiting office', (t) => {
  const { db, time, read, write } = setup(t)
  const add = db.prepare(
    "INSERT INTO workflow_steps VALUES(?, ?, 'queue', 'running', ?, NULL)",
  )
  db.prepare(
    "UPDATE workflow_runs SET workflow='atlas-swarm' WHERE run_id=?",
  ).run(ids[1])
  add.run(ids[0], '@pool:atlas-parallel', time)
  add.run(ids[1], '@pool:atlas-jobs', time)
  add.run(ids[2], '@pool:unrelated', time)
  write(ids[0], [{ role: 'Lead 1', kind: 'lead' }])
  const result = read()
  assert.deepEqual(
    result.offices.map((o) => [o.name, o.state, o.agents]),
    [
      ['Alpine', 'queued', []],
      ['Boreal', 'queued', []],
    ],
  )
  assert.deepEqual(result.agents, [])
  assert.equal(result.coverage.activeRuns, 0)
  db.prepare('UPDATE workflow_runs SET ended_at=? WHERE run_id=?').run(
    time,
    ids[1],
  )
  db.prepare(
    "UPDATE workflow_steps SET status='completed',ended_at=? WHERE run_id=?",
  ).run(time, ids[0])
  const next = read().offices
  assert.equal(next.length, 1)
  assert.equal(next[0].id, result.offices[0].id)
  assert.equal(next[0].state, 'running')
})

test('stale calls, unconfirmed plans and missing evidence never create working offices', (t) => {
  const { write, read } = setup(t)
  write(ids[0], [{ role: 'Lead 1', kind: 'lead', start: Date.now() - 190000 }])
  write(ids[1], [{ role: 'Delivery plan', kind: 'plan' }])
  assert.deepEqual(read().offices, [])
  assert.equal(read().coverage.unavailableRuns,3)
  write(ids[2], [
    {
      role: 'Quality plan',
      kind: 'plan',
      end: Date.now(),
      response: { vote: 'RETURN', note: 'Private response' },
    },
  ])
  const { offices } = read({ officeNames: {} })
  assert.equal(offices.length, 1)
  assert.equal(offices[0].name, 'Atlas cccccc')
  assert.equal(offices[0].state, 'pending')
  assert.ok(offices[0].agents.every((a) => a.status !== 'work'))
  assert.match(offices[0].agents[0].detail, /ended.*RETURN/)
  assert.ok(!JSON.stringify(offices).includes('Private response'))
})
