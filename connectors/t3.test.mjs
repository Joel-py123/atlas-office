import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { poll, setup, snapshot } from './t3.mjs'

const environment = '00000000-0000-4000-8000-000000000001'
const projectId = '00000000-0000-4000-8000-000000000002'
const threadId = '00000000-0000-4000-8000-000000000003'
const child = '00000000-0000-4000-8000-000000000004'
const url = (id) => `https://app.t3.codes/threads/${environment}/${id}`
const updatedAt = '2026-03-19T13:41:06.105Z'
const active = {
  projectId,
  threadId,
  title: 'Private fixture',
  link: url(threadId),
  status: 'running',
  updatedAt,
  waitingForInput: false,
  blockedOnThreadWait: false,
  pendingBackgroundTasks: [],
  parentThreadId: null,
  relationshipToParent: null,
  creationSource: 'web',
}
const seat = {
  threadId,
  id: 0,
  room: 'build',
  project: 'Comet',
  task: 'Draft layout',
}
const config = { projectId, seats: [seat] }

test('only mapped IDs enter the office and the heartbeat never replaces the source time', () => {
  const data = snapshot(config, [
    active,
    { ...active, threadId: child, link: url(child) },
  ])
  assert.equal(data.connected, true)
  assert.equal(data.source, 'T3')
  assert.equal(data.unmapped, 1)
  assert.ok(Number.isFinite(Date.parse(data.updatedAt)))
  assert.deepEqual(data.agents, [
    {
      id: 0,
      assignmentId: threadId,
      project: 'Comet',
      task: 'Draft layout',
      room: 'build',
      status: 'work',
      source: null,
      updatedAt,
      thread: url(threadId),
      viaLead: false,
      detail: 'T3 reports a running thread.',
    },
  ])
})

test('a failed or terminal assignment never proves a free worker', () => {
  for (const [changes, status] of [
    [{ waitingForInput: true }, 'waiting'],
    [{ blockedOnThreadWait: true }, 'waiting'],
    [{ status: 'waiting' }, 'waiting'],
    [{ status: 'queued' }, 'waiting'],
    [{ status: 'failed' }, 'waiting'],
    [{ status: 'cancelled' }, 'unknown'],
    [{ status: 'completed' }, 'unknown'],
    [{ status: 'idle' }, 'idle'],
    [{ status: 'idle', pendingBackgroundTasks: [{}] }, 'unknown'],
    [{ status: 'new-version' }, 'unknown'],
  ]) {
    const { agents } = snapshot(config, [{ ...active, ...changes }])
    assert.equal(agents[0].status, status, JSON.stringify(changes))
  }
  assert.deepEqual(snapshot(config, []).agents, [])
  assert.equal(
    snapshot(config, [
      { ...active, status: 'completed', threadId: child, link: url(child) },
    ]).unmapped,
    0,
  )
})

test('untrusted links, malformed rows, mixed projects and ambiguous mappings fail closed', () => {
  for (const extra of [
    { link: url(child) },
    { link: url(threadId) + '?secret=1' },
    { link: 'file:///local' },
    { projectId: child },
    { threadId: 'other' },
    { updatedAt: 'bad' },
    { waitingForInput: undefined },
    { pendingBackgroundTasks: 'none' },
  ])
    assert.throws(() => snapshot(config, [{ ...active, ...extra }]))
  assert.throws(() => snapshot(config, [active, active]))
  for (const extra of [
    { id: 32 },
    { id: -1 },
    { id: '2' },
    { room: 'unspecified' },
    { task: 'file:///private' },
    { project: 'x'.repeat(49) },
  ])
    assert.throws(() =>
      snapshot({ projectId, seats: [{ ...seat, ...extra }] }, [active]),
    )
  assert.throws(() =>
    snapshot({ projectId, seats: [seat, { ...seat, id: 4 }] }, [active]),
  )
})

test('native subagents route to the exact parent and collisions remain visible', () => {
  const match = { ...config, seats: [seat, { ...seat, threadId: child }] }
  const native = {
    ...active,
    threadId: child,
    link: url(child),
    creationSource: 'provider',
    relationshipToParent: 'subagent',
    parentThreadId: threadId,
  }
  const data = snapshot(match, [active, native])
  assert.deepEqual(
    data.agents.map((row) => [
      row.id,
      row.assignmentId,
      row.thread,
      row.viaLead,
    ]),
    [
      [0, threadId, url(threadId), false],
      [0, child, url(threadId), true],
    ],
  )
  assert.equal(snapshot(match, [native]).agents[0].thread, undefined)
  const delegated = { ...native, creationSource: 'agent' }
  assert.equal(snapshot(match, [delegated]).agents[0].thread, url(child))
})

test('private setup pins the current ID and refuses overwrites', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'office-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'config.json')
  assert.throws(() => setup(file, child, [active]))
  setup(file, threadId, [active])
  const content = readFileSync(file, 'utf8')
  assert.ok(!content.includes(active.title))
  assert.equal(JSON.parse(content).seats[0].threadId, threadId)
  assert.throws(() => setup(file, threadId, [active]))
  assert.throws(
    () => setup(join(import.meta.dirname, 'fixture.json'), threadId, [active]),
    /external/,
  )
})

test('poll replaces the snapshot on failure and recovery without leaking diagnostics', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'office-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'events.json')
  const settings = join(dir, 'config.json')
  writeFileSync(settings, JSON.stringify(config))
  const read = () => JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(
    poll(settings, file, () => [active]),
    true,
  )
  assert.equal(read().agents[0].status, 'work')
  writeFileSync(file, JSON.stringify({ ...read(), updatedAt }))
  assert.equal(
    poll(settings, file, () => {
      throw Error('private fixture')
    }),
    false,
  )
  assert.equal(read().connected, false)
  assert.equal(read().updatedAt, updatedAt)
  assert.deepEqual(read().agents, [])
  assert.ok(!JSON.stringify(read()).includes('private'))
  assert.equal(
    poll(settings, file, () => [active]),
    true,
  )
  assert.deepEqual(readdirSync(dir).sort(), ['config.json', 'events.json'])
  assert.throws(() => poll(settings, settings, () => [active]))
  assert.deepEqual(JSON.parse(readFileSync(settings, 'utf8')), config)
})

test('the installed CLI entry point supports setup and one poll with a fixture launcher', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'office cli-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const windows = process.platform === 'win32'
  const cli = join(dir, windows ? 't3.cmd' : 't3')
  const config = join(dir, 'config.json')
  const events = join(dir, 'events.json')
  const fixture = join(dir, 'threads.json')
  writeFileSync(fixture, JSON.stringify([active]))
  const expected = 'thread list --json --project ' + projectId
  writeFileSync(
    cli,
    windows
      ? '@echo off\r\nif not "%*"=="' +
          expected +
          '" exit /b 1\r\ntype "%~dp0threads.json"\r\n'
      : '#!/bin/sh\n[ "$*" = "' +
          expected +
          '" ] || exit 1\ncat "$(dirname "$0")/threads.json"\n',
    { mode: 0o700 },
  )
  function run(...args) {
    return execFileSync(
      process.execPath,
      [join(import.meta.dirname, 't3.mjs'), '--config', config, ...args],
      {
        encoding: 'utf8',
        env: { ...process.env, OFFICE_EVENTS: events, T3CODE_CLI_PATH: cli },
      },
    )
  }
  assert.ok(
    !run('--setup', '--project', projectId, '--thread', threadId).includes(
      active.title,
    ),
  )
  assert.ok(!run('--once').includes(active.title))
  assert.equal(
    JSON.parse(readFileSync(events, 'utf8')).agents[0].thread,
    url(threadId),
  )
})

test('native mode restricts workers to mapped current runs and routes via their exact parent', async (t) => {
  const { DatabaseSync } = await import('node:sqlite')
  const { addNative } = await import('./native.mjs')
  const dir = mkdtempSync(join(tmpdir(), 'office-native-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'fixture.sqlite')
  const db = new DatabaseSync(file)
  db.exec(`
    CREATE TABLE orchestration_v2_projection_subagents
      (subagent_id TEXT, thread_id TEXT, run_id TEXT, origin TEXT, status TEXT, started_at TEXT,
       updated_at TEXT, completed_at TEXT, child_thread_id TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (thread_id TEXT, status TEXT);
    INSERT INTO orchestration_v2_projection_runtime_requests VALUES ('worker-b', 'pending');
  `)
  const insert = db.prepare(
    'INSERT INTO orchestration_v2_projection_subagents VALUES (?,?,?,?,?,?,?,?,?)',
  )
  for (const [worker, parent, run, origin] of [
    ['worker-a', threadId, 'current', 'provider_native'],
    ['worker-b', threadId, 'current', 'provider_native'],
    ['worker-c', threadId, 'old', 'provider_native'],
    ['worker-d', child, 'current', 'provider_native'],
    ['worker-e', threadId, 'current', 'app_owned'],
  ])
    insert.run(
      worker,
      parent,
      run,
      origin,
      'running',
      updatedAt,
      updatedAt,
      null,
      worker,
    )
  db.close()
  const rows = [{ ...active, latestRunId: 'current' }]
  const prior = new Map()
  const data = addNative(snapshot(config, rows), config, rows, file, prior)
  assert.deepEqual(
    data.agents.map((row) => [row.id, row.status, row.thread, row.viaLead]),
    [
      [0, 'work', url(threadId), false],
      [7, 'work', url(threadId), true],
      [8, 'waiting', url(threadId), true],
    ],
  )
  assert.ok(!JSON.stringify(data).includes('worker-'))
  const occupied = {
    projectId,
    seats: [seat, { ...seat, id: 7, threadId: child }],
  }
  assert.equal(
    addNative(snapshot(occupied, rows), occupied, rows, file).agents[1].id,
    8,
  )
  const writer = new DatabaseSync(file)
  writer.exec(
    "UPDATE orchestration_v2_projection_subagents SET status = 'completed' WHERE subagent_id='worker-a'",
  )
  writer.close()
  const refresh = addNative(snapshot(config, rows), config, rows, file, prior)
  const ended = refresh.agents.find(
    (row) => row.assignmentId === data.agents[1].assignmentId,
  )
  assert.equal(ended.id, 7)
  assert.equal(ended.status, 'unknown')
  assert.throws(() =>
    addNative(
      snapshot(config, rows),
      config,
      rows,
      join(dir, 'missing.sqlite'),
    ),
  )
  assert.deepEqual(readdirSync(dir), ['fixture.sqlite'])
})

test('native actions require the right run or a unique scoped child and a fresh completed search', async (t) => {
  const { DatabaseSync } = await import('node:sqlite')
  const { addNative } = await import('./native.mjs')
  const dir = mkdtempSync(join(tmpdir(), 'office-actions-'))
  const file = join(dir, 'fixture.sqlite')
  const db = new DatabaseSync(file)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  db.exec(`
    CREATE TABLE orchestration_v2_projection_subagents
      (subagent_id TEXT, thread_id TEXT, run_id TEXT, origin TEXT, status TEXT, started_at TEXT,
       updated_at TEXT, completed_at TEXT, child_thread_id TEXT);
    CREATE TABLE orchestration_v2_projection_runtime_requests (thread_id TEXT, status TEXT);
    CREATE TABLE orchestration_v2_projection_turn_items
      (thread_id TEXT, run_id TEXT, type TEXT, status TEXT, updated_at TEXT);
  `)
  const ago = (ms) => new Date(Date.now() - ms).toISOString()
  const fresh = ago(4000)
  const worker = db.prepare(
    'INSERT INTO orchestration_v2_projection_subagents VALUES (?,?,?,?,?,?,?,?,?)',
  )
  worker.run(
    'a',
    threadId,
    'current',
    'provider_native',
    'running',
    ago(60000),
    ago(1000),
    null,
    child,
  )
  const put = db.prepare(
    'INSERT INTO orchestration_v2_projection_turn_items VALUES (?,?,?,?,?)',
  )
  put.run(threadId, 'current', 'web_search', 'completed', fresh)
  put.run(threadId, 'earlier', 'command_execution', 'completed', ago(1000))
  put.run(child, null, 'file_change', 'completed', fresh)
  put.run(child, 'other', 'web_search', 'completed', ago(500))
  const rows = [{ ...active, latestRunId: 'current' }]
  const read = () =>
    addNative(snapshot(config, rows), config, rows, file).agents
  const [first, second] = read()
  assert.equal(first.source, 'web')
  assert.equal(first.updatedAt, fresh)
  assert.ok(first.detail.includes(fresh))
  assert.match(second.detail, /file change/)
  assert.equal(second.source, null)
  worker.run(
    'b',
    threadId,
    'old',
    'provider_native',
    'completed',
    updatedAt,
    updatedAt,
    updatedAt,
    child,
  )
  assert.doesNotMatch(read()[1].detail, /file change/)
  put.run(threadId, 'current', 'web_search', 'failed', ago(2000))
  assert.equal(read()[0].source, null)
  db.exec('DELETE FROM orchestration_v2_projection_turn_items')
  put.run(threadId, 'current', 'web_search', 'completed', ago(35000))
  assert.equal(read()[0].source, null)
  put.run(threadId, 'current', 'command_execution', 'completed', ago(5000))
  assert.match(read()[0].detail, /command/)
  put.run(threadId, 'current', 'test_execution', 'completed', ago(1000))
  assert.match(read()[0].detail, /test/)
})
