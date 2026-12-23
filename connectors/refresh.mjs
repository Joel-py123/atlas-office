import {
  Worker,
  workerData,
  isMainThread,
  parentPort,
} from 'node:worker_threads'
import { poll, listThreads } from './t3.mjs'

// The desktop CLI can take seconds to launch. Keep it off the HTTP event loop,
// sharing one in-flight request across all open views.
export function liveRefresh(config, events, database) {
  let worker,
    pending,
    last = 0,
    interval = 0
  function refresh() {
    if (pending) return pending
    if (Date.now() - last < interval) return
    worker ??= new Worker(new URL(import.meta.url), {
      workerData: { config, events, database },
    })
    pending = new Promise((resolve, reject) => {
      function done(message) {
        worker.off('error', failed)
        worker.off('exit', failed)
        interval = message.fast ? 1500 : 14000
        last = Date.now()
        resolve()
      }
      function failed() {
        if (!worker) return
        worker = undefined
        reject(Error('Local collector unavailable'))
      }
      worker.once('message', done)
      worker.once('error', failed)
      worker.once('exit', failed)
      worker.postMessage('refresh')
    }).finally(() => {
      pending = undefined
    })
    return pending
  }
  refresh.close = () => worker?.terminate()
  return refresh
}

if (!isMainThread) {
  const { config, events, database } = workerData
  const seats = new Map()
  let native, cached
  if (database) {
    const { addNative } = await import('./native.mjs')
    native = (data, settings, rows) =>
      addNative(data, settings, rows, database, seats)
  }
  parentPort.on('message', () => {
    let fast = false
    const ok = poll(
      config,
      events,
      (projectId, discover) => {
        fast = !!discover
        if (!fast) {
          cached = undefined
          return listThreads(projectId)
        }
        // Only the environment anchor is cached. Read current activity from
        // the local projection on every refresh.
        if (cached?.projectId !== projectId || Date.now() - cached.at > 30000) {
          cached = { projectId, rows: listThreads(projectId), at: Date.now() }
        }
        return cached.rows
      },
      native,
    )
    if (!ok) cached = undefined
    parentPort.postMessage({ fast })
  })
}
