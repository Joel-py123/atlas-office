import { existsSync, readFileSync, realpathSync, lstatSync } from 'node:fs'
import { join, relative } from 'node:path'
import { atlas } from '../bridge/atlas.mjs'
import { legacy } from '../bridge/legacy.mjs'

// Each enabled workflow must have a matching open receipt in the private
// results folder. Never enumerate other folders or infer work from file names.
function readReceipt(root, id, includeReports, sequential, project) {
  const folder = join(root, id)
  if (!existsSync(folder) || relative(root, realpathSync(folder)) !== id) return
  if (sequential) return legacy(folder, project)
  const file = join(folder, 'calls.jsonl')
  if (
    existsSync(join(folder, 'STOP')) ||
    existsSync(join(folder, 'summary.json')) ||
    !existsSync(file)
  )
    return
  const st = lstatSync(file)
  if (!st.isFile() || st.nlink !== 1 || st.size > 8 << 20 || !st.size) return
  const log = readFileSync(file, 'utf8')
  const view = atlas(log, project, false, { includeReports })
  // Solo and team calls start with the same plan. A plan alone is not
  // sufficient evidence for the parallel feed.
  if (
    !view.agents.some(
      (a) =>
        !a.task.startsWith('Delivery plan · ') &&
        !a.task.startsWith('Triage · '),
    )
  )
    return
  const age = Date.now() - Date.parse(view.updatedAt)
  if (view.connected && age >= -5000 && age <= 185000) return view
}

function roleGroup(id) {
  return id < 2 ? 0 : id < 7 ? 1 : 2
}

// T3 registers a running workflow before acquiring both pools. An absent
// receipt alone cannot establish that the job is in a queue.
function queueReader(db) {
  const columns = new Set(
    db
      .prepare('pragma table_info(workflow_steps)')
      .all()
      .map((row) => row.name),
  )
  if (
    !['run_id', 'name', 'kind', 'status', 'started_at', 'ended_at'].every(
      (key) => columns.has(key),
    )
  )
    return
  return db.prepare(`
    SELECT 1 FROM workflow_steps
    WHERE run_id=? AND kind='queue' AND name IN ('@pool:atlas-jobs',?)
      AND status IN ('running','waiting','queued','pending')
      AND started_at<=? AND ended_at IS NULL
    LIMIT 1
  `)
}

function localAgents(agents, officeId) {
  const seats = new Set(agents.map((a) => a.id))
  return agents.map((a) => {
    const record = { ...a, assignmentId: officeId + '-' + a.assignmentId }
    if (!seats.has(a.reportsTo)) delete record.reportsTo
    return record
  })
}

export function attachAtlas(data, config, db) {
  if (!config.atlasResults && !config.legacyResults) return
  data.offices ??= []
  const runs = db
    .prepare(
      "SELECT run_id,workflow FROM workflow_runs WHERE workflow IN ('atlas-parallel','atlas-swarm') AND status='running' AND ended_at IS NULL ORDER BY started_at,run_id",
    )
    .all()
  const free = new Set(Array.from({ length: 32 }, (_, i) => i))
  const teams = []
  const queue = runs.length && queueReader(db)
  const now = new Date().toISOString()
  for (const a of data.agents) free.delete(a.id)
  for (const { run_id: id, workflow } of runs) {
    const sequential = workflow === 'atlas-swarm'
    const folder = sequential ? config.legacyResults : config.atlasResults
    if (!folder || typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id))
      continue
    const name = config.officeNames?.[id] || 'Atlas ' + id.slice(0, 6)
    const officeId = 'atlas-' + id
    if (queue?.get(id, '@pool:' + workflow, now)) {
      data.offices.push({
        id: officeId,
        name,
        state: 'queued',
        agents: [],
        unmapped: 0,
      })
      continue
    }
    let view
    try {
      view = readReceipt(
        realpathSync(folder),
        id,
        config.includeReports === true,
        sequential,
        name,
      )
    } catch {
      data.unmapped++
    }
    if (!view || (!view.agents.length && !view.unmapped)) {
      data.coverage.unavailableRuns = (data.coverage.unavailableRuns || 0) + 1
      continue
    }
    data.coverage.activeRuns++
    data.unmapped += view.unmapped
    // Keep source roles in their own office. Only the compatibility roster
    // below shares a single floor and may need to move or omit seats.
    const agents = localAgents(view.agents, officeId)
    data.offices.push({
      id: officeId,
      name,
      state: agents.some((a) => a.status === 'work') ? 'running' : 'pending',
      agents,
      unmapped: view.unmapped,
    })
    teams.push({ agents, remap: new Map() })
  }
  // Give active calls from every team priority over old report endpoints.
  for (const current of [true, false]) {
    for (const { agents, remap } of teams) {
      for (const a of agents) {
        if (current !== ['work', 'waiting'].includes(a.status)) continue
        if (a.id >= 7 && a.status === 'work') data.coverage.runningChildren++
        if (a.id >= 7 && a.status === 'waiting') data.coverage.waitingChildren++
        if (remap.has(a.id)) continue
        const target = free.has(a.id)
          ? a.id
          : [...free].find((n) => roleGroup(n) === roleGroup(a.id))
        if (target === undefined) {
          data.unmapped++
          continue
        }
        remap.set(a.id, target)
        free.delete(target)
      }
    }
  }
  for (const { agents, remap } of teams) {
    for (const a of agents) {
      if (!remap.has(a.id)) continue
      const record = {
        ...a,
        id: remap.get(a.id),
      }
      for (const key of ['assignedBy', 'to', 'reportsTo']) {
        if (remap.has(a[key])) record[key] = remap.get(a[key])
        else delete record[key]
      }
      if (record.to === undefined) delete record.sentAt
      if (a.reports)
        record.reports = a.reports
          .filter((r) => remap.has(r.from))
          .map((r) => ({ ...r, from: remap.get(r.from) }))
      data.agents.push(record)
    }
  }
}

// Attach only tool acknowledgements whose exact sender and recipient runs
// match the currently seated assignments. No prompt or reply text is selected.
export function attachSends(db, seated, roots, now) {
  if (seated.size < 2) return
  const cols = new Set(
    db
      .prepare('pragma table_info(orchestration_v2_projection_turn_items)')
      .all()
      .map((row) => row.name),
  )
  if (!cols.has('payload_json')) return
  const sends = db
    .prepare(
      `
    SELECT thread_id,run_id,updated_at,
      json_extract(payload_json,'$.output.threadId') AS recipient,
      json_extract(payload_json,'$.output.runId') AS recipientRun
    FROM orchestration_v2_projection_turn_items
    WHERE type='dynamic_tool' AND status='completed' AND updated_at BETWEEN ? AND ?
    AND json_valid(payload_json)
    AND json_extract(payload_json,'$.toolName')='t3-code.t3_thread_send'
    AND json_extract(payload_json,'$.output.delivery') IN ('started','steered')
    AND json_extract(payload_json,'$.output.messageId')!=''
    AND json_extract(payload_json,'$.input.threadId')=json_extract(payload_json,'$.output.threadId')
    ORDER BY updated_at DESC
  `,
    )
    .all(new Date(now - 30000).toISOString(), new Date(now).toISOString())
  for (const entry of sends) {
    const sender = seated.get(entry.thread_id),
      target = seated.get(entry.recipient)
    if (
      sender?.id == null ||
      target?.id == null ||
      sender === target ||
      sender.to !== undefined ||
      !entry.run_id ||
      !entry.recipientRun ||
      sender.runKey !== entry.run_id ||
      target.runKey !== entry.recipientRun ||
      roots.get(entry.thread_id) !== roots.get(entry.recipient)
    )
      continue
    sender.to = target.id
    sender.sentAt = entry.updated_at
  }
}
