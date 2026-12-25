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
    // The sample film is produced for one team at the shared Media office.
    if (index === 0)
      for (const id of [5, 22])
        people[id] = {
          ...all[id],
          project,
          assignedBy: id === 22 ? 5 : undefined,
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

export function labelTeams(offices, ordinals) {
  for (const office of offices) {
    if (office.provider === 'Atlas' && /^Atlas [a-f0-9]{6}$/i.test(office.name))
      office.name = 'Atlas'
  }
  const running = new Set(offices.map((o) => o.id))
  for (const key of ordinals.keys()) if (!running.has(key)) ordinals.delete(key)
  for (const o of offices) {
    const peers = offices.filter((p) => p.name === o.name)
    if (peers.length < 2) continue
    if (!ordinals.has(o.id)) {
      const taken = new Set(peers.map((p) => ordinals.get(p.id)))
      let n = 1
      while (taken.has(n)) n++
      ordinals.set(o.id, n)
    }
    o.teamNumber = ordinals.get(o.id)
  }
}
export function title(office) {
  return office.teamNumber
    ? 'Team ' + office.teamNumber + ' \u00b7 ' + office.name
    : office.name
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
