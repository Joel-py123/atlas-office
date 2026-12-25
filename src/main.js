import './style.css'
import {
  demoOffices,
  labelTeams,
  officeFeed,
  title as officeTitle,
  activity,
} from './campus'
import { campusView } from './commons'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { bindSwipe } from './swipe'
import { exchanges, exchangeLayer } from './exchanges'
import {
  Users,
  Building2,
  ArrowLeft,
  House,
  Minus,
  Plus,
  Pause,
  Play,
  StepForward,
  Search,
  Blocks,
  ListChecks,
  Bug,
  Armchair,
  Orbit,
  Globe,
  X,
  ChevronRight,
  createElement,
} from 'lucide'
import {
  setProjects,
  departmentLabels,
  rooms,
  projectColor,
  names,
  rank,
  role,
  reception,
  roster,
  demo,
} from './data'
import { makeWorld } from './world'
const icons = {
  Building2,
  Users,
  ArrowLeft,
  House,
  Minus,
  Plus,
  Pause,
  Play,
  StepForward,
  Search,
  Blocks,
  ListChecks,
  Bug,
  Armchair,
  Orbit,
  Globe,
  X,
  ChevronRight,
}
const $ = (s) => document.querySelector(s)
function icon(n, w = 17) {
  const el = createElement(icons[n])
  el.setAttribute('width', w)
  el.setAttribute('height', w)
  el.setAttribute('aria-hidden', 'true')
  return el
}
document
  .querySelectorAll('i[data-i]')
  .forEach((i) => i.replaceWith(icon(i.dataset.i)))
const stage = $('#stage'),
  panel = $('#panel'),
  canvas = $('#canvas'),
  labels = $('#labels')
const scene = new T.Scene(),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 180)
const V = T.Vector3,
  homeDir = new V(0.24, 0.89, 1).normalize()
const vec = (x, y, z) => new V(x, y, z)
const escape = (s) =>
  String(s ?? '').replace(/[<>"'&]/g, (k) => '&#' + k.charCodeAt(0) + ';')
const motion = matchMedia('(prefers-reduced-motion: reduce)')
let world,
  render,
  controls,
  focus = null,
  filter = '',
  live = false,
  paused = motion.matches,
  t = 0,
  last = 0,
  step = 0,
  changeAt = 13,
  agents = demo(0),
  snap,
  flight,
  history = [],
  following = false
let w,
  h,
  span,
  epoch = 0,
  lastContact = 0,
  hovered = -1,
  touring = false
let dirty = true,
  lastScene = '',
  refreshTimer,
  review = []
const map = new Map(),
  tags = [],
  ray = new T.Raycaster()
const small = () => innerWidth <= 850
let pairs = [],
  selectedPair
const teamOrdinals = new Map()
const layer = exchangeLayer(stage, openPair)
const campus = $('#campus')
const campusButton = $('#campus-button')
const paintCampus = campusView(campus, enterOffice, (id, key) => {
  enterOffice(id)
  if (campus.hidden && currentOffice?.id === id) openPair(key)
})
let feed,
  currentOffice,
  officeId,
  campusEnabled = false
function showCampus(returnTo) {
  if (!campusEnabled) return
  if (touring) tourStop()
  history = []
  setView(null, false)
  flight = null
  campus.hidden = false
  document.body.classList.add('on-campus')
  paintCampus(
    live ? feed?.offices || [] : demoOffices(step),
    live,
    feed?.connected,
    returnTo,
    feed?.coverage?.unavailableRuns,
  )
}
function hideCampus() {
  campus.hidden = true
  document.body.classList.remove('on-campus')
}
function demoPeople() {
  currentOffice = demoOffices(step).find((o) => o.id === officeId)
  return currentOffice?.agents || demo(step)
}
function enterOffice(id, seat) {
  if (
    live &&
    id !== 'hq' &&
    !feed?.offices?.some((o) => o.id === id && o.state !== 'queued')
  ) {
    showCampus('hq')
    return
  }
  officeId = id
  hideCampus()
  history = []
  setView(null, false)
  $('#tour').hidden = live || id !== 'hq'
  if (live) applyFeed(feed, true)
  else setData(demoPeople(), true)
  if (Number.isInteger(seat)) {
    setView(seat)
    $('#close').focus({ preventScroll: true })
  } else campusButton.focus({ preventScroll: true })
}
function campusControls() {
  campusButton.hidden = !campusEnabled
  const count = live ? feed?.offices?.length : 3
  campusButton.querySelector('span').textContent = count
    ? 'Campus · ' + count
    : 'Campus'
}
campusButton.onclick = () => showCampus(officeId || 'hq')
function openPair(key) {
  const pair = pairs.find((p) => p.key === key)
  if (!pair) return
  setView('people')
  selectedPair = key
  drawPanel()
  panel.scrollTop = 0
}
function pairList(items) {
  return items
    .map(
      ({ key, from, to, events }) =>
        '<button class="exchange-list" data-pair="' +
        key +
        '">' +
        agents[from].name +
        ' ↔ ' +
        agents[to].name +
        ' · ' +
        (events.length === 1 ? events[0].kind : events.length + ' exchanges') +
        '</button>',
    )
    .join('')
}
function conversation(pair) {
  const a = agents[pair.from],
    b = agents[pair.to]
  const thread = b.thread || a.thread
  return (
    '<h2>' +
    a.name +
    ' &amp; ' +
    b.name +
    '</h2>' +
    pair.events
      .map(
        (e) =>
          '<div class="conversation"><b>' +
          agents[e.from].name +
          ' → ' +
          agents[e.to].name +
          '</b><p>' +
          escape(e.note || 'Send recorded. No message text shared.') +
          '</p><small>' +
          e.kind +
          (e.vote ? ' · ' + escape(e.vote) : '') +
          (e.at ? ' · ' + new Date(e.at).toLocaleTimeString() : '') +
          (live ? '' : ' · Demo') +
          '</small></div>',
      )
      .join('') +
    (thread
      ? '<a class="primary" rel="noreferrer" target="_blank" href="' +
        escape(thread) +
        '">Open related T3 chat</a>'
      : '') +
    row(a) +
    row(b)
  )
}
function relations(a) {
  const parent = agents[a.assignedBy],
    supervisor = agents[a.reportsTo]
  const children = agents.filter((b) => b.assignedBy === a.id)
  const team = agents.filter((b) => b.reportsTo === a.id)
  const related = pairs.filter((p) => p.from === a.id || p.to === a.id)
  return (
    (a.parent && !parent ? '<p>Assigned by an off-floor lead</p>' : '') +
    (parent
      ? '<h2>Assigned by</h2>' +
        row(parent) +
        ((parent.sourceRole
          ? parent.sourceRole.endsWith('orchestrator')
          : rank(parent.id) === 'chief') &&
        (a.sourceRole ? a.sourceRole === 'Worker' : rank(a.id) === 'worker')
          ? '<p>Direct assignment · no supervisor recorded.</p>'
          : '')
      : '') +
    (supervisor
      ? '<h2>Reports to</h2>' +
        row(supervisor) +
        '<small>Team structure only. The workflow dispatches calls.</small>'
      : '') +
    (children.length
      ? '<h2>Assigned to</h2>' + children.map(row).join('')
      : '') +
    (team.length ? '<h2>Team</h2>' + team.map(row).join('') : '') +
    (related.length ? '<h2>Exchanges</h2>' + pairList(related) : '')
  )
}
function assignmentOverview() {
  const rows = agents
    .filter((a) => a.assignedBy != null || a.reportsTo != null)
    .map((a) => {
      const parent = agents[a.assignedBy ?? a.reportsTo]
      return (
        '<button class="assignment" data-child="' +
        a.id +
        '">' +
        (a.assignedBy != null
          ? parent.name + ' assigned ' + a.name
          : a.name + ' reports to ' + parent.name) +
        '</button>'
      )
    })
  return rows.length
    ? '<details id="assignments"><summary>Who assigned whom</summary>' +
        rows.join('') +
        '</details>'
    : ''
}

const dot = (p) =>
  '<b class="chip" style="--accent:' + projectColor(p) + '"></b>'
function resize() {
  dirty = true
  const prevW = w,
    prevH = h
  w = stage.clientWidth
  h = stage.clientHeight
  if (!w || !h) return
  span = Math.max(
    (28 * h) / w,
    (18.55 * h) / Math.max(1, h - (small() ? 152 : 136)),
  )
  if (prevW !== w || prevH !== h) render.setSize(w, h)
  camera.top = span / 2
  camera.bottom = -span / 2
  camera.right = (span * w) / h / 2
  camera.left = -camera.right
  camera.updateProjectionMatrix()
}
function locationOf(id) {
  if (typeof id === 'number')
    return world.people[id].root.position
      .clone()
      .add(vec(0, (world.people[id].root.userData.height || 1.26) * 0.54, 0))
  const [, x, z] = rooms[id] || ['', 0, 0]
  return vec(x, 0.6, z)
}
function move(target, dir, zoom, duration = 285) {
  dirty = true
  flight = {
    a: controls.target.clone(),
    b: target,
    from: camera.position.clone().sub(controls.target).normalize(),
    dir,
    start: performance.now(),
    z: camera.zoom,
    zoom,
    duration,
  }
}
function setView(id, save = true) {
  selectedPair = undefined
  if (save)
    history.push({
      target: controls.target.clone(),
      dir: camera.position.clone().sub(controls.target).normalize(),
      zoom: camera.zoom,
      focus,
      filter,
    })
  if (history.length > 25) history.shift()
  hovered = -1
  focus = id
  following = false
  filter = ''
  panel.hidden = id === null
  document.body.classList.toggle('open', !panel.hidden)
  resize()
  drawPanel()
  panel.scrollTop = 0
  updateProjects()
  if (id === 'people') {
    flight = null
    return
  }
  const person = typeof id === 'number',
    size = person
      ? rank(id) === 'chief'
        ? 5
        : rank(id) === 'lead'
          ? 3.8
          : 3.1
      : id === 'lounge'
        ? 21
        : id === 'brain' || id === 'web'
          ? 7
          : 10
  const dir = person
    ? vec(
        Math.sin(
          world.people[id].yaw + (agents[id].room === 'lounge' ? 0.26 : 0.98),
        ),
        0.62,
        Math.cos(
          world.people[id].yaw + (agents[id].room === 'lounge' ? 0.26 : 0.98),
        ),
      ).normalize()
    : homeDir
  move(
    locationOf(id),
    dir,
    id === null ? 1 : Math.max(1, Math.min(span / size, (span * w) / h / size)),
  )
}
function back() {
  if (campusEnabled && !touring && focus === null)
    return showCampus(officeId || 'hq')
  if (touring) tourStop()
  const item = history.pop()
  if (!item) {
    setView(null, false)
    return
  }
  setView(item.focus, false)
  filter = item.filter
  updateProjects()
  move(item.target, item.dir, item.zoom)
}
const displayStatus = {
  idle: 'Idle',
  waiting: 'Waiting',
  unknown: 'Unconfirmed',
  work: 'Working',
}
function members(id) {
  if (id === 'people') return agents
  if (id === 'brain' || id === 'web')
    return agents.filter(
      (a) =>
        (id === 'brain' && a.id === reception) ||
        a.source === (id === 'brain' ? 'vault' : 'web'),
    )
  return agents.filter(
    (a) => a.room === id && (id !== 'video' || a.stationUnknown),
  )
}
function row(a) {
  return (
    '<button class="row" data-id="' +
    a.id +
    '"><span class="badge" style="--accent:' +
    projectColor(a.project) +
    '">' +
    a.name[0] +
    '</span><span><b>' +
    a.name +
    ' · ' +
    displayStatus[a.status] +
    '</b><small>' +
    escape(
      [a.project, a.sourceRole || role(a.id).split(' · ')[0]]
        .filter(Boolean)
        .join(' · '),
    ) +
    ' · ' +
    escape(a.task) +
    '</small></span></button>'
  )
}
function extraAssignments() {
  const outside = currentOffice?.outside
  if (!outside?.length) return ''
  return (
    '<details id="outside"><summary>Off floor · ' +
    outside.length +
    '</summary>' +
    outside
      .map((a) => {
        const parent = agents.find((p) => p.occupant && p.occupant === a.parent)
        return (
          '<div class="card"><b>' +
          escape(a.sourceRole || 'Assignment') +
          ' · ' +
          displayStatus[a.status] +
          '</b><p>' +
          escape(a.task) +
          '</p>' +
          escape(a.detail) +
          '<small>Updated ' +
          new Date(a.updatedAt).toLocaleTimeString() +
          '</small>' +
          (a.parent
            ? '<p>Assigned by ' +
              escape(parent?.name || 'a lead off the floor') +
              '</p>'
            : '') +
          '</div>'
        )
      })
      .join('') +
    '</details>'
  )
}
function activityDetails() {
  const c = snap?.coverage
  const recent = c?.recent || []
  const scope = currentOffice
    ? officeTitle(currentOffice) + ' · ' + currentOffice.provider
    : c?.scope === 'swarm'
      ? 'Atlas swarms and active T3 teams'
      : c?.scope === 'active'
        ? 'Active T3 projects on this PC'
        : snap?.source === 'T3'
          ? 'Selected T3 conversations only'
          : 'Local event feed'
  return (
    '<div class="coverage"><small>' +
    escape(scope) +
    '<span id="last-seen">' +
    (lastContact
      ? ' · Last seen ' + new Date(lastContact).toLocaleTimeString()
      : '') +
    '</span></small>' +
    (c
      ? '<p>' +
        c.runningChildren +
        ' running helper' +
        (c.runningChildren === 1 ? '' : 's') +
        ' · ' +
        c.waitingChildren +
        ' waiting</p>'
      : '') +
    extraAssignments() +
    (snap?.unmapped && !currentOffice?.outside?.length
      ? '<p>' + snap.unmapped + ' assignments outside this view.</p>'
      : '') +
    (recent.length
      ? '<details id="recent"><summary>Recent helpers</summary>' +
        recent
          .map(
            (r) =>
              '<small>' +
              escape(r.task) +
              ' · ' +
              escape(r.status) +
              ' · ' +
              new Date(r.updatedAt).toLocaleTimeString() +
              '</small>',
          )
          .join('') +
        '</details>'
      : '') +
    (review.length
      ? '<details id="review"><summary>Saved orchestrator Q&amp;A</summary>' +
        review
          .map(
            (r) =>
              '<h2>' +
              escape(r.question) +
              '</h2><p><b>' +
              escape(r.role) +
              '</b> · ' +
              escape(r.answer) +
              '</p>',
          )
          .join('') +
        '</details>'
      : '') +
    '<small>Names and uniforms identify seats. Open a person for their recorded task. Unconfirmed seats have no current status.</small></div>'
  )
}
function groups(group) {
  const buckets = new Map()
  for (const a of group) {
    const title =
      live && a.status === 'work'
        ? 'Working'
        : live && a.status === 'waiting'
          ? 'Waiting'
          : a.id === reception
            ? 'AI Brain'
            : a.id >= 32
              ? 'Portfolio'
              : rank(a.id) === 'chief'
                ? 'Orchestrators'
                : rank(a.id) === 'lead'
                  ? 'Supervisors'
                  : 'Workers'
    if (!buckets.has(title)) buckets.set(title, [])
    buckets.get(title).push(row(a))
  }
  return [
    'Working',
    'Waiting',
    'AI Brain',
    'Orchestrators',
    'Supervisors',
    'Workers',
    'Portfolio',
  ]
    .filter((k) => buckets.has(k))
    .map(
      (k) =>
        '<section class="roster-group"><h2>' +
        k +
        '</h2>' +
        buckets.get(k).join('') +
        '</section>',
    )
    .join('')
}
function drawPanel() {
  if (focus === null) return
  const opened = Array.from(
    panel.querySelectorAll('details[open]'),
    (el) => el.id,
  )
  const prev = panel.querySelector('input'),
    value = prev?.value || '',
    editing = prev === document.activeElement,
    at = prev?.selectionStart
  const a = typeof focus === 'number' ? agents[focus] : null
  const pair = selectedPair && pairs.find((p) => p.key === selectedPair)
  const title = pair
    ? 'Exchange'
    : a
      ? a.name
      : focus === 'people'
        ? 'People'
        : rooms[focus][0]
  panel.innerHTML =
    '<div class="top"><h1>' +
    title +
    '</h1><button id="close" aria-label="Close details"></button></div>'
  $('#close').append(icon('X'))
  $('#close').onclick = () => {
    if (touring) tourStop()
    setView(null, false)
    history = []
    $('#roster').focus()
  }
  if (pair) panel.insertAdjacentHTML('beforeend', conversation(pair))
  else if (!a) {
    const group = members(focus)
    if (live && focus === 'people')
      panel.insertAdjacentHTML('beforeend', activityDetails())
    if (live && focus === 'lounge')
      panel.insertAdjacentHTML(
        'beforeend',
        '<p>Unconfirmed characters are parked here. Their availability is unknown.</p>',
      )
    if (focus === 'people')
      panel.insertAdjacentHTML('beforeend', assignmentOverview())
    if (focus === 'people' && pairs.length)
      panel.insertAdjacentHTML(
        'beforeend',
        '<details id="recent-exchanges"><summary>Recent exchanges</summary>' +
          pairList(pairs) +
          '</details>',
      )
    if (focus === 'brain')
      panel.insertAdjacentHTML(
        'beforeend',
        '<p>Reception routes requests. Retrieval workers read the notes.</p>',
      )
    if (focus === 'people')
      panel.insertAdjacentHTML(
        'beforeend',
        '<input type="search" aria-label="Find a person" placeholder="Search name, role or project">',
      )
    else if (!group.length)
      panel.insertAdjacentHTML('beforeend', '<p>No current activity here.</p>')
    panel.insertAdjacentHTML('beforeend', groups(group))
    for (const el of panel.querySelectorAll('details'))
      el.open = opened.includes(el.id)
    const input = panel.querySelector('input')
    if (input) {
      input.oninput = () =>
        panel.querySelectorAll('.row').forEach((el) => {
          const a = agents[el.dataset.id]
          el.hidden = !(el.textContent + ' ' + (a.sourceRole || role(a.id)))
            .toLowerCase()
            .includes(input.value.toLowerCase())
        })
      input.value = value
      input.oninput()
      if (editing) {
        input.focus()
        input.setSelectionRange(at, at)
      }
    }
  } else {
    const details = snap?.conflicts?.find((c) => c.id === a.id)?.records || []
    panel.insertAdjacentHTML(
      'beforeend',
      '<p>' +
        (a.sourceRole ? 'Recorded role · ' : live ? 'Office seat · ' : '') +
        escape(a.sourceRole || role(a.id)) +
        ' · ' +
        displayStatus[a.status] +
        '</p><div class="card">' +
        (a.project ? dot(a.project) + ' ' + escape(a.project) + ' · ' : '') +
        (a.room === 'video' && !a.stationUnknown ? 'Media' : rooms[a.room][0]) +
        (a.stationUnknown
          ? ' \u00b7 Station unconfirmed'
          : a.stationSource
            ? ' \u00b7 ' + escape(a.stationSource)
            : '') +
        '<h2>' +
        escape(a.task) +
        '</h2><p>' +
        escape(a.detail) +
        '</p></div>' +
        (live && currentOffice && a.occupant
          ? '<p class="receipt">' +
            escape(officeTitle(currentOffice)) +
            ' · ' +
            currentOffice.provider +
            '</p>'
          : '') +
        (a.updatedAt
          ? '<small>Updated ' +
            new Date(a.updatedAt).toLocaleString() +
            '</small>'
          : '') +
        (a.source
          ? '<p>' +
            (a.source === 'vault' ? 'Obsidian vault' : 'External web') +
            '</p>'
          : '') +
        details
          .map(
            (r) => '<p>' + escape(r.project) + ' · ' + escape(r.task) + '</p>',
          )
          .join('') +
        '<button class="primary" id="follow">' +
        (following ? 'Stop following' : 'Follow ' + a.name) +
        '</button>' +
        relations(a) +
        (a.screenshot
          ? '<h2>Provided preview</h2><small>Revision unverified</small><a target="_blank" rel="noopener" href="' +
            escape(a.screenshot) +
            '"><img alt="Provided local preview" src="' +
            escape(a.screenshot) +
            '"></a>'
          : '') +
        (!live && a.id === 12 && a.status === 'work'
          ? '<h2>Booking screen · demo</h2><p>Selection enabled</p><a target="_blank" rel="noopener" href="/orbit-selected.png"><img alt="Selected date" src="/orbit-selected.png"></a><details><summary>Compare earlier version</summary><a target="_blank" rel="noopener" href="/orbit-draft.png"><img alt="Earlier date picker" src="/orbit-draft.png"></a></details>'
          : '') +
        (a.viaLead
          ? '<small>Use the parent conversation for this worker. Office names are local aliases.</small>'
          : '') +
        (a.thread
          ? '<a class="primary" rel="noreferrer" target="_blank" href="' +
            escape(a.thread) +
            '">' +
            (a.viaLead ? 'Open parent thread' : 'Open chat in T3') +
            '</a>'
          : '<p>' +
            (live
              ? 'No writable conversation linked.'
              : 'Fictional demo · no messages are sent.') +
            '</p>'),
    )
    $('#follow').onclick = () => {
      following = !following
      flight = null
      drawPanel()
    }
  }
  if (
    (live && campusEnabled && !currentOffice && focus === 'people') ||
    (campusEnabled && [32, 33].includes(focus))
  ) {
    const offices = live ? feed?.offices || [] : demoOffices(step)
    const overview = document.createElement('section')
    const title = document.createElement('h2')
    title.textContent = feed?.coverage?.unavailableRuns
      ? 'Activity incomplete · Awaiting team evidence'
      : offices.length
        ? 'Offices'
        : feed?.connected
          ? 'No confirmed swarms'
          : 'Activity unconfirmed'
    overview.append(title)
    for (const o of offices) {
      const b = document.createElement('button')
      b.className = 'assignment'
      b.disabled = o.state === 'queued'
      b.textContent = officeTitle(o) + ' · ' + activity(o)
      b.onclick = () => enterOffice(o.id)
      overview.append(b)
    }
    if (focus === 'people') panel.querySelector('.top').after(overview)
    else panel.append(overview)
  }
  panel
    .querySelectorAll('[data-pair]')
    .forEach((el) => (el.onclick = () => openPair(el.dataset.pair)))
  panel
    .querySelectorAll('[data-child]')
    .forEach((el) => (el.onclick = () => setView(+el.dataset.child)))
  panel.querySelectorAll('.row').forEach((el) => {
    el.append(icon('ChevronRight'))
    el.onclick = () => setView(+el.dataset.id)
  })
}
function updateProjects() {
  dirty = true
  const bar = $('#projectbar')
  bar.replaceChildren()
  if (currentOffice || (live && campusEnabled)) {
    const b = document.createElement('button')
    b.className = 'address'
    b.textContent = currentOffice ? officeTitle(currentOffice) : 'Headquarters'
    b.title = 'Back to campus'
    b.onclick = campusButton.onclick
    bar.append(b)
  } else
    for (const p of new Set(agents.map((a) => a.project).filter(Boolean))) {
      const b = document.createElement('button')
      b.innerHTML = dot(p) + escape(p)
      b.setAttribute('aria-pressed', String(filter === p))
      bar.append(b)
      b.onclick = () => {
        filter = filter === p ? '' : p
        updateProjects()
      }
    }
  for (const p of world.people) p.highlight = !filter || p.a.project === filter
}
function setData(data, instant = false) {
  dirty = true
  const old = pairs.find((p) => p.key === selectedPair)
  pairs = exchanges(data)
  if (
    old &&
    (!pairs.some((p) => p.key === old.key) ||
      [old.from, old.to].some(
        (id) => data[id].occupant !== agents[id].occupant,
      ))
  )
    selectedPair = undefined
  layer.sync(pairs)
  agents = data
  if (world.assign(data, t, instant)) render.shadowMap.needsUpdate = true
  drawPanel()
  updateProjects()
}
const tour = [
  [9, 'A helper rests in the lounge.'],
  [9, 'Reception has sent Ori to retrieve a vault note.'],
  [2, 'Ori returns the finding via Robin. Jules forwards it to Review.'],
  [10, 'Kai checks a new brief for Grove.'],
  [10, 'Kai switches to Orbit and joins the Build team.'],
  [12, 'Open the earlier screenshot to compare the date picker.'],
]
let tourIndex = 0
function tourStop() {
  touring = false
  $('#tour').textContent = 'Take tour'
  if (!live) $('#notice').textContent = ''
  changeAt = t + 12
}
function advance() {
  if (touring) {
    if (++tourIndex === tour.length) {
      tourStop()
      setView(null)
      return
    }
    showTour()
    return
  }
  step = (step + 1) % 5
  changeAt = t + 12
  setData(demoPeople())
}
function showTour() {
  step = Math.min(tourIndex, 4)
  setData(demo(step), tourIndex === 0)
  const [id, message] = tour[tourIndex]
  setView(id)
  following = true
  drawPanel()
  $('#notice').textContent = message
    .replace('Grove', agents[7].project)
    .replace('Orbit', agents[12].project)
  $('#tour').textContent =
    tourIndex === tour.length - 1 ? 'Finish' : 'Next stop'
}
async function refresh() {
  clearTimeout(refreshTimer)
  if (!live) return
  const stamp = ++epoch
  let data
  try {
    data = await (
      await fetch('/api/office', {
        cache: 'no-store',
        signal: AbortSignal.timeout(3500),
      })
    ).json()
  } catch {
    data = { connected: false, source: 'Feed offline', agents: [] }
  }
  if (!live || epoch !== stamp) return
  refreshTimer = setTimeout(refresh, 2000)
  if (data.connected && Date.parse(data.updatedAt) > 0)
    lastContact = Date.parse(data.updatedAt)
  const hadCampus = campusEnabled
  const lostContact = feed?.connected && !data.connected
  labelTeams(data.offices || [], teamOrdinals)
  feed = data
  campusEnabled = Array.isArray(data.offices) || (!data.connected && hadCampus)
  campusControls()
  if (campusEnabled) {
    if (
      !hadCampus ||
      !campus.hidden ||
      (officeId !== 'hq' &&
        !data.offices?.some(
          (o) => o.id === officeId && o.state !== 'queued',
        )) ||
      lostContact
    ) {
      if (campus.hidden) showCampus('hq')
      else
        paintCampus(
          data.offices || [],
          true,
          data.connected,
          undefined,
          data.coverage?.unavailableRuns,
        )
      lastScene = ''
      return
    }
  } else if (hadCampus) {
    hideCampus()
    officeId = undefined
    setView(null, false)
    history = []
  }
  applyFeed(data)
}
function applyFeed(data, force = false) {
  currentOffice = data.offices?.find((o) => o.id === officeId)
  if (currentOffice) data = officeFeed(data, currentOffice)
  else if (campusEnabled)
    data = { ...data, agents: [], conflicts: [], unmapped: 0 }
  const seen = lastContact || Date.parse(data.updatedAt)
  const active = data.agents.filter((a) => a.status === 'work').length
  const waiting = data.agents.filter((a) => a.status === 'waiting').length
  const notice = $('#notice')
  const scope =
    data.source === 'T3' && !['active', 'swarm'].includes(data.coverage?.scope)
      ? ' · Selected only'
      : ''
  const summary =
    campusEnabled && !data.connected
      ? 'Feed offline · Activity unconfirmed'
      : campusEnabled && !currentOffice && feed.coverage?.unavailableRuns
        ? 'Activity incomplete · Awaiting team evidence'
        : currentOffice
          ? activity(currentOffice)
          : campusEnabled
            ? feed.offices?.length
              ? 'Headquarters · ' + feed.offices.length + ' offices'
              : 'No confirmed swarms'
            : data.connected
              ? data.coverage?.scope === 'swarm' && !data.coverage.activeRuns
                ? data.unmapped
                  ? 'T3 · Swarm data incomplete'
                  : 'T3 · No confirmed swarm'
                : (data.coverage?.scope === 'swarm'
                    ? 'T3 · Swarm'
                    : data.source) +
                  ' · ' +
                  (active ? active + ' working' : 'No confirmed work') +
                  (data.coverage
                    ? (data.coverage.runningChildren && !data.unmapped
                        ? ' incl. '
                        : ' · ') +
                      data.coverage.runningChildren +
                      (data.coverage.runningChildren === 1
                        ? ' helper'
                        : ' helpers')
                    : '') +
                  (waiting ? ' · ' + waiting + ' waiting' : '') +
                  scope +
                  (data.unmapped ? ' · ' + data.unmapped + ' unmapped' : '')
              : data.source + ' · Activity unconfirmed'
  if (notice.textContent !== summary) notice.textContent = summary
  notice.classList.toggle('connected', data.connected)
  notice.title =
    (seen > 0
      ? 'Last seen ' + new Date(seen).toLocaleTimeString() + ' · '
      : '') + 'View activity'
  const clock = $('#last-seen')
  if (clock && lastContact)
    clock.textContent =
      ' · Last seen ' + new Date(lastContact).toLocaleTimeString()
  const portfolio =
    currentOffice && [32, 33].includes(focus)
      ? [
          feed.coverage?.unavailableRuns,
          ...feed.offices.map((o) => [o.id, officeTitle(o), activity(o)]),
        ]
      : undefined
  const signature = JSON.stringify({ ...data, updatedAt: undefined, portfolio })
  if (!force && signature === lastScene) return
  lastScene = signature
  const initial = !snap?.connected
  snap = data
  const next = roster(data.agents, true)
  const projectIndex = departmentLabels().indexOf(currentOffice?.name)
  if (projectIndex >= 0)
    next[reception].name = ['Robin', 'Sage', 'Mika'][projectIndex]
  if (
    typeof focus === 'number' &&
    agents[focus].occupant !== next[focus].occupant
  ) {
    history = []
    setView('people', false)
    move(vec(0, 0, 0), homeDir, 1)
  }
  setData(next, force || initial || !data.connected)
}
function mode(on) {
  tourStop()
  hideCampus()
  officeId = 'hq'
  feed = currentOffice = undefined
  campusEnabled = !on
  live = on
  campusControls()
  $('#tour').hidden = on
  lastScene = ''
  const notice = $('#notice')
  notice.className = on ? 'live' : ''
  notice.disabled = !on
  notice.title = ''
  notice.onclick = on ? () => setView('people') : null
  lastContact = 0
  snap = null
  epoch++
  history = []
  setView(null, false)
  $('#demo').setAttribute('aria-pressed', String(!on))
  $('#live').setAttribute('aria-pressed', String(on))
  $('#notice').textContent = on ? 'Connecting…' : ''
  $('#next').hidden = on
  step = 0
  changeAt = t + 12
  setData(on ? roster([], true) : demo(0), true)
  if (on) {
    refresh()
    fetch('/api/review', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((notes) => {
        review = notes
        if (live && focus === 'people') drawPanel()
      })
      .catch(() => {})
  }
}
function marker(id, label, cls) {
  const b = document.createElement('button')
  b.className = 'label ' + cls
  b.innerHTML = label
  b.onclick = () => setView(id)
  labels.append(b)
  return b
}
function place(el, pos, show = true) {
  const p = pos.project(camera),
    x = ((p.x + 1) * w) / 2,
    y = ((1 - p.y) * h) / 2
  const hidden =
    !show || x < 20 || x > w - 20 || y < (small() ? 60 : 65) || y > h - 34
  if (el.hidden !== hidden) el.hidden = hidden
  if (!el.hidden)
    el.style.transform =
      'translate(' +
      Math.round(x) +
      'px,' +
      Math.round(y) +
      'px) translate(-50%,-50%)'
}
function labelFrame() {
  layer.draw(
    pairs,
    agents,
    (id) => {
      const root = world.people[id].root
      const p = root.position
        .clone()
        .add(vec(0, root.userData.height * 0.88, 0))
        .project(camera)
      return { x: ((1 + p.x) * w) / 2, y: ((1 - p.y) * h) / 2 }
    },
    w,
    h,
    focus,
  )
  for (const [k, b] of map) {
    const [, x, z] = rooms[k]
    const pt = vec(
      x,
      k === 'web' ? 1.84 : k === 'brain' ? 3.26 : k === 'lounge' ? 0.66 : 2.08,
      z + (k === 'lounge' ? 2.78 : k === 'brain' || k === 'web' ? 0 : -2.25),
    )
    place(b, pt, camera.zoom < 1.6 && !filter)
  }
  const blocks = []
  for (const a of agents) {
    const b = tags[a.id],
      p = world.people[a.id],
      hot = a.id === focus
    if (a.room === 'video' && !a.stationUnknown && !hot) {
      b.hidden = true
      continue
    }
    const show =
      a.id === hovered ||
      hot ||
      (filter
        ? filter === a.project
        : hot ||
          camera.zoom >= 1.6 ||
          (live && a.status === 'work') ||
          ((a.source || a.to != null || a.status === 'waiting') && !small()))
    if (!show || (typeof focus === 'number' && !hot && a.id !== hovered)) {
      if (!b.hidden) b.hidden = true
      continue
    }
    const info =
      a.id === hovered ||
      hot ||
      camera.zoom > 2.6 ||
      filter ||
      (live && a.status === 'work')
    const msg =
      dot(a.project) +
      ' ' +
      a.name +
      (info ? '<span>' + escape(a.task.slice(0, 21)) + '</span>' : '')
    if (b.last !== msg) {
      b.innerHTML = msg
      b.last = msg
    }
    let pt = p.root.position
      .clone()
      .add(vec(0, (p.root.userData.height || 1.3) + 0.42, 0))
    place(b, pt)
    if (!b.hidden) {
      const x = (pt.x * w) / 2,
        y = (pt.y * h) / 2
      if (
        !hot &&
        a.id !== hovered &&
        blocks.some(
          (q) =>
            Math.abs(q.x - x) < (info ? 146 : 70) && Math.abs(q.y - y) < 28,
        )
      )
        b.hidden = true
      else blocks.push({ x, y })
    }
  }
}
function frame(now) {
  requestAnimationFrame(frame)
  if (!campus.hidden) return
  if (paused && !dirty && !flight) return
  dirty = false
  const dt = Math.min(0.25, (now - last) / 1000)
  last = now
  if (!paused) t += dt
  if (!live && !touring && t >= changeAt) advance()
  if (flight) {
    const { start, a, b, from, dir, z, zoom } = flight
    let k = paused
      ? 1
      : T.MathUtils.clamp((now - start) / flight.duration, 0, 1)
    const done = k === 1
    k = 1 - (1 - k) ** 3
    controls.target.lerpVectors(a, following ? locationOf(focus) : b, k)
    camera.position
      .lerpVectors(from, dir, k)
      .normalize()
      .multiplyScalar(44)
      .add(controls.target)
    camera.zoom = z + (zoom - z) * k
    camera.updateProjectionMatrix()
    if (done) flight = null
  } else if (following) {
    const point = locationOf(focus)
    camera.position.add(point.clone().sub(controls.target))
    controls.target.copy(point)
  }
  controls.update()
  world.update(t, paused, camera, focus)
  render.render(scene, camera)
  labelFrame()
}
function bind() {
  for (const [k, [name, , , c, i]] of Object.entries(rooms)) {
    let b = marker(k, name, 'room')
    b.style.setProperty('--accent', c)
    b.prepend(icon(i, 15))
    map.set(k, b)
  }
  names.forEach((name, i) => tags.push(marker(i, name, 'name')))
  const isTap = bindSwipe(stage, controls)
  canvas.onpointermove = (e) => {
    dirty = true
    if (e.buttons || e.pointerType === 'touch') return
    ray.setFromCamera(
      { x: (e.clientX / w) * 2 - 1, y: 1 - (e.clientY / h) * 2 },
      camera,
    )
    hovered =
      ray.intersectObjects(
        world.people.filter((p) => p.root.visible).map((p) => p.hit),
        false,
      )[0]?.object.userData.id ?? -1
    canvas.style.cursor = hovered >= 0 ? 'pointer' : 'grab'
  }
  canvas.onpointerleave = () => {
    dirty = true
    hovered = -1
  }
  canvas.onpointerup = (e) => {
    if (!isTap(e)) return
    ray.setFromCamera(
      { x: (e.clientX / w) * 2 - 1, y: 1 - (e.clientY / h) * 2 },
      camera,
    )
    let pick = ray.intersectObjects(
      world.people.filter((p) => p.root.visible).map((p) => p.hit),
      false,
    )[0]
    if (pick) {
      setView(pick.object.userData.id)
      return
    }
    const item = ray
      .intersectObjects(world.kit.children, false)[0]
      ?.object.name?.split('_')[0]
    if (rooms[item]) setView(item)
    else if (
      ['ring', 'lightwell', 'memory', 'atrium', 'pedestal'].includes(item)
    )
      setView('brain')
  }
  $('#tour').onclick = () => {
    if (touring) advance()
    else {
      touring = true
      tourIndex = 0
      showTour()
    }
  }
  $('#roster').onclick = () => setView('people')
  $('#live').onclick = () => {
    window.history.replaceState(null, '', '#live')
    mode(true)
  }
  $('#demo').onclick = () => {
    window.history.replaceState(null, '', '#campus')
    mode(false)
    showCampus()
  }
  $('#back').onclick = back
  $('#home').onclick = () => {
    if (touring) tourStop()
    setView(null)
  }
  $('#next').onclick = advance
  $('#motion').onclick = () => {
    dirty = true
    paused = !paused
    pauseUI()
  }
  for (const [id, f] of [
    ['plus', 1.45],
    ['minus', 1 / 1.45],
  ])
    $('#' + id).onclick = () =>
      move(
        controls.target.clone(),
        camera.position.clone().sub(controls.target).normalize(),
        T.MathUtils.clamp(
          (flight?.duration === 115 ? flight.zoom : camera.zoom) * f,
          0.6,
          12,
        ),
        115,
      )
  window.onkeydown = (e) => {
    if (!campus.hidden) return
    if (e.key === 'Escape') back()
    if (e.target.tagName === 'INPUT') return
    if (e.key === 'h') setView(null)
    if (e.key === '+' || e.key === '=') $('#plus').click()
    if (e.key === '-') $('#minus').click()
  }
  window.onresize = resize
  controls.addEventListener('change', () => {
    dirty = true
  })
  controls.addEventListener('start', () => {
    flight = null
    following = false
    const b = $('#follow')
    if (b && agents[focus]) b.textContent = 'Follow ' + agents[focus].name
  })
}
function pauseUI() {
  const b = $('#motion')
  b.replaceChildren(icon(paused ? 'Play' : 'Pause'))
  b.title = paused ? 'Resume motion' : 'Pause motion'
  b.setAttribute('aria-label', b.title)
}
async function boot() {
  render = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  })
  render.setPixelRatio(Math.min(1.25, devicePixelRatio))
  camera.position.copy(homeDir).multiplyScalar(44)
  controls = new OrbitControls(camera, stage)
  controls.minZoom = 0.6
  controls.maxZoom = 12
  controls.minPolarAngle = 0.13
  controls.maxPolarAngle = 1.36
  controls.zoomToCursor = true
  scene.add(new T.HemisphereLight(0xfffbf4, 0xa3baff, 1.44))
  render.shadowMap.enabled = true
  render.shadowMap.autoUpdate = false
  render.shadowMap.needsUpdate = true
  render.shadowMap.type = T.PCFShadowMap
  const sun = new T.DirectionalLight(0xffead9, 2.25)
  sun.position.set(-9, 17, 8)
  scene.add(sun)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, {
    left: -17,
    right: 17,
    top: 17,
    bottom: -17,
    near: 0.1,
    far: 48,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.026
  sun.shadow.bias = -0.00015
  sun.shadow.radius = 3
  const fill = new T.DirectionalLight(0x9bcaff, 0.92)
  fill.position.set(6, 5, -10)
  scene.add(fill)
  let startLive = location.hash === '#live'
  try {
    if (!location.hash)
      startLive = (await (await fetch('/api/mode')).json()).live === true
    setProjects(await (await fetch('/api/projects')).json())
  } catch {
    /* portable demo uses its own names */
  }
  world = await makeWorld(scene)
  bind()
  pauseUI()
  resize()
  mode(startLive)
  if (!startLive && location.hash !== '#demo') showCampus()
  $('#loading').hidden = true
  requestAnimationFrame(frame)
}
boot().catch((error) => {
  console.error(error)
  $('#loading').textContent =
    'Office unavailable. Check WebGL 2 and the local model files.'
})
