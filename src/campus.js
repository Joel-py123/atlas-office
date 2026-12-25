import { demo, roster } from './data'
import './campus.css'

// Demo directors and helpers never enter the live data path.
export function demoOffices(step) {
  const all = demo(step)
  return [2, 3, 4].map((lead, index) => {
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
    const desk = people[34]
    desk.name = ['Robin', 'Sage', 'Mika'][index]
    if (index !== 0) {
      const reader = people[index === 1 ? 11 : 18]
      Object.assign(reader, {
        room: 'research',
        project,
        status: 'work',
        source: 'vault',
        assignedBy: 34,
        task: index === 1 ? 'Check the project brief' : 'Check the launch plan',
        detail: 'Reading the approved demo notes for this department.',
      })
      Object.assign(desk, {
        status: 'work',
        to: reader.id,
        message:
          'Please check our department notes and return the relevant section.',
      })
    }
    return {
      id: ['01', '00', '02'][index],
      name: project,
      state: 'running',
      agents: people,
    }
  })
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
