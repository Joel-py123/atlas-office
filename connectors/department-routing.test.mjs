import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { attachAtlas } from './swarms.mjs'

const departmentNames = { web: 'Birch', hq: 'Elm', sticky: 'Oak' }
const departmentGuides = {
  web: 'Birch rules.md',
  hq: 'Elm rules.md',
  sticky: 'Oak rules.md',
}
const id = 'a'.repeat(32)
const neutral = 'Atlas aaaaaa'
const guide = (key) => ({
  id: 'project-guidance',
  kind: 'markdown',
  title: departmentGuides[key],
  digest: 'b'.repeat(64),
  scope: 'excerpt',
  chars: 35,
})

function fixture(t, workflow = 'atlas-parallel') {
  const root = mkdtempSync(join(tmpdir(), 'office-routes-'))
  const dir = join(root, id)
  mkdirSync(dir)
  const db = new DatabaseSync(':memory:')
  t.after(() => {
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  const now = Date.now() - 50
  db.exec(
    'CREATE TABLE workflow_runs(run_id TEXT,workflow TEXT,status TEXT,started_at TEXT,ended_at TEXT)',
  )
  db.prepare("INSERT INTO workflow_runs VALUES(?,?,'running',?,NULL)").run(
    id,
    workflow,
    new Date(now - 3000).toISOString(),
  )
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
        departmentGuides,
        departmentNames,
        ...options,
      },
      db,
    )
    assert.equal(data.offices.length, 1)
    const [office] = data.offices
    for (const agent of [...office.agents, ...data.agents])
      assert.equal(agent.project, office.name)
    assert.doesNotMatch(
      JSON.stringify(data),
      /rules\.md|project-guidance|Private/,
    )
    return office.name
  }
  function write(...rows) {
    writeFileSync(
      join(dir, 'calls.jsonl'),
      rows
        .map((row, i) =>
          JSON.stringify({
            n: i + 1,
            start: now,
            role: 'Lead ' + (i + 1),
            kind: 'lead',
            ...row,
          }),
        )
        .join('\n'),
    )
  }
  return { dir, db, read, write, now }
}

test('only the exact configured project guide routes a parallel run', (t) => {
  const { read, write } = fixture(t)
  for (const key of Object.keys(departmentNames)) {
    const src = guide(key)
    write({ sources: [src] }, { sources: [src] })
    assert.equal(read(), departmentNames[key])
    assert.equal(read({ officeNames: { [id]: 'Custom' } }), 'Custom')
    assert.equal(read({ departmentGuides: undefined }), neutral)
    assert.equal(read({ departmentNames: undefined }), neutral)
  }
})

test('ambiguous, stale and unrelated evidence stays neutral', (t) => {
  const { read, write, now } = fixture(t)
  const g = guide('web')
  for (const source of [
    { ...g, id: 'skill' },
    { ...g, kind: 'skill' },
    { ...g, digest: 'bad' },
    { ...g, scope: 'full' },
    { ...g, chars: 0 },
    { ...g, title: 'other' },
    { ...g, title: '../' + g.title },
    null,
  ]) {
    write({ sources: [source], project: 'web', response: { note: 'Private' } })
    assert.equal(read(), neutral)
  }
  write({ sources: [g] }, { sources: [guide('hq')] })
  assert.equal(read(), neutral)
  write({ sources: [g] }, { sources: [{ ...g, digest: 'a'.repeat(64) }] })
  assert.equal(read(), neutral)
  write({ sources: [g], start: now - 6000 }, { sources: [] })
  assert.equal(read(), neutral)
  write({ sources: [g] })
  assert.equal(
    read({ officeNames: Object.create({ [id]: 'Inherited' }) }),
    'Birch',
  )
  assert.equal(
    read({ departmentGuides: { web: g.title, hq: g.title } }),
    neutral,
  )
  assert.equal(
    read({ departmentGuides: Object.create({ web: g.title }) }),
    neutral,
  )
  assert.equal(read({ departmentNames: { web: '../Private' } }), neutral)
})

test('queued jobs cannot inherit a stale assignment or guide', (t) => {
  const { read, write, db, now } = fixture(t)
  write({ sources: [guide('web')] })
  db.exec(
    'CREATE TABLE workflow_steps(run_id TEXT,name TEXT,kind TEXT,status TEXT,started_at TEXT,ended_at TEXT)',
  )
  db.prepare(
    "INSERT INTO workflow_steps VALUES(?, '@pool:atlas-jobs','queue','running',?,NULL)",
  ).run(id, new Date(now).toISOString())
  assert.equal(read(), neutral)
  assert.equal(read({ officeNames: { [id]: 'Custom' } }), 'Custom')
})

test('legacy routing requires a matching active job and snapshot, never a demo default', (t) => {
  const { read, dir } = fixture(t, 'atlas-swarm')
  const deadline = Date.now() + 60000
  const step = { id: 'Lead 1', action: 'lead' }
  function write(job, snap) {
    writeFileSync(
      join(dir, 'state.json'),
      JSON.stringify({
        index: 0,
        receipt: { end: false, next: step.id },
        budget: { left: 2, tokens: 1024, deadline },
        session: {
          job: { project: job },
          snap: { project: snap },
          mode: 'full',
          state: 'active',
          actions: [step],
        },
      }),
    )
    writeFileSync(
      join(dir, 'reserved-1.json'),
      JSON.stringify({
        id: step.id,
        model: 'fixture',
        hash: 'a'.repeat(64),
        budget: { left: 1, tokens: 512, deadline },
      }),
    )
  }
  for (const key of Object.keys(departmentNames)) {
    write(key, key)
    assert.equal(read(), departmentNames[key])
    assert.equal(read({ officeNames: { [id]: 'Custom' } }), 'Custom')
  }
  write('demo', 'demo')
  assert.equal(read({ departmentNames: { demo: 'Pretend' } }), neutral)
  write('web', 'hq')
  assert.equal(read(), neutral)
})
