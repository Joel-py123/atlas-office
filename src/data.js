export const rooms = {
  research: ['Research', -8, -5, '#5fe2d7', 'Search'],
  build: ['Build', 0, -7.2, '#83adff', 'Blocks'],
  review: ['Review', 8, -5, '#ffc177', 'ListChecks'],
  debug: ['Debugging', -9, 2, '#ff848b', 'Bug'],
  video: ['Studio', 9, 2, '#d7a4ff', 'Clapperboard'],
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
export const names =
  'Finn Alma Jules Cleo Ivo Mae Nori Remy Nell Ori Kai Leo Vera Iris Bo Mira Noah Asha Sol Theo Fia Ali Nellie Rio Ezra Lila Jin Ada Kit Rae Max Bea Astra Opus'.split(
    ' ',
  )
export const rank = (i) =>
  i < 2 || i >= 32 ? 'chief' : i < 7 ? 'lead' : 'worker'
export const role = (i) =>
  i >= 32
    ? ['Portfolio manager', 'Independent challenger'][i - 32]
    : i < 2
      ? ['Delivery orchestrator', 'Quality orchestrator'][i]
      : i < 7
        ? 'Supervisor ' + (i - 1)
        : 'Worker ' + (i - 6) + ' · Team ' + (1 + Math.floor((i - 7) / 5))
export function roster(list = [], live = false) {
  const assignments = new Map(list.map((a) => [a.id, a]))
  return names.map((name, id) => {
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
          : a.room,
      project: status === 'idle' ? '' : a.project || '',
      task: reserved
        ? 'Standing by for another office'
        : a.task || (status === 'idle' ? 'Available' : 'No recent assignment'),
      detail: reserved
        ? 'Cross-project coordination is on hold. No session is running for this role.'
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
      'Vault reception',
      'Routed the request to Remy. Reception does not read the vault.',
      null,
      7,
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
  return roster(
    jobs.map(([id, room, project, task, detail, source, to]) => ({
      id,
      room,
      project: aliases.get(project) || project,
      task,
      detail,
      source,
      to: step === 2 && id === 2 ? 6 : to,
      status: id === 6 && step < 2 ? 'waiting' : 'work',
    })),
  )
}
