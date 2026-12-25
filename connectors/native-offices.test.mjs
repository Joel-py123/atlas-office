import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { discover } from './discovery.mjs'

const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`
    CREATE TABLE orchestration_v2_projection_threads(thread_id TEXT PRIMARY KEY,project_id TEXT,title TEXT,updated_at TEXT,deleted_at TEXT,archived_at TEXT);
    CREATE TABLE orchestration_v2_projection_runs(run_id TEXT PRIMARY KEY,thread_id TEXT,status TEXT,ordinal INTEGER,completed_at TEXT);
    CREATE TABLE orchestration_v2_projection_subagents(subagent_id TEXT,thread_id TEXT,run_id TEXT,origin TEXT,status TEXT,started_at TEXT,updated_at TEXT,completed_at TEXT,child_thread_id TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests(thread_id TEXT,status TEXT);
    CREATE TABLE orchestration_v2_projection_turn_items(thread_id TEXT,run_id TEXT,type TEXT,status TEXT,updated_at TEXT,payload_json TEXT);
  `)
  const time = new Date().toISOString()
  function thread(id, title, parent) {
    db.prepare(
      'INSERT INTO orchestration_v2_projection_threads VALUES(?,?,?,?,NULL,NULL)',
    ).run(uuid(id), uuid(99), title, time)
    db.prepare(
      "INSERT INTO orchestration_v2_projection_runs VALUES(?,?,'running',1,NULL)",
    ).run('run-' + id, uuid(id))
    if (parent)
      db.prepare(
        "INSERT INTO orchestration_v2_projection_subagents VALUES(?,?,?,'app_owned','running',?,?,NULL,?)",
      ).run('job-' + id, uuid(parent), 'run-' + parent, time, time, uuid(id))
  }
  function send(from, to) {
    db.prepare(
      "INSERT INTO orchestration_v2_projection_turn_items VALUES(?,?,'dynamic_tool','completed',?,?)",
    ).run(
      uuid(from),
      'run-' + from,
      time,
      JSON.stringify({
        toolName: 't3-code.t3_thread_send',
        input: { threadId: uuid(to), message: 'Hidden content' },
        output: {
          threadId: uuid(to),
          runId: 'run-' + to,
          messageId: 'msg',
          delivery: 'started',
        },
      }),
    )
  }
  const config = {
    seats: [],
    projectId: uuid(99),
    projectAliases: { [uuid(99)]: 'Harbor' },
    includeTitles: true,
    swarmOnly: true,
    swarmRunIds: ['run-1', 'run-2', 'run-3'],
    officeNames: { 'run-2': 'Grove' },
  }
  const previous = new Map()
  const read = () =>
    discover(
      {
        agents: [
          {
            assignmentId: uuid(1),
            thread: 'https://app.t3.codes/threads/' + uuid(98) + '/' + uuid(1),
          },
        ],
      },
      config,
      db,
      previous,
      () => {},
    )
  return { db, config, thread, read, send }
}

test('enrolled native teams own separate seats, evidence and links even with identical roles', (t) => {
  const { db, thread, read, send, config } = fixture(t)
  for (const n of [1, 2, 3, 4]) {
    thread(n, 'Project update')
    thread(10 + n, '/root/delivery_orchestrator', n)
    thread(20 + n, 'Supervisor', 10 + n)
    thread(30 + n, 'Check layout', 20 + n)
    send(10 + n, 20 + n)
  }
  send(1, 12)
  const result = read()
  assert.equal(result.coverage.activeRuns, 3)
  assert.equal(result.offices.length, 3)
  assert.equal(result.agents.filter((a) => a.id === 0).length, 1)
  const byRun = new Map(result.offices.map((o) => [o.id, o]))
  for (const n of [1, 2, 3]) {
    const office = byRun.get('t3-run-' + n)
    assert.equal(office.name, n === 2 ? 'Grove' : 'Harbor')
    assert.equal(office.state, 'running')
    assert.equal(office.unmapped, 0)
    assert.equal(office.agents.length, 4)
    const seat = (k) => office.agents.find((a) => a.runKey === 'run-' + (k + n))
    assert.equal(seat(10).id, 0)
    assert.equal(seat(10).assignedBy, seat(0).id)
    assert.equal(seat(20).assignedBy, 0)
    assert.equal(seat(30).assignedBy, seat(20).id)
    assert.equal(seat(10).to, seat(20).id)
    assert.equal(seat(0).to, undefined)
    assert.ok(!JSON.stringify(office).includes('Hidden content'))
  }
  db.exec(
    "UPDATE orchestration_v2_projection_runs SET status='completed' WHERE run_id='run-1'",
  )
  const next = read()
  assert.equal(next.offices.length, 2)
  for (const office of next.offices)
    assert.deepEqual(office, byRun.get(office.id))
  config.swarmRunIds = []
  assert.deepEqual(read().offices, [])
})

test('office state distinguishes queued work, waiting and execution and retains existing seats', (t) => {
  const { thread, read, db } = fixture(t)
  thread(1, 'Run')
  db.exec("UPDATE orchestration_v2_projection_runs SET status='queued'")
  const [office] = read().offices
  assert.equal(office.state, 'queued')
  assert.ok(office.agents.every((a) => a.status === 'waiting'))
  db.exec("UPDATE orchestration_v2_projection_runs SET status='waiting'")
  assert.equal(read().offices[0].state, 'pending')
  thread(10, 'Archive', 1)
  const working = read().offices[0]
  assert.equal(working.state, 'running')
  const worker = working.agents.find((a) => a.task === 'Archive')
  thread(5, 'Proofread', 1)
  const after = read().offices[0].agents.find((a) => a.task === 'Archive')
  assert.equal(after.id, worker.id)
  assert.equal(after.assignmentId, worker.assignmentId)
})

test('a promoted worker keeps its face and assignment while supervising a new child', (t) => {
  const { thread, read, db, config } = fixture(t)
  config.officeNames = Object.create({ 'run-1': 'Inherited name' })
  thread(1, 'Run')
  thread(2, 'Verify', 1)
  const [office] = read().offices
  assert.equal(office.name, 'Harbor')
  const initial = office.agents.find((a) => a.task === 'Verify')
  assert.ok(initial.id >= 7)
  thread(3, 'Review', 2)
  const promoted = read().offices[0].agents
  const lead = promoted.find((a) => a.assignmentId === initial.assignmentId)
  assert.equal(lead.id, initial.id)
  assert.equal(lead.assignedBy, initial.assignedBy)
  assert.match(lead.detail, /Supervising/)
  assert.equal(promoted.find((a) => a.task === 'Review').assignedBy, lead.id)
  db.exec(
    "UPDATE orchestration_v2_projection_runs SET status='completed' WHERE run_id='run-3'",
  )
  const after = read().offices[0].agents.find(
    (a) => a.assignmentId === initial.assignmentId,
  )
  assert.equal(after.id, initial.id)
  assert.doesNotMatch(after.detail, /Supervising/)
})

for (const earlyPoll of [false, true]) {
  test(
    '31 generic T3 assignments fit with ' +
      (earlyPoll ? 'promoted' : 'existing') +
      ' supervisors',
    (t) => {
      const { thread, read } = fixture(t)
      thread(1, 'Run')
      for (let n = 10; n < 15; n++) thread(n, 'Verify', 1)
      const before = earlyPoll ? read().offices[0].agents : []
      for (let n = 10; n < 15; n++)
        for (let j = 0; j < 5; j++) thread(10 * n + j, 'Check', n)
      const [office] = read().offices
      assert.equal(office.agents.length, 31)
      assert.equal(office.unmapped, 0)
      assert.deepEqual(office.outside, [])
      const seats = new Map(office.agents.map((a) => [a.id, a]))
      assert.equal(seats.size, 31)
      for (const old of before)
        assert.equal(seats.get(old.id).assignmentId, old.assignmentId)
      for (const a of office.agents) {
        if (a.task === 'Run') assert.equal(a.sourceRole, 'Run lead')
        if (a.task === 'Verify') {
          assert.equal(a.sourceRole, 'Supervisor')
          assert.equal(seats.get(a.assignedBy).sourceRole, 'Run lead')
        }
        if (a.task === 'Check') {
          assert.equal(a.sourceRole, 'Worker')
          assert.equal(seats.get(a.assignedBy).sourceRole, 'Supervisor')
        }
      }
      assert.deepEqual(read().offices[0], office)
    },
  )
}

test('oversized T3 offices retain real assignments outside the floor with the actual parent', (t) => {
  const { thread, read, db } = fixture(t)
  thread(1, 'Run')
  thread(2, '/root/quality_orchestrator', 1)
  for (let n = 10; n < 43; n++) thread(n, 'Check', 2)
  const [office] = read().offices
  assert.equal(office.agents.length, 32)
  assert.equal(office.unmapped, 3)
  assert.equal(office.outside.length, 3)
  const parent = office.agents.find((a) => a.id === 1)
  assert.equal(parent.sourceRole, 'Quality orchestrator')
  assert.equal(
    new Set([...office.agents, ...office.outside].map((a) => a.assignmentId))
      .size,
    35,
  )
  for (const a of office.outside) {
    assert.equal(a.parentAssignmentId, parent.assignmentId)
    assert.equal(a.task, 'Check')
    assert.equal(a.sourceRole, 'Worker')
    assert.equal(a.status, 'work')
    assert.equal(a.thread, undefined)
    assert.equal(a.runKey, undefined)
  }
  const old = office.agents.find((a) => a.sourceRole === 'Worker')
  db.prepare(
    "UPDATE orchestration_v2_projection_runs SET status='completed' WHERE run_id=?",
  ).run(old.runKey)
  const [next] = read().offices
  assert.equal(next.outside.length, 2)
  assert.ok(
    office.outside.some((a) =>
      next.agents.some((b) => a.assignmentId === b.assignmentId),
    ),
  )
})

test('a seated child retains the real assignment when its parent is outside', (t) => {
  const { thread, read } = fixture(t)
  thread(1, 'Run')
  for (let n = 10; n < 40; n++) thread(n, 'Check', 1)
  assert.equal(read().offices[0].agents.length, 31)
  thread(50, 'Coordinate', 1)
  thread(51, '/root/quality_orchestrator', 50)
  const [office] = read().offices
  const child = office.agents.find(
    (a) => a.sourceRole === 'Quality orchestrator',
  )
  assert.equal(office.outside.length, 1)
  assert.equal(office.outside[0].sourceRole, 'Supervisor')
  assert.equal(child.parentAssignmentId, office.outside[0].assignmentId)
  assert.equal(child.assignedBy, undefined)
})

test('one pinned T3 office coexists with full independent teams and a single Atlas queue entry', (t) => {
  const { db, config, thread, read } = fixture(t)
  config.seats.push({
    id: 0,
    threadId: uuid(1),
    project: 'Iris',
    room: 'review',
    task: 'Pinned owner',
  })
  for (const n of [1, 2, 3]) {
    thread(n, '/root/delivery_orchestrator')
    thread(n * 100, '/root/quality_orchestrator', n)
    for (let lead = 1; lead <= 5; lead++) {
      const owner = n * 100 + lead * 10
      thread(owner, 'Verify', n)
      for (let k = 1; k <= 5; k++) thread(owner + k, 'Review', owner)
    }
  }
  config.atlasResults = tmpdir()
  db.exec(`
    CREATE TABLE workflow_runs(run_id TEXT,workflow TEXT,status TEXT,started_at TEXT,ended_at TEXT);
    CREATE TABLE workflow_steps(run_id TEXT,name TEXT,kind TEXT,status TEXT,started_at TEXT,ended_at TEXT);
    INSERT INTO workflow_runs VALUES('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','atlas-parallel','running','2020-01-01',NULL);
    INSERT INTO workflow_steps VALUES('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','@pool:atlas-jobs','queue','running','2020-01-01',NULL);
  `)
  const { offices } = read()
  assert.equal(offices.length, 4)
  assert.equal(offices.at(-1).state, 'queued')
  assert.equal(offices.find((o) => o.id === 't3-run-1').name, 'Iris')
  for (const office of offices.slice(0, 3)) {
    assert.equal(office.unmapped, 0)
    assert.equal(new Set(office.agents.map((a) => a.id)).size, 32)
    for (const a of office.agents) {
      if (a.id === 0) assert.equal(a.assignedBy, undefined)
      else if (a.id < 7) assert.equal(a.assignedBy, 0)
      else assert.ok(a.assignedBy >= 2 && a.assignedBy < 7)
    }
  }
})
