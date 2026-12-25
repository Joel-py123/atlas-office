import { demo, roster } from './data'
import './campus.css'

// Demo directors and helpers never enter the live data path.
export function demoOffices(step) {
  const all = demo(step)
  return [3, 2]
    .map((lead, index) => {
      const project = all[lead].project
      const members = new Set(
        all.filter((a) => a.project === project).map((a) => a.id),
      )
      if (lead === 2) members.add(34)
      const people = roster()
      for (const a of all)
        if (members.has(a.id)) {
          const local = { ...a }
          for (const field of ['assignedBy', 'to', 'reportsTo'])
            if (!members.has(a[field])) delete local[field]
          people[a.id] = local
        }
      return {
        id: index ? '01' : '00',
        name: project,
        state: 'running',
        agents: people,
      }
    })
    .concat({ id: '02', name: 'Northstar', state: 'queued', agents: [] })
}

export function officeFeed(feed, office) {
  if (!office) return feed
  const helpers = [...office.agents, ...(office.outside || [])].filter((a) =>
    a.sourceRole ? a.sourceRole === 'Worker' : a.id >= 7 && a.id < 32,
  )
  return {
    ...office,
    connected: feed.connected,
    updatedAt: feed.updatedAt,
    source: feed.source,
    coverage: {
      scope: 'swarm',
      activeRuns: 1,
      runningChildren: helpers.filter((a) => a.status === 'work').length,
      waitingChildren: helpers.filter((a) => a.status === 'waiting').length,
    },
  }
}

export function title(office) {
  return (
    office.name +
    (office.provider ? ' · ' + office.id.slice(0, 5).toUpperCase() : '')
  )
}
const styles = ['mint', 'peach', 'iris', 'ice']
export function buildingStyle(id) {
  return styles[parseInt(id.slice(0, 5), 16) % styles.length]
}
export function activity(o) {
  if (o.state === 'queued')
    return o.provider === 'Atlas' ? 'Queued job · Team unconfirmed' : 'Queued'
  const people = [...o.agents, ...(o.outside || [])]
  const working = people.filter((a) => a.status === 'work').length
  const waiting = people.filter((a) => a.status === 'waiting').length
  const active = working ? working + ' working' : ''
  return (
    [
      active,
      waiting ? waiting + ' waiting' : '',
      o.unmapped ? o.unmapped + ' off floor' : '',
      o.conflicts?.length ? 'Conflicting records' : '',
    ]
      .filter(Boolean)
      .join(' · ') || 'No open calls'
  )
}

export function campusView(container, enter) {
  const path = document.createElement('div')
  path.className = 'grounds'
  const heading = document.createElement('div')
  heading.className = 'campus-heading'
  const titleEl = document.createElement('h1')
  titleEl.textContent = 'Campus'
  const caption = document.createElement('p')
  caption.setAttribute('aria-live', 'polite')
  heading.append(titleEl, caption)
  const park = document.createElement('div')
  park.className = 'park'
  const wings = document.createElement('div')
  wings.className = 'wings'
  path.append(heading, park)
  container.append(path)
  const buttons = new Map()
  function building(id, style) {
    const button = document.createElement('button')
    button.className = 'building ' + style
    button.dataset.office = id
    button.onclick = () => enter(id)
    const model = document.createElement('span')
    model.className = 'model'
    const plate = document.createElement('span')
    plate.className = 'plate'
    plate.append(
      document.createElement('strong'),
      document.createElement('small'),
    )
    button.append(model, plate)
    buttons.set(id, button)
    return button
  }
  const hq = building('hq', 'headquarters')
  hq.querySelector('strong').textContent = 'Headquarters'
  park.append(hq, wings)
  return function draw(offices, live, connected, selected, incomplete) {
    const count = offices.length
    const cue = !live
      ? 'Demo · Choose an office'
      : !connected
        ? 'Feed offline · Activity unconfirmed'
        : incomplete
          ? 'Activity incomplete · Awaiting team evidence'
          : !count
            ? 'No confirmed swarms'
            : count === 1
              ? 'One office'
              : 'Choose an office'
    if (caption.textContent !== cue) caption.textContent = cue
    hq.querySelector('small').textContent = live
      ? 'Astra & Opus · Lounge'
      : 'All rooms · Take a tour'
    const present = new Set(offices.map((o) => o.id))
    for (const [id, b] of buttons)
      if (id !== 'hq' && !present.has(id)) {
        b.remove()
        buttons.delete(id)
      }
    wings.hidden = !count
    wings.style.setProperty('--count', Math.min(3, count))
    offices.forEach((o, i) => {
      const b = buttons.get(o.id) || building(o.id, buildingStyle(o.id))
      b.dataset.state = o.state
      b.disabled = o.state === 'queued'
      b.querySelector('strong').textContent = title(o)
      b.querySelector('small').textContent = activity(o)
      if (wings.children[i] !== b)
        wings.insertBefore(b, wings.children[i] || null)
    })
    if (selected)
      (buttons.get(selected)?.disabled
        ? hq
        : buttons.get(selected) || hq
      ).focus({ preventScroll: true })
  }
}
