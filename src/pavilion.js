import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const accents = [0x56e5bf, 0xbc9aff, 0xffb762, 0x7dbaff, 0xfa8ca8]
const banks = [0x43e2ca, 0x56acff, 0xff9750, 0xc49bff]
const ink = 0x182940,
  navy = 0x253959,
  wood = 0xb77b5c,
  oak = 0xe9b881
const white = 0xffedd5,
  glow = 0xffdf8f
const cube = new T.BoxGeometry()
const drum = new T.CylinderGeometry(0.5, 0.46, 1, 16)
const bud = new T.IcosahedronGeometry(0.5, 0)

// The two groups share one set of places. Active ordinals start at the desks,
// idle ordinals start at the opposite end so any split up to 32 seats fits.
export function place(id, active) {
  const seat = active ? id : 31 - id
  const row = seat >> 3
  const col = seat % 8
  const x = (col - 3.5) * 1.24 + (col < 4 ? -0.26 : 0.26)
  return [
    x + [0, 0.16, -0.08, 0.14][row],
    [-2.84, -1.03, 0.86, 2.88][row] +
      (row >= 2 ? 0.12 * Math.sin(2.4 * col + row) : 0),
  ]
}

// A single vertex-colour batch per office. All geometry is local to the
// department so an unconfirmed floor can be faded as a unit.
export function pavilion(slot, scene) {
  const accent = accents[slot] ?? accents[3]
  const media = slot === 4
  const tint = (mix) => new T.Color(navy).lerp(new T.Color(accent), mix)
  const batch = []
  function shape(source, color, x, y, z, w, h, d, lean = 0, turn = 0) {
    const g = source.clone()
    if (!g.index)
      g.setIndex(
        Array.from({ length: g.attributes.position.count }, (_, i) => i),
      )
    for (const key of Object.keys(g.attributes))
      if (key !== 'position' && key !== 'normal') g.deleteAttribute(key)
    g.scale(w, h, d)
    if (lean) g.rotateZ(lean)
    if (turn) g.rotateY(turn)
    g.translate(x, y, z)
    const rgb = new T.Color(color)
    const { position, normal } = g.attributes
    const values = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) {
      const ao = T.MathUtils.clamp(
        0.79 + 0.21 * normal.getY(i) + 0.11 * position.getY(i),
        0.55,
        1,
      )
      values[i * 3] = rgb.r * ao
      values[i * 3 + 1] = rgb.g * ao
      values[i * 3 + 2] = rgb.b * ao
    }
    g.setAttribute('color', new T.BufferAttribute(values, 3))
    batch.push(g)
  }
  const box = (...args) => shape(cube, ...args)
  const disc = (...args) => shape(drum, ...args)
  // Reuse the bevels and footings authored in models/commons.sculta.
  function shell(name, color, x, y, z, w, h, d) {
    const piece = scene?.getObjectByName(name)
    if (!piece) return box(color, x, y, z, w, h, d)
    const g = piece.geometry.clone().applyMatrix4(piece.matrixWorld).center()
    const size = g.boundingBox.getSize(new T.Vector3())
    shape(g, color, x, y, z, w / size.x, h / size.y, d / size.z)
  }
  shell('bay_keel0', ink, 0, -0.44, 0, 11.78, 0.34, 7.77)
  shell('bay_trim1', accent, 0, -0.225, 0, 11.96, 0.1, 7.96)
  shell('bay_ground2', tint(0.075), 0, -0.09, 0, 12, 0.18, 8)
  shell('bay_wall5', ink, 0, 1.08, -3.81, 11.38, 2.16, 0.31)
  shell('bay_rail6', accent, 0, 2.17, -3.81, 11.43, 0.094, 0.36)

  function skyline(s) {
    box(0x5784ad, 3.43 * s, 1.16, -3.645, 3.76, 1.7, 0.04)
    box(0xd99387, 3.43 * s, 0.73, -3.61, 3.76, 0.81, 0.035)
    for (let i = 0; i < 11; i++) {
      const x = (1.72 + i * 0.34) * s
      const h = 0.46 + 0.75 * (0.5 + 0.5 * Math.cos(i * 13.9 + s + slot))
      box(i % 2 ? 0x365782 : 0x274771, x, 0.32 + h * 0.5, -3.57, 0.344, h, 0.05)
      for (let j = 0; j < 2; j++)
        if ((i + j) % 3 !== 0)
          box(
            (i + j) % 2 ? white : accent,
            x,
            0.19 + h - j * 0.18,
            -3.53,
            0.1,
            0.07,
            0.02,
          )
    }
    for (let i = 0; i <= 3; i++)
      box(ink, (1.55 + i * 1.25) * s, 1.16, -3.51, 0.075, 1.78, 0.11)
    box(oak, 3.43 * s, 0.34, -3.48, 3.8, 0.11, 0.29)
    for (let i = 0; i < 4; i++)
      box(wood, (1.03 + i * 0.135) * s, 1.1, -3.51, 0.082, 2.03, 0.22)
  }

  // The shared studio replaces the city windows with sound treatment
  // and a pair of displays. The test chart and timeline are scenic props.
  const chart = [white, glow, 0x54dced, 0x7deda9, 0xf985c1, 0xf85864, 0x5979f9]
  function soundstage(s) {
    const cx = 2.64 * s
    for (let i = 0; i < 6; i++) {
      const x = (4.11 + i * 0.269) * s
      box(i % 2 ? 0x49365f : 0x654269, x, 1.14, -3.544, 0.22, 1.83, 0.21)
      box(
        accent,
        x,
        1.167,
        -3.426,
        0.036,
        0.32 + 0.77 * Math.sin(i * 0.62),
        0.031,
      )
    }
    box(0x75425b, cx, 1.15, -3.53, 2.83, 1.86, 0.24)
    box(0x141b33, cx, 1.15, -3.38, 2.69, 1.72, 0.1)
    if (s > 0) {
      for (let i = 0; i < chart.length; i++) {
        const x = cx + (i - 3) * 0.35
        box(chart[i], x, 1.353, -3.31, 0.353, 1.105, 0.056)
        box(i % 2 ? ink : chart[6 - i], x, 0.681, -3.31, 0.353, 0.24, 0.055)
      }
    } else {
      for (let row = 0; row < 3; row++) {
        const split = [0.56, 1.71, 1.11][row]
        const y = 1.71 - 0.327 * row
        box(
          chart[row + 2],
          cx - 1.21 + split * 0.5,
          y,
          -3.317,
          split,
          0.246,
          0.055,
        )
        box(
          chart[row + 4],
          cx + split * 0.5 + 0.03,
          y,
          -3.317,
          2.37 - split,
          0.246,
          0.055,
        )
      }
      for (let i = 0; i < 21; i++)
        box(
          accent,
          cx - 1.16 + i * 0.116,
          0.691,
          -3.32,
          0.066,
          0.12 + 0.205 * Math.abs(Math.sin(i * 1.36)),
          0.061,
        )
      box(white, cx - 0.21, 1.212, -3.26, 0.056, 1.444, 0.051)
    }
  }
  for (const s of [-1, 1]) {
    if (media) soundstage(s)
    else skyline(s)
    box(navy, s * 5.82, 0.33, -2.14, 0.2, 0.66, 3.07)
    box(media ? accent : wood, s * 5.82, 0.68, -2.14, 0.23, 0.06, 3.07)
  }
  // The illuminated sign changes by department. The symbols still read
  // at overview scale without adding another row of words to the scene.
  box(navy, 0, 1.15, -3.5, 1.94, 1.91, 0.3)
  if (media) {
    const play = new T.CylinderGeometry(0.63, 0.63, 0.123, 3)
      .rotateX(Math.PI / 2)
      .rotateZ(Math.PI / 2)
    shape(play, accent, -0.12, 1.2, -3.315, 1, 1, 1)
  } else if (slot === 0) {
    for (const s of [-1, 1])
      for (const dir of [-1, 1])
        box(
          accent,
          0.48 * s,
          1.21 + dir * 0.16,
          -3.29,
          0.53,
          0.105,
          0.085,
          -s * dir * 0.76,
        )
    box(white, 0, 1.21, -3.29, 0.096, 0.93, 0.1, -0.28)
  } else if (slot === 1) {
    for (const s of [-1, 1])
      box(
        s === -1 ? accent : white,
        s * 0.2,
        1.22 + s * 0.085,
        -3.29 + s * 0.042,
        0.78,
        0.74,
        0.071,
        -s * 0.2,
      )
    box(wood, 0.2, 1.53, -3.19, 0.25, 0.085, 0.035, -0.2)
  } else {
    for (let i = 0; i < 5; i++) {
      const h = slot === 2 ? 1.04 - Math.abs(2 - i) * 0.3 : 0.31 + i * 0.18
      box(
        i === 2 ? white : accent,
        (i - 2) * 0.26,
        0.72 + h * 0.5,
        -3.29,
        0.18,
        h,
        0.085,
      )
    }
  }

  function plant(x, z, s) {
    disc(ink, x, 0.014, z, 0.56 * s, 0.016, 0.49 * s)
    disc(white, x, 0.225 * s, z, 0.46 * s, 0.45 * s, 0.46 * s)
    disc(wood, x, 0.445 * s, z, 0.38 * s, 0.025, 0.38 * s)
    for (let i = 0; i < 7; i++) {
      const a = i * 2.39
      shape(
        bud,
        [0x39b08c, 0x76ce8a, 0x328c72][i % 3],
        x + 0.17 * s * Math.cos(a),
        (0.65 + i * 0.049) * s,
        z + 0.17 * s * Math.sin(a),
        0.28 * s,
        0.67 * s,
        0.23 * s,
        -0.68 + i * 0.061,
        -a,
      )
    }
  }
  function lamp(x, z) {
    disc(ink, x, 0.04, z, 0.39, 0.07, 0.39)
    disc(wood, x, 0.76, z, 0.052, 1.48, 0.052)
    disc(glow, x, 1.47, z, 0.45, 0.37, 0.45)
    disc(white, x, 1.66, z, 0.46, 0.032, 0.46)
  }

  function tripod(x, z, camera) {
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3
      box(
        navy,
        x + 0.183 * Math.cos(a),
        0.613,
        z - 0.183 * Math.sin(a),
        0.067,
        1.28,
        0.067,
        0.291,
        a,
      )
    }
    disc(ink, x, 1.22, z, 0.23, 0.175, 0.23)
    if (camera) {
      const lens = drum.clone().rotateX(Math.PI / 2)
      box(ink, x, 1.482, z, 0.616, 0.438, 0.482)
      box(ink, x, 1.763, z - 0.044, 0.282, 0.15, 0.253)
      box(0xfb5366, x + 0.224, 1.588, z + 0.251, 0.077, 0.077, 0.034)
      shape(lens, navy, x, 1.461, z + 0.328, 0.346, 0.346, 0.245)
      shape(lens, accent, x, 1.461, z + 0.459, 0.326, 0.326, 0.046)
      shape(lens, ink, x, 1.461, z + 0.5, 0.303, 0.303, 0.062)
      shape(lens, 0x6298c4, x, 1.461, z + 0.538, 0.222, 0.222, 0.035)
    } else {
      box(ink, x, 1.571, z, 0.709, 0.768, 0.354)
      box(white, x, 1.571, z + 0.184, 0.606, 0.675, 0.042)
      for (const s of [-1, 1])
        box(
          navy,
          x + 0.382 * s,
          1.571,
          z + 0.158,
          0.075,
          0.746,
          0.343,
          0,
          s * 0.369,
        )
    }
  }
  const rug =
    [0x276961, 0x564676, 0x8c4649, 0x34537e, 0x743864][slot] ?? 0x34537e
  const shade = new T.Color(rug).multiplyScalar(0.48)
  // Contact patches keep the furniture grounded without a shadow-map pass.
  for (let i = 0; i < 32; i++) {
    const [x, z] = place(i, true)
    disc(i < 16 ? tint(0.05) : shade, x, 0.046, z, 0.61, 0.004, 0.4)
  }
  // Two banks of workbenches and a table for pair work.
  for (const s of [-1, 1]) {
    const x = s * 2.74
    box(ink, x, 0.014, -1.35, 5.09, 0.025, 3.98)
    box(tint(0.19), x, 0.032, -1.35, 4.98, 0.02, 3.87)
    for (const z of [-2.06, -0.27]) {
      const bank = media ? accent : banks[(z < -1 ? 0 : 2) + (s > 0 ? 1 : 0)]
      box(tint(0.07), x, 0.043, z, 4.91, 0.002, 0.82)
      for (const end of [-1, 1])
        box(navy, x + end * 2.18, 0.32, z, 0.13, 0.61, 0.62)
      box(bank, x, 0.56, z, 4.9, 0.12, 0.77)
      box(media ? 0x524365 : oak, x, 0.64, z, 4.93, 0.085, 0.8)
      box(bank, x, 0.689, z + 0.351, 4.91, 0.014, 0.1)
      for (let i = 0; i < 4; i++) {
        const px = x + (i - 1.5) * 1.24
        box(navy, px, 0.694, z - 0.125, 0.76, 0.019, 0.34)
        box(white, px, 0.716, z - 0.154, 0.52, 0.028, 0.16)
        if (media && z === -0.27 && i % 2 === 1) {
          for (let channel = 0; channel < 6; channel++) {
            const dx = px - 0.35 + channel * 0.14
            box(ink, dx, 0.702, z + 0.12, 0.098, 0.034, 0.31)
            box(
              chart[channel],
              dx,
              0.741,
              z + 0.026 + 0.089 * (channel % 3),
              0.101,
              0.051,
              0.056,
            )
          }
          continue
        }
        if (!media && z === -0.27 && i % 2 === (s === 1 ? 0 : 1)) {
          box(
            i === 1 ? accent : white,
            px,
            0.702,
            z + 0.22,
            0.53,
            0.034,
            0.29,
            0,
            0.2,
          )
          disc(white, px + 0.39, 0.77, z + 0.15, 0.123, 0.175, 0.123)
          continue
        }
        box(ink, px, 0.812, z + 0.17, 0.075, 0.29, 0.07)
        box(ink, px, 0.961, z + 0.17, 0.75, 0.409, 0.089)
        box(0x335273, px, 0.961, z + 0.221, 0.68, 0.33, 0.024)
        if (media) {
          for (let clip = 0; clip < 3; clip++) {
            box(
              chart[clip + i],
              px - 0.157 + clip * 0.149,
              1.031,
              z + 0.241,
              0.124,
              0.113,
              0.025,
            )
            box(
              chart[clip + i + 1],
              px - 0.186 + clip * 0.149,
              0.876,
              z + 0.241,
              0.123,
              0.082,
              0.025,
            )
          }
          continue
        }
        if (i === 1 || i === 3) {
          disc(white, px - 0.51, 0.786, z + 0.16, 0.174, 0.198, 0.174)
          shape(bud, 0x65b074, px - 0.51, 0.946, z + 0.16, 0.258, 0.234, 0.255)
        }
        for (let l = 0; l < 3; l++)
          box(
            l === 0 ? bank : [white, glow, bank][(l + i) % 3],
            px - 0.098 + l * 0.03,
            1.057 - 0.097 * l,
            z + 0.237,
            0.34 - 0.07 * l,
            0.036,
            0.014,
          )
      }
    }
    plant(s * 5.41, -2.62, 1.16)
    if (media) tripod(s * 5.45, -0.462, false)
    else lamp(s * 5.48, -0.64)

    // The front half is a lower, softer lounge. Side tables stay outside
    // the two rows of people so every avatar remains independently visible.
    shell('bay_ground2', rug, x, 0.019, 2.1, 5.05, 0.038, 3.39)
    for (let i = 0; i < 2; i++)
      box(tint(0.76), x, 0.042, 3.47 + i * 0.12, 4.42, 0.009, 0.048)
    const couchX = x + s * 1.03
    box(shade, couchX, 0.041, 1.84, 2.77, 0.004, 0.954)
    box(ink, couchX, 0.099, 1.84, 2.49, 0.12, 0.74)
    box(tint(0.52), couchX, 0.25, 1.84, 2.68, 0.31, 0.89)
    box(tint(0.35), couchX, 0.47, 1.49, 2.7, 0.45, 0.21)
    for (const end of [-1, 1]) {
      box(tint(0.82), couchX + end * 0.592, 0.392, 1.944, 1.14, 0.136, 0.61)
      box(tint(0.42), couchX + end * 1.284, 0.419, 1.84, 0.197, 0.29, 0.89)
      box(
        end === 1 ? glow : white,
        couchX + end * 0.865,
        0.598,
        1.695,
        0.32,
        0.31,
        0.146,
        end * 0.148,
      )
    }
    const tx = x - s * 1.34
    disc(shade, tx, 0.041, 1.86, 1.12, 0.004, 1.12)
    disc(ink, tx, 0.102, 1.86, 0.8, 0.119, 0.8)
    disc(wood, tx, 0.263, 1.86, 0.26, 0.33, 0.26)
    disc(oak, tx, 0.452, 1.86, 1.18, 0.105, 1.18)
    box(white, tx - 0.104, 0.54, 1.844, 0.34, 0.06, 0.47, 0, 0.32)
    box(accent, tx - 0.104, 0.58, 1.844, 0.34, 0.024, 0.47, 0, 0.32)
    disc(white, tx + 0.27, 0.6, 1.93, 0.149, 0.205, 0.149)
    if (media && s > 0) tripod(5.467, 3.012, true)
    else plant(5.47 * s, 3.09, 1.13)
    for (const z of [0.74, 1.28, 1.82]) {
      box(wood, s * 5.59, 0.23, z, 0.41, 0.46, 0.535)
      box(white, s * 5.59, 0.492, z, 0.44, 0.066, 0.551)
    }
    for (let i = 0; i < 6; i++)
      box(
        [white, accent, wood, navy, glow, white][i],
        s * 5.59,
        0.73,
        0.592 + i * 0.102,
        0.252,
        0.34 + 0.041 * (i % 3),
        0.084,
      )
  }
  const group = new T.Group()
  const geometry = mergeGeometries(batch)
  group.add(
    new T.Mesh(geometry, new T.MeshLambertMaterial({ vertexColors: true })),
  )
  return group
}
