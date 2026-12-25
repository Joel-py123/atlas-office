import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import {
  basename,
  delimiter,
  dirname,
  isAbsolute,
  join,
  relative,
  sep,
} from 'node:path'
import { parseArgs } from 'node:util'

export const uuid = (value) =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
const label = (value, limit) =>
  typeof value === 'string' &&
  value.trim() &&
  value.length <= limit &&
  /^[\p{L}\p{N}\p{M} .,()&'!?–-]+$/u.test(value)

function validate({
  projectId,
  seats,
  discoverActive = false,
  swarmOnly = false,
  autoRegisterSwarms = false,
  swarmRunIds = [],
  atlasResults,
  legacyResults,
  includeReports = false,
  includeTitles = false,
  projectAliases = {},
  officeNames = {},
  departmentNames = {},
  departmentGuides = {},
}) {
  if (
    typeof discoverActive !== 'boolean' ||
    typeof swarmOnly !== 'boolean' ||
    typeof autoRegisterSwarms !== 'boolean' ||
    (autoRegisterSwarms && !swarmOnly) ||
    (swarmOnly && !discoverActive) ||
    typeof includeReports !== 'boolean' ||
    !Array.isArray(swarmRunIds) ||
    swarmRunIds.length > 128 ||
    swarmRunIds.some(
      (id) => typeof id !== 'string' || !/^[\w:%.+-]{1,512}$/.test(id),
    ) ||
    (atlasResults !== undefined &&
      (typeof atlasResults !== 'string' || !isAbsolute(atlasResults))) ||
    (legacyResults !== undefined &&
      (typeof legacyResults !== 'string' || !isAbsolute(legacyResults))) ||
    typeof includeTitles !== 'boolean' ||
    [departmentNames, departmentGuides].some(
      (mapping) =>
        !mapping ||
        typeof mapping !== 'object' ||
        Array.isArray(mapping) ||
        Object.entries(mapping).some(
          ([k, v]) => !['web', 'hq', 'sticky'].includes(k) || !label(v, 48),
        ) ||
        new Set(Object.values(mapping)).size !== Object.keys(mapping).length,
    ) ||
    !officeNames ||
    typeof officeNames !== 'object' ||
    Array.isArray(officeNames) ||
    Object.entries(officeNames).some(
      ([id, name]) => !/^[\w:%.+-]{1,512}$/.test(id) || !label(name, 48),
    ) ||
    !projectAliases ||
    typeof projectAliases !== 'object' ||
    Array.isArray(projectAliases) ||
    Object.entries(projectAliases).some(
      ([id, name]) => !uuid(id) || !label(name, 48),
    ) ||
    !uuid(projectId) ||
    !Array.isArray(seats) ||
    !seats.length ||
    seats.length > 127 ||
    new Set(seats.map((seat) => seat.threadId)).size !== seats.length
  )
    throw Error('Invalid mapping')
  for (const seat of seats) {
    if (
      !uuid(seat.threadId) ||
      !Number.isInteger(seat.id) ||
      seat.id < 0 ||
      seat.id > 31 ||
      !['research', 'build', 'review', 'video', 'debug'].includes(seat.room) ||
      !label(seat.project, 48) ||
      !label(seat.task, 120)
    )
      throw Error('Invalid assignment')
  }
}

function indexThreads(rows, projectId) {
  const threads = new Map()
  const environments = new Set()
  if (!Array.isArray(rows)) throw Error('Unexpected T3 response')
  for (const row of rows) {
    // Workflow and MCP identifiers are not manually mappable UUIDs. Never
    // use them to establish the trusted environment for other links.
    if (/^(?:workflow|mcp|thread:project):/.test(row.threadId)) continue
    const environment = row.link?.split('/')[4]
    environments.add(environment)
    if (
      !uuid(row.threadId) ||
      !uuid(row.projectId) ||
      (projectId && row.projectId !== projectId) ||
      threads.has(row.threadId) ||
      !uuid(environment) ||
      environments.size !== 1 ||
      row.link !==
        'https://app.t3.codes/threads/' + environment + '/' + row.threadId ||
      typeof row.creationSource !== 'string' ||
      ![null, 'fork', 'subagent'].includes(row.relationshipToParent) ||
      typeof row.waitingForInput !== 'boolean' ||
      typeof row.blockedOnThreadWait !== 'boolean' ||
      !Array.isArray(row.pendingBackgroundTasks) ||
      typeof row.status !== 'string' ||
      new Date(row.updatedAt).toISOString() !== row.updatedAt
    )
      throw Error('Unexpected T3 metadata')
    threads.set(row.threadId, row)
  }
  return threads
}

export function activity(row) {
  if (row.waitingForInput) return ['waiting', 'T3 is waiting for input.']
  if (row.blockedOnThreadWait)
    return ['waiting', 'T3 is waiting for another thread.']
  switch (row.status) {
    case 'running':
      return ['work', 'T3 reports a running thread.']
    case 'preparing':
    case 'starting':
      return ['work', 'T3 is starting the run.']
    case 'queued':
      return ['waiting', 'T3 queued the run.']
    case 'waiting':
      return ['waiting', 'T3 reports a wait.']
    case 'failed':
      return ['waiting', 'T3 reports a failed run. Check the thread.']
  }
  if (row.pendingBackgroundTasks.length)
    return ['unknown', 'T3 lists pending background work.']
  if (row.status === 'idle') return ['idle', 'T3 reports an idle thread.']
  if (
    ['completed', 'cancelled', 'interrupted', 'rolled_back'].includes(
      row.status,
    )
  ) {
    return [
      'unknown',
      `Run ${row.status.replace('_', ' ')}. Availability unknown.`,
    ]
  }
  return ['unknown', 'Unrecognized T3 state.']
}

// Native provider workers are read-only in T3. Never guess a missing parent link.
function route(row, threads) {
  const seen = new Set()
  while (
    row?.relationshipToParent === 'subagent' &&
    row.creationSource === 'provider'
  ) {
    if (seen.has(row.threadId)) throw Error('Circular T3 lineage')
    seen.add(row.threadId)
    row = threads.get(row.parentThreadId)
  }
  return { thread: row?.link, viaLead: seen.size > 0 }
}

export function snapshot(config, rows) {
  validate(config)
  const threads = indexThreads(rows, config.projectId)
  const agents = []
  for (const { id, threadId, room, task, project } of config.seats) {
    const row = threads.get(threadId)
    if (!row) continue
    const [status, detail] = activity(row)
    agents.push({
      id,
      assignmentId: threadId,
      project,
      task,
      room,
      source: null,
      updatedAt: row.updatedAt,
      ...route(row, threads),
      status,
      detail,
    })
  }
  const mapped = new Set(agents.map((agent) => agent.assignmentId))
  return {
    source: 'T3',
    updatedAt: new Date().toISOString(),
    connected: true,
    agents,
    unmapped: [...threads.values()].filter(
      (row) =>
        !mapped.has(row.threadId) &&
        ['work', 'waiting'].includes(activity(row)[0]) &&
        row.status !== 'failed',
    ).length,
  }
}

const root = realpathSync(join(import.meta.dirname, '..'))
function privateFile(file) {
  function outside(path) {
    const rel = relative(root, path)
    if (!rel.startsWith('..' + sep) && !isAbsolute(rel))
      throw Error('Use an external directory')
  }
  if (!isAbsolute(file) || !file.endsWith('.json'))
    throw Error('Expected absolute JSON path')
  outside(file)
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const target = join(realpathSync(dirname(file)), basename(file))
  outside(target)
  const stat = lstatSync(target, { throwIfNoEntry: false })
  if (stat && (!stat.isFile() || stat.size > 1048576))
    throw Error('Expected a small regular file')
  return target
}

export function setup(file, threadId, rows) {
  const thread = indexThreads(rows).get(threadId)
  if (!thread) throw Error('Current thread missing')
  const config = {
    projectId: thread.projectId,
    seats: [
      {
        id: 0,
        threadId,
        room: 'build',
        project: 'Unknown',
        task: 'T3 assignment',
      },
    ],
  }
  writeFileSync(privateFile(file), JSON.stringify(config, null, 2) + '\n', {
    mode: 0o600,
    flag: 'wx',
  })
}

function read(file) {
  return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
}

function publish(file, data) {
  if (existsSync(file)) {
    const prior = read(file)
    if (prior.source !== 'T3' || !Array.isArray(prior.agents))
      throw Error('Unrelated file')
    if (
      !data.connected &&
      typeof prior.updatedAt === 'string' &&
      Number.isFinite(Date.parse(prior.updatedAt))
    )
      data.updatedAt = prior.updatedAt
  }
  const temp = file + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temp, JSON.stringify(data), { flag: 'wx', mode: 0o600 })
    renameSync(temp, file)
  } finally {
    rmSync(temp, { force: true })
  }
}

export function poll(settings, events, list, native) {
  const file = privateFile(events)
  let data
  try {
    const config = read(privateFile(settings))
    validate(config)
    if (config.discoverActive && !native)
      throw Error('Discovery requires native access')
    const rows = list(config.projectId, config.discoverActive)
    data = snapshot(config, rows)
    if (native) data = native(data, config, rows)
    for (const agent of data.agents) {
      const row = rows.find((row) => row.threadId === agent.assignmentId)
      if (row?.latestRunId) agent.runKey ??= row.latestRunId
    }
  } catch {
    data = {
      source: 'T3',
      updatedAt: new Date(0).toISOString(),
      connected: false,
      agents: [],
    }
  }
  publish(file, data)
  return data.connected
}

function launcher() {
  const given = process.env.T3CODE_CLI_PATH
  if (given && isAbsolute(given)) return given
  const names = process.platform === 'win32' ? ['t3.exe', 't3.cmd'] : ['t3']
  for (const dir of (process.env.PATH || '')
    .split(delimiter)
    .filter(isAbsolute)) {
    for (const name of names) {
      const file = join(dir, name)
      if (existsSync(file)) return file
    }
  }
  throw Error('T3 launcher unavailable')
}

export function listThreads(projectId) {
  const args = ['thread', 'list', '--json']
  if (projectId !== undefined) {
    if (!uuid(projectId)) throw Error('Invalid project ID')
    args.push('--project', projectId)
  }
  const file = launcher()
  const options = {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000,
    maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  }
  if (process.platform === 'win32' && /\.cmd$/i.test(file)) {
    // Desktop installs a .cmd shim. Only the trusted launcher and a UUID can vary.
    if (/["%!\r\n^&|<>]/.test(file)) throw Error('Unsupported launcher path')
    const cmd = join(process.env.SystemRoot, 'System32', 'cmd.exe')
    const command = '""' + file + '" ' + args.join(' ') + '"'
    return JSON.parse(
      execFileSync(cmd, ['/d', '/s', '/c', command], {
        ...options,
        windowsVerbatimArguments: true,
      }),
    )
  }
  return JSON.parse(execFileSync(file, args, options))
}

async function main() {
  const { values } = parseArgs({
    options: {
      config: {
        type: 'string',
        default: join(homedir(), '.atlas-office', 't3.json'),
      },
      setup: { type: 'boolean' },
      once: { type: 'boolean' },
      help: { type: 'boolean' },
      native: { type: 'boolean' },
      project: { type: 'string' },
      thread: { type: 'string' },
    },
  })
  if (values.help) {
    console.log(
      'node connectors/t3.mjs [--config ABSOLUTE.json] [--setup [--project UUID] [--thread UUID] | [--native] [--once]]\nSet OFFICE_EVENTS to an external JSON file before polling. See connectors/README.md.',
    )
    return
  }
  if (values.setup && !values.once && !values.native) {
    setup(
      values.config,
      values.thread ?? process.env.T3CODE_THREAD_ID,
      listThreads(values.project),
    )
    console.log(
      'Created private mapping. Review seat 0 and labels before starting the connector.',
    )
    return
  }
  const file = process.env.OFFICE_EVENTS
  if (!file || values.setup || values.project || values.thread)
    throw Error('Invalid options')
  let native
  if (values.native) {
    const { addNative } = await import('./native.mjs')
    const database = join(process.env.T3CODE_HOME, 'userdata', 'statev2.sqlite')
    const seats = new Map()
    native = (data, config, rows) =>
      addNative(data, config, rows, database, seats)
  }
  let previous
  function tick() {
    const ok = poll(values.config, file, listThreads, native)
    if (ok !== previous) {
      if (ok) console.log('T3 snapshot saved.')
      else
        console.error(
          'T3 unavailable. Check the launcher, running server, mapping and project.',
        )
    }
    previous = ok
    process.exitCode = ok ? 0 : 1
  }
  tick()
  if (!values.once)
    setInterval(() => {
      try {
        tick()
      } catch {
        console.error(
          'Cannot update the private snapshot. Check OFFICE_EVENTS.',
        )
      }
    }, 15000)
}

if (import.meta.main) {
  try {
    await main()
  } catch {
    console.error(
      'Connector stopped. Check arguments, external JSON paths and T3 session. Run with --help.',
    )
    process.exitCode = 1
  }
}
