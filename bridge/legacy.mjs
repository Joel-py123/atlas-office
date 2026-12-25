import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join, basename } from 'node:path'
import { atlasSeat } from './atlas.mjs'

const rooms = new Map([
  ['plan', 'build'],
  ['edit', 'build'],
  ['lead', 'build'],
  ['inspect', 'review'],
  ['review', 'review'],
  ['reconcile', 'review'],
  ['vote', 'review'],
])

function regular(path, limit) {
  const file = lstatSync(path, { throwIfNoEntry: false })
  if (!file) return
  if (!file.isFile() || file.nlink !== 1 || file.size > limit)
    throw Error('Invalid local receipt')
  return file
}

// Called only for a running atlas-swarm workflow in a checked run directory.
// A checkpoint names the *next* step. The runner creates a one-use reservation
// just before local inference, with a 90 second timeout and a shared deadline.
export function legacy(directory, project, departmentName) {
  const empty = { agents: [], unmapped: 0 }
  const stopped = () =>
    ['STOP', 'summary.json', 'hold.json'].some((file) =>
      existsSync(join(directory, file)),
    )
  if (stopped()) return empty
  const path = join(directory, 'state.json')
  const before = regular(path, 8 << 20)
  if (!before) return empty
  const { session, receipt, hold, index, budget } = JSON.parse(
    readFileSync(path, 'utf8'),
  )
  if (
    hold ||
    receipt?.end !== false ||
    session?.state !== 'active' ||
    !['small', 'full'].includes(session.mode) ||
    !Number.isSafeInteger(index) ||
    index < 0 ||
    index >= 120
  )
    return empty
  const step = session.actions?.[0]
  if (!step || step.id !== receipt.next || !rooms.has(step.action)) return empty
  const reservationPath = join(directory, 'reserved-' + (index + 1) + '.json')
  const reserved = regular(reservationPath, 4096)
  if (!reserved || reserved.mtimeMs < before.mtimeMs) return empty
  const at = Math.floor(reserved.mtimeMs)
  const now = Date.now()
  if (
    now < at ||
    now - at >= 90000 ||
    !Number.isSafeInteger(budget?.deadline) ||
    budget.deadline <= now
  )
    return empty
  const record = JSON.parse(readFileSync(reservationPath, 'utf8'))
  if (
    record.id !== step.id ||
    typeof record.model !== 'string' ||
    !record.model ||
    typeof record.hash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(record.hash) ||
    record.budget?.deadline !== budget.deadline ||
    !Number.isSafeInteger(budget.left) ||
    budget.left <= 0 ||
    !Number.isSafeInteger(budget.tokens) ||
    budget.tokens < 512 ||
    record.budget.left !== budget.left - 1 ||
    record.budget.tokens !== budget.tokens - 512
  )
    return empty
  // The runner atomically replaces the checkpoint at completion.
  const after = regular(path, 8 << 20)
  if (
    !after ||
    after.ino !== before.ino ||
    after.mtimeMs !== before.mtimeMs ||
    stopped()
  )
    return empty
  const small = session.mode === 'small'
  const id = atlasSeat(step.id, small)
  if (!Number.isInteger(id) || id < 0 || id >= 32)
    return { agents: [], unmapped: 1 }
  const agent = {
    id,
    project:
      (session.snap?.project === session.job?.project &&
        departmentName?.(session.snap?.project)) ||
      project,
    room: rooms.get(step.action),
    status: 'work',
    assignmentId: 'local-' + basename(directory) + '-' + (index + 1),
    task: step.id + ' · ' + step.action,
    updatedAt: new Date(at).toISOString(),
    detail: 'Local swarm call reserved. No result has been recorded yet.',
    source: null,
  }
  if (id >= 7 && (!small || id === 7)) {
    agent.reportsTo = small ? 2 : 2 + Math.floor((id - 7) / 5)
    // The supervisor can be absent while the sequential runner calls a worker.
    agent.detail += small
      ? ' Reports to the coordinator.'
      : ' Reports to Lead ' + (agent.reportsTo - 1) + '.'
  }
  return { agents: [agent], unmapped: 0 }
}
