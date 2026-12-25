import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { discover } from './discovery.mjs'
import { snapshot } from './t3.mjs'
import { sanitize } from '../bridge/feed.mjs'

const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const now = new Date().toISOString()
const anchor = uuid(1)
function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`
    CREATE TABLE orchestration_v2_projection_threads(thread_id TEXT PRIMARY KEY,project_id TEXT,title TEXT,updated_at TEXT,deleted_at TEXT,archived_at TEXT,payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_runs(run_id TEXT PRIMARY KEY,thread_id TEXT,status TEXT,ordinal INTEGER,completed_at TEXT,payload_json TEXT);
    CREATE TABLE orchestration_v2_projection_subagents(subagent_id TEXT,thread_id TEXT,run_id TEXT,origin TEXT,status TEXT,started_at TEXT,updated_at TEXT,completed_at TEXT,child_thread_id TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests(thread_id TEXT,status TEXT);
    CREATE TABLE orchestration_v2_projection_turn_items(thread_id TEXT,run_id TEXT,type TEXT,status TEXT,updated_at TEXT,payload_json TEXT);
    CREATE TABLE workflow_runs(run_id TEXT,workflow TEXT,status TEXT,started_at TEXT,ended_at TEXT);
  `)
  const config = {
    projectId: uuid(101),
    discoverActive: true,
    swarmOnly: true,
    autoRegisterSwarms: true,
    seats: [
      {
        id: 2,
        threadId: anchor,
        project: 'Harbor',
        task: 'Pinned lead',
        room: 'review',
      },
    ],
    projectAliases: { [uuid(102)]: 'Garden', [uuid(103)]: 'Garden' },
  }
  function run(n, ordinal = 1, delegation) {
    db.prepare(
      "INSERT INTO orchestration_v2_projection_runs VALUES(?,?,'running',?,NULL,?)",
    ).run(
      ordinal === 1 ? 'run-' + n : 'new-' + n,
      uuid(n),
      ordinal,
      JSON.stringify({ delegatedTaskId: delegation }),
    )
  }
  function thread(n, parent, provider = 'app_owned') {
    db.prepare(
      "INSERT INTO orchestration_v2_projection_threads VALUES(?,?,'Private Swarm',?,NULL,NULL,?)",
    ).run(
      uuid(n),
      uuid(100 + n),
      now,
      JSON.stringify(
        parent
          ? {
              lineage: {
                relationshipToParent: 'subagent',
                parentThreadId: uuid(parent),
              },
            }
          : {},
      ),
    )
    if (provider === 'app_owned') run(n)
    if (parent)
      db.prepare(
        "INSERT INTO orchestration_v2_projection_subagents VALUES(?,?,?,?, 'running',?,?,NULL,?)",
      ).run(
        'agent-' + n,
        uuid(parent),
        'run-' + parent,
        provider,
        now,
        now,
        uuid(n),
      )
  }
  thread(1)
  const previous = new Map()
  function read(describe = () => {}) {
    return discover(
      {
        connected: true,
        source: 'T3',
        updatedAt: now,
        agents: [
          {
            assignmentId: anchor,
            thread: 'https://app.t3.codes/threads/' + uuid(90) + '/' + anchor,
          },
        ],
      },
      config,
      db,
      previous,
      describe,
    )
  }
  return { db, config, thread, run, read }
}

test('only each worker’s own task, mapping or observed web search can supply a station', (t) => {
  const { db, config, thread, read } = fixture(t)
  config.includeTitles = true
  const expected = [
    ['Debug dashboard', 'debug'],
    ['Research sales', 'research'],
    ['Verify login', 'review'],
    ['Edit video', 'video'],
    ['Build controller', 'build'],
    ['/root/review_popup', 'review'],
    ['Research office'],
    ['Build team'],
    ['Garden'],
    ['Review and build app'],
    ['Check layout'],
    ['/root/quality_orchestrator'],
    ['Build'],
    ['Review secret file'],
    ['Build and deploy'],
    ['Research desk'],
    ['Build project'],
    ['Research notes'],
    ['Review team Alpha'],
    ['Research office 2'],
    ['Build room A'],
    ['Research desk.'],
  ]
  config.officeNames = { 'run-1': 'Research notes' }
  for (const [i, [title]] of expected.entries()) {
    thread(10 + i, 1, 'provider_native')
    db.prepare(
      'UPDATE orchestration_v2_projection_threads SET title=? WHERE thread_id=?',
    ).run(title, uuid(10 + i))
  }
  const [office] = sanitize(read()).offices
  const pin = office.agents.find((a) => a.task === 'Pinned lead')
  assert.equal(pin.stationSource, 'Mapped desk')
  assert.equal(pin.room, 'review')
  for (const [name, room] of expected) {
    const task =
      name === 'Review secret file'
        ? 'Native helper'
        : name.startsWith('/root/')
          ? name.slice(6, 7).toUpperCase() + name.slice(7).replaceAll('_', ' ')
          : name
    const a = office.agents.find((a) => a.task === task)
    assert.ok(a, task)
    if (room) {
      assert.equal(a.room, room, task)
      assert.equal(a.stationSource, 'From task title')
      assert.match(a.detail, /From task title/)
      assert.equal(a.stationUnknown, undefined)
    } else {
      assert.equal(a.stationUnknown, true, task)
      assert.equal(a.stationSource, undefined)
      assert.equal(a.room, 'build')
    }
  }
  config.includeTitles = false
  const data = sanitize(
    read((a) => {
      a.source = 'web'
      a.updatedAt = new Date().toISOString()
    }),
  )
  assert(!JSON.stringify(data).includes('Debug dashboard'))
  for (const a of data.offices[0].agents) {
    if (a.task === 'Pinned lead') assert.equal(a.stationSource, 'Mapped desk')
    else {
      assert.equal(a.task, 'Native helper')
      assert.equal(a.room, 'research')
      assert.equal(a.stationSource, 'Recent web search')
    }
  }
})

test('an unmapped parent and nested delegates use functional labels without inherited stations', (t) => {
  const { config, thread, read } = fixture(t)
  thread(4)
  thread(14, 4)
  thread(24, 14, 'provider_native')
  const [office] = sanitize(read()).offices
  assert.equal(office.name, 'T3 team')
  assert.deepEqual(office.agents.map((a) => a.task).sort(), [
    'Delegated helper',
    'Native helper',
    'T3 lead',
  ])
  assert.ok(office.agents.every((a) => a.stationUnknown && a.room === 'build'))
  config.projectAliases[uuid(104)] = 'Build calendar'
  assert.ok(sanitize(read()).offices[0].agents.every((a) => a.stationUnknown))
})

test('legacy helper labels and stale searches cannot suggest a confirmed station', (t) => {
  const { thread, read } = fixture(t)
  thread(11, 1, 'provider_native')
  const data = read()
  const worker = data.offices[0].agents.find((a) => a.sourceRole === 'Worker')
  worker.task = 'Native worker 123abc'
  worker.room = 'review'
  delete worker.stationUnknown
  assert.equal(
    sanitize(data).offices[0].agents.find((a) => a.id === worker.id)
      .stationUnknown,
    true,
  )
  Object.assign(worker, {
    task: 'Research policy',
    room: 'research',
    stationSource: 'Recent web search',
    source: 'web',
    updatedAt: new Date(Date.now() - 32000).toISOString(),
  })
  const old = sanitize(data).offices[0].agents.find((a) => a.id === worker.id)
  assert.equal(old.stationUnknown, true)
  assert.equal(old.stationSource, undefined)
  data.offices[0].name = 'Atlas aaaaaa'
  assert.equal(sanitize(data).offices[0].name, 'Atlas team')
})

test('auto discovery opens three independent T3 teams, including nested work, and closes them with the last helper', (t) => {
  const { db, config, thread, read } = fixture(t)
  thread(2)
  thread(3)
  thread(4)
  assert.deepEqual(read().offices, [])
  thread(11, 1, 'provider_native')
  thread(12, 2)
  thread(13, 3)
  thread(21, 12, 'provider_native')
  db.prepare(
    "INSERT INTO orchestration_v2_projection_runtime_requests VALUES(?,'pending')",
  ).run(uuid(11))
  const data = read()
  assert.equal(data.coverage.activeRuns, 3)
  assert.equal(data.coverage.runningChildren, 3)
  assert.equal(data.coverage.waitingChildren, 1)
  assert.equal(data.agents.length, 7)
  assert(!JSON.stringify(data).includes('Private Swarm'))
  const offices = sanitize(data).offices
  assert.deepEqual(offices.map((o) => o.name).sort(), [
    'Garden',
    'Garden',
    'Harbor',
  ])
  assert.equal(new Set(offices.map((o) => o.id)).size, 3)
  const team = offices.find((o) => o.agents.length === 3)
  const get = (role) => team.agents.find((a) => a.sourceRole === role)
  assert.equal(get('Worker').assignedBy, get('Supervisor').id)
  assert.equal(get('Supervisor').assignedBy, get('Run lead').id)
  assert.equal(
    offices.find((o) => o.name === 'Harbor').agents[0].task,
    'Pinned lead',
  )
  config.swarmRunIds = ['run-2']
  assert.equal(read().offices.length, 3)
  db.exec("UPDATE orchestration_v2_projection_subagents SET status='completed'")
  assert.deepEqual(
    read().offices.map((o) => o.id),
    ['t3-run-2'],
  )
  config.swarmRunIds = []
  assert.equal(read().agents.length, 0)
})

test('inactive, orphaned, archived or superseded assignments cannot register or claim a new child', (t) => {
  const { db, run, thread, read } = fixture(t)
  for (let n = 1; n <= 7; n++) {
    if (n !== 1) thread(n)
    thread(10 + n, n)
    thread(20 + n, 10 + n, 'provider_native')
  }
  run(1, 2)
  run(12, 2, 'other-task')
  db.exec(`
    UPDATE orchestration_v2_projection_runs SET status='completed' WHERE run_id='run-13';
    UPDATE orchestration_v2_projection_runs SET status='rolled_back' WHERE run_id='run-14';
    UPDATE orchestration_v2_projection_subagents SET status='completed' WHERE subagent_id='agent-15';
    UPDATE orchestration_v2_projection_threads SET archived_at='today' WHERE thread_id='${uuid(16)}';
    UPDATE orchestration_v2_projection_threads SET deleted_at='today' WHERE thread_id='${uuid(7)}';
  `)
  assert.deepEqual(read().offices, [])
  assert.deepEqual(read().agents, [])
  db.exec(
    'UPDATE orchestration_v2_projection_runs SET payload_json=\'{"delegatedTaskId":"agent-12"}\' WHERE run_id=\'new-12\'',
  )
  assert.deepEqual(
    read().offices.map((o) => o.agents.length),
    [2],
  )
})

test('wrong parent and ambiguous active claims never cause cross-registration', (t) => {
  const { db, thread, read } = fixture(t)
  thread(2)
  thread(3, 1)
  db.exec(`UPDATE orchestration_v2_projection_threads SET payload_json='{}' WHERE thread_id='${uuid(3)}';
    INSERT INTO orchestration_v2_projection_subagents SELECT 'duplicate','${uuid(2)}','run-2',origin,status,started_at,updated_at,completed_at,child_thread_id FROM orchestration_v2_projection_subagents`)
  assert.deepEqual(read().offices, [])
  db.exec(`DELETE FROM orchestration_v2_projection_subagents WHERE subagent_id='duplicate';
    UPDATE orchestration_v2_projection_threads SET payload_json='{"lineage":{"relationshipToParent":"subagent","parentThreadId":"${uuid(2)}"}}' WHERE thread_id='${uuid(3)}'`)
  assert.deepEqual(read().offices, [])
})

test('auto registration requires explicit enabling in swarm mode and preserves manual-only mode', (t) => {
  const { config, thread, read } = fixture(t)
  thread(2, 1)
  assert.throws(
    () => snapshot({ ...config, autoRegisterSwarms: 'yes' }, []),
    /Invalid mapping/,
  )
  assert.throws(
    () => snapshot({ ...config, swarmOnly: false }, []),
    /Invalid mapping/,
  )
  config.autoRegisterSwarms = false
  assert.deepEqual(read().offices, [])
  config.swarmRunIds = ['run-1']
  assert.equal(read().offices[0].agents.length, 2)
})

test('a configured Atlas workflow reserves its exact run without hiding a concurrent T3 team', (t) => {
  const { db, config, thread, read } = fixture(t)
  config.atlasResults = import.meta.dirname
  thread(11, 1, 'provider_native')
  thread(2)
  thread(12, 2, 'provider_native')
  const id = 'a'.repeat(32)
  db.prepare(
    "UPDATE orchestration_v2_projection_runs SET run_id=? WHERE run_id='run-1'",
  ).run(id)
  db.prepare(
    "UPDATE orchestration_v2_projection_subagents SET run_id=? WHERE run_id='run-1'",
  ).run(id)
  db.prepare(
    "INSERT INTO workflow_runs VALUES(?,'atlas-parallel','running',?,NULL)",
  ).run(id, now)
  db.exec(`CREATE TABLE workflow_steps(run_id TEXT,name TEXT,kind TEXT,status TEXT,started_at TEXT,ended_at TEXT);
    INSERT INTO workflow_steps VALUES('${id}','@pool:atlas-jobs','queue','running','2020-01-01',NULL)`)
  const data = read()
  assert.deepEqual(
    data.offices.map((o) => o.id),
    ['t3-run-2', 'atlas-' + id],
  )
  assert.equal(data.offices[1].state, 'queued')
  assert.equal(data.coverage.runningChildren, 1)
})

test('an older projection with no optional metadata still registers live teams from current assignments', (t) => {
  const { db, thread, read } = fixture(t)
  thread(3, 1)
  thread(4, 3, 'provider_native')
  db.exec(`ALTER TABLE orchestration_v2_projection_threads DROP COLUMN payload_json;
    ALTER TABLE orchestration_v2_projection_runs DROP COLUMN payload_json`)
  const data = read()
  assert.equal(data.offices.length, 1)
  assert.equal(data.offices[0].agents.length, 3)
})

test('one malformed projection cannot hide other teams or register an unsafe office', (t) => {
  const { db, thread, read } = fixture(t)
  for (const n of [1, 2, 3, 4]) {
    if (n > 1) thread(n)
    thread(10 + n, n)
  }
  db.exec(`
    UPDATE orchestration_v2_projection_threads SET payload_json='{' WHERE thread_id='${uuid(12)}';
    UPDATE orchestration_v2_projection_runs SET payload_json='{' WHERE run_id='run-13';
    UPDATE orchestration_v2_projection_runs SET run_id='bad/run' WHERE run_id='run-4';
    UPDATE orchestration_v2_projection_subagents SET run_id='bad/run' WHERE run_id='run-4';
  `)
  assert.deepEqual(
    read().offices.map((o) => o.id),
    ['t3-run-1'],
  )
})
