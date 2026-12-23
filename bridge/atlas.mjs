// Only complete, documented full-team role identifiers are mapped.
const roles = new Map([
  ['4 to 5', 5],
  ['5 to 4', 6],
])
for (const stage of ['plan', 'independent', 'decision']) {
  roles.set('Delivery ' + stage, 0)
  roles.set('Quality ' + stage, 1)
}
for (let lead = 1; lead <= 5; lead++) {
  roles.set('Lead ' + lead, lead + 1)
  for (let worker = 1; worker <= 5; worker++) {
    roles.set('L' + lead + ' W' + worker, 7 + 5 * (lead - 1) + worker - 1)
  }
}

const rooms = new Map([
  ['plan', 'build'],
  ['edit', 'build'],
  ['lead', 'build'],
  ['inspect', 'review'],
  ['review', 'review'],
  ['reconcile', 'review'],
  ['vote', 'review'],
])

function describe(call) {
  const vote = call.response?.vote
  const lines = [
    'Call ' +
      call.n +
      (call.failed ? ' failed.' : call.end ? ' ended.' : ' started.'),
  ]
  if (['ACCEPT', 'RETURN'].includes(vote)) lines.push('Vote ' + vote + '.')
  if (call.response?.needSkill) lines.push('Requested a skill.')
  const reports = call.packet?.incoming
  if (Array.isArray(reports)) {
    const from = reports.map((r) => r?.from).filter((role) => roles.has(role))
    if (from.length)
      lines.push('Forwarded reports from ' + from.join(', ') + '.')
  }
  return lines.join(' ')
}

export function atlas(log, project, closed) {
  const calls = new Map()
  for (const line of log.split('\n')) {
    if (!line.trim()) continue
    const row = JSON.parse(line)
    if (
      !Number.isSafeInteger(row.n) ||
      !Number.isSafeInteger(row.start) ||
      row.start <= 0 ||
      (row.end !== undefined &&
        (!Number.isSafeInteger(row.end) || row.end < row.start))
    ) {
      throw Error('Invalid Atlas call')
    }
    const previous = calls.get(row.n)
    if (
      previous &&
      (previous.role !== row.role ||
        previous.start !== row.start ||
        previous.kind !== row.kind)
    ) {
      throw Error('Inconsistent Atlas call')
    }
    if (!previous?.end) calls.set(row.n, row)
  }
  if (!calls.size) throw Error('No calls')
  const grouped = new Map()
  let unmapped = 0
  let last = 0
  for (const call of calls.values()) {
    const time = call.end ?? call.start
    last = Math.max(last, time)
    const id = roles.get(call.role)
    if (id === undefined || !rooms.has(call.kind)) {
      unmapped++
      continue
    }
    if (!grouped.has(id)) grouped.set(id, [])
    grouped.get(id).push(call)
  }
  const agents = []
  for (const [id, history] of grouped) {
    history.sort((a, b) => b.start - a.start || b.n - a.n)
    for (const [index, call] of history.entries()) {
      if (index && call.end) continue
      const unresolved =
        !call.end && (closed || Date.now() - call.start > 185000)
      const room = rooms.get(call.kind)
      const time = call.end ?? call.start
      agents.push({
        id,
        room,
        project,
        assignmentId: call.n,
        updatedAt: new Date(time).toISOString(),
        status: call.end || call.failed || unresolved ? 'unknown' : 'work',
        task: call.role + ' · ' + call.kind,
        detail: describe(call) + (unresolved ? ' Outcome unresolved.' : ''),
        source: null,
      })
    }
  }
  return {
    connected: !closed,
    source: 'Atlas',
    updatedAt: new Date(last).toISOString(),
    agents,
    unmapped,
  }
}
