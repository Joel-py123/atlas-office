import { existsSync, readFileSync, realpathSync, lstatSync } from 'node:fs'
import { join, relative } from 'node:path'
import { atlas } from '../bridge/atlas.mjs'
import { legacy } from '../bridge/legacy.mjs'

// Each enabled workflow must have a matching open receipt in the private
// results folder. Never enumerate other folders or infer work from file names.
function readReceipt(root, id, includeReports, sequential) {
  const folder = join(root, id)
  if (
    !/^[a-f0-9]{32}$/.test(id) ||
    !existsSync(folder) ||
    relative(root, realpathSync(folder)) !== id
  )
    return
  const project = 'Atlas ' + id.slice(0, 6)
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
        a.task !== 'Delivery plan · plan' && !a.task.startsWith('Triage · '),
    )
  )
    return
  const age = Date.now() - Date.parse(view.updatedAt)
  if (view.connected && age >= -5000 && age <= 185000) return view
}

function roleGroup(id) {
  return id < 2 ? 0 : id < 7 ? 1 : 2
}
export function attachAtlas(data, config, db) {
  if (!config.atlasResults && !config.legacyResults) return
  const runs = db
    .prepare(
      "SELECT run_id,workflow FROM workflow_runs WHERE workflow IN ('atlas-parallel','atlas-swarm') AND status='running' AND ended_at IS NULL ORDER BY started_at,run_id",
    )
    .all()
  const free = new Set(Array.from({ length: 32 }, (_, i) => i))
  const teams = []
  for (const a of data.agents) free.delete(a.id)
  for (const { run_id: id, workflow } of runs) {
    const sequential = workflow === 'atlas-swarm'
    const folder = sequential ? config.legacyResults : config.atlasResults
    if (!folder) continue
    let view
    try {
      view = readReceipt(
        realpathSync(folder),
        id,
        config.includeReports === true,
        sequential,
      )
    } catch {
      data.unmapped++
      continue
    }
    if (!view || (!view.agents.length && !view.unmapped)) continue
    data.coverage.activeRuns++
    data.unmapped += view.unmapped
    // Allocate each run independently. A missing sender must never link to
    // a different run just because it has the same local seat number.
    teams.push({ id, agents: view.agents, remap: new Map() })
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
  for (const { id, agents, remap } of teams) {
    for (const a of agents) {
      if (!remap.has(a.id)) continue
      const record = {
        ...a,
        id: remap.get(a.id),
        assignmentId: 'atlas-' + id + '-' + a.assignmentId,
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
