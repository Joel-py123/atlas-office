import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  writeFileSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  readFileSync,
} from 'node:fs'
import { reporter, attach } from './checkpoint.mjs'
import { sanitize } from './feed.mjs'
test('bind vault reads, sender reports and screenshots to active assignments only', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'office-sample-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const events = join(root, 'state.json'),
    directory = join(root, 'signals'),
    vault = join(root, 'notes')
  mkdirSync(vault)
  writeFileSync(join(vault, 'private.md'), 'PRIVATE MARKER')
  writeFileSync(join(root, 'other.md'), 'outside')
  const feed = {
    source: 'T3',
    connected: true,
    updatedAt: new Date().toISOString(),
    agents: [7, 9].map((id) => ({
      id,
      room: 'research',
      status: 'work',
      assignmentId: 'key' + id,
      runKey: 'first',
    })),
  }
  writeFileSync(events, JSON.stringify(feed))
  const out = reporter({ events, directory, id: 7, assignmentId: 'key7' })
  assert.throws(() => out.readNote(vault, '../other.md'))
  assert.equal(out.readNote(vault, 'private.md'), 'PRIVATE MARKER')
  out.sentTo(9)
  const capture = await out.capture({
    screenshot: () =>
      readFileSync(new URL('../public/orbit-selected.png', import.meta.url)),
  })
  const fresh = structuredClone(feed)
  attach(fresh, directory)
  assert.equal(fresh.agents[0].screenshot, capture)
  const agent = sanitize(fresh).agents[0]
  assert.equal(agent.source, 'vault')
  assert.equal(agent.to, 9)
  assert.doesNotMatch(JSON.stringify(fresh), /private.md|PRIVATE MARKER/)
  feed.agents[0].runKey = 'next'
  writeFileSync(events, JSON.stringify(feed))
  attach(feed, directory)
  assert.equal(feed.agents[0].source, undefined)
  assert.equal(feed.agents[0].screenshot, undefined)
  assert.throws(() => out.sentTo(9))
})
