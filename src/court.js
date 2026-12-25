import { station, stations, seating } from './stations'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import source from '../models/commons.glb?url'
import { makePerson } from './people'
import { rank, names, reception } from './data'
import { exchanges } from './exchanges'
import { bindSwipe } from './swipe'
import { pavilion, place } from './pavilion'

const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const colors = [0x4bddba, 0xb699ff, 0xffac5d, 0x71bcff, 0xfa8ca8]
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const basePositions = [
  [-11.75, 7.15],
  [11.75, 7.15],
  [-11.75, -4.55],
  [11.75, -4.55],
  [0, -10.65],
]
function point(i) {
  return (
    basePositions[i] || [
      [0, -13, 13][(i - 5) % 3],
      14.1 + Math.floor((i - 5) / 3) * 12,
    ]
  )
}
function person(id, color, scale) {
  const mesh = makePerson(id, rank(id))
  mesh.scale.setScalar(scale)
  mesh.userData.dress(color)
  mesh.userData.pose(2, 'idle')
  return mesh
}
function walkway(start, end, accent) {
  const path = new T.Group()
  const delta = end.clone().sub(start)
  const length = delta.length()
  path.position.lerpVectors(start, end, 0.5)
  path.rotation.y = Math.atan2(delta.x, delta.z)
  const bar = (x, y, z, w, h, d, color) => {
    const part = new T.Mesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshBasicMaterial({ color }),
    )
    part.position.set(x, y, z)
    path.add(part)
  }
  bar(0, -0.25, 0, 1.55, 0.29, length, 0x263953)
  for (const side of [-1, 1]) {
    bar(side * 0.74, -0.08, 0, 0.056, 0.04, length, accent)
    bar(side * 0.62, -0.09, 0, 0.05, 0.05, length, 0x607897)
  }
  return path
}
function pad(group, slot, kit) {
  const office = pavilion(slot, kit)
  group.add(office)
  const people = new Map()
  const materials = new Set()
  office.traverse((o) => {
    if (o.isMesh) {
      o.material = o.material.clone()
      materials.add(o.material)
    }
  })
  return { group, slot, materials, people }
}
function dispose(root) {
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose()
    else if (o.isMesh && !o.parent?.userData.pose) {
      o.geometry.dispose()
      o.material.dispose()
    }
  })
}
export async function court(root, hq, desks, openPair, menu) {
  const kit = (await new GLTFLoader().loadAsync(source)).scene
  kit.updateMatrixWorld(true)
  const scene = new T.Scene()
  const renderer = new T.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  })
  const canvas = renderer.domElement
  canvas.className = 'courtyard'
  canvas.setAttribute('aria-hidden', 'true')
  root.prepend(canvas)
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 450)
  const controls = new OrbitControls(camera, root)
  controls.minPolarAngle = 0.12
  controls.maxPolarAngle = 1.28
  controls.minZoom = 0.42
  controls.maxZoom = 6
  controls.rotateSpeed = 0.55
  controls.zoomToCursor = true
  controls.screenSpacePanning = true
  bindSwipe(root, controls)
  const sun = new T.DirectionalLight(0xffebd0, 2.18)
  sun.position.set(-5, 12, 8)
  const fill = new T.DirectionalLight(0xbde8ff, 1.43)
  fill.position.set(6, 5, -4)
  scene.add(sun, fill, new T.HemisphereLight(0xfffbff, 0xa9d9ff, 1.64))
  const hub = new T.Group()
  let prism
  for (const p of kit.children) {
    if (!p.name.startsWith('center_')) continue
    const copy = p.clone()
    copy.material = p.material.clone()
    copy.position.x -= 12
    if (p.material.name === 'floor') copy.material.color.setHex(0x405987)
    if (p.material.name === 'deck') copy.material.color.setHex(0x233d66)
    if (p.name.startsWith('center_panel'))
      copy.material.color.setHex(
        colors[[0, 2, 1][Math.floor((+p.name.slice(-2) - 59) / 4)]],
      )
    if (p.name.startsWith('center_prism')) prism = copy
    hub.add(copy)
  }
  const deskPoints = []
  for (const [i, k] of [0, 2, 1].entries()) {
    const x = (i - 1) * 2.34,
      z = i === 1 ? 2.75 : 1.55
    const actor = person([2, 4, 5][i], colors[k], 1.26)
    actor.userData.detail(true)
    actor.userData.pose(3, 'idle')
    actor.position.set(x, 0.35, z)
    hub.add(actor)
    deskPoints[k] = v(x, 1.13, z + 0.27)
  }
  for (const i of [-1, 1]) {
    const actor = person(i === 1 ? 32 : 33, 0xacc4ed, 1.72)
    actor.position.set(2.6 * i, 0.36, -1.13)
    hub.add(actor)
  }
  hub.position.z = 1.3
  scene.add(hub)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.classList.add('traffic')
  svg.setAttribute('aria-hidden', 'true')
  root.append(svg)
  const routes = document.createElement('div')
  routes.className = 'signals'
  root.append(routes)
  const tools = document.createElement('nav')
  tools.className = 'compass'
  tools.setAttribute('aria-label', 'Campus camera')
  root.after(tools)
  let width,
    height,
    span,
    layout = '',
    center = v(),
    dirty = true,
    last = 0,
    moving = false,
    portrait = false,
    current
  const media = pad(new T.Group(), 4, kit)
  scene.add(media.group)
  const mediaDoor = document.createElement('button')
  mediaDoor.className = 'entrance media-door'
  mediaDoor.innerHTML =
    '<span class="plate"><strong>Media</strong><small></small></span>'
  mediaDoor.onclick = () => menu.open('video')
  root.append(mediaDoor)
  const offices = new Map()
  let anchors = [],
    lines = [],
    actors = [],
    signature
  const reset = () => {
    controls.target.copy(center)
    camera.position.copy(center).add(v(5.2, 68, 70))
    camera.zoom = 1
    camera.updateProjectionMatrix()
    controls.update()
    dirty = true
  }
  function button(label, symbol, action) {
    const b = document.createElement('button')
    b.type = 'button'
    b.title = label
    b.setAttribute('aria-label', label)
    b.textContent = symbol
    b.onclick = action
    tools.append(b)
    return b
  }
  function zoom(factor) {
    camera.zoom = T.MathUtils.clamp(
      camera.zoom * factor,
      controls.minZoom,
      controls.maxZoom,
    )
    camera.updateProjectionMatrix()
    dirty = true
  }
  button('Rotate left', '↶', () => controls.rotateLeft(0.28))
  button('Reset campus view', '⌂', reset)
  button('Rotate right', '↷', () => controls.rotateLeft(-0.28))
  button('Zoom out', '−', () => zoom(0.8))
  button('Zoom in', '+', () => zoom(1.25))
  let paused = reduced.matches
  const motion = button('Pause campus motion', 'Ⅱ', () => {
    paused = !paused
    motion.textContent = paused ? '▷' : 'Ⅱ'
    motion.title = paused ? 'Resume campus motion' : 'Pause campus motion'
    motion.setAttribute('aria-label', motion.title)
    dirty = true
  })
  if (paused) {
    motion.textContent = '▷'
    motion.setAttribute('aria-label', (motion.title = 'Resume campus motion'))
  }
  reduced.addEventListener('change', () => {
    if (reduced.matches && !paused) motion.click()
  })
  controls.addEventListener('change', () => {
    dirty = true
  })
  controls.addEventListener('start', () => {
    moving = true
    root.classList.add('turning')
  })
  controls.addEventListener('end', () => {
    moving = false
    root.classList.remove('turning')
    dirty = true
  })
  function resize(force = false) {
    width = root.clientWidth
    height = root.clientHeight
    if (!width || !height) return
    const narrow = width < 0.83 * height
    if (current && portrait !== narrow) {
      portrait = narrow
      signature = undefined
      sync(...current)
      return
    }
    renderer.setPixelRatio(Math.min(1.35, devicePixelRatio))
    renderer.setSize(width, height, false)
    const n = offices.size + 1
    const front = n > 5 ? 14.1 + 12 * Math.floor((n - 6) / 3) : 7.15
    const back = n >= 5 ? -10.65 : -4.55
    center.set(0, 0.27, (front + back) / 2)
    span = Math.max(
      n >= 5 ? 42 : 38.2,
      ((14 + (front - back) * 0.7) * width) / height,
    )
    if (portrait && n) {
      center.z = (Math.max(0, n - 1) * 14 - 14) / 2 + 1.3
      span = Math.max(19, ((17 + n * 9.85) * width) / height)
    }
    const half = (span * height) / width / 2
    Object.assign(camera, {
      left: -span / 2,
      right: span / 2,
      top: half,
      bottom: -half,
    })
    camera.updateProjectionMatrix()
    if (force) reset()
    draw()
    dirty = true
  }
  new ResizeObserver(() => resize()).observe(root)
  const project = (p) => {
    const temp = p.clone().project(camera)
    return [((temp.x + 1) * width) / 2, ((1 - temp.y) * height) / 2]
  }
  function draw() {
    camera.updateMatrixWorld()
    const scale = (width / span) * camera.zoom
    root.classList.toggle('close-view', scale >= 48)
    root.dataset.zoom = String(Math.round(camera.zoom * 100))
    root.dataset.yaw = String(
      Math.round((controls.getAzimuthalAngle() * 180) / Math.PI),
    )
    for (const [node, pos, w, h] of anchors) {
      const [x, y] = project(pos)
      node.style.transform =
        'translate3d(' +
        x.toFixed(2) +
        'px,' +
        y.toFixed(2) +
        'px,0) translate(-50%,-50%)'
      if (w) {
        node.style.width = w * scale + 'px'
        node.style.height = h * scale + 'px'
      }
    }
    const bubbles = []
    for (const { a, b, path, tag } of lines) {
      const [x, y] = project(a),
        [u, t] = project(b)
      const lift = Math.min(100, Math.hypot(u - x, t - y) * 0.34)
      const mid =
          (x + u) / 2 +
          (portrait ? (x > width / 2 ? 1 : -1) * width * 0.36 : 0),
        cy = (y + t) / 2 - lift
      path.setAttribute(
        'd',
        'M' + x + ',' + y + ' Q' + mid + ',' + cy + ' ' + u + ',' + t,
      )
      let bx = mid,
        by = (y + t - lift) / 2
      if (a.distanceTo(b) > 4) {
        bx = 0.1024 * x + 0.4352 * mid + 0.4624 * u
        by = y * 0.32 + t * 0.68 - 0.4352 * lift
      }
      while (
        bubbles.some(
          ([ex, ey]) => Math.abs(ex - bx) < 36 && Math.abs(ey - by) < 23,
        )
      )
        by += 24
      bubbles.push([bx, by])
      tag.style.transform =
        'translate3d(' + bx + 'px,' + by + 'px,0) translate(-50%,-50%)'
    }
    dirty = false
  }
  function tick(now) {
    requestAnimationFrame(tick)
    if (!root.isConnected || root.closest('[hidden]') || !width || !height)
      return
    const animate = !paused && !moving && now - last > 32
    if (!dirty && !animate) return
    if (dirty) draw()
    if (animate) {
      last = now
      if (prism) prism.rotation.y = now * 0.00037
      for (const actor of actors) actor.userData.pose(now * 0.001, 'work')
    }
    renderer.render(scene, camera)
  }
  requestAnimationFrame(tick)
  function sync(items, live) {
    current = [items, live]
    const next = JSON.stringify(
      items.map(({ o, slot }) => [
        live,
        o.id,
        o.name,
        slot,
        o.state,
        o.agents.map((a) => [
          a.id,
          a.occupant,
          a.status,
          a.room,
          a.stationUnknown,
          a.source,
          a.to,
          a.reports,
          a.task,
          a.reception,
          a.receptionAt,
        ]),
      ]),
    )
    if (next === signature) {
      dirty = true
      return
    }
    signature = next
    anchors = [[hq, v(0, 0.12, 6.65)]]
    for (const b of desks)
      anchors.push([
        b,
        deskPoints[b.dataset.slot].clone().add(hub.position),
        2,
        2.35,
      ])
    const coordsFor = (i) =>
      portrait
        ? [(i % 2 === 0 ? 1 : -1) * 1.9, 1.3 + (i === 0 ? -14 : 14 * i)]
        : point(i)
    const mediaIndex = Math.min(items.length, 3)
    const [mx, mz] = coordsFor(mediaIndex)
    media.group.position.set(mx, 0, mz)
    const staff = items.flatMap(({ o }) =>
      o.agents.filter((a) => a.id < 32 && station(a) === 'video'),
    )
    for (const material of media.materials) {
      material.transparent = !staff.length
      material.opacity = staff.length ? 1 : 0.4
    }
    mediaDoor.querySelector('small').textContent = staff.length
      ? staff[0].task || 'Open assignments'
      : 'No active work'
    anchors.push([
      mediaDoor,
      v(mx, mz < 0 ? 2.45 : 0, mz + (mz < 0 ? -4.5 : 5.54)),
    ])
    function bridge(floor, i, x, z, tint) {
      if (floor.bridge) {
        scene.remove(floor.bridge)
        dispose(floor.bridge)
      }
      const near = v(x, 0, z),
        far = hub.position.clone()
      if (!portrait && i >= 5) far.set(x, 0, i === 5 ? 1.3 : z - 12)
      if (portrait) far.set(i <= 1 ? 0 : -x, 0, i <= 1 ? 1.3 : z - 14)
      const dir = near.clone().sub(far).normalize()
      const from = far.addScaledVector(dir, 4.2)
      const to = near.addScaledVector(
        dir,
        -Math.min(5.96 / Math.abs(dir.x), 3.96 / Math.abs(dir.z)),
      )
      floor.bridge = walkway(from, to, tint)
      scene.add(floor.bridge)
    }
    bridge(media, mediaIndex, mx, mz, staff.length ? colors[4] : 0x475873)
    let editing = 0
    const used = new Set()
    const previous = new Map(
      [...routes.children].map((b) => [b.dataset.link, b]),
    )
    actors = []
    lines = []
    svg.replaceChildren()
    for (const [i, { o, slot, item }] of items.entries()) {
      const key = o.id || 'vacant-' + i
      used.add(key)
      let floor = offices.get(key)
      if (!floor || floor.slot !== slot) {
        if (floor) {
          scene.remove(floor.group, floor.bridge)
          dispose(floor.group)
          dispose(floor.bridge)
        }
        floor = pad(new T.Group(), slot, kit)
        scene.add(floor.group)
        offices.set(key, floor)
      }
      const j = i >= mediaIndex ? i + 1 : i
      const [x, z] = coordsFor(j)
      const group = floor.group
      group.position.set(x, 0, z)
      const faded =
        o.state !== 'running' && !o.agents.some((a) => a.status === 'waiting')
      for (const mat of floor.materials) {
        mat.transparent = faded
        mat.opacity = faded ? 0.36 : 1
      }
      bridge(floor, j, x, z, faded ? 0x475873 : colors[slot])
      const above = z < 0
      anchors.push([
        item.door,
        v(x, above ? 2.7 : 0, z + (above ? -4.5 : 5.54)),
      ])
      if (!item.markers) {
        item.markers = ['research', 'build', 'debug', 'review', 'lounge'].map(
          (key) => {
            const mark = document.createElement('span')
            mark.className = 'bank-sign'
            mark.textContent = stations[key][0]
            mark.style.setProperty('--tone', stations[key][1])
            item.bay.append(mark)
            return mark
          },
        )
      }
      item.markers.forEach((mark, k) => {
        const local = [
          [-2.7, -3.45],
          [2.7, -3.45],
          [-2.7, -1.62],
          [2.7, -1.62],
          [0, 3.8],
        ][k]
        anchors.push([
          mark,
          v(x + local[0], k === 4 ? 0.15 : 1.75, z + local[1]),
        ])
      })
      const coords = new Map()
      const rows = new Map(o.agents.map((a) => [a.id, a]))
      const plan = seating(o.agents)
      let resting = 0
      const together = o.agents.filter(
        (a) => a.id < 32 && a.status === 'idle',
      ).length
      for (const [id, b] of item.seats.entries()) {
        const a = rows.get(id)
        const active = a?.status === 'work' || a?.status === 'waiting'
        const occupied = active || a?.status === 'idle'
        b.classList.toggle('empty-place', !occupied)
        let actor = floor.people.get(id)
        if (!occupied) {
          if (actor) actor.visible = false
          continue
        }
        const atMedia = station(a) === 'video'
        const ordinal = atMedia ? editing++ : plan.get(id)
        if (ordinal == null || ordinal >= 32) {
          if (actor) actor.visible = false
          b.classList.add('empty-place')
          continue
        }
        let [px, pz] = place(ordinal, true)
        // Keep the sleeping and resting group off active workbenches.
        if (!active && together > 16) {
          const n = resting++
          const row = Math.floor(n / 8)
          px = ((n % 8) - 3.5) * 1.24 + (n % 8 < 4 ? -0.26 : 0.26)
          pz = [3.35, 2.54, 1.76, 0.83][row]
        }
        const sofa = !active && pz === 1.76
        const dx = atMedia ? mx - x : 0,
          dz = atMedia ? mz - z : 0
        b.dataset.station = station(a)
        if (!actor) {
          actor = person(id, colors[slot], id < 2 ? 0.83 : 1)
          group.add(actor)
          floor.people.set(id, actor)
        }
        actor.visible = true
        actor.scale.setScalar(
          (id < 2 ? 0.83 : 1) * (!active && together > 16 ? 0.78 : 1),
        )
        actor.position.set(
          px + dx,
          0.05 + (active && id >= 7 ? 0.14 : 0) + (sofa ? 0.48 : 0),
          pz + dz,
        )
        actor.rotation.y = active ? 0 : ((id % 3) - 1) * 0.34
        actor.userData.dress(active ? colors[slot] : 0xabb7c8)
        actor.userData.pose(
          1.7,
          a.status === 'work'
            ? 'work'
            : !active && pz === 1.76
              ? 'sit'
              : 'idle',
        )
        if (a.status === 'work') actors.push(actor)
        const h = actor.userData.height * actor.scale.x
        const base = v(x + px + dx, h * 0.5 + actor.position.y, z + pz + dz)
        anchors.push([b, base, id < 2 ? 1.06 : id < 7 ? 0.91 : 0.79, h * 0.76])
        coords.set(id, v(x + px + dx, h + 0.12, z + pz + dz))
      }
      if (slot < 3)
        coords.set(reception, deskPoints[slot].clone().add(hub.position))
      const ordered = []
      for (const a of o.agents) ordered[a.id] = a
      if (slot < 3 && live) ordered[reception] = { id: reception }
      for (const pair of exchanges(ordered)) {
        const a = coords.get(pair.from),
          b = coords.get(pair.to)
        if (!a || !b) continue
        const event = pair.events.at(-1)
        const label = (id) =>
          id === reception ? ['Robin', 'Sage', 'Mika'][slot] : names[id]
        const path = document.createElementNS(svg.namespaceURI, 'path')
        const key = o.id + '/' + pair.key
        const tag = previous.get(key) || document.createElement('button')
        previous.delete(key)
        tag.dataset.link = key
        tag.className = 'signal'
        tag.textContent = '•••'
        tag.title =
          label(event.from) + ' → ' + label(event.to) + ' · ' + event.kind
        tag.setAttribute('aria-label', tag.title)
        tag.onclick = () => openPair(o.id, pair.key)
        svg.append(path)
        if (!tag.isConnected) routes.append(tag)
        lines.push(
          pair.from === reception
            ? { a: b, b: a, path, tag }
            : { a, b, path, tag },
        )
      }
    }
    for (const tag of previous.values()) tag.remove()
    for (const [key, floor] of offices)
      if (!used.has(key)) {
        scene.remove(floor.group, floor.bridge)
        dispose(floor.group)
        dispose(floor.bridge)
        offices.delete(key)
      }
    const nextLayout = items.length + '-' + portrait
    resize(nextLayout !== layout)
    layout = nextLayout
  }
  return sync
}
