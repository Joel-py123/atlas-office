import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rooms, projectColor, rank, names, reception } from './data'
import { decorate } from './gallery'
import { makePerson } from './people'

export async function makeWorld(scene) {
  const kit = (await new GLTFLoader().loadAsync('/campus.glb')).scene
  const desk = new T.Group(),
    sofa = new T.Group(),
    fixed = new T.Group()
  for (const p of [...kit.children]) {
    if (p.name.startsWith('desk_')) desk.add(p)
    else if (p.name.startsWith('sofa_')) sofa.add(p)
  }
  const gem = kit.getObjectByName('memory')
  scene.add(kit, fixed)
  const mats = new Map()
  function mesh(parent, g, c, x, y, z, lit = true) {
    let key = c + ':' + lit
    if (!mats.has(key))
      mats.set(
        key,
        lit
          ? new T.MeshStandardMaterial({ color: c, roughness: 0.72 })
          : new T.MeshBasicMaterial({ color: c }),
      )
    const o = new T.Mesh(g, mats.get(key))
    o.position.set(x, y, z)
    parent.add(o)
    return o
  }
  const box = (p, c, x, y, z, w, h, d, l) =>
    mesh(p, new T.BoxGeometry(w, h, d), c, x, y, z, l)
  const cyl = (p, c, x, y, z, r, h, l) =>
    mesh(p, new T.CylinderGeometry(r, r * 0.95, h, 16), c, x, y, z, l)
  const ball = (p, c, x, y, z, r) =>
    mesh(p, new T.DodecahedronGeometry(r, 0), c, x, y, z)
  const ink = '#242841',
    snow = '#ede8e1'
  function plant(x, z, s = 1) {
    cyl(fixed, snow, x, 0.24 * s, z, 0.235 * s, 0.48 * s)
    for (let i = 0; i < 6; i++)
      ball(
        fixed,
        ['#238b78', '#52c990', '#86d580'][i % 3],
        x + 0.17 * Math.sin(i * 2.1) * s,
        (0.57 + i * 0.067) * s,
        z + 0.16 * Math.cos(i * 2.1) * s,
        0.228 * s,
      ).scale.y = 1.35
  }
  const arcs = [],
    paths = {}
  for (const [key, [, x, z, c]] of Object.entries(rooms)) {
    if (key === 'brain' || key === 'web') continue
    const lounge = key === 'lounge',
      w = key === 'build' || key === 'research' || key === 'review' ? 7.5 : 7
    const back = z - (lounge ? 2.5 : w === 7 ? 2.7 : 2.75) + 0.32
    const sx = lounge ? x - 6 : x
    for (const side of [-1, 1]) {
      let ax = sx + side * 1.95
      box(fixed, snow, ax, 0.91, back + 0.08, 0.95, 0.055, 0.25)
      for (let i = 0; i < 5; i++)
        box(
          fixed,
          [c, '#ffe693', '#ed9375', '#fbefdb', ink][i],
          ax - 0.32 + i * 0.155,
          1.1,
          back + 0.1,
          0.112,
          0.265 + i * 0.026,
          0.16,
        )
    }
    plant(x + (lounge ? 8.45 : w / 2 - 0.65), z + (lounge ? 1.95 : 1.88), 1.2)
    plant(x - (lounge ? 8.46 : w / 2 - 0.64), z - 1.63, 0.88)
    if (!lounge) {
      const lx = x + (x > 0 ? -1 : 1) * (w / 2 - 0.6)
      cyl(fixed, ink, lx, 0.78, z - 1.6, 0.035, 1.56)
      cyl(fixed, '#fff2bb', lx, 1.6, z - 1.6, 0.26, 0.23, false)
      cyl(fixed, ink, lx, 0.04, z - 1.6, 0.2, 0.08)
      box(
        fixed,
        new T.Color(c).multiplyScalar(0.46).getStyle(),
        x,
        0.015,
        z,
        5.75,
        0.024,
        3.8,
      )
    }
    const dir = new T.Vector3(x, 0, z).normalize()
    const far = new T.Vector3(x, 0, z).length() - (lounge ? 2.5 : 2.67)
    const way = dir.clone().multiplyScalar((far + 2.35) / 2)
    const lane = box(
      fixed,
      '#27354c',
      way.x,
      -0.14,
      way.z,
      1.36,
      0.22,
      far - 2.32,
    )
    lane.rotation.y = Math.atan2(dir.x, dir.z)
    for (const edge of [-0.61, 0.61]) {
      const strip = box(
        fixed,
        c,
        way.x + dir.z * edge,
        -0.022,
        way.z - dir.x * edge,
        0.028,
        0.022,
        far - 2.32,
        false,
      )
      strip.rotation.y = lane.rotation.y
    }
    paths[key] = dir.multiplyScalar(2.03)
  }
  // Bright vaulted hub and the smaller, independent external research station.
  for (let i = 0; i < 3; i++) {
    const hoop = mesh(
      scene,
      new T.TorusGeometry(1.14 + i * 0.12, 0.013, 6, 72),
      '#97ecff',
      0,
      1.93,
      0,
      false,
    )
    hoop.rotation.x = i * 0.93 + 0.27
    arcs.push(hoop)
  }
  const web = rooms.web
  cyl(fixed, ink, web[1], -0.07, web[2], 0.79, 0.25)
  const globe = mesh(
    scene,
    new T.SphereGeometry(0.55, 12, 8),
    web[3],
    web[1],
    0.76,
    web[2],
    false,
  )
  globe.material = globe.material.clone()
  globe.material.wireframe = true
  for (const [key, cols] of [
    ['debug', ['#ff895e', '#ffad9d']],
    ['video', ['#ff87d8', '#82a4ff']],
  ]) {
    const [, x, z] = rooms[key]
    for (let i = 0; i < 2; i++) {
      const px = x - 2.55 + i * 5.1
      cyl(fixed, ink, px, 0.61, z + 1.6, 0.04, 1.22)
      if (key === 'video')
        mesh(
          fixed,
          new T.TorusGeometry(0.36, 0.046, 8, 32),
          snow,
          px,
          1.52,
          z + 1.6,
          false,
        )
      else box(fixed, cols[i], px, 1.3, z + 1.6, 0.23, 0.62, 0.22, false)
    }
  }
  // Repeated workstation parts are authored once at their own local origin in Sculta.
  box(desk, '#223753', 0, 0.93, 0.744, 0.8, 0.41, 0.01, false)
  for (let i = 0; i < 4; i++)
    box(
      desk,
      ['#a5e5ff', '#59dbc0', '#ffbd94', '#d5a5fc'][i],
      -0.14 + i * 0.025,
      1.06 - i * 0.081,
      0.731,
      0.38 - i * 0.048,
      0.03,
      0.01,
    )
  box(desk, ink, 0, 0.599, 0.37, 0.45, 0.025, 0.17)
  cyl(desk, snow, 0.52, 0.67, 0.5, 0.072, 0.16)
  cyl(desk, ink, 0, 0.15, 0, 0.075, 0.3)
  box(desk, ink, 0, 0.282, 0, 0.51, 0.077, 0.5)
  box(desk, ink, 0, 0.5, -0.232, 0.52, 0.46, 0.085)
  const wallSet = new T.Group()
  scene.add(wallSet)
  for (const child of [...fixed.children])
    if (
      child.geometry.type === 'BoxGeometry' &&
      Math.abs(child.position.y - 1) < 0.13 &&
      child.position.z !== 0
    )
      wallSet.add(child)

  const stations = {},
    tables = {}
  for (const [key, [, x, z]] of Object.entries(rooms)) {
    if (['lounge', 'brain', 'web'].includes(key)) continue
    stations[key] = []
    tables[key] = new T.Group()
    scene.add(tables[key])
    for (let j = 0; j < 6; j++) {
      const dx = x + ((j % 3) - 1) * 1.76,
        dz = z + (j < 3 ? -0.79 : 1.04)
      let yaw = ((j % 3) - 1) * -0.14 + Math.PI - 0.45
      const table = desk.clone()
      table.position.set(dx, 0, dz)
      table.rotation.y = yaw
      tables[key].add(table)
      stations[key].push([dx, dz, yaw, 'work'])
    }
  }
  // Permanent positions let people return to their own group without shuffling.
  stations.lounge = []
  for (const [x, width, colour] of [
    [-6.12, 3.98, '#514558'],
    [-2.08, 3.76, '#375567'],
    [4.06, 8.13, '#396061'],
  ])
    box(fixed, colour, x, 0.012, 7.53, width, 0.022, 4.29)
  for (const [id, x, z] of [
    [0, -7.03, 6.6],
    [1, -5.18, 6.6],
    [32, -7.03, 8.84],
    [33, -5.18, 8.84],
  ]) {
    stations.lounge[id] = [x, z, id % 2 ? -0.19 : 0.37, 'idle']
  }
  for (let n = 0; n < 5; n++) {
    const x = n < 3 ? -3.32 + n * 1.22 : -2.86 + (n - 3) * 1.61
    const z = n < 3 ? 6.5 : 8.65
    stations.lounge[n + 2] = [
      x,
      z,
      0.24 * Math.cos(n * 4),
      n === 3 ? 'gym' : 'idle',
    ]
  }
  for (let n = 0; n < 25; n++) {
    let x,
      z,
      pose = 'idle'
    if (n < 3) {
      x = 1.48 + n * 2.52
      z = 5.96
      const bed = sofa.clone()
      bed.position.set(x, 0, z)
      fixed.add(bed)
      pose = 'sleep'
    } else {
      const k = n - 3
      x = 0.56 + (k % 8) * 0.986 + (k >= 16 ? 0.68 : 0)
      z = 7.04 + Math.floor(k / 8) * 1.09 + 0.085 * Math.sin(n)
      if (n % 4 === 0) {
        pose = 'sit'
        cyl(fixed, '#cb9274', x, 0.16, z, 0.275, 0.32)
      } else if (n % 5 === 0) pose = 'gym'
    }
    stations.lounge[n + 7] = [
      x,
      z,
      pose === 'sleep' ? 0 : 0.44 * Math.sin(n * 2.33),
      pose,
    ]
  }
  // Reception is a permanent station at the edge of the vault.
  stations.brain = [[-1.45, 1.58, 0.22, 'idle']]
  cyl(fixed, '#203d58', -1.45, -0.04, 1.82, 1.06, 0.14)
  box(fixed, '#284767', -1.4, 0.26, 2.06, 1.55, 0.5, 0.4)
  box(fixed, '#b1e6e9', -1.4, 0.55, 2.06, 1.67, 0.09, 0.54)
  box(fixed, '#77f1f3', -1.4, 0.37, 2.27, 1.31, 0.055, 0.02, false)
  cyl(fixed, '#ffb553', -0.86, 0.68, 2.06, 0.095, 0.15)
  // Batch the static environment by material, keeping articulated characters independent.
  decorate(wallSet, rooms, tables)
  function batch(fixed) {
    fixed.updateMatrixWorld(true)

    const merged = new Map()
    fixed.traverse((m) => {
      if (!m.isMesh) return
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
      for (let k in g.attributes)
        if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
      g.applyMatrix4(m.matrixWorld)
      if (!merged.has(m.material)) merged.set(m.material, [])
      merged.get(m.material).push(g)
    })
    fixed.clear()
    for (const [mat, gs] of merged) {
      const m = new T.Mesh(mergeGeometries(gs), mat)
      fixed.add(m)
      gs.forEach((g) => g.dispose())
    }
  }
  batch(fixed)
  batch(wallSet)
  Object.values(tables).forEach(batch)
  const decor = wallSet
  // Walls cut away on reverse views. Keep wall accessories in a separate batch.
  scene.traverse((m) => {
    if (m.isMesh) {
      m.receiveShadow = true
      m.castShadow =
        !m.material.transparent && m !== gem && m !== globe && !arcs.includes(m)
    }
  })
  const people = Array.from({ length: names.length }, (_, i) => {
    let root = makePerson(i, rank(i) === 'support' ? 'lead' : rank(i))
    scene.add(root)
    // Characters have moving contact shadows. Only the architecture casts into the light map.
    root.traverse((m) => {
      if (m.isMesh) m.castShadow = false
    })
    let hit = mesh(
      scene,
      new T.CylinderGeometry(0.33, 0.32, 1.28, 8),
      '#ffffff',
      0,
      0,
      0,
    )
    hit.visible = false
    hit.userData.id = i
    let shadow = cyl(scene, '#0b1427', 0, 0.042, 0, 0.39, 0.01, false)
    shadow.material = shadow.material.clone()
    shadow.material.transparent = true
    shadow.material.opacity = 0.26
    shadow.scale.z = 0.72
    return { root, hit, shadow }
  })
  const links = []
  function assign(list, now, instant = false) {
    while (links.length) {
      let l = links.pop()
      scene.remove(l.line, l.dot)
      l.line.material.dispose()
      l.line.geometry.dispose()
      l.dot.geometry.dispose()
    }
    const counts = {}
    const grouped = Object.groupBy(list, (a) => a.room)
    let changed = false
    for (const k in tables) {
      const visible = (grouped[k]?.length || 0) <= 6
      if (tables[k].visible !== visible) changed = true
      tables[k].visible = visible
    }
    const ordered = [...list].sort(
      (a, b) => a.project.localeCompare(b.project) || a.id - b.id,
    )
    for (const a of ordered) {
      const p = people[a.id],
        key = stations[a.room] ? a.room : 'lounge',
        idx = counts[key] || 0
      counts[key] = idx + 1
      let [x, z, yaw, pose] = stations[key][key === 'lounge' ? a.id : idx] || [
        0,
        0,
        0,
        'idle',
      ]
      // A dense team switches to standing rows when it outgrows six workstations.
      if (key !== 'lounge' && grouped[key].length > 6) {
        const members = ordered.filter((b) => b.room === key)
        const rows = []
        for (const member of members) {
          const width =
            rank(member.id) === 'chief'
              ? 1.45
              : rank(member.id) === 'lead'
                ? 0.84
                : 0.68
          if (!rows.length || rows.at(-1).width + width > 6.4)
            rows.push({ width: 0 })
          const row = rows.at(-1)
          if (member.id === a.id) {
            row.offset = row.width + width / 2
          }
          row.width += width
        }
        const row = rows.find((r) => r.offset)
        x = rooms[key][1] + row.offset - row.width / 2
        z =
          rooms[key][2] +
          (rows.indexOf(row) - (rows.length - 1) / 2) *
            Math.min(1.25, 3.5 / (rows.length - 1))
        yaw = 0
        pose = 'idle'
      }
      if (a.status === 'unknown')
        pose = pose === 'sleep' || pose === 'sit' ? 'sit' : 'idle'
      if (a.status === 'waiting') pose = 'sit'
      const end = new T.Vector3(x, 0, z)
      const outfit = projectColor(a.project)
      const marked =
        a.project && a.status !== 'unknown' && a.project !== 'Unknown'
      p.root.userData.dress(
        a.id === reception
          ? '#50d9d4'
          : a.id === 32
            ? '#724aa5'
            : a.id === 33
              ? '#495487'
              : marked
                ? outfit
                : null,
        marked ? a.project.slice(0, 1) : '',
      )
      if (!p.a || instant) {
        p.root.position.copy(end)
        p.root.rotation.y = yaw
        p.route = null
      } else if (!end.equals(p.end)) {
        let points = [p.root.position.clone()]
        if (p.key !== key) {
          // Route changes through the outer rim of the central hub.
          const start = paths[p.key],
            finish = paths[key]
          const a = Math.atan2(start.z, start.x),
            b = Math.atan2(finish.z, finish.x)
          const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a))
          points.push(start.clone())
          const steps = Math.ceil(Math.abs(delta) / 0.51)
          for (let j = 1; j < steps; j++) {
            const angle = a + (delta * j) / steps
            points.push(
              new T.Vector3(2.05 * Math.cos(angle), 0, 2.05 * Math.sin(angle)),
            )
          }
          points.push(finish.clone())
        }
        points.push(end)
        p.route = new T.CatmullRomCurve3(points, false, 'catmullrom', 0.16)
        p.start = now
        p.duration = Math.max(0.55, p.route.getLength() / 4.6)
      }
      Object.assign(p, { a, key, pose, end, yaw })
    }
    for (const p of people) {
      const a = p.a
      if (a.source === 'vault' || a.source === 'web')
        link(
          a.source === 'vault' ? new T.Vector3(0, 1.94, 0) : globe.position,
          p,
          a.source === 'vault' ? '#86f9ff' : '#ffce79',
        )
    }
    return changed
  }
  function link(from, to, c) {
    const line = new T.Line(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({ color: c, transparent: true, opacity: 0.8 }),
    )
    line.frustumCulled = false
    scene.add(line)
    const dot = mesh(
      scene,
      new T.SphereGeometry(0.115, 10, 8),
      c,
      0,
      0,
      0,
      false,
    )
    links.push({ line, dot, from, to })
  }
  const up = new T.Vector3(0, 1.32, 0)
  const pin = (p) => p.root.position.clone().add(up)
  const halo = document.createElement('canvas')
  halo.width = halo.height = 128
  const ctx = halo.getContext('2d'),
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#83ecffba')
  g.addColorStop(0.4, '#47cbfc50')
  g.addColorStop(1, '#00aaff00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const glow = new T.Sprite(
    new T.SpriteMaterial({
      map: new T.CanvasTexture(halo),
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  glow.position.set(0, 1.93, 0)
  glow.scale.set(5, 5, 1)
  scene.add(glow)
  const sparks = new T.InstancedMesh(
    new T.OctahedronGeometry(0.034),
    new T.MeshBasicMaterial({ color: '#d0f7ff' }),
    34,
  )
  const sparkMatrix = new T.Matrix4()
  sparks.frustumCulled = false
  scene.add(sparks)
  const projected = new T.Vector3()
  function update(t, reduced, camera, focus) {
    camera.updateMatrixWorld()
    const reverse = camera.getWorldDirection(projected).z > 0
    for (const p of kit.children)
      if (/_(back|rail)$/.test(p.name)) p.visible = !reverse
    decor.visible = !reverse
    for (let i = 0; i < sparks.count; i++) {
      const a = t * 0.6 + i * 7.7
      sparks.setMatrixAt(
        i,
        sparkMatrix.makeTranslation(
          Math.sin(a) * 1.21,
          0.36 + ((i * 0.37 + t * 0.31) % 2.53),
          Math.cos(a) * 1.21,
        ),
      )
    }
    sparks.instanceMatrix.needsUpdate = true
    let time = reduced ? 0 : t
    gem.rotation.y = time * 0.48
    gem.position.y = 1.93 + Math.sin(time * 2) * 0.105
    globe.rotation.y = time * 0.3
    arcs.forEach((m, i) => (m.rotation.y = time * 0.4 + i * 2))
    people.forEach((p, i) => {
      const { root, pose, route } = p
      root.scale.setScalar(
        (p.highlight === false ? 0.73 : 1) *
          (p.a.status === 'unknown' ? 0.85 : 1),
      )
      if (route) {
        const k = reduced
          ? 1
          : Math.min(1, Math.max(0, (t - p.start) / p.duration))
        root.position.copy(route.getPointAt(k))
        const dir = route.getTangentAt(k)
        root.rotation.y = Math.atan2(dir.x, dir.z)
        if (k === 1) {
          p.route = null
          root.rotation.y = p.yaw
        }
      }
      projected.copy(root.position)
      projected.y += 0.65
      projected.project(camera)
      root.visible = p.shadow.visible =
        Math.abs(projected.x) < 1 + (2 * camera.zoom) / camera.right &&
        Math.abs(projected.y) < 1 + (2 * camera.zoom) / camera.top
      if (!root.visible) return
      root.userData.detail(camera.zoom >= 2.3 || focus === i)
      root.userData.pose(time, p.route ? 'walk' : pose)
      const { height, radius } = root.userData
      const size = Math.max(1, radius / 0.33)
      p.hit.position.copy(root.position)
      p.hit.position.y = height * 0.5
      p.hit.scale.set(
        pose === 'sleep' && !p.route ? 2.1 : size,
        Math.max(0.8, height / 1.28),
        size,
      )
      p.shadow.position.set(root.position.x, 0.042, root.position.z)
      p.shadow.scale.set(radius / 0.34, 1, radius / 0.46)
    })
    for (const { from, to, line, dot } of links) {
      let a = from.root ? pin(from) : from,
        b = pin(to)
      const curve = new T.QuadraticBezierCurve3(
        a,
        a
          .clone()
          .lerp(b, 0.5)
          .add(new T.Vector3(0, 2.4, 0)),
        b,
      )
      line.geometry.setFromPoints(curve.getPoints(28))
      dot.position.copy(curve.getPoint(reduced ? 0.65 : (time * 0.57) % 1))
    }
  }
  return { assign, update, people, kit }
}
