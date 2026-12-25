export const rooms = {
  research: ['Research', -8, -5, '#5fe2d7', 'Search'],
  build: ['Build', 0, -7.2, '#83adff', 'Blocks'],
  review: ['Verify', 8, -5, '#ffc177', 'ListChecks'],
  debug: ['Debug', -9, 2, '#ff848b', 'Bug'],
  video: ['Team desk', 9, 2, '#d7a4ff', 'Users'],
  lounge: ['Lounge', 0, 7.5, '#9bdbc2', 'Armchair'],
  brain: ['AI Brain', 0, 0, '#95edff', 'Orbit'],
  web: ['Web', 3.65, 1.3, '#fcba84', 'Globe'],
}
export const colors = Object.assign(Object.create(null), {
  Grove: '#30d6a5',
  Orbit: '#ffac43',
  Harbor: '#9a88ff',
  Ember: '#ff7588',
})
export function projectColor(p) {
  if (Object.hasOwn(colors, p)) return colors[p]
  const hue = Array.from(p || '').reduce(
    (n, c) => (n * 31 + c.codePointAt(0)) % 360,
    0,
  )
  return p ? 'hsl(' + hue + ',75%,65%)' : '#95a6bd'
}
const aliases = new Map()
export function departmentLabels() {
  return ['Grove', 'Orbit', 'Harbor'].map((k) => aliases.get(k)).filter(Boolean)
}
export function setProjects(labels) {
  if (!Array.isArray(labels)) return
  const defaults = ['Grove', 'Orbit', 'Harbor', 'Ember']
  defaults.forEach((key, i) => {
    if (typeof labels[i] === 'string' && labels[i].trim()) {
      aliases.set(key, labels[i])
      colors[labels[i]] = ['#30d6a5', '#ffac43', '#bb91ff', '#65b7ff'][i]
    }
  })
}
export const reception = 34
export const names =
  'Finn Alma Jules Cleo Ivo Mae Nori Remy Nell Ori Kai Leo Vera Iris Bo Mira Noah Asha Sol Theo Fia Ali Nellie Rio Ezra Lila Jin Ada Kit Rae Max Bea Astra Opus Robin'.split(
    ' ',
  )
export const rank = (i) =>
  i < 2 ? 'chief' : i >= 32 ? 'support' : i < 7 ? 'lead' : 'worker'
export const role = (i) =>
  i === reception
    ? 'AI Brain receptionist'
    : i >= 32
      ? ['Portfolio manager', 'Independent challenger'][i - 32]
      : i < 2
        ? ['Delivery orchestrator', 'Quality orchestrator'][i]
        : i < 7
          ? 'Supervisor ' + (i - 1)
          : 'Worker ' + (i - 6) + ' · Team ' + (1 + Math.floor((i - 7) / 5))
export function roster(list = [], live = false) {
  const assignments = new Map(list.map((a) => [a.id, a]))
  return names.map((name, id) => {
    if (id === reception)
      return {
        name,
        id,
        room: 'brain',
        project: '',
        status: live ? 'unknown' : 'idle',
        task: 'Route requests to retrieval workers',
        detail:
          'Robin is the reception desk for AI Brain. Retrieval workers look up approved notes and return their findings. ' +
          (live
            ? 'An exchange appears only with a recent reception receipt.'
            : 'This is a fictional example.'),
      }
    const reserved = id >= 32
    const a = (!reserved && assignments.get(id)) || {}
    const status = reserved ? 'idle' : a.status || (live ? 'unknown' : 'idle')
    return {
      ...a,
      name,
      id,
      status,
      room:
        status === 'idle' || status === 'unknown' || !rooms[a.room]
          ? 'lounge'
          : a.stationUnknown
            ? 'video'
            : a.room,
      project: status === 'idle' ? '' : a.project || '',
      task: reserved
        ? 'On standby at Headquarters'
        : a.task || (status === 'idle' ? 'Available' : 'No recent assignment'),
      detail: reserved
        ? 'Cross-project coordination is on standby. Astra and Opus are reserved portfolio roles. Opening an office does not start a manager.'
        : a.detail || '',
    }
  })
}
// Fictional events deliberately kept separate from any connected data.
export function demo(step) {
  const jobs = [
    [
      0,
      'build',
      'Orbit',
      'Assign tasks',
      'Split booking work between the interface and checks.',
    ],
    [
      1,
      'review',
      'Orbit',
      'Check flow',
      'Comparing the finished form with the agreed acceptance checks.',
    ],
    [
      2,
      'research',
      'Grove',
      'Research lead',
      'Asked reception for the approved welcome brief.',
      null,
      reception,
    ],
    [
      3,
      'build',
      'Orbit',
      'Booking form',
      'Assembling the booking form and checking its narrow layout.',
    ],
    [
      4,
      'debug',
      'Harbor',
      'Retry issue',
      'Replaying a fictional connection drop.',
    ],
    [
      5,
      'video',
      'Ember',
      'Rough cut',
      'Choosing the first cut of a fictional travel film.',
    ],
    [
      6,
      'review',
      'Grove',
      'Review notes',
      'Waiting for the brief from Research.',
    ],
    [
      7,
      'research',
      'Grove',
      'Read brief',
      'Opened the welcome brief in the demo vault at reception’s request.',
      'vault',
    ],
    [
      8,
      'research',
      'Orbit',
      'Find examples',
      'Comparing public calendar patterns. No private information was sent.',
      'web',
    ],
    [
      12,
      'build',
      'Orbit',
      'Date picker',
      'Updated the date selection on the booking screen.',
    ],
    [13, 'build', 'Harbor', 'Empty states', 'Testing an empty inbox.'],
    [
      17,
      'debug',
      'Harbor',
      'Offline test',
      'Checking reconnection after the network comes back.',
    ],
    [
      22,
      'video',
      'Ember',
      'Captions',
      'Checking subtitle placement in a portrait frame.',
    ],
    [
      27,
      'review',
      'Orbit',
      'Keyboard test',
      'Checking tab order in a test browser.',
    ],
  ]
  if (step !== 0)
    jobs.push([
      9,
      'research',
      'Grove',
      'Find policy',
      'Retrieving the host guidance for the receptionist.',
      step === 1 ? 'vault' : null,
      step === 2 ? 2 : null,
    ])
  if (step === 3)
    jobs.push([
      10,
      'research',
      'Grove',
      'Read update',
      'Checking the latest wording.',
      'vault',
    ])
  if (step === 4)
    jobs.push([
      10,
      'build',
      'Orbit',
      'Form update',
      'Switched to the booking project after returning the brief.',
    ])
  const people = roster(
    jobs.map(([id, room, project, task, detail, source, to]) => ({
      id,
      room,
      project: aliases.get(project) || project,
      task,
      detail,
      source,
      assignedBy:
        id < 2
          ? undefined
          : id < 7
            ? id >= 5
              ? 1
              : 0
            : id === 7 || id === 9
              ? reception
              : 2 + Math.floor((id - 7) / 5),
      to: step === 2 && id === 2 ? 6 : to,
      status: id === 6 && step < 2 ? 'waiting' : 'work',
    })),
  )
  const desk = people[reception]
  desk.status = 'work'
  desk.to = step === 1 ? 9 : step === 2 ? 2 : 7
  if (step === 0) {
    people[7].to = reception
    people[7].sequence = 1
  }
  people[7].message =
    'I found the current brief. I’ll send the approved section back to reception.'
  desk.message =
    step === 1
      ? 'Ori, please retrieve the policy for Jules.'
      : step === 2
        ? 'Jules, the approved policy is ready.'
        : 'Remy, please retrieve the welcome brief for Jules.'
  people[2].message =
    step === 2
      ? 'Nori, the policy is ready for review.'
      : 'Robin, could you find the welcome brief?'
  if (step === 2) {
    people[9].to = reception
    people[9].message = 'I found the policy and checked the revision.'
  }
  return people
}
