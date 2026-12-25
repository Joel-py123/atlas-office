import { createHash } from 'node:crypto'
import { activity, uuid } from './t3.mjs'
import { attachAtlas, attachSends } from './swarms.mjs'

// The CLI supplies the environment and verifies that the pinned project is
// reachable. This transaction supplies current states, even between CLI checks.
function readThreads(db) {
  return db
    .prepare(
      `
    SELECT t.thread_id, t.project_id, t.updated_at,
           r.run_id, r.status, r.completed_at,
           EXISTS(SELECT 1 FROM orchestration_v2_projection_runtime_requests q
                  WHERE q.thread_id=t.thread_id AND q.status='pending') AS pending
    FROM orchestration_v2_projection_threads t
    LEFT JOIN orchestration_v2_projection_runs r ON r.thread_id=t.thread_id
      AND r.ordinal=(SELECT MAX(ordinal) FROM orchestration_v2_projection_runs WHERE thread_id=t.thread_id)
    WHERE t.deleted_at IS NULL AND t.archived_at IS NULL
  `,
    )
    .all()
}

function getWorkers(db, since) {
  return db
    .prepare(
      `
    SELECT subagent_id,thread_id,run_id,origin,status,started_at,updated_at,completed_at,child_thread_id
    FROM orchestration_v2_projection_subagents
    WHERE origin IN ('provider_native','app_owned')
    AND (completed_at IS NULL OR completed_at>=?)
    ORDER BY updated_at DESC, started_at DESC, subagent_id
  `,
    )
    .all(since)
}

function display(title, fallback) {
  if (!title) return fallback
  if (/^\/root\/[a-zA-Z0-9_-]+$/.test(title)) {
    const role = title.slice(6).replace(/[_-]+/g, ' ')
    title = role.charAt(0).toUpperCase() + role.slice(1)
  }
  if (
    !/^[\p{L}\p{N}\p{M} .,()&'!?–-]+$/u.test(title) ||
    /bearer|password|token|secret|api[-_ ]?key|authorization|sk-|eyJ[\w-]*\.|[a-z0-9_-]{36}/i.test(
      title,
    )
  )
    return fallback
  return title.trim() || fallback
}

const active = (s) =>
  ['running', 'preparing', 'starting', 'waiting', 'queued'].includes(s)
const digest = (key) => createHash('sha256').update(key).digest('hex')
const alias = (id) => digest(id).slice(0, 6)
const terminal = (s) =>
  ['completed', 'cancelled', 'failed', 'interrupted'].includes(s)

// Keep active assignments stable even if a newer record appears before them.
// Pins are reserved even when their thread is absent.
function allocate(data, candidates, seats, previous) {
  for (const agent of candidates) {
    const id = previous.get(agent.assignmentId)
    if (seats.delete(id)) agent.id = id
  }
  for (const agent of candidates) {
    agent.id ??= seats.values().next().value
    if (agent.id === undefined || data.agents.length >= 128) {
      data.unmapped++
      continue
    }
    seats.delete(agent.id)
    data.agents.push(agent)
  }
}

const chiefs = ['Delivery orchestrator', 'Quality orchestrator']
function arrange(data, parents, workers, hasChildren, previous, pins) {
  const free = new Set(Array.from({ length: 32 }, (_, i) => i))
  for (const pin of pins) free.delete(pin.id)
  // Only an exact role name can claim a free orchestrator seat.
  const remaining = workers.filter((worker) => {
    const id = chiefs.indexOf(worker.task)
    if (id === -1) return true
    if (!free.delete(id)) {
      // A pinned Viking never turns a second orchestrator into a worker.
      data.unmapped++
      return false
    }
    worker.id = id
    data.agents.push(worker)
    return false
  })
  const supervisors = remaining.filter((a) => hasChildren.has(a))
  const leaf = remaining.filter((a) => !hasChildren.has(a))
  allocate(data, leaf, new Set([...free].filter((i) => i >= 7)), previous)
  allocate(
    data,
    [...supervisors, ...parents],
    new Set([2, 3, 4, 5, 6].filter((i) => free.has(i))),
    previous,
  )
}

function assign(owners, seated) {
  for (const [worker, owner] of owners) {
    const source = seated.get(owner)
    if (source?.id != null && source.id !== worker.id)
      worker.assignedBy = source.id
  }
}

// In a run-specific office the seat is only a location. Preserve every
// continuing assignment before finding room for new roles.
function seatOffice(office, parent, workers, leads, prior) {
  const free = new Set(Array.from({ length: 32 }, (_, i) => i))
  const arrivals = []
  for (const agent of [parent, ...workers]) {
    agent.sourceRole = chiefs.includes(agent.task)
      ? agent.task
      : agent === parent
        ? 'Run lead'
        : leads.has(agent)
          ? 'Supervisor'
          : 'Worker'
    if (agent !== parent && leads.has(agent))
      agent.detail = 'Supervising assigned work. ' + agent.detail
    const id = agent.id ?? prior.get(agent.assignmentId)
    if (free.delete(id)) {
      agent.id = id
      office.agents.push(agent)
    } else arrivals.push(agent)
  }
  const priority = (a) =>
    a === parent
      ? 0
      : chiefs.includes(a.sourceRole)
        ? 1
        : a.sourceRole === 'Supervisor'
          ? 2
          : 3
  arrivals.sort((a, b) => priority(a) - priority(b))
  for (const agent of arrivals) {
    const chief = chiefs.indexOf(agent.sourceRole)
    const available = [...free]
    const lead = available.find((i) => i >= 2 && i < 7)
    const worker = available.find((i) => i >= 7)
    const id = free.has(chief)
      ? chief
      : agent.sourceRole === 'Worker'
        ? (worker ?? lead ?? available[0])
        : (lead ?? available[0])
    if (id !== undefined) {
      free.delete(id)
      agent.id = id
      office.agents.push(agent)
    } else {
      office.outside.push({
        task: agent.task,
        detail: agent.detail,
        status: agent.status,
        updatedAt: agent.updatedAt,
        assignmentId: agent.assignmentId,
        sourceRole: agent.sourceRole,
        project: agent.project,
        room: agent.room,
        parentAssignmentId: agent.parentAssignmentId,
      })
    }
  }
  office.unmapped = office.outside.length
  office.agents.sort((a, b) => a.id - b.id)
}

// Build local rosters before the single-floor fallback allocates or drops
// anyone. Only a pin belonging to this office can reserve a seat in it.
function nativeOffices(
  config,
  db,
  roots,
  threads,
  seated,
  owners,
  previous,
  now,
) {
  const teams = new Map()
  const local = new Map()
  const links = new Map()
  const copies = new Map()
  for (const [key, root] of roots) {
    if (key !== root || !seated.has(root)) continue
    const row = threads.get(root)
    const parent = { ...seated.get(root) }
    local.set(root, parent)
    const id = 't3-' + row.run_id
    const office = {
      id,
      name: Object.hasOwn(config.officeNames ?? {}, row.run_id)
        ? config.officeNames[row.run_id]
        : parent.project,
      state: row.status === 'queued' ? 'queued' : 'pending',
      agents: [],
      outside: [],
      unmapped: 0,
    }
    teams.set(root, { office, parent, workers: [] })
  }
  for (const [worker, owner] of owners) {
    const team = teams.get(roots.get(owner))
    if (!team) continue
    const copy = { ...worker }
    team.workers.push(copy)
    copies.set(worker, copy)
    links.set(copy, owner)
  }
  for (const [key, agent] of seated) {
    if (copies.has(agent)) local.set(key, copies.get(agent))
  }
  for (const [worker, owner] of links) {
    const source = local.get(owner)
    if (source) worker.parentAssignmentId = source.assignmentId
  }
  const leads = new Set([...links.values()].map((key) => local.get(key)))
  const offices = []
  for (const { office, parent, workers } of teams.values()) {
    const prior = previous.get(office.id) ?? new Map()
    seatOffice(office, parent, workers, leads, prior)
    if (parent.status === 'work' || workers.some((a) => a.status === 'work'))
      office.state = 'running'
    offices.push(office)
  }
  assign(links, local)
  attachSends(db, local, roots, now)
  return offices
}

export function discover(data, config, db, previous, describe) {
  const anchor = data.agents.find((a) => a.thread)
  if (!anchor) throw Error('Missing local T3 environment')
  const base = anchor.thread.slice(0, anchor.thread.lastIndexOf('/') + 1)
  const now = Date.now(),
    since = new Date(now - 15 * 60 * 1000).toISOString()
  const pins = new Map(config.seats.map((s) => [s.threadId, s]))
  const threads = new Map(readThreads(db).map((t) => [t.thread_id, t]))
  const title =
    config.includeTitles &&
    db.prepare(
      'SELECT substr(title,1,120) AS label FROM orchestration_v2_projection_threads WHERE thread_id=?',
    )
  function taskFor(thread, fallback) {
    if (!title || !thread) return fallback
    return display(title.get(thread.thread_id)?.label, fallback)
  }
  if (threads.get(anchor.assignmentId)?.project_id !== config.projectId)
    throw Error('T3 session mismatch')

  let records = getWorkers(db, since)
  const childIds = new Set(records.map((s) => s.child_thread_id))
  const parents = [],
    workers = []
  const seated = new Map(),
    owners = new Map(),
    roots = new Map()
  data.agents = []
  data.unmapped = 0
  const coverage = (data.coverage = {
    scope: config.swarmOnly ? 'swarm' : 'active',
    runningChildren: 0,
    waitingChildren: 0,
    recent: [],
  })
  if (config.swarmOnly) {
    const enrolled = new Set(config.swarmRunIds)
    for (const t of threads.values()) {
      if (
        !childIds.has(t.thread_id) &&
        enrolled.has(t.run_id) &&
        !t.completed_at &&
        active(t.status)
      )
        roots.set(t.thread_id, t.thread_id)
    }
    coverage.activeRuns = roots.size
    // A nested delegation inherits enrolment only through its current run.
    // A newer unrelated run on the same thread cannot inherit it.
    let size
    do {
      size = roots.size
      for (const r of records) {
        const owner = threads.get(r.thread_id),
          child = threads.get(r.child_thread_id)
        if (
          !roots.has(r.thread_id) ||
          !r.child_thread_id ||
          roots.has(r.child_thread_id) ||
          owner?.run_id !== r.run_id ||
          owner.completed_at ||
          !active(owner.status) ||
          r.completed_at ||
          !active(r.status) ||
          child?.completed_at
        )
          continue
        roots.set(r.child_thread_id, roots.get(r.thread_id))
      }
    } while (size !== roots.size)
    records = records.filter(
      (r) =>
        roots.has(r.thread_id) && threads.get(r.thread_id)?.run_id === r.run_id,
    )
  }

  function context(t) {
    const pin = pins.get(t.thread_id)
    return {
      room: pin?.room || 'build',
      project:
        pin?.project ||
        config.projectAliases?.[t.project_id] ||
        'Project ' + alias(t.project_id),
      thread: uuid(t.thread_id) ? base + t.thread_id : undefined,
    }
  }

  for (const row of threads.values()) {
    const key = row.thread_id,
      pin = pins.get(key)
    if (childIds.has(key) || /^thread:(?:delegated-task|subagent):/.test(key))
      continue
    if (config.swarmOnly && !roots.has(key)) continue
    // A runtime request can remain pending after its owning run ended.
    const live = !row.completed_at && active(row.status)
    if (!pin && !live) continue
    if (pin && row.project_id !== config.projectId)
      throw Error('Mismatched pin')
    const [status, detail] = activity({
      status: row.completed_at && active(row.status) ? 'completed' : row.status,
      waitingForInput: live && row.pending,
      pendingBackgroundTasks: [],
    })
    const agent = {
      ...context(row),
      assignmentId: key,
      runKey: row.run_id,
      task: pin?.task || taskFor(row, 'T3 run ' + alias(key)),
      source: null,
      updatedAt: row.updated_at,
      viaLead: false,
      status,
      detail: pin
        ? detail
        : detail + ' Build is the default room for unmapped threads.',
    }
    if (row.run_id) describe(agent, row.run_id)
    seated.set(key, agent)
    if (pin) {
      agent.id = pin.id
      data.agents.push(agent)
    } else parents.push(agent)
  }

  const seen = new Set()
  for (const row of records) {
    const parent = threads.get(row.thread_id)
    if (!parent) continue
    const child = threads.get(row.child_thread_id)
    const delegated = row.origin === 'app_owned'
    const key = JSON.stringify([row.thread_id, row.run_id, row.subagent_id])
    const assignmentId = (delegated ? 'delegate-' : 'native-') + digest(key)
    const identity = row.child_thread_id || assignmentId
    if (seen.has(identity)) continue
    seen.add(identity)
    const kind = delegated ? 'Delegated' : 'Native'
    const task = taskFor(child, kind + ' worker ' + assignmentId.slice(-6))
    // App-owned delegates have an independent run that can outlive the parent.
    // Native children instead belong to the exact active parent run.
    const ended = row.completed_at || terminal(row.status)
    const current = delegated && child?.run_id ? child : row
    if (ended || current.completed_at || terminal(current.status)) {
      const status = ended ? row.status : current.status
      const updatedAt =
        row.completed_at || current.completed_at || row.updated_at
      if (
        terminal(status) &&
        updatedAt >= since &&
        Date.parse(updatedAt) <= now
      )
        coverage.recent.push({ task, status, updatedAt })
      continue
    }
    if (!delegated || !child?.run_id) {
      if (
        parent.run_id !== row.run_id ||
        parent.completed_at ||
        !active(parent.status)
      )
        continue
    }
    if (!active(current.status) && !child?.pending) continue
    const waiting =
      !!child?.pending || ['queued', 'waiting'].includes(current.status)
    const status = waiting ? 'waiting' : 'work'
    coverage[waiting ? 'waitingChildren' : 'runningChildren']++
    const direct = delegated && uuid(row.child_thread_id)
    const worker = {
      ...context(threads.get(roots.get(row.thread_id)) || parent),
      assignmentId,
      task,
      status,
      source: null,
      updatedAt:
        child?.updated_at > row.updated_at ? child.updated_at : row.updated_at,
      detail:
        kind +
        ' worker ' +
        (waiting ? 'is waiting.' : 'is active.') +
        ' Room inherited from the parent.',
      viaLead: !direct,
    }
    if (direct) worker.thread = base + row.child_thread_id
    if (delegated && child?.run_id) worker.runKey = child.run_id
    if (row.child_thread_id) seated.set(row.child_thread_id, worker)
    if (parent.run_id === row.run_id) owners.set(worker, parent.thread_id)
    describe(worker, worker.runKey || row.run_id, row)
    workers.push(worker)
  }
  coverage.recent.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  coverage.recent = coverage.recent.slice(0, 5)
  if (config.swarmOnly)
    data.offices = nativeOffices(
      config,
      db,
      roots,
      threads,
      seated,
      owners,
      previous,
      now,
    )
  const hasChildren = new Set([...owners.values()].map((id) => seated.get(id)))
  arrange(data, parents, workers, hasChildren, previous, config.seats)
  assign(owners, seated)
  attachSends(db, seated, roots, now)
  previous.clear()
  for (const agent of data.agents) previous.set(agent.assignmentId, agent.id)
  for (const office of data.offices ?? [])
    previous.set(
      office.id,
      new Map(office.agents.map((a) => [a.assignmentId, a.id])),
    )
  if (config.swarmOnly) attachAtlas(data, config, db)
  return data
}
