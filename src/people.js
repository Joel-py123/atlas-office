import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// All figures share the same small set of moulds. Exponents below 1 flatten
// the sides of a sphere while leaving a continuous rounded edge.
function mould(exponent, segments, rows) {
  const shape = new THREE.SphereGeometry(1, segments, rows)
  const { position, normal } = shape.attributes
  const p = new THREE.Vector3()
  const power = (x, e) => Math.sign(x) * Math.pow(Math.abs(x), e)
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i)
    position.setXYZ(
      i,
      power(p.x, exponent),
      power(p.y, exponent),
      power(p.z, exponent),
    )
    p.set(
      power(p.x, 2 - exponent),
      power(p.y, 2 - exponent),
      power(p.z, 2 - exponent),
    ).normalize()
    normal.setXYZ(i, p.x, p.y, p.z)
  }
  return shape
}

// One low-detail mould for an entire person in the overview. At room scale
// the same joints also drive the separate moulds for fabric and facial detail.
const overview = mould(0.8, 8, 4)
const bead = new THREE.SphereGeometry(1, 8, 6)
const cushion = mould(0.56, 8, 6)
const face = mould(0.84, 16, 10)
const frame = new THREE.TorusGeometry(1, 0.104, 4, 16)
const satin = new THREE.MeshLambertMaterial()
const shirt = Symbol('shirt')
const cream = 0xfff4df
const ink = 0x251e30
const brass = 0xffbf55
const skins = [
  0xffc18f, 0x99533d, 0xd9895d, 0xffd0a6, 0x744030, 0xb86845, 0xf0a475,
]
const hairColours = [
  0x9e4224, 0x322033, 0x49302a, 0xd18a33, 0x221f2c, 0x70412e, 0xa65534,
  0x45323b,
]
const trousers = [0x343553, 0x3e536b, 0x4d4464, 0x3c5459]
const patch = new THREE.PlaneGeometry(0.17, 0.17)
const badges = mergeGeometries([
  patch.clone().translate(0, 0.13, 0.132),
  patch.clone().rotateY(Math.PI).translate(0, 0.13, -0.132),
])
const helmetMarks = mergeGeometries([
  patch.clone().translate(0, 0.175, 0.29),
  patch.clone().rotateY(Math.PI).translate(0, 0.175, -0.307),
])
const prints = new Map()

function emblem(symbol) {
  if (prints.has(symbol)) return prints.get(symbol)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff9ec'
  ctx.beginPath()
  ctx.arc(64, 64, 62, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#242138'
  ctx.font = '900 84px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(symbol, 64, 61, 104)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.MeshBasicMaterial({
    map,
    alphaTest: 0.45,
    toneMapped: false,
  })
  prints.set(symbol, material)
  return material
}

function pivot(parent, name, x = 0, y = 0, z = 0) {
  const joint = new THREE.Group()
  joint.name = name
  joint.position.set(x, y, z)
  parent.add(joint)
  return joint
}

function viking(head, part, hair, shade) {
  // The mantle and the backs of the plaits are visible above a workstation.
  part(head, face, shade, 0, -0.084, -0.146, 0.287, 0.363, 0.156)
  part(head, face, hair, 0, -0.182, -0.218, 0.204, 0.307, 0.105, 0.14)
  part(head, face, 0x43536c, 0, 0.148, -0.012, 0.298, 0.169, 0.28)
  part(head, face, brass, 0, 0.111, -0.012, 0.309, 0.029, 0.295)
  part(head, face, shirt, 0, 0.15, -0.012, 0.048, 0.18, 0.29)
  part(head, bead, brass, 0, 0.102, 0.27, 0.042, 0.042, 0.023)
  // The beard tapers to a single gold-bound knot below the chin.
  part(head, face, shade, 0, -0.174, 0.118, 0.236, 0.116, 0.11)
  part(head, bead, hair, 0, -0.25, 0.186, 0.146, 0.161, 0.088)
  part(head, cushion, brass, 0, -0.343, 0.19, 0.115, 0.024, 0.081)
  const plaits = pivot(head, 'Braids')
  for (const s of [-1, 1]) {
    // Paired upturned horns with bronze sockets.
    part(head, bead, brass, 0.255 * s, 0.195, 0, 0.073, 0.08, 0.091)
    part(
      head,
      bead,
      cream,
      0.333 * s,
      0.222,
      0,
      0.096,
      0.062,
      0.066,
      0,
      0,
      s * 0.43,
    )
    part(
      head,
      bead,
      cream,
      0.398 * s,
      0.306,
      0,
      0.036,
      0.109,
      0.044,
      0,
      0,
      -s * 0.21,
    )
    part(
      head,
      bead,
      hair,
      0.053 * s,
      -0.072,
      0.238,
      0.077,
      0.032,
      0.03,
      0,
      s * 0.22,
      -s * 0.32,
    )
    part(
      head,
      bead,
      hair,
      0.172 * s,
      -0.133,
      0.159,
      0.074,
      0.116,
      0.06,
      0,
      0,
      -s * 0.41,
    )
    for (let j = 0; j < 5; j++) {
      const odd = j % 2
      const size = 0.085 - 0.005 * j
      part(
        plaits,
        bead,
        odd ? shade : hair,
        s * (0.256 - 0.017 * odd),
        0.032 - 0.108 * j,
        0.067 + 0.035 * j,
        size,
        0.098,
        size,
        -0.32,
        0,
        s * (odd ? -0.4 : 0.4),
      )
    }
    part(plaits, cushion, brass, s * 0.252, -0.451, 0.225, 0.067, 0.026, 0.068)
    part(
      plaits,
      bead,
      hair,
      s * 0.248,
      -0.503,
      0.239,
      0.046,
      0.071,
      0.05,
      -0.14,
    )
  }
}

function sculptHead(index, rank, head, part, skin) {
  const hair =
    rank === 'chief'
      ? index < 2
        ? [0xa54520, 0xd89039][index]
        : [0x56372e, 0xb9c9d6][index - 32]
      : hairColours[index % hairColours.length]
  const shade = new THREE.Color(hair).multiplyScalar(0.73)
  const blush = new THREE.Color(skin).lerp(new THREE.Color(0xeb6460), 0.44)
  const specs = rank !== 'chief' && index % 4 === 1
  const eyeSpace = 0.087 + 0.006 * (index % 3)
  const eyes = pivot(head, 'Eyes', 0, -0.009, 0.226)
  const width = 0.25 + 0.005 * (index % 4)
  part(head, face, skin, 0, 0, 0, width, 0.239, 0.239)

  for (const s of [-1, 1]) {
    part(head, bead, skin, s * width, -0.034, 0, 0.044, 0.056, 0.04)
    part(
      head,
      bead,
      blush,
      s * (width + 0.016),
      -0.035,
      0.023,
      0.022,
      0.027,
      0.016,
    )
    part(
      head,
      bead,
      blush,
      s * 0.141,
      -0.063,
      0.199,
      0.043,
      0.019,
      0.008,
      0,
      s * 0.49,
    )
    part(
      eyes,
      bead,
      ink,
      s * eyeSpace,
      0,
      0.004,
      rank === 'worker' ? 0.029 : 0.022,
      (rank === 'worker' ? 0.04 : 0.032) + 0.002 * (index % 3),
      0.015,
    )
    part(
      eyes,
      bead,
      0xffffff,
      s * eyeSpace - 0.005,
      0.012,
      0.018,
      0.006,
      0.007,
      0.004,
    )
    part(
      head,
      bead,
      shade,
      s * eyeSpace,
      0.067 + 0.007 * (index % 3),
      0.223,
      0.039,
      0.01,
      0.01,
      0,
      s * 0.25,
      -s * (0.035 + 0.05 * (index % 5)),
    )
    if (specs) {
      const rim = index % 8 === 1 ? 0x402c3d : 0xaa5e2e
      part(
        head,
        frame,
        rim,
        s * eyeSpace,
        -0.008,
        0.247,
        0.071,
        0.067,
        0.071,
        0,
        s * 0.12,
      )
      part(
        head,
        bead,
        rim,
        s * 0.204,
        0.001,
        0.139,
        0.01,
        0.01,
        0.126,
        0,
        -s * 0.39,
      )
    }
    if (index % 3 === 2) {
      for (let j = 0; j < 3; j++) {
        part(
          head,
          bead,
          0x99492c,
          s * (0.12 + j * 0.016),
          -0.059 - 0.011 * (j % 2),
          0.216 - j * 0.009,
          0.005,
          0.005,
          0.005,
        )
      }
    }
  }
  if (specs) part(head, bead, ink, 0, -0.007, 0.255, 0.034, 0.007, 0.006)
  part(
    head,
    bead,
    new THREE.Color(skin).multiplyScalar(0.92),
    0,
    -0.037,
    0.239,
    0.021,
    0.016,
    0.017,
  )
  const smile = 0.91 + 0.09 * (index % 4)
  part(head, bead, 0x672c31, 0, -0.093, 0.23, 0.019 * smile, 0.006, 0.007)
  for (const s of [-1, 1]) {
    part(
      head,
      bead,
      0x672c31,
      s * 0.018 * smile,
      -0.089,
      0.23,
      0.024 * smile,
      0.007,
      0.007,
      0,
      s * 0.07,
      s * 0.32,
    )
  }
  if (rank === 'lead' && index % 6 === 0) {
    for (const s of [-1, 1]) {
      part(
        head,
        bead,
        hair,
        s * 0.031,
        -0.062,
        0.233,
        0.039,
        0.016,
        0.014,
        0,
        s * 0.09,
        -s * 0.29,
      )
    }
  }

  if (rank === 'worker') {
    // A few wisps leave nearly the entire silhouette bare from above.
    for (let j = 0; j < index % 4; j++) {
      part(
        head,
        bead,
        hair,
        (j - 1) * 0.034,
        0.237,
        0.021,
        0.018,
        0.044 - j * 0.005,
        0.021,
        0.45,
        0,
        index % 2 ? -0.6 : 0.6,
      )
    }
  } else if (rank === 'chief') {
    viking(head, part, hair, shade)
  } else {
    const side = index % 2 === 0 ? 1 : -1
    part(head, face, shade, 0, 0.078, -0.063, 0.272, 0.191, 0.221)
    for (const s of [-1, 1]) {
      part(
        head,
        bead,
        hair,
        s * 0.224,
        0.093,
        0.032,
        0.051,
        0.112,
        0.104,
        -0.27,
        0,
        s * 0.13,
      )
    }
    const curls = 6
    const radius = 0.081
    for (let i = 0; i < curls; i++) {
      const a = (i * 2 * Math.PI) / curls
      part(
        head,
        bead,
        i % 3 === 0 ? shade : hair,
        0.186 * Math.cos(a),
        0.155 + 0.023 * Math.sin(a * 2),
        0.181 * Math.sin(a) - 0.032,
        radius,
        radius,
        radius,
      )
    }
    part(
      head,
      bead,
      hair,
      -0.043 * side,
      0.205,
      0.065,
      0.202,
      0.084,
      0.18,
      -0.19,
      0,
      side * 0.17,
    )
    part(
      head,
      bead,
      hair,
      -0.074 * side,
      0.188,
      0.172,
      0.154,
      0.062,
      0.08,
      0.3,
      0,
      side * 0.27,
    )
  }
  return eyes
}

/** Root origin is the floor under the hips. Forward is +Z. */
export function makePerson(index, rank) {
  const root = new THREE.Group()
  root.name = rank + '-' + index
  const scale = rank === 'chief' ? 1.53 : rank === 'lead' ? 1.105 : 0.67
  root.userData.radius = rank === 'chief' ? 0.53 : rank === 'lead' ? 0.34 : 0.23
  const recline = rank === 'chief' ? 0.41 : rank === 'lead' ? 0.32 : 0.265
  const skin = skins[index % skins.length]
  const denim = trousers[index % trousers.length]
  const stripes = rank === 'chief' ? 3 : rank === 'lead' ? 2 : 1
  const pieces = new Map()
  const silhouettes = []
  function part(
    joint,
    geometry,
    colour,
    x,
    y,
    z,
    rx,
    ry,
    rz,
    pitch = 0,
    yaw = 0,
    roll = 0,
  ) {
    const local = new THREE.Matrix4().makeRotationFromEuler(
      new THREE.Euler(pitch, yaw, roll),
    )
    local.scale(new THREE.Vector3(rx, ry, rz)).setPosition(x, y, z)
    if (!pieces.has(geometry)) pieces.set(geometry, [])
    const piece = { joint, local, colour }
    pieces.get(geometry).push(piece)
    // Drop the freckles, fingers and other subpixel features in the wide shot.
    // Every optional accessory comes last, so toggling it keeps dye slots stable.
    if (
      (Math.min(rx, ry, rz) >= 0.032 && Math.max(rx, ry, rz) >= 0.055) ||
      (colour === brass && rx > 0.03) ||
      (joint.name === 'Eyes' && colour === ink) ||
      joint.name.endsWith('Weight')
    )
      silhouettes.push(piece)
  }

  // This rig lives in figure space. Room placement and picking belong to root.
  const hips = new THREE.Group()
  hips.name = 'Hips'
  hips.scale.setScalar(scale)
  const torso = pivot(hips, 'Spine')
  const head = pivot(torso, 'Head', 0, 0.508)
  const eyes = sculptHead(index, rank, head, part, skin)
  const plaits = head.getObjectByName('Braids')
  part(hips, cushion, denim, 0, 0.006, 0, 0.156, 0.085, 0.111)
  part(torso, cushion, shirt, 0, 0.128, 0, 0.168, 0.156, 0.128)
  part(torso, cushion, cream, 0, 0.007, 0, 0.163, 0.019, 0.124)
  part(torso, bead, cream, 0, 0.282, 0, 0.108, 0.027, 0.11)
  if (rank === 'chief') {
    part(torso, cushion, shirt, 0, -0.005, -0.17, 0.26, 0.213, 0.049, 0.18)
    part(torso, cushion, brass, 0, -0.19, -0.201, 0.254, 0.013, 0.051)
  }

  const weights = []
  const limbs = [-1, 1].map((side) => {
    const prefix = side < 0 ? 'Right' : 'Left'
    const arm = pivot(torso, prefix + 'Shoulder', 0.169 * side, 0.217)
    const elbow = pivot(arm, prefix + 'Elbow', 0, -0.174)
    const hand = pivot(elbow, prefix + 'Hand', 0, -0.177)
    const weight = pivot(hand, prefix + 'Weight')
    part(arm, cushion, shirt, 0, -0.051, 0, 0.066, 0.116, 0.079)
    if (rank === 'chief')
      part(arm, bead, shirt, side * 0.037, 0.018, 0, 0.108, 0.094, 0.114)
    for (let i = 0; i < stripes; i++) {
      part(
        arm,
        cushion,
        stripes === 3 ? brass : cream,
        side * 0.065,
        -0.109 + 0.032 * i,
        0,
        0.008,
        0.01,
        0.05,
      )
    }
    part(elbow, cushion, skin, 0, -0.066, 0, 0.05, 0.113, 0.054)
    part(hand, bead, skin, 0, 0, 0, 0.062, 0.067, 0.065)
    part(hand, bead, skin, -0.031 * side, 0.018, 0.04, 0.03, 0.038, 0.034)
    weights.push(weight)
    const leg = pivot(hips, prefix + 'Hip', 0.086 * side)
    const knee = pivot(leg, prefix + 'Knee', 0, -0.148)
    const foot = pivot(knee, prefix + 'Ankle', 0, -0.14)
    part(leg, cushion, denim, 0, -0.068, 0, 0.075, 0.137, 0.085)
    part(knee, cushion, denim, 0, -0.046, 0, 0.07, 0.091, 0.075)
    part(foot, cushion, cream, 0, -0.002, 0.029, 0.081, 0.055, 0.115)
    part(foot, cushion, 0xd5c4b1, 0, -0.049, 0.029, 0.082, 0.019, 0.117)
    part(foot, cushion, denim, 0, 0.032, 0.074, 0.054, 0.021, 0.036)
    return { side, arm, elbow, hand, weight, leg, knee, foot }
  })

  // The gym and desk poses are mutually exclusive. The booster takes the
  // first dumbbell's silver slot when the weights are hidden.
  const silver = 0xbfc4d0
  for (const weight of weights) {
    part(weight, cushion, silver, 0, 0, 0, 0.138, 0.017, 0.017)
    for (const end of [-1, 1])
      part(weight, cushion, ink, end * 0.108, 0, 0, 0.036, 0.081, 0.081)
  }
  const booster = pivot(hips, 'Booster')
  if (rank === 'worker')
    part(booster, cushion, silver, 0, -0.13, 0, 0.248, 0.056, 0.214)
  function batch(geometry, parts) {
    const mesh = new THREE.InstancedMesh(geometry, satin, parts.length)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.castShadow = true
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.62)
    parts.forEach(({ colour }, i) =>
      mesh.setColorAt(i, new THREE.Color(colour === shirt ? 0 : colour)),
    )
    root.add(mesh)
    return { mesh, parts }
  }
  const far = [batch(overview, silhouettes)]
  const near = Array.from(pieces, ([geometry, parts]) => batch(geometry, parts))
  const all = [...far, ...near]
  const badge = new THREE.Mesh(rank === 'chief' ? helmetMarks : badges, satin)
  badge.matrixAutoUpdate = false
  root.add(badge)
  let batches,
    lastAction,
    lastTime,
    marked = false
  function detail(close) {
    const next = close ? near : far
    if (next === batches) return
    batches = next
    for (const item of all) item.mesh.visible = next.includes(item)
    badge.visible = close && marked
    lastAction = null
  }
  let lastColor, lastSymbol
  function dress(hexColor, shortSymbol) {
    if (lastColor === hexColor && lastSymbol === shortSymbol && batches) return
    lastColor = hexColor
    lastSymbol = shortSymbol
    const dye = new THREE.Color(hexColor ?? 0xb1b5b6)
    for (const { mesh, parts } of all) {
      let changed = false
      parts.forEach(({ colour }, i) => {
        if (colour === shirt) {
          mesh.setColorAt(i, dye)
          changed = true
        }
      })
      if (changed) mesh.instanceColor.needsUpdate = true
    }
    const symbol = Array.from(
      String(shortSymbol ?? '')
        .trim()
        .slice(0, 12),
    )
      .slice(0, 3)
      .join('')
    marked = !!symbol && typeof document !== 'undefined'
    badge.visible = batches === near && marked
    if (marked) badge.material = emblem(symbol)
  }

  const matrix = new THREE.Matrix4()
  const phase = index * 2.39996
  function pose(time, action) {
    if (time === lastTime && action === lastAction) return
    lastTime = time
    lastAction = action
    const walking = action === 'walk'
    const typing = action === 'work'
    const seated = typing || action === 'sit'
    const sleeping = action === 'sleep'
    const gym = action === 'gym'
    const breath = Math.sin(time * 2.17 + phase)
    const step = Math.sin(time * 8.6 + phase)
    const lift = 0.5 + 0.5 * Math.sin(time * 3.75 + phase)
    booster.visible = typing && rank === 'worker'
    const height = seated
      ? 0.32 + 0.079 * scale + (booster.visible ? 0.075 : 0)
      : 0.356 * scale
    root.userData.height = sleeping
      ? 0.85
      : height +
        scale * (rank === 'chief' ? 0.925 : rank === 'lead' ? 0.8 : 0.775)
    hips.position.set(0, height, booster.visible ? 0.088 : 0)
    if (plaits) {
      plaits.rotation.x = typing ? 0.56 : 0
      plaits.scale.x = typing ? 1.19 : 1
    }
    hips.rotation.set(0, 0, 0)
    if (sleeping) {
      hips.position.set(0.204 * scale, 0.34 + 0.122 * scale, 0)
      hips.rotation.set(-Math.PI / 2, Math.PI / 2, 0, 'YXZ')
    }
    torso.rotation.x = sleeping
      ? recline
      : typing
        ? 0.102
        : walking
          ? 0.08
          : seated
            ? -0.108
            : -0.018
    torso.rotation.y = walking ? step * 0.097 : 0
    torso.position.y = 0.005 * breath
    head.rotation.x = sleeping
      ? -recline
      : typing
        ? 0.062 + breath * 0.028
        : -0.094 + breath * 0.03
    head.rotation.y = sleeping
      ? 0.098
      : Math.sin(time * 1.13 + phase) * (typing ? 0.066 : 0.21)
    head.rotation.z = walking ? step * 0.036 : 0.031 * breath
    const blink = (time + phase) % 4.65
    eyes.scale.y = sleeping
      ? 0.1
      : THREE.MathUtils.clamp(Math.abs(blink - 2) * 13, 0.1, 1)

    let strideHeight = 0
    for (const { side, arm, elbow, hand, weight, leg, knee, foot } of limbs) {
      const swing = side * step
      leg.rotation.x = seated
        ? -Math.PI / 2
        : walking
          ? -0.41 * swing
          : sleeping
            ? -0.094
            : 0
      knee.rotation.x = seated
        ? 1.48 + 0.065 * breath * side
        : walking
          ? 0.29 * Math.max(0, -side * Math.cos(time * 8.6 + phase))
          : 0
      foot.rotation.x = -leg.rotation.x - knee.rotation.x
      if (walking) {
        const reach =
          0.148 * Math.cos(leg.rotation.x) + 0.14 * Math.cos(foot.rotation.x)
        strideHeight = Math.max(strideHeight, reach + 0.068)
      }
      arm.position.y = typing ? 0.246 : 0.217
      arm.rotation.z = side * (gym ? 0.51 : sleeping ? 0.12 : 0.08)
      arm.rotation.x = walking
        ? swing * 0.43
        : seated
          ? -0.63
          : gym
            ? -0.18 - 0.54 * lift
            : -0.08
      elbow.rotation.x = gym ? -0.42 - 1.79 * lift : seated ? -0.85 : -0.13
      hand.rotation.x = 0
      weight.visible = gym
      if (typing) {
        // Solve for a wrist just above the desk despite the three torso sizes.
        const tap = Math.sin(time * 15 + phase + side * 1.3)
        const rise =
          (0.64 + 0.009 * tap - height) / scale -
          arm.position.y -
          torso.position.y
        const reach =
          ((rank === 'chief' ? 0.44 : 0.346) - hips.position.z) / scale -
          arm.position.y * Math.sin(torso.rotation.x)
        const bend = Math.acos(Math.min(1, Math.hypot(reach, rise) / 0.351))
        const aim = -Math.atan2(reach, -rise)
        arm.rotation.x = aim + bend - torso.rotation.x
        elbow.rotation.x = -2 * bend
        hand.rotation.x = -Math.PI / 2 - aim + bend
      }
    }
    if (walking) hips.position.y = strideHeight * scale
    hips.updateMatrixWorld(true)
    badge.matrix.copy(rank === 'chief' ? head.matrixWorld : torso.matrixWorld)
    badge.matrixWorldNeedsUpdate = true
    for (const { mesh, parts } of batches) {
      let count = 0
      for (const { joint, local } of parts) {
        if (joint.visible)
          mesh.setMatrixAt(
            count++,
            matrix.multiplyMatrices(joint.matrixWorld, local),
          )
      }
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
      mesh.boundingBox = null
    }
  }

  root.userData.detail = detail
  root.userData.dress = dress
  root.userData.pose = pose
  dress()
  detail(false)
  pose(0, 'idle')
  return root
}
