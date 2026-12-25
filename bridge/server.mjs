import { attach } from './checkpoint.mjs'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { open, readFile, realpath, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import {
  basename,
  dirname,
  extname,
  join,
  isAbsolute,
  relative,
} from 'node:path'
import { fileURLToPath } from 'node:url'
import { sanitize } from './feed.mjs'
import { atlas } from './atlas.mjs'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const types = new Map(
  Object.entries({
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.glb': 'model/gltf-binary',
    '.woff2': 'font/woff2',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
  }),
)

async function localFile(directory, name, limit) {
  const root = await realpath(directory)
  const path = await realpath(join(root, name))
  const child = relative(root, path)
  if (!child || isAbsolute(child) || child.startsWith('..'))
    throw Error('Outside directory')
  const info = await stat(path)
  if (!info.isFile() || info.size > limit) throw Error('Invalid file')
  return readFile(path)
}

function offline(source) {
  return {
    connected: false,
    updatedAt: new Date(0).toISOString(),
    source,
    agents: [],
  }
}

async function preview(directory, name, agent, requestPath, officeId) {
  if (
    typeof name !== 'string' ||
    !/^[a-z0-9][a-z0-9_-]{0,95}\.png$/i.test(name) ||
    /^(?:con|nul|prn|aux|com\d|lpt\d)\./i.test(name)
  )
    return
  const root = await realpath(directory)
  const path = join(root, name)
  if (relative(root, await realpath(path)) !== name) return
  const file = await open(path, 'r')
  try {
    const info = await file.stat()
    if (!info.isFile() || info.nlink !== 1 || info.size > 8 << 20) return
    const header = Buffer.alloc(24)
    await file.read(header, 0, 24, 0)
    const pixels = header.readUInt32BE(16) * header.readUInt32BE(20)
    if (
      header.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452' ||
      pixels === 0 ||
      pixels > 24e6
    )
      return
    const key = createHash('sha256')
      .update(
        JSON.stringify([
          name,
          info.mtimeMs,
          info.size,
          agent.project,
          agent.task,
          agent.occupant,
          officeId,
        ]),
      )
      .digest('hex')
    agent.screenshot = '/api/screenshot/' + agent.id + '/' + key
    if (agent.screenshot === requestPath) {
      const bytes = Buffer.alloc(info.size)
      const { bytesRead } = await file.read(bytes, 0, bytes.length, 0)
      if (bytesRead === bytes.length && bytes.subarray(0, 24).equals(header))
        return bytes
    }
  } finally {
    await file.close()
  }
}

async function snapshot({ events, screenshots, run, project }, requestPath) {
  try {
    if (events && run) return offline('Choose one feed')
    if (run) {
      const log = await localFile(run, 'calls.jsonl', 8 << 20)
      const closed =
        existsSync(join(run, 'STOP')) || existsSync(join(run, 'summary.json'))
      return sanitize(atlas(log.toString('utf8'), project, closed))
    }
    if (events) {
      const raw = await localFile(dirname(events), basename(events), 8 << 20)
      const input = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''))
      attach(input, screenshots)
      if (input.coverage?.scope === 'swarm' && Array.isArray(input.offices)) {
        for (const office of input.offices) {
          if (office.state !== 'queued')
            attach(
              {
                id: office.id,
                connected: input.connected,
                agents: office.agents,
              },
              screenshots,
            )
        }
      }
      const filenames = new Map()
      const data = sanitize(input, filenames)
      if (data.connected && screenshots) {
        for (const floor of [data, ...(data.offices || [])])
          for (const agent of floor.agents) {
            const name = filenames.get(agent)
            const image = await preview(
              screenshots,
              name,
              agent,
              requestPath,
              floor.id,
            ).catch(() => undefined)
            if (image) return image
          }
      }
      return data
    }
    return offline('No feed configured')
  } catch {
    return offline('Feed unavailable')
  }
}

export function server(options = {}) {
  return createServer(async (req, res) => {
    function send(code, type, body) {
      res.writeHead(code, type ? { 'Content-Type': type } : {})
      res.end(body)
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' blob: data:",
        "connect-src 'self' blob: data:",
        "font-src 'self' data:",
        "worker-src 'self' blob:",
        "base-uri 'none'",
        "frame-ancestors 'none'",
        "form-action 'none'",
      ].join('; '),
    )
    const port = req.socket.localPort
    const { host, origin, 'sec-fetch-site': site } = req.headers
    if (
      !['127.0.0.1:' + port, 'localhost:' + port].includes(host) ||
      (origin !== undefined && origin !== 'http://' + host) ||
      (site !== undefined && !['none', 'same-origin'].includes(site))
    )
      return send(403)
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405)
    const path = req.url.split('?')[0]
    try {
      if (path === '/api/mode') {
        return send(
          200,
          'application/json',
          JSON.stringify({ live: options.defaultLive === true }),
        )
      }
      if (path === '/api/review') {
        if (!options.defaultLive || !options.events)
          return send(200, 'application/json', '[]')
        // Optional human-authored decisions. Never read conversation history.
        const file = await localFile(
          dirname(options.events),
          'review.json',
          16384,
        ).catch(() => null)
        const entries = file
          ? JSON.parse(file.toString('utf8').replace(/^\uFEFF/, ''))
          : []
        const notes = Array.isArray(entries)
          ? entries.slice(0, 8).flatMap((entry) => {
              const { role, question, answer } = entry || {}
              if (
                !['Delivery', 'Quality'].includes(role) ||
                typeof question !== 'string' ||
                typeof answer !== 'string'
              )
                return []
              return [
                {
                  role,
                  question: question.slice(0, 160),
                  answer: answer.slice(0, 480),
                },
              ]
            })
          : []
        return send(200, 'application/json', JSON.stringify(notes))
      }
      if (path === '/api/projects') {
        return send(
          200,
          'application/json',
          JSON.stringify(options.projects || []),
        )
      }
      if (path === '/api/office') {
        await options.refresh?.()
        return send(
          200,
          'application/json',
          JSON.stringify(await snapshot(options)),
        )
      }
      if (/^\/api\/screenshot\/\d{1,2}\/[a-f0-9]{64}$/.test(path)) {
        const image = await snapshot(options, path)
        return Buffer.isBuffer(image)
          ? send(200, 'image/png', image)
          : send(404)
      }
      const file = path === '/' ? 'index.html' : path.slice(1)
      const type = types.get(extname(file))
      if (
        !type ||
        !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*(\/[a-zA-Z0-9_][a-zA-Z0-9_.-]*)*$/.test(
          file,
        )
      )
        return send(404)
      return send(
        200,
        type,
        await localFile(options.dist || dist, file, 64 << 20),
      )
    } catch {
      return send(404)
    }
  })
}

if (import.meta.main) {
  const port = Number(process.env.OFFICE_PORT || 4317)
  const app = server({
    events: process.env.OFFICE_EVENTS,
    screenshots: process.env.OFFICE_SCREENSHOTS,
    run: process.env.OFFICE_ATLAS_RUN,
    project: process.env.OFFICE_PROJECT,
  })
  app.listen(port, '127.0.0.1', () =>
    console.log('Office at http://127.0.0.1:' + app.address().port),
  )
}
