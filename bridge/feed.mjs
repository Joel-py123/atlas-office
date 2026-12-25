import { createHash } from 'node:crypto'
const uuid = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}'
const thread = new RegExp(
  '^https://app\\.t3\\.codes/threads/' + uuid + '/' + uuid + '$',
  'i',
)
const seat = (id) => Number.isInteger(id) && id >= 0 && id < 32

// Defense in depth for a pre-sanitized export. Never pass through provider text.
function label(value, max) {
  if (typeof value !== 'string') return ''
  const text = value
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (
    /[/\\<>@]|(?:bearer|password|token|secret|api[-_ ]?key|authorization|sk-|gh[pousr]_|github_pat_|eyJ[\w-]*\.|[a-z0-9_-]{36})/i.test(
      text,
    )
  )
    return ''
  return text.slice(0, max)
}

function iso(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value) ||
    Date.parse(value) > Date.now() + 5000
  )
    throw Error('Invalid timestamp')
  return new Date(value).toISOString()
}

function agent(row, updatedAt, connected) {
  if (
    !seat(row?.id) ||
    !['research', 'build', 'review', 'video', 'debug'].includes(row.room)
  )
    return
  const result = {
    id: row.id,
    room: row.room,
    status: ['work', 'idle', 'waiting'].includes(row.status)
      ? row.status
      : 'unknown',
    project: label(row.project, 48) || 'Unknown',
    task: label(row.task, 120),
    detail: label(row.detail, 300),
    source: ['vault', 'web'].includes(row.source) ? row.source : null,
    updatedAt: row.updatedAt === undefined ? updatedAt : iso(row.updatedAt),
  }
  if (typeof row.assignmentId === 'string')
    result.occupant = createHash('sha256')
      .update(row.assignmentId)
      .digest('hex')
      .slice(0, 20)
  if (!connected) result.status = 'unknown'
  const fresh = (time) =>
    !['unknown', 'idle'].includes(result.status) &&
    Date.now() - Date.parse(time ? iso(time) : result.updatedAt) <= 30000
  if (!fresh(row.sourceAt)) result.source = null
  if (fresh(row.sentAt) && seat(row.to) && row.id !== row.to) {
    result.to = row.to
    if (row.sentAt) result.sentAt = iso(row.sentAt)
  }
  if (connected) {
    for (const field of ['assignedBy', 'reportsTo']) {
      if (seat(row[field]) && row[field] !== row.id) result[field] = row[field]
    }
    if (Array.isArray(row.reports)) {
      const reports = []
      for (const report of row.reports.slice(0, 16)) {
        if (
          !seat(report?.from) ||
          report.from === row.id ||
          !report.at ||
          Date.now() - Date.parse(iso(report.at)) > 30000
        )
          continue
        const note = label(report.note, 600)
        const vote = ['ACCEPT', 'RETURN'].includes(report.vote)
          ? report.vote
          : undefined
        reports.push({
          from: report.from,
          at: iso(report.at),
          ...(note ? { note } : {}),
          ...(vote ? { vote } : {}),
        })
      }
      if (reports.length) result.reports = reports
    }
  }
  if (
    typeof row.thread === 'string' &&
    thread.test(row.thread) &&
    (row.viaLead === undefined || typeof row.viaLead === 'boolean')
  ) {
    result.thread = row.thread
    result.viaLead = row.viaLead === true
  }
  return result
}

export function sanitize(data, screenshots = new Map()) {
  const { agents, source, connected, updatedAt } = data
  if (!Array.isArray(agents) || agents.length > 128)
    throw Error('Invalid roster')
  const result = {
    connected: connected === true,
    updatedAt: iso(updatedAt),
    source: ['T3', 'Atlas'].includes(source) ? source : 'Local feed',
    agents: [],
    unmapped:
      Number.isSafeInteger(data.unmapped) && data.unmapped > 0
        ? data.unmapped
        : 0,
  }
  if (Date.now() - Date.parse(updatedAt) > 185000) {
    result.connected = false
    result.source += ' · stale'
  }
  const seats = new Map()
  const c = data.coverage
  if (
    result.connected &&
    result.source === 'T3' &&
    ['mapped', 'active', 'swarm'].includes(c?.scope)
  ) {
    const count = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0)
    const recent = []
    if (Array.isArray(c.recent))
      for (const item of c.recent.slice(0, 5)) {
        const task = label(item?.task, 120)
        if (
          !task ||
          !['completed', 'failed', 'interrupted', 'cancelled'].includes(
            item.status,
          )
        )
          continue
        recent.push({
          task,
          status: item.status,
          updatedAt: iso(item.updatedAt),
        })
      }
    result.coverage = {
      scope: c.scope,
      ...(c.scope === 'swarm' ? { activeRuns: count(c.activeRuns) } : {}),
      runningChildren: count(c.runningChildren),
      waitingChildren: count(c.waitingChildren),
      recent,
    }
  }
  result.conflicts = []
  for (const row of agents) {
    const record = agent(row, result.updatedAt, result.connected)
    if (!record) {
      result.unmapped++
      continue
    }
    if (!seats.has(record.id)) seats.set(record.id, new Map())
    if (typeof row.screenshot === 'string')
      screenshots.set(record, row.screenshot)
    const key = JSON.stringify([
      row.assignmentId,
      screenshots.get(record),
      record,
    ])
    seats.get(record.id).set(key, record)
  }
  for (const [id, assignments] of seats) {
    const records = [...assignments.values()]
    if (records.length === 1) {
      const [person] = records
      for (const field of ['assignedBy', 'reportsTo', 'to']) {
        if (seats.get(person[field])?.size !== 1) delete person[field]
      }
      if (person.reports)
        person.reports = person.reports.filter(
          (r) => seats.get(r.from)?.size === 1,
        )
      result.agents.push(person)
    } else {
      result.conflicts.push({ id, records })
      result.agents.push({
        id,
        room: records[0].room,
        status: 'unknown',
        source: null,
        project: 'Unknown',
        task: 'Assignment conflict',
        detail: 'Multiple assignments claim this seat. Check the mapping.',
        updatedAt: result.updatedAt,
      })
    }
  }
  return result
}
