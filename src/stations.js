import { names } from './data'
import { title } from './campus'
export const stations = {
  research: ['Research', '#43e2ca'],
  build: ['Build', '#56acff'],
  debug: ['Debug', '#ff9750'],
  review: ['Verify', '#c49bff'],
  video: ['Media', '#fa8ca8'],
  lounge: ['Lounge', '#a5d9bb'],
  team: ['Team desk', '#c6d6ee'],
}
export function station(a) {
  if (!a || a.status === 'unknown') return
  if (a.status === 'idle') return 'lounge'
  if (a.stationUnknown || !Object.hasOwn(stations, a.room)) return 'team'
  return a.room
}
export function seating(agents) {
  const starts = { research: 0, build: 4, debug: 8, review: 12 }
  const overflow = [],
    free = new Set(Array.from({ length: 32 }, (_, i) => i)),
    seats = new Map()
  for (const a of agents) {
    const room = station(a)
    if (a.id >= 32 || !room || room === 'video') continue
    const base = starts[room]
    const slot = [...free].find((i) => i >= base && i < base + 4)
    if (slot === undefined) overflow.push(a)
    else {
      free.delete(slot)
      seats.set(a.id, slot)
    }
  }
  // Fill the shared table before lending a spare desk to a busy station.
  const spare = [...free].sort((a, b) => ((a + 16) % 32) - ((b + 16) % 32))
  for (const a of overflow.filter((a) => a.status !== 'idle'))
    seats.set(a.id, spare.shift())
  for (const a of overflow.filter((a) => a.status === 'idle'))
    seats.set(a.id, spare.pop())
  return seats
}

function el(tag, cls, content) {
  const node = document.createElement(tag)
  node.className = cls
  if (content) node.textContent = content
  return node
}
export function stationMenu(root, enter) {
  const bar = el('div', 'station-bar')
  bar.setAttribute('role', 'group')
  bar.setAttribute('aria-label', 'Find people by station')
  const panel = el('dialog', 'station-sheet')
  panel.setAttribute('aria-labelledby', 'station-title')
  const label = el('h2', '')
  label.id = 'station-title'
  const close = el('button', 'dismiss', '×')
  close.setAttribute('aria-label', 'Close station')
  close.onclick = () => panel.close()
  const list = el('div', 'station-list')
  panel.append(close, label, list)
  document.body.append(panel)
  root.append(bar)
  let current,
    previous,
    live,
    rows = []
  function open(key) {
    current = key
    const people = rows.filter(({ a }) => station(a) === key)
    const stamp = JSON.stringify([
      live,
      key,
      people.map(({ a, o }) => [
        o.id,
        title(o),
        a.id,
        a.occupant,
        a.task,
        a.status,
        a.stationSource,
      ]),
    ])
    if (panel.open && previous === stamp) return
    previous = stamp
    const focused = document.activeElement?.dataset.item
    label.textContent = stations[key][0]
    list.replaceChildren()
    if (!people.length)
      list.append(
        el(
          'p',
          '',
          key === 'lounge'
            ? 'No confirmed idle agents. Unreported seats stay empty.'
            : 'No current assignments here.',
        ),
      )
    if (key === 'team' && people.length)
      list.append(
        el('p', '', 'These people have work. Their station is unconfirmed.'),
      )
    for (const { a, o } of people) {
      const b = el('button', 'station-member')
      b.dataset.item = o.id + '/' + a.id + '/' + (a.occupant || '')
      b.append(
        el('strong', '', names[a.id] + ' · ' + title(o)),
        el(
          'span',
          '',
          a.status === 'idle' ? 'Idle' : a.task || 'Task unavailable',
        ),
      )
      const info = [
        a.status === 'waiting' ? 'Waiting' : '',
        a.stationSource,
        a.assignedBy != null
          ? 'Assigned by ' +
            (a.assignedBy === 34 ? 'Reception' : names[a.assignedBy])
          : null,
      ].filter(Boolean)
      if (info.length) b.append(el('small', '', info.join(' · ')))
      b.onclick = () => {
        panel.close()
        enter(o.id, a.id)
      }
      list.append(b)
      if (b.dataset.item === focused) b.focus({ preventScroll: true })
    }
    if (!panel.open) panel.showModal()
  }
  for (const [key, [name, color]] of Object.entries(stations)) {
    const b = el('button', 'station', name)
    b.style.setProperty('--tone', color)
    b.dataset.station = key
    const light = () => {
      for (const seat of root.querySelectorAll('.seat[data-station]'))
        seat.classList.toggle(
          'located',
          seat.dataset.station === key &&
            !seat.classList.contains('empty-place'),
        )
    }
    const clear = () =>
      root
        .querySelectorAll('.located')
        .forEach((el) => el.classList.remove('located'))
    b.onpointerenter = b.onfocus = light
    b.onpointerleave = b.onblur = clear
    b.onclick = () => {
      clear()
      open(key)
    }
    bar.append(b)
  }
  panel.addEventListener('click', (e) => {
    if (e.target === panel && !panel.matches(':hover')) panel.close()
  })
  return {
    open,
    sync(offices, isLive) {
      live = isLive
      rows = offices.flatMap((o) =>
        o.agents.filter((a) => a.id < 32 && station(a)).map((a) => ({ a, o })),
      )
      for (const b of bar.children) {
        const key = b.dataset.station
        const hits = rows.filter(({ a }) => station(a) === key)
        b.hidden = key === 'team' && !hits.length
        b.dataset.busy = String(!!hits.length)
        b.title = hits.length
          ? hits
              .map(
                ({ a, o }) =>
                  names[a.id] + ' · ' + title(o) + ' · ' + (a.task || 'Idle'),
              )
              .join('\n')
          : 'No confirmed activity'
      }
      if (panel.open) open(current)
    },
  }
}
