// On-demand local connector. Snapshot reads occur only while a client requests live data.
import { server } from './bridge/server.mjs'
import { poll, listThreads } from './connectors/t3.mjs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { existsSync, readFileSync } from 'node:fs'
const root = join(homedir(), '.atlas-office')
const config = join(root, 't3.json'),
  events = join(root, 'office.json')
if (!existsSync(config))
  throw Error(
    'Set up the private thread mapping first. See connectors/README.md.',
  )
let native,
  last = 0
if (process.argv.includes('--native')) {
  const { addNative } = await import('./connectors/native.mjs')
  if (!process.env.T3CODE_HOME)
    throw Error('Start from the T3 terminal with T3CODE_HOME set.')
  const db = join(process.env.T3CODE_HOME, 'userdata', 'statev2.sqlite')
  const seats = new Map()
  native = (data, settings, rows) => addNative(data, settings, rows, db, seats)
}
const port = Number(process.env.OFFICE_PORT || 4317)
const projectFile = join(root, 'projects.json')
const projects = existsSync(projectFile)
  ? JSON.parse(readFileSync(projectFile, 'utf8').replace(/^\uFEFF/, ''))
  : []
if (
  !Array.isArray(projects) ||
  projects.some((p) => typeof p !== 'string' || p.length > 28) ||
  projects.length > 4
)
  throw Error('Use up to four project aliases')
const app = server({
  projects,
  events,
  screenshots: join(root, 'signals'),
  refresh() {
    if (Date.now() - last < 14000) return
    last = Date.now()
    poll(config, events, listThreads, native)
  },
})
app.listen(port, '127.0.0.1', () =>
  console.log('Open http://127.0.0.1:' + app.address().port + '/#live'),
)
