import './style.css'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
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
  Clapperboard,
  Armchair,
  Orbit,
  Globe,
  X,
  ChevronRight,
  createElement,
} from 'lucide'
import {
  setProjects,
  rooms,
  projectColor,
  names,
  role,
  roster,
  demo,
} from './data'
import { makeWorld } from './world'
const icons = {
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
  Clapperboard,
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
const map = new Map(),
  tags = [],
  ray = new T.Raycaster()
const small = () => innerWidth <= 850

const dot = (p) =>
  '<b class="chip" style="--accent:' + projectColor(p) + '"></b>'
function resize() {
  w = stage.clientWidth
  h = stage.clientHeight
  if (!w || !h) return
  span = Math.max(
    (28 * h) / w,
    (18.55 * h) / Math.max(1, h - (small() ? 152 : 136)),
  )
  render.setSize(w, h)
  camera.top = span / 2
  camera.bottom = -span / 2
  camera.right = (span * w) / h / 2
  camera.left = -camera.right
  camera.updateProjectionMatrix()
}
function locationOf(id) {
  if (typeof id === 'number')
    return world.people[id].root.position.clone().add(vec(0, 0.63, 0))
  const [, x, z] = rooms[id] || ['', 0, 0]
  return vec(x, 0.6, z)
}
function move(target, dir, zoom) {
  flight = {
    a: controls.target.clone(),
    b: target,
    from: camera.position.clone().sub(controls.target).normalize(),
    dir,
    start: performance.now(),
    z: camera.zoom,
    zoom,
  }
}
function setView(id, save = true) {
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
      ? 4.8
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
    return agents.filter((a) => a.source === (id === 'brain' ? 'vault' : 'web'))
  return agents.filter((a) => a.room === id)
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
    escape(a.project || role(a.id)) +
    ' · ' +
    escape(a.task) +
    '</small></span></button>'
  )
}
function drawPanel() {
  if (focus === null) return
  const prev = panel.querySelector('input'),
    value = prev?.value || '',
    editing = prev === document.activeElement,
    at = prev?.selectionStart
  const a = typeof focus === 'number' ? agents[focus] : null
  const title = a ? a.name : focus === 'people' ? 'People' : rooms[focus][0]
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
  if (!a) {
    const group = members(focus)
    if (live && (focus === 'people' || focus === 'lounge'))
      panel.insertAdjacentHTML(
        'beforeend',
        '<p>Unconfirmed characters are parked here. Their availability is unknown.</p>',
      )
    if (focus === 'people')
      panel.insertAdjacentHTML(
        'beforeend',
        '<input type="search" aria-label="Find a person" placeholder="Search name, role or project">',
      )
    else if (!group.length)
      panel.insertAdjacentHTML('beforeend', '<p>No current activity here.</p>')
    panel.insertAdjacentHTML('beforeend', group.map(row).join(''))
    const input = panel.querySelector('input')
    if (input) {
      input.oninput = () =>
        panel.querySelectorAll('.row').forEach((el) => {
          const a = agents[el.dataset.id]
          el.hidden = !(el.textContent + ' ' + role(a.id))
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
    const peers = agents.filter((b) => b.to === a.id || a.to === b.id)
    const details = snap?.conflicts?.find((c) => c.id === a.id)?.records || []
    panel.insertAdjacentHTML(
      'beforeend',
      '<p>' +
        role(a.id) +
        ' · ' +
        displayStatus[a.status] +
        '</p><div class="card">' +
        (a.project ? dot(a.project) + ' ' + escape(a.project) + ' · ' : '') +
        rooms[a.room][0] +
        '<h2>' +
        escape(a.task) +
        '</h2><p>' +
        escape(a.detail) +
        '</p></div>' +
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
        (peers.length
          ? '<h2>Messages</h2>' +
            peers
              .map(
                (p) =>
                  '<small>' +
                  (a.to === p.id ? 'Sent to' : 'Addressed by') +
                  '</small>' +
                  row(p),
              )
              .join('')
          : '') +
        (a.screenshot
          ? '<h2>Provided preview</h2><small>Revision unverified</small><a target="_blank" rel="noopener" href="' +
            escape(a.screenshot) +
            '"><img alt="Provided local preview" src="' +
            escape(a.screenshot) +
            '"></a>'
          : '') +
        (!live && a.id === 12
          ? '<h2>Booking screen · demo</h2><p>Selection enabled</p><a target="_blank" rel="noopener" href="/orbit-selected.png"><img alt="Selected date" src="/orbit-selected.png"></a><details><summary>Compare earlier version</summary><a target="_blank" rel="noopener" href="/orbit-draft.png"><img alt="Earlier date picker" src="/orbit-draft.png"></a></details>'
          : '') +
        (a.viaLead
          ? '<small>Native worker · use the parent conversation. Office names are local aliases.</small>'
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
  panel.querySelectorAll('.row').forEach((el) => {
    el.append(icon('ChevronRight'))
    el.onclick = () => setView(+el.dataset.id)
  })
}
function updateProjects() {
  const bar = $('#projectbar')
  bar.replaceChildren()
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
  agents = data
  world.assign(data, t, instant)
  drawPanel()
  updateProjects()
}
const tour = [
  [9, 'A helper rests in the lounge.'],
  [9, 'Reception has sent Ori to retrieve a vault note.'],
  [2, 'Ori sends the finding to Jules, who forwards it to Review.'],
  [10, 'Kai checks a new brief for Grove.'],
  [10, 'Kai switches to Orbit and joins the Build team.'],
  [12, 'Open the earlier screenshot to compare the date picker.'],
]
let tourIndex = 0
function tourStop() {
  touring = false
  $('#tour').textContent = 'Take tour'
  $('#notice').textContent = ''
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
  setData(demo(step))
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
  if (data.connected && Date.parse(data.updatedAt) > 0)
    lastContact = Date.parse(data.updatedAt)
  const seen = lastContact || Date.parse(data.updatedAt)
  $('#notice').textContent =
    data.source +
    (data.connected ? ' · Connected' : ' · Activity unconfirmed') +
    (seen > 0 ? ' · Last seen ' + new Date(seen).toLocaleTimeString() : '') +
    (data.unmapped ? ' · ' + data.unmapped + ' unmapped' : '')
  if (JSON.stringify(data) === JSON.stringify(snap)) return
  const initial = !snap?.connected
  snap = data
  setData(roster(data.agents, true), initial || !data.connected)
}
function mode(on) {
  tourStop()
  $('#tour').hidden = on
  live = on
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
  if (on) refresh()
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
  el.hidden =
    !show || x < 20 || x > w - 20 || y < (small() ? 60 : 65) || y > h - 34
  if (!el.hidden)
    el.style.transform =
      'translate(' +
      Math.round(x) +
      'px,' +
      Math.round(y) +
      'px) translate(-50%,-50%)'
}
function labelFrame() {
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
      b.hidden = true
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
      .add(vec(0, p.pose === 'sleep' ? 0.99 : 1.75, 0))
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
  const dt = Math.min(0.25, (now - last) / 1000)
  last = now
  if (!paused) t += dt
  if (!live && !touring && t >= changeAt) advance()
  world.update(t, paused, camera, focus)
  if (flight) {
    const { start, a, b, from, dir, z, zoom } = flight
    let k = paused ? 1 : Math.min(1, (now - start) / 820)
    k = k * k * (3 - 2 * k)
    controls.target.lerpVectors(a, following ? locationOf(focus) : b, k)
    camera.position
      .lerpVectors(from, dir, k)
      .normalize()
      .multiplyScalar(44)
      .add(controls.target)
    camera.zoom = z + (zoom - z) * k
    camera.updateProjectionMatrix()
    if (k >= 1) flight = null
  } else if (following) {
    const point = locationOf(focus)
    camera.position.add(point.clone().sub(controls.target))
    controls.target.copy(point)
  }
  controls.update()
  render.render(scene, camera)
  labelFrame()
  requestAnimationFrame(frame)
}
function bind() {
  for (const [k, [name, , , c, i]] of Object.entries(rooms)) {
    let b = marker(k, name, 'room')
    b.style.setProperty('--accent', c)
    b.prepend(icon(i, 15))
    map.set(k, b)
  }
  names.forEach((name, i) => tags.push(marker(i, name, 'name')))
  let start
  canvas.onpointermove = (e) => {
    if (e.buttons || e.pointerType === 'touch') return
    ray.setFromCamera(
      { x: (e.clientX / w) * 2 - 1, y: 1 - (e.clientY / h) * 2 },
      camera,
    )
    hovered =
      ray.intersectObjects(
        world.people.map((p) => p.hit),
        false,
      )[0]?.object.userData.id ?? -1
    canvas.style.cursor = hovered >= 0 ? 'pointer' : 'grab'
  }
  canvas.onpointerleave = () => {
    hovered = -1
  }
  canvas.onpointerdown = (e) => {
    start = [e.clientX, e.clientY]
  }
  canvas.onpointerup = (e) => {
    if (
      !start ||
      e.button !== 0 ||
      Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5
    )
      return
    ray.setFromCamera(
      { x: (e.clientX / w) * 2 - 1, y: 1 - (e.clientY / h) * 2 },
      camera,
    )
    let pick = ray.intersectObjects(
      world.people.map((p) => p.hit),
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
  $('#live').onclick = () => mode(true)
  $('#demo').onclick = () => mode(false)
  $('#back').onclick = back
  $('#home').onclick = () => {
    if (touring) tourStop()
    setView(null)
  }
  $('#next').onclick = advance
  $('#motion').onclick = () => {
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
        T.MathUtils.clamp(camera.zoom * f, 0.6, 12),
      )
  window.onkeydown = (e) => {
    if (e.key === 'Escape') back()
    if (e.target.tagName === 'INPUT') return
    if (e.key === 'h') setView(null)
    if (e.key === '+' || e.key === '=') $('#plus').click()
    if (e.key === '-') $('#minus').click()
  }
  window.onresize = resize
  controls.addEventListener('start', () => {
    flight = null
    following = false
    const b = $('#follow')
    if (b) b.textContent = 'Follow ' + names[focus]
  })
}
function pauseUI() {
  const b = $('#motion')
  b.replaceChildren(icon(paused ? 'Play' : 'Pause'))
  b.title = paused ? 'Resume motion' : 'Pause motion'
  b.setAttribute('aria-label', b.title)
}
async function boot() {
  render = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  render.setPixelRatio(Math.min(1.75, devicePixelRatio))
  camera.position.copy(homeDir).multiplyScalar(44)
  controls = new OrbitControls(camera, canvas)
  controls.minZoom = 0.6
  controls.maxZoom = 12
  controls.minPolarAngle = 0.13
  controls.maxPolarAngle = 1.36
  controls.zoomToCursor = true
  scene.add(new T.HemisphereLight(0xfffbf4, 0xa3baff, 1.44))
  render.shadowMap.enabled = true
  render.shadowMap.type = T.PCFShadowMap
  const sun = new T.DirectionalLight(0xffead9, 2.25)
  sun.position.set(-9, 17, 8)
  scene.add(sun)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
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
  try {
    setProjects(await (await fetch('/api/projects')).json())
  } catch {
    /* portable demo uses its own names */
  }
  world = await makeWorld(scene)
  bind()
  pauseUI()
  resize()
  mode(location.hash === '#live')
  setInterval(refresh, 5000)
  $('#loading').hidden = true
  requestAnimationFrame(frame)
}
boot().catch((error) => {
  console.error(error)
  $('#loading').textContent =
    'Office unavailable. Check WebGL 2 and the local model files.'
})
