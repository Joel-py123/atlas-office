// Optional instrumentation for a trusted local worker. Only the worker reads the note.
// The office receives a cue and the assignment fingerprint, never the path or contents.
import { createHash, randomUUID } from 'node:crypto'
import {
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  lstatSync,
} from 'node:fs'
import { relative, isAbsolute, join, sep, extname } from 'node:path'

const hash = (b) => createHash('sha256').update(b).digest('hex')
const fingerprint = (a) =>
  hash(JSON.stringify([a.id, a.assignmentId, a.runKey, a.project, a.task]))
const valid = (id) => Number.isSafeInteger(id) && id >= 0 && id < 32

function current(events, id) {
  const feed = JSON.parse(readFileSync(events, 'utf8'))
  const matches = feed.agents.filter((a) => a.id === id)
  const age = Date.now() - Date.parse(feed.updatedAt)
  if (
    !valid(id) ||
    !feed.connected ||
    !(age >= -5000 && age < 185000) ||
    matches.length !== 1 ||
    !matches[0].assignmentId ||
    matches[0].status !== 'work'
  )
    throw Error('No unique active assignment')
  return matches[0]
}

export function reporter({ events, directory, id, assignmentId }) {
  if (!isAbsolute(events) || !isAbsolute(directory))
    throw Error('Absolute private paths required')
  const active = current(events, id)
  if (assignmentId !== active.assignmentId) throw Error('Wrong assignment')
  const binding = fingerprint(active)
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const dir = realpathSync(directory)
  function save(file, content) {
    const temp = join(dir, randomUUID() + '.tmp')
    writeFileSync(temp, content, { mode: 0o600, flag: 'wx' })
    renameSync(temp, join(dir, file))
  }
  function send(kind, detail = {}) {
    if (fingerprint(current(events, id)) !== binding)
      throw Error('Assignment changed')
    save(
      id + '-' + kind + '.json',
      JSON.stringify({ binding, at: new Date().toISOString(), ...detail }),
    )
  }
  return {
    readNote(vault, file) {
      const root = realpathSync(vault),
        path = realpathSync(join(root, file))
      const rel = relative(root, path)
      if (
        !rel ||
        rel === '..' ||
        rel.startsWith('..' + sep) ||
        isAbsolute(rel) ||
        extname(path) !== '.md' ||
        !statSync(path).isFile()
      )
        throw Error('Expected a vault note')
      const note = readFileSync(path, 'utf8')
      send('vault')
      return note
    },
    // Call after the original transport accepts the message.
    sentTo(to) {
      if (id === to) throw Error('Expected another agent')
      send('sent', { to, recipient: fingerprint(current(events, to)) })
    },
    async capture(locator, mask = []) {
      const bytes = await locator.screenshot({
        animations: 'disabled',
        mask,
        type: 'png',
      })
      if (bytes.length > 8 * 1024 * 1024) throw Error('Preview too large')
      const file = hash(bytes) + '.png'
      try {
        writeFileSync(join(dir, file), bytes, { mode: 0o600, flag: 'wx' })
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
      }
      send('image', { file })
      return file
    },
  }
}

export function attach(feed, dir) {
  if (!dir || !feed.connected) return
  for (const a of feed.agents) {
    if (!valid(a.id) || !a.assignmentId || a.status !== 'work') continue
    for (const kind of ['vault', 'sent', 'image']) {
      try {
        const file = join(dir, a.id + '-' + kind + '.json')
        const st = lstatSync(file)
        if (!st.isFile() || st.size > 2048) continue
        const cue = JSON.parse(readFileSync(file, 'utf8'))
        const age = Date.now() - Date.parse(cue.at)
        if (
          cue.binding !== fingerprint(a) ||
          !(age >= 0 && age < (kind === 'image' ? 3600000 : 30000))
        )
          continue
        if (kind === 'image' && /^[a-f0-9]{64}\.png$/.test(cue.file))
          a.screenshot = cue.file
        if (
          kind === 'vault' &&
          (!a.source || Date.parse(cue.at) > Date.parse(a.updatedAt))
        ) {
          a.source = 'vault'
          a.sourceAt = cue.at
        }
        if (
          kind === 'sent' &&
          valid(cue.to) &&
          feed.agents.some(
            (b) => b.id === cue.to && fingerprint(b) === cue.recipient,
          )
        ) {
          a.to = cue.to
          a.sentAt = cue.at
        }
      } catch {
        /* Missing or incomplete checkpoints have no effect. */
      }
    }
  }
}
