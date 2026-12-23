import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { snapshot, poll } from './t3.mjs'
import { addNative } from './native.mjs'
import { liveRefresh } from './refresh.mjs'

const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const project = id(1),
  other = id(2),
  parent = id(3),
  remote = id(4)
const link = (key) => 'https://app.t3.codes/threads/' + id(5) + '/' + key
const now = new Date().toISOString()
const cli = {
  threadId: parent,
  projectId: project,
  link: link(parent),
  updatedAt: now,
  creationSource: 'web',
  relationshipToParent: null,
  waitingForInput: false,
  blockedOnThreadWait: false,
  pendingBackgroundTasks: [],
  status: 'running',
  latestRunId: 'run1',
}
const config = {
  projectId: project,
  discoverActive: true,
  includeTitles: true,
  projectAliases: { [other]: 'Grove' },
  seats: [
    {
      id: 0,
      threadId: parent,
      project: 'Iris',
      task: 'Pinned route',
      room: 'research',
    },
  ],
}
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'office-discovery-'))
  const file = join(dir, 'fixture.sqlite')
  const db = new DatabaseSync(file)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  db.exec(`
 CREATE TABLE orchestration_v2_projection_threads(thread_id TEXT PRIMARY KEY,project_id TEXT,title TEXT,updated_at TEXT,deleted_at TEXT,archived_at TEXT);
 CREATE TABLE orchestration_v2_projection_runs(run_id TEXT PRIMARY KEY,thread_id TEXT,status TEXT,ordinal INTEGER,completed_at TEXT);
 CREATE TABLE orchestration_v2_projection_subagents(subagent_id TEXT,thread_id TEXT,run_id TEXT,origin TEXT,status TEXT,started_at TEXT,updated_at TEXT,completed_at TEXT,child_thread_id TEXT);
 CREATE TABLE orchestration_v2_projection_runtime_requests(thread_id TEXT,status TEXT);
 `)
  function thread(key, projectId, title, run) {
    db.prepare(
      'INSERT INTO orchestration_v2_projection_threads VALUES(?,?,?,?,NULL,NULL)',
    ).run(key, projectId, title, now)
    if (run)
      db.prepare(
        "INSERT INTO orchestration_v2_projection_runs VALUES(?,?,'running',1,NULL)",
      ).run(run, key)
  }
  function worker(
    key,
    origin = 'provider_native',
    root = remote,
    run = 'run2',
    title = '/root/check_layout',
  ) {
    thread(key, other, title, origin === 'app_owned' ? 'run-' + key : null)
    db.prepare(
      "INSERT INTO orchestration_v2_projection_subagents VALUES(?,?,?,?, 'running',?,?,NULL,?)",
    ).run('agent-' + key, root, run, origin, now, now, key)
  }
  thread(parent, project, 'Private draft', 'run1')
  thread(remote, other, 'Calendar update', 'run2')
  const previous = new Map()
  const read = (settings = config) =>
    addNative(snapshot(settings, [cli]), settings, [cli], file, previous)
  return { db, dir, worker, read }
}
test('named quality helper gets the free orchestrator seat without overriding a pin', (t) => {
  const { worker, read } = fixture(t)
  worker(
    'quality',
    'provider_native',
    remote,
    'run2',
    '/root/quality_orchestrator',
  )
  worker(
    'delivery',
    'provider_native',
    remote,
    'run2',
    '/root/delivery_orchestrator',
  )
  const { agents } = read()
  assert.equal(agents.find((a) => a.id === 1).task, 'Quality orchestrator')
  assert.equal(agents.find((a) => a.id === 0).task, 'Pinned route')
  assert.equal(agents.find((a) => a.task === 'Delivery orchestrator').id, 7)
})
test('active discovery finds other projects, routes delegates once, and preserves private mapping', (t) => {
  const { db, worker, read } = fixture(t)
  worker('native')
  worker('delegate', 'app_owned', remote, 'run2', 'Study calendar')
  worker('old', 'provider_native', remote, 'run0')
  db.exec(
    "INSERT INTO orchestration_v2_projection_runtime_requests VALUES('native','pending')",
  )
  const live = read()
  assert.equal(live.agents.length, 4)
  assert.equal(live.agents[0].task, 'Pinned route')
  assert.equal(live.agents[0].room, 'research')
  assert.ok(!JSON.stringify(live).includes('Private draft'))
  const external = live.agents.find((a) => a.task === 'Calendar update')
  assert.equal(external.project, 'Grove')
  assert.equal(external.thread, link(remote))
  const workers = live.agents.filter((a) => a.id >= 7)
  assert.deepEqual(workers.map((a) => a.status).sort(), ['waiting', 'work'])
  assert.ok(workers.every((a) => a.viaLead && a.thread === link(remote)))
  assert.ok(workers.some((a) => a.task === 'Check layout'))
  assert.ok(workers.some((a) => a.task === 'Study calendar'))
  assert.deepEqual(live.coverage, {
    scope: 'active',
    runningChildren: 1,
    waitingChildren: 1,
    recent: [],
  })
  assert.equal(live.unmapped, 0)
  const hidden = JSON.stringify(read({ ...config, includeTitles: false }))
  for (const name of ['Calendar update', 'Study calendar', 'Check layout'])
    assert.ok(!hidden.includes(name))
})
test('completed work is recent evidence only, stale records do not keep workers active', (t) => {
  const { db, worker, read } = fixture(t)
  worker('child')
  worker('orphan', 'provider_native', parent, 'run1', '/root/orphan')
  worker('old', 'provider_native', remote, 'run2', '/root/archive')
  db.prepare(
    "UPDATE orchestration_v2_projection_subagents SET status='completed', completed_at=? WHERE child_thread_id='child'",
  ).run(now)
  db.exec(
    "UPDATE orchestration_v2_projection_subagents SET status='completed',completed_at='2020-01-01T00:00:00.000Z' WHERE child_thread_id='old'",
  )
  db.prepare(
    "UPDATE orchestration_v2_projection_runs SET status='completed',completed_at=? WHERE run_id='run1'",
  ).run(now)
  db.prepare(
    "INSERT INTO orchestration_v2_projection_runtime_requests VALUES(?,'pending')",
  ).run(parent)
  const data = read()
  assert.equal(data.agents[0].status, 'unknown')
  assert.equal(data.coverage.runningChildren, 0)
  assert.deepEqual(data.coverage.recent, [
    { task: 'Check layout', status: 'completed', updatedAt: now },
  ])
  assert.equal(data.agents.filter((a) => a.id >= 7).length, 0)
})

test('one asynchronous CLI handshake serves concurrent live readers', async (t) => {
  const { dir, worker } = fixture(t)
  worker('worker')
  const options = join(dir, 'config.json'),
    output = join(dir, 'events.json')
  writeFileSync(options, JSON.stringify(config))
  const windows = process.platform === 'win32'
  const file = join(dir, windows ? 't3.cmd' : 't3')
  writeFileSync(join(dir, 'rows.json'), JSON.stringify([cli]))
  writeFileSync(
    file,
    windows
      ? '@echo off\r\ntype "%~dp0rows.json"\r\n'
      : '#!/bin/sh\ncat "$(dirname "$0")/rows.json"\n',
    { mode: 0o700 },
  )
  const original = process.env.T3CODE_CLI_PATH
  process.env.T3CODE_CLI_PATH = file
  const refresh = liveRefresh(options, output, join(dir, 'fixture.sqlite'))
  try {
    const first = refresh()
    assert.equal(refresh(), first)
    await first
    const data = JSON.parse(readFileSync(output, 'utf8'))
    assert.equal(data.connected, true)
    assert.equal(data.coverage.runningChildren, 1)
    assert.equal(refresh(), undefined)
  } finally {
    await refresh.close()
    if (original === undefined) delete process.env.T3CODE_CLI_PATH
    else process.env.T3CODE_CLI_PATH = original
  }
})

test('a delegated job can outlive its parent, with old native jobs excluded', (t) => {
  const { db, worker, read } = fixture(t)
  worker('native')
  worker('delegate', 'app_owned')
  db.prepare(
    "UPDATE orchestration_v2_projection_runs SET status='completed',completed_at=? WHERE run_id='run2'",
  ).run(now)
  const view = read()
  assert.equal(view.coverage.runningChildren, 1)
  assert.equal(view.agents.length, 2)
  assert.equal(view.agents[1].thread, link(remote))
  assert.equal(view.agents[1].runKey, 'run-delegate')
  db.prepare(
    "UPDATE orchestration_v2_projection_runs SET status='failed',completed_at=? WHERE run_id='run-delegate'",
  ).run(now)
  const stopped = read()
  assert.equal(stopped.coverage.runningChildren, 0)
  assert.equal(stopped.coverage.recent[0].status, 'failed')
})
test('worker overflow is explicit and existing seats do not churn', (t) => {
  const { db, worker, read } = fixture(t)
  for (let i = 0; i < 27; i++) worker('worker' + i)
  const first = read()
  assert.equal(first.unmapped, 2)
  assert.equal(first.coverage.runningChildren, 27)
  assert.equal(first.agents.length, 27)
  db.prepare(
    "UPDATE orchestration_v2_projection_subagents SET status='completed',completed_at=? WHERE child_thread_id='worker0'",
  ).run(now)
  const next = read()
  assert.equal(next.unmapped, 1)
  for (const a of next.agents) {
    const old = first.agents.find((b) => b.assignmentId === a.assignmentId)
    if (old) assert.equal(a.id, old.id)
  }
})
test('discovery must be explicit, requires native access, and excludes unsafe labels', (t) => {
  const { dir, worker, read } = fixture(t)
  worker('leak', 'provider_native', remote, 'run2', 'secret api key')
  assert.ok(!JSON.stringify(read()).includes('secret api key'))
  const options = join(dir, 'config.json'),
    output = join(dir, 'events.json')
  writeFileSync(options, JSON.stringify(config))
  assert.equal(
    poll(options, output, () => [cli]),
    false,
  )
  assert.equal(JSON.parse(readFileSync(output, 'utf8')).connected, false)
  assert.throws(() => read({ ...config, discoverActive: 'yes' }))
  assert.throws(() => read({ ...config, includeTitles: 'true' }))
  assert.throws(() =>
    read({ ...config, projectAliases: { [other]: 'file:///private' } }),
  )
  const scoped = read({ ...config, discoverActive: false })
  assert.equal(scoped.agents.length, 1)
  assert.equal(scoped.coverage.scope, 'mapped')
})
