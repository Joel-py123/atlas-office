import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { isAbsolute } from 'node:path'
import { discover } from './discovery.mjs'

// T3 0.1.17 excludes subagents from the CLI list. Restrict this optional
// projection to provider-native children of a listed, explicitly mapped run.
const query = `
  SELECT s.subagent_id, s.child_thread_id, s.status, s.started_at, s.updated_at, s.completed_at,
         EXISTS (SELECT 1 FROM orchestration_v2_projection_runtime_requests r
                 WHERE r.thread_id = s.child_thread_id AND r.status = 'pending') AS pending
  FROM orchestration_v2_projection_subagents s
  WHERE s.thread_id = ? AND s.run_id = ? AND s.origin = 'provider_native'
  ORDER BY s.started_at, s.subagent_id
`

const actions = {
  web_search: 'web search',
  file_change: 'file change',
  command_execution: 'command',
  test: 'test',
  test_execution: 'test execution',
  test_run: 'test run',
}

function actionReader(db) {
  const table = 'orchestration_v2_projection_turn_items'
  const columns = db
    .prepare('PRAGMA table_info(' + table + ')')
    .all()
    .map((row) => row.name)
  if (
    !['thread_id', 'run_id', 'type', 'status', 'updated_at'].every((key) =>
      columns.includes(key),
    )
  ) {
    return () => {}
  }
  const unique = db.prepare(
    'SELECT count(*) AS n FROM orchestration_v2_projection_subagents WHERE child_thread_id = ?',
  )
  const latest = db.prepare(`
    SELECT type, status, updated_at FROM orchestration_v2_projection_turn_items
    WHERE thread_id = ? AND (run_id = ? OR (? AND run_id IS NULL))
      AND updated_at BETWEEN ? AND ?
      AND type IN (${Object.keys(actions)
        .map(() => '?')
        .join(',')})
      AND status IN ('completed','running','failed','cancelled')
    ORDER BY updated_at DESC LIMIT 1
  `)
  return (agent, runId, child) => {
    // Native children in 0.1.17 have null item run IDs. Only accept those
    // from a one-to-one child thread within the recorded assignment window.
    const id = child ? child.child_thread_id : agent.assignmentId
    if (!id || (child && (!child.started_at || unique.get(id).n !== 1))) return
    const now = new Date().toISOString()
    const end =
      child?.completed_at && child.completed_at < now ? child.completed_at : now
    const item = latest.get(
      id,
      runId,
      Number(!!child),
      child?.started_at || '',
      end,
      ...Object.keys(actions),
    )
    if (!item || !Number.isFinite(Date.parse(item.updated_at))) return
    agent.detail += ` Last observed action was a ${actions[item.type]} (${item.status}) at ${item.updated_at}.`
    if (
      item.type === 'web_search' &&
      item.status === 'completed' &&
      agent.status === 'work' &&
      Date.parse(now) - Date.parse(item.updated_at) <= 30000
    ) {
      agent.source = 'web'
      agent.updatedAt = item.updated_at
    }
  }
}

function state(row) {
  if (row.pending)
    return ['waiting', 'Pending request in the native worker thread.']
  if (row.status === 'failed')
    return ['waiting', 'Native worker failed. Check the parent thread.']
  if (row.completed_at || row.status === 'completed') {
    return ['unknown', 'Native worker run ended. Availability unknown.']
  }
  if (row.status === 'running')
    return ['work', 'T3 reports a running native worker.']
  if (row.status === 'waiting') return ['waiting', 'Native worker is waiting.']
  return ['unknown', 'Native worker state unknown.']
}

export function addNative(data, config, rows, file, previous = new Map()) {
  if (!isAbsolute(file)) throw Error('Expected local T3 database')
  const db = new DatabaseSync(file, { readOnly: true, allowExtension: false })
  const children = new Map()
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN')
    const describe = actionReader(db)
    if (config.discoverActive)
      return discover(data, config, db, previous, describe)
    data.coverage = {
      scope: 'mapped',
      runningChildren: 0,
      waitingChildren: 0,
      recent: [],
    }
    const list = db.prepare(query)
    for (const parent of data.agents) {
      const { latestRunId } = rows.find(
        (row) => row.threadId === parent.assignmentId,
      )
      if (typeof latestRunId !== 'string' || !latestRunId || !parent.thread)
        continue
      describe(parent, latestRunId)
      for (const row of list.iterate(parent.assignmentId, latestRunId)) {
        if (
          !row.subagent_id ||
          new Date(row.updated_at).toISOString() !== row.updated_at
        ) {
          throw Error('Unexpected native worker metadata')
        }
        const key = JSON.stringify([
          parent.assignmentId,
          latestRunId,
          row.subagent_id,
        ])
        const assignmentId =
          'native-' + createHash('sha256').update(key).digest('hex')
        if (children.has(assignmentId))
          throw Error('Duplicate native assignment')
        const [status, detail] = state(row)
        if (status === 'work') data.coverage.runningChildren++
        if (status === 'waiting' && row.status !== 'failed')
          data.coverage.waitingChildren++
        const worker = {
          assignedBy: parent.id,
          assignmentId,
          project: parent.project,
          room: parent.room,
          task: 'Native worker ' + assignmentId.slice(-6),
          source: null,
          status,
          detail,
          updatedAt: row.updated_at,
          thread: parent.thread,
          viaLead: true,
        }
        describe(worker, latestRunId, row)
        children.set(assignmentId, worker)
      }
    }
  } finally {
    db.close()
  }

  const free = new Set(Array.from({ length: 25 }, (_, i) => i + 7))
  for (const seat of config.seats) free.delete(seat.id)
  // Keep the seat throughout a run, even if a late record arrives out of order.
  for (const [key, id] of previous) {
    if (children.has(key) && free.delete(id)) children.get(key).id = id
  }
  previous.clear()
  const priority = (child) =>
    ['work', 'waiting'].includes(child.status) ? 0 : 1
  const ordered = [...children.values()].sort(
    (a, b) => priority(a) - priority(b),
  )
  for (const child of ordered) {
    child.id ??= free.values().next().value
    if (child.id === undefined || data.agents.length >= 128) {
      if (!priority(child)) data.unmapped++
      continue
    }
    free.delete(child.id)
    previous.set(child.assignmentId, child.id)
    data.agents.push(child)
  }
  return data
}
