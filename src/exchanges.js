import { reception } from './data.js'
// Keep a workflow's reporting structure separate from observed messages.
export function exchanges(agents) {
  const pairs = new Map()
  function add(from, to, event) {
    if (!agents[from] || !agents[to] || from === to) return
    const key = Math.min(from, to) + '-' + Math.max(from, to)
    if (!pairs.has(key)) pairs.set(key, { key, from, to, events: [] })
    pairs.get(key).events.push({ ...event, from, to })
  }
  for (const a of agents) {
    if (!a) continue
    if (a.reception && agents[reception]) {
      const incoming = a.reception === 'from-desk'
      add(incoming ? reception : a.id, incoming ? a.id : reception, {
        kind: 'Reception',
        at: a.receptionAt,
      })
    }
    if (a.to != null)
      add(a.id, a.to, {
        kind: 'Message',
        note: a.message,
        at: a.sentAt || a.updatedAt,
        sequence: a.sequence,
      })
    for (const r of a.reports || [])
      add(r.from, a.id, {
        kind: 'Report',
        note: r.note,
        at: r.at,
        vote: r.vote,
      })
  }
  return [...pairs.values()].map((pair) => {
    pair.events.sort(
      (a, b) =>
        (a.at || '').localeCompare(b.at || '') ||
        (a.sequence || 0) - (b.sequence || 0),
    )
    return pair
  })
}

export function exchangeLayer(stage, open) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.id = 'exchanges'
  svg.setAttribute('aria-hidden', 'true')
  stage.insertBefore(svg, stage.querySelector('#labels'))
  const items = new Map()
  function sync(pairs) {
    const visible = new Set(pairs.map((p) => p.key))
    for (const [key, item] of items)
      if (!visible.has(key)) {
        item.line.remove()
        item.button.remove()
        items.delete(key)
      }
    for (const pair of pairs) {
      if (items.has(pair.key)) continue
      const line = document.createElementNS(ns, 'path')
      const button = document.createElement('button')
      button.className = 'exchange'
      button.innerHTML =
        '<svg width="17" height="17" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 3h16q2 0 2 2v10q0 2-2 2H9l-6 4V5q0-2 1-2Z"/><path d="M7 8h11M7 12h7"/></svg>'
      button.onclick = line.onclick = () => open(pair.key)
      svg.append(line)
      stage.append(button)
      items.set(pair.key, { line, button })
    }
  }
  function draw(pairs, agents, project, w, h, focus) {
    let shown = 0
    const placed = []
    for (const { from, to, key, events } of pairs) {
      const { line, button } = items.get(key)
      const a = project(from),
        b = project(to)
      const show =
        (typeof focus !== 'number' || focus === from || focus === to) &&
        [a, b].every((p) => p.x > 0 && p.x < w && p.y > 60 && p.y < h - 40) &&
        shown < 5
      button.hidden = !show
      line.style.display = show ? '' : 'none'
      if (!show) continue
      shown++
      const x = (a.x + b.x) / 2
      let y = Math.max(
        84,
        (a.y + b.y) / 2 - Math.min(95, 44 + Math.abs(a.x - b.x) * 0.12),
      )
      while (placed.some((p) => Math.hypot(p.x - x, p.y - y) < 36)) y += 38
      placed.push({ x, y })
      line.setAttribute(
        'd',
        'M' +
          a.x +
          ' ' +
          a.y +
          ' Q' +
          x +
          ' ' +
          (2 * y - (a.y + b.y) / 2) +
          ' ' +
          b.x +
          ' ' +
          b.y,
      )
      const last = events.at(-1)
      const title =
        last.kind +
        ' · ' +
        agents[last.from].name +
        ' → ' +
        agents[last.to].name
      if (button.title !== title) {
        button.title = title
        button.setAttribute('aria-label', title)
      }
      button.style.transform =
        'translate(' +
        Math.round(x) +
        'px,' +
        Math.round(y) +
        'px) translate(-50%,-50%)'
    }
  }
  return { sync, draw }
}
