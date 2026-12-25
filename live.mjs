// On-demand local connector. Snapshot reads occur only while a client requests live data.
import { server } from './bridge/server.mjs'
import { liveRefresh } from './connectors/refresh.mjs'
import { join, isAbsolute } from 'node:path'
import { homedir } from 'node:os'
import { existsSync, readFileSync } from 'node:fs'
const root = process.env.OFFICE_PROFILE_DIR || join(homedir(), '.atlas-office')
if (!isAbsolute(root)) throw Error('Use an absolute private profile directory')
const config = join(root, 't3.json'),
  events = join(root, 'office.json')
if (!existsSync(config))
  throw Error(
    'Set up the private thread mapping first. See connectors/README.md.',
  )
let database
if (process.argv.includes('--native')) {
  if (!process.env.T3CODE_HOME)
    throw Error('Start from the T3 terminal with T3CODE_HOME set.')
  database = join(process.env.T3CODE_HOME, 'userdata', 'statev2.sqlite')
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
  defaultLive: true,
  projects,
  events,
  screenshots: join(root, 'signals'),
  refresh: liveRefresh(config, events, database),
})
app.listen(port, '127.0.0.1', () =>
  console.log('Open http://127.0.0.1:' + app.address().port + '/#live'),
)
