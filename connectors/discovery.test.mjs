import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  mkdirSync,
} from 'node:fs'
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
 CREATE TABLE workflow_runs(run_id TEXT,workflow TEXT,status TEXT,started_at TEXT,ended_at TEXT);
 CREATE TABLE orchestration_v2_projection_turn_items(thread_id TEXT,run_id TEXT,type TEXT,status TEXT,updated_at TEXT,payload_json TEXT);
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
test('ordinary chats and their helpers are absent in swarm-only mode, even if titled Swarm', (t) => {
  const { worker, read, db } = fixture(t)
  worker('helper')
  db.exec("UPDATE orchestration_v2_projection_threads SET title='Swarm'")
  const strict = { ...config, swarmOnly: true }
  assert.deepEqual(read(strict).agents, [])
  assert.throws(() => read({ ...strict, discoverActive: false }))
  assert.throws(() => read({ ...strict, swarmRunIds: 'run1' }))
  assert.throws(() => read({ ...strict, includeReports: 'yes' }))
  assert.throws(() => read({ ...strict, atlasResults: '../bad' }))
  assert.equal(read(strict).coverage.scope, 'swarm')
  assert.equal(read(strict).coverage.activeRuns, 0)
  assert.equal(read(strict).coverage.runningChildren, 0)
})
test('only exact current enrolled T3 runs across projects, including nested work, get assignment edges', (t) => {
  const { worker, read, db } = fixture(t)
  worker('ignored', 'provider_native', parent, 'run1')
  worker('team', 'app_owned')
  worker('nested', 'provider_native', 'team', 'run-team')
  worker('old', 'provider_native', remote, 'old-run')
  const strict = { ...config, swarmOnly: true, swarmRunIds: ['run2'] }
  const live = read(strict)
  assert.equal(live.coverage.activeRuns, 1)
  assert.equal(live.agents.length, 3)
  const root = live.agents.find((a) => !a.viaLead)
  const lead = live.agents.find((a) => a.runKey === 'run-team')
  const child = live.agents.find((a) => a.id >= 7)
  assert.equal(lead.assignedBy, root.id)
  assert.equal(child.assignedBy, lead.id)
  assert.equal(child.thread, link(remote))
  assert.ok(lead.id >= 2 && lead.id < 7)
  db.prepare(
    "UPDATE orchestration_v2_projection_runs SET status='completed',completed_at=? WHERE run_id='run2'",
  ).run(now)
  assert.deepEqual(read(strict).agents, [])
})
test('named orchestrators keep incoming and outgoing assignments in a nested swarm', (t) => {
  const { worker, read } = fixture(t)
  worker('quality', 'app_owned', remote, 'run2', '/root/quality_orchestrator')
  worker('supervisor', 'app_owned', 'quality', 'run-quality')
  worker('implement', 'provider_native', 'supervisor', 'run-supervisor')
  const { agents } = read({ ...config, swarmOnly: true, swarmRunIds: ['run2'] })
  const lead = agents.find((a) => a.runKey === 'run-supervisor')
  assert.equal(lead.assignedBy, 1)
  assert.equal(agents.find((a) => a.id >= 7).assignedBy, lead.id)
  assert.equal(
    agents.find((a) => a.id === 1).assignedBy,
    agents.find((a) => a.task === 'Calendar update').id,
  )
})
test('only confirmed recent sends to this enrolled run are exposed, never bodies', (t) => {
  const { worker, read, db } = fixture(t)
  worker('team', 'app_owned')
  const strict = { ...config, swarmOnly: true, swarmRunIds: ['run2'] }
  function send(delivery, runId, at) {
    db.prepare(
      'INSERT INTO orchestration_v2_projection_turn_items VALUES(?,?,?,?,?,?)',
    ).run(
      remote,
      'run2',
      'dynamic_tool',
      'completed',
      at,
      JSON.stringify({
        toolName: 't3-code.t3_thread_send',
        input: { threadId: 'team', message: 'omitted body' },
        output: { delivery, messageId: 'msg', threadId: 'team', runId },
      }),
    )
  }
  send('started', 'run-team', '2020-01-01T00:00:00.000Z')
  send('undelivered', 'run-team', now)
  send('started', 'unrelated', now)
  assert.ok(!read(strict).agents.some((a) => a.to !== undefined))
  send('steered', 'run-team', now)
  const view = read(strict)
  const sender = view.agents.find((a) => a.runKey === 'run2')
  assert.equal(sender.to, view.agents.find((a) => a.runKey === 'run-team').id)
  assert.equal(sender.sentAt, now)
  assert.ok(!JSON.stringify(view).includes('omitted body'))
})
test('only open Atlas parallel workflow receipts supply seats, preserving separation between runs', (t) => {
  const { db, dir, read } = fixture(t)
  const strict = { ...config, swarmOnly: true, atlasResults: dir }
  const run = '1'.repeat(32)
  function receipt(id, status = 'running', role = 'Lead 1', when = Date.now()) {
    db.prepare('INSERT INTO workflow_runs VALUES(?,?,?,?,NULL)').run(
      id,
      'atlas-parallel',
      status,
      now,
    )
    mkdirSync(join(dir, id))
    writeFileSync(
      join(dir, id, 'calls.jsonl'),
      JSON.stringify({ n: 1, role, kind: 'lead', start: when }) + '\n',
    )
  }
  receipt(run)
  receipt('2'.repeat(32))
  receipt('3'.repeat(32), 'completed')
  receipt('4'.repeat(32), 'running', 'Lead 4', Date.now() - 190000)
  receipt('5'.repeat(32), 'running', 'Delivery plan')
  writeFileSync(
    join(dir, '5'.repeat(32), 'calls.jsonl'),
    JSON.stringify({
      n: 1,
      role: 'Delivery plan',
      kind: 'plan',
      start: Date.now(),
    }),
  )
  const data = read(strict)
  assert.equal(data.agents.length, 2)
  assert.equal(new Set(data.agents.map((a) => a.id)).size, 2)
  assert.equal(new Set(data.agents.map((a) => a.assignmentId)).size, 2)
  assert.ok(data.agents.every((a) => a.status === 'work'))
  writeFileSync(join(dir, run, 'STOP'), '')
  assert.equal(read(strict).agents.length, 1)
})
test('only active legacy workflow reservations from the configured root are eligible', (t) => {
  const { dir, db, read } = fixture(t)
  const id = 'b'.repeat(32)
  db.prepare('INSERT INTO workflow_runs VALUES(?,?,?,?,NULL)').run(
    id,
    'atlas-swarm',
    'running',
    now,
  )
  const folder = join(dir, id)
  mkdirSync(folder)
  const budget = { deadline: Date.now() + 180000, tokens: 2048, left: 3 }
  const step = { id: 'Delivery plan', action: 'plan' }
  writeFileSync(
    join(folder, 'state.json'),
    JSON.stringify({
      index: 0,
      budget,
      receipt: { end: false, next: step.id },
      session: { state: 'active', mode: 'small', actions: [step] },
    }),
  )
  const strict = { ...config, swarmOnly: true, legacyResults: dir }
  assert.deepEqual(read(strict).agents, [])
  writeFileSync(
    join(folder, 'reserved-1.json'),
    JSON.stringify({
      id: step.id,
      model: 'fixture',
      hash: 'a'.repeat(64),
      budget: { ...budget, left: 2, tokens: 1536 },
    }),
  )
  assert.equal(read(strict).agents.length, 1)
  assert.deepEqual(read({ ...strict, legacyResults: undefined }).agents, [])
  db.exec("UPDATE workflow_runs SET status='completed'")
  assert.deepEqual(read(strict).agents, [])
})
test('simultaneous Atlas reports are not linked to another run or to an absent lead', (t) => {
  const { dir, db, read } = fixture(t)
  for (const char of ['1', '2', '3']) {
    const id = char.repeat(32)
    db.prepare('INSERT INTO workflow_runs VALUES(?,?,?,?,NULL)').run(
      id,
      'atlas-parallel',
      'running',
      now,
    )
    const folder = join(dir, id)
    mkdirSync(folder)
    const start = Date.now() - 50
    const calls = [
      {
        n: 2,
        role: 'L1 W1',
        kind: 'edit',
        start,
        packet: {
          incoming: [{ from: 'Lead 1', vote: 'ACCEPT', note: 'Sample note' }],
        },
      },
    ]
    if (char !== '3')
      calls.unshift({
        n: 1,
        role: 'Lead 1',
        kind: 'lead',
        start,
        end: start + 1,
      })
    writeFileSync(
      join(folder, 'calls.jsonl'),
      calls.map((a) => JSON.stringify(a)).join('\n'),
    )
  }
  const strict = { ...config, swarmOnly: true, atlasResults: dir }
  assert.ok(!JSON.stringify(read(strict)).includes('Sample note'))
  const agents = read({ ...strict, includeReports: true }).agents
  assert.equal(agents.length, 5)
  const workers = agents.filter((a) => a.id >= 7)
  for (const worker of workers.slice(0, 2)) {
    const lead = agents.find((a) => a.id === worker.reportsTo)
    assert.equal(lead.project, worker.project)
    assert.equal(worker.reports[0].from, lead.id)
    assert.equal(worker.reports[0].note, 'Sample note')
  }
  assert.equal(workers.at(-1).reportsTo, undefined)
  assert.equal(workers.at(-1).reports, undefined)
})
test('ended calls in an earlier swarm cannot crowd out another active worker', (t) => {
  const { dir, db, read } = fixture(t)
  const start = Date.now() - 50
  const ended = Array.from({ length: 25 }, (_, i) => ({
    role: 'L' + (Math.floor(i / 5) + 1) + ' W' + (1 + (i % 5)),
    n: i + 1,
    kind: 'edit',
    start,
    end: start + 1,
  }))
  for (const [id, calls] of [
    ['1'.repeat(32), ended],
    ['2'.repeat(32), [{ n: 1, role: 'L1 W1', kind: 'edit', start }]],
  ]) {
    db.prepare('INSERT INTO workflow_runs VALUES(?,?,?,?,NULL)').run(
      id,
      'atlas-parallel',
      'running',
      now,
    )
    mkdirSync(join(dir, id))
    writeFileSync(
      join(dir, id, 'calls.jsonl'),
      calls.map((a) => JSON.stringify(a)).join('\n'),
    )
  }
  const view = read({ ...config, swarmOnly: true, atlasResults: dir })
  assert.equal(view.agents.filter((a) => a.status === 'work').length, 1)
  assert.equal(view.unmapped, 1)
})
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
  const { agents, unmapped } = read()
  assert.equal(agents.find((a) => a.id === 1).task, 'Quality orchestrator')
  assert.equal(
    agents.find((a) => a.id === 1).assignedBy,
    agents.find((a) => a.task === 'Calendar update').id,
  )
  assert.equal(agents.find((a) => a.id === 0).task, 'Pinned route')
  assert.equal(
    agents.find((a) => a.task === 'Delivery orchestrator'),
    undefined,
  )
  assert.equal(unmapped, 1)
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
