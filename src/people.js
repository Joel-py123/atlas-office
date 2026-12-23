import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// All figures share the same small set of moulds. Exponents below 1 flatten
// the sides of a sphere while leaving a continuous rounded edge.
function mould(exponent, segments) {
  const shape = new THREE.SphereGeometry(1, segments, segments * 0.75)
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

const bead = new THREE.SphereGeometry(1, 12, 8)
const cushion = mould(0.56, 16)
const face = mould(0.84, 24)
const frame = new THREE.TorusGeometry(1, 0.104, 6, 24)
const satin = new THREE.MeshStandardMaterial({ roughness: 0.7 })
const shirt = Symbol('shirt')
const cream = 0xfff4df
const ink = 0x251e30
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

function sculptHead(index, rank, head, part, skin) {
  const hair = hairColours[index % hairColours.length]
  const shade = new THREE.Color(hair).multiplyScalar(0.73)
  const blush = new THREE.Color(skin).lerp(new THREE.Color(0xeb6460), 0.44)
  const specs = index % 4 === 1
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
      0.022,
      0.032 + 0.002 * (index % 3),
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
  if (index % 6 === 0) {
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
  } else {
    const chief = rank === 'chief'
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
    const curls = chief ? 11 : 6
    const radius = chief ? 0.118 : 0.081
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
      chief ? 0.126 : 0.084,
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
    if (chief && side < 0)
      part(head, bead, shade, 0.065, 0.255, -0.146, 0.143, 0.119, 0.139)
    if (chief && side > 0) {
      part(head, bead, hair, 0, -0.19, 0.035, 0.215, 0.081, 0.162)
      for (const s of [-1, 1])
        part(
          head,
          bead,
          hair,
          0.199 * s,
          -0.109,
          0.064,
          0.052,
          0.123,
          0.083,
          0,
          0,
          -0.5 * s,
        )
    }
  }
  return eyes
}

/** Root origin is the floor under the hips. Forward is +Z. */
export function makePerson(index, rank) {
  const root = new THREE.Group()
  root.name = rank + '-' + index
  const scale = rank === 'chief' ? 1.21 : rank === 'lead' ? 1.105 : 1
  const recline = rank === 'chief' ? 0.41 : rank === 'lead' ? 0.32 : 0.265
  const skin = skins[index % skins.length]
  const denim = trousers[index % trousers.length]
  const stripes = rank === 'chief' ? 3 : rank === 'lead' ? 2 : 1
  const pieces = new Map()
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
    pieces.get(geometry).push({ joint, local, colour })
  }

  // This rig lives in figure space. Room placement and picking belong to root.
  const hips = new THREE.Group()
  hips.name = 'Hips'
  hips.scale.setScalar(scale)
  const torso = pivot(hips, 'Spine')
  const head = pivot(torso, 'Head', 0, 0.508)
  const eyes = sculptHead(index, rank, head, part, skin)
  part(hips, cushion, denim, 0, 0.006, 0, 0.156, 0.085, 0.111)
  part(torso, cushion, shirt, 0, 0.128, 0, 0.168, 0.156, 0.128)
  part(torso, cushion, cream, 0, 0.007, 0, 0.163, 0.019, 0.124)
  part(torso, bead, cream, 0, 0.282, 0, 0.108, 0.027, 0.11)

  const weights = []
  const limbs = [-1, 1].map((side) => {
    const prefix = side < 0 ? 'Right' : 'Left'
    const arm = pivot(torso, prefix + 'Shoulder', 0.169 * side, 0.217)
    const elbow = pivot(arm, prefix + 'Elbow', 0, -0.174)
    const hand = pivot(elbow, prefix + 'Hand', 0, -0.177)
    const weight = pivot(hand, prefix + 'Weight')
    part(arm, cushion, shirt, 0, -0.051, 0, 0.066, 0.116, 0.079)
    for (let i = 0; i < stripes; i++) {
      part(
        arm,
        cushion,
        stripes === 3 ? 0xffcf64 : cream,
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

  // Hide dumbbells by reducing the instance count, keeping dye slots fixed.
  for (const weight of weights) {
    part(weight, cushion, 0xbfc4d0, 0, 0, 0, 0.138, 0.017, 0.017)
    for (const end of [-1, 1])
      part(weight, cushion, ink, end * 0.108, 0, 0, 0.036, 0.081, 0.081)
  }
  const batches = []
  for (const [geometry, parts] of pieces) {
    const mesh = new THREE.InstancedMesh(geometry, satin, parts.length)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.castShadow = true
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.68, 0), 1.18)
    parts.forEach(({ colour }, i) =>
      mesh.setColorAt(i, new THREE.Color(colour === shirt ? 0 : colour)),
    )
    batches.push({ mesh, parts })
    root.add(mesh)
  }
  const badge = new THREE.Mesh(badges, satin)
  badge.matrixAutoUpdate = false
  root.add(badge)
  function dress(hexColor, shortSymbol) {
    const dye = new THREE.Color(hexColor ?? 0xb1b5b6)
    for (const { mesh, parts } of batches) {
      parts.forEach(({ colour }, i) => {
        if (colour === shirt) mesh.setColorAt(i, dye)
      })
      mesh.instanceColor.needsUpdate = true
    }
    const symbol = Array.from(
      String(shortSymbol ?? '')
        .trim()
        .slice(0, 12),
    )
      .slice(0, 3)
      .join('')
    badge.visible = !!symbol && typeof document !== 'undefined'
    if (badge.visible) badge.material = emblem(symbol)
  }

  const matrix = new THREE.Matrix4()
  const phase = index * 2.39996
  function pose(time, action) {
    const walking = action === 'walk'
    const typing = action === 'work'
    const seated = typing || action === 'sit'
    const sleeping = action === 'sleep'
    const gym = action === 'gym'
    const breath = Math.sin(time * 2.17 + phase)
    const step = Math.sin(time * 8.6 + phase)
    const lift = 0.5 + 0.5 * Math.sin(time * 3.75 + phase)
    const height = seated ? 0.32 + 0.079 * scale : 0.356 * scale
    hips.position.set(0, height, 0)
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
          (0.622 + 0.009 * tap - height) / scale +
          0.066 -
          arm.position.y -
          torso.position.y
        const bend = 0.075
        const aim = -Math.PI / 2 - Math.asin(rise / (0.351 * Math.cos(bend)))
        arm.rotation.x = aim + bend - torso.rotation.x
        elbow.rotation.x = -2 * bend
        hand.rotation.x = -Math.PI / 2 - aim + bend
      }
    }
    if (walking) hips.position.y = strideHeight * scale
    hips.updateMatrixWorld(true)
    badge.matrix.copy(torso.matrixWorld)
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

  root.userData.dress = dress
  root.userData.pose = pose
  dress()
  pose(0, 'idle')
  return root
}
