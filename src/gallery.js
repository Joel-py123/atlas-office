import * as T from 'three'

const width = 960,
  height = 390
const cream = '#fff4d9'
const tau = Math.PI * 2

function disc(c, colour, x, y, radius) {
  c.fillStyle = colour
  c.beginPath()
  c.arc(x, y, radius, 0, tau)
  c.fill()
}

function shape(c, colour, path) {
  c.fillStyle = colour
  c.fill(new Path2D(path))
}

function line(c, colour, weight, path) {
  c.strokeStyle = colour
  c.lineWidth = weight
  c.stroke(new Path2D(path))
}

function sky(c, top, bottom) {
  const gradient = c.createLinearGradient(0, 0, 0, height)
  gradient.addColorStop(0, top)
  gradient.addColorStop(1, bottom)
  c.fillStyle = gradient
  c.fillRect(0, 0, width, height)
}

function star(c, x, y, r, colour = cream) {
  c.save()
  c.translate(x, y)
  c.scale(r, r)
  shape(
    c,
    colour,
    'M0 -1 Q.1 -.13 .83 0 Q.1 .13 0 1 Q-.1 .13 -.83 0 Q-.1 -.13 0 -1',
  )
  c.restore()
}

function research(c) {
  sky(c, '#102844', '#057c84')
  for (let i = 0; i < 106; i++)
    disc(c, '#cbf9f8aa', (i * 307) % width, (i * i * 7) % 389, (i % 3) + 1)
  c.setLineDash([6, 12])
  line(c, '#7ceedd90', 3, 'M-10 340 Q320 -50 960 60 M28 0 Q300 464 930 317')
  c.setLineDash([])
  const points = [
    [-18, 126],
    [116, 202],
    [254, 114],
    [369, 250],
    [544, 175],
    [698, 264],
    [838, 112],
    [970, 167],
  ]
  line(c, '#80fff4', 7, 'M' + points.join(' L'))
  line(
    c,
    '#80fff48c',
    4,
    'M116 202 L194 313 L369 250 L455 68 L544 175 L838 112',
  )
  for (const [x, y] of points.concat([
    [194, 313],
    [455, 68],
  ])) {
    disc(c, '#82fcf638', x, y, 35)
    disc(c, cream, x, y, 14)
  }
  for (const i of [2, 4, 6]) star(c, ...points[i], i === 4 ? 87 : 58, '#ffe798')
  star(c, 71, 72, 28)
  star(c, 610, 313, 24)
}

function build(c) {
  sky(c, '#1544ac', '#172c75')
  for (let x = 0; x < width; x += 40)
    line(c, '#a3d8ff3b', 2, 'M' + x + ' 0v390')
  for (let y = 0; y < height; y += 40)
    line(c, '#a3d8ff3b', 2, 'M0 ' + y + 'h960')
  c.setLineDash([10, 10])
  line(c, '#a4ebff', 3, 'M280 15V376M680 15V376M25 121H935M25 274H935')
  c.setLineDash([])
  line(
    c,
    cream,
    6,
    'M110 121V274M98 134L122 108M98 287L122 261M850 121V274M838 134L862 108M838 287L862 261',
  )
  for (const [y, colour] of [
    [263, '#465bde'],
    [183, '#4aa3ff'],
    [103, '#74f3ef'],
  ]) {
    c.save()
    c.translate(480, y)
    shape(c, '#203b97', 'M-200 0L0 84L200 0V28L0 112L-200 28Z')
    shape(c, colour, 'M0 -84L200 0L0 84L-200 0Z')
    line(
      c,
      '#ddfaff',
      6,
      'M0 -84L200 0L0 84L-200 0ZM-200 0V28L0 112L200 28V0M0 84V112',
    )
    line(c, '#e1ffff99', 3, 'M-100 -42L100 42M100 -42L-100 42')
    c.restore()
  }
}

function review(c) {
  sky(c, '#f18844', '#e65435')
  for (let i = -1; i < 6; i++) {
    c.save()
    c.translate(i * 217, 0)
    shape(c, '#ffb859', 'M0 390L220 0H330L110 390Z')
    c.restore()
  }
  c.save()
  c.translate(421, 194)
  c.rotate(-0.11)
  shape(c, '#a6453180', 'M-185 -140H199V180H-185Z')
  shape(c, cream, 'M-200 -160H182L212 -130V160H-200Z')
  shape(c, '#ffd786', 'M182 -160L212 -130H182Z')
  line(c, '#403862', 20, 'M-138 -92H80')
  for (let i = -29; i < 110; i += 62) {
    line(c, '#d4a579', 12, 'M-66 ' + i + 'h186')
    line(c, '#008678', 12, 'M-154 ' + i + 'l12 12 27 -29')
  }
  c.restore()
  line(c, '#312d54', 44, 'M666 249L796 354')
  disc(c, '#312d54', 597, 179, 135)
  disc(c, '#33c4a4', 597, 179, 113)
  line(c, cream, 29, 'M534 174L581 218L661 133')
  star(c, 786, 82, 49)
  star(c, 127, 286, 41)
}

function debug(c) {
  sky(c, '#601e48', '#281d42')
  for (const side of [-1, 1]) {
    c.save()
    c.translate(480, 195)
    c.scale(side, 1)
    for (let i = -2; i <= 2; i++) {
      const y = i * 48
      const x = 173 + (2 - Math.abs(i)) * 65
      const path = 'M82 ' + y + 'H' + x + 'l60 ' + i * 28 + 'H480'
      line(c, i % 2 ? '#ee557a' : '#f7956a', 8, path)
      disc(c, '#ffca7b', x, y, 13)
    }
    c.restore()
  }
  disc(c, '#321938', 480, 195, 160)
  const beetle = [
    '  #     #  ',
    '   #   #   ',
    '  #######  ',
    '# ##o#o## #',
    ' ######### ',
    '  ### ###  ',
    '##### #####',
    '  ### ###  ',
    ' #### #### ',
    '#  #####  #',
  ]
  beetle.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === ' ') continue
      c.fillStyle = row[x] === 'o' ? '#2b1739' : y < 5 ? '#ffd67c' : '#ff6971'
      c.fillRect(370 + x * 20, 95 + y * 20, 20, 20)
    }
  })
}

function video(c) {
  sky(c, '#8a4cda', '#ed88c2')
  c.translate(480, 195)
  c.rotate(-0.095)
  c.fillStyle = '#211c42'
  c.fillRect(-540, -147, 1080, 294)
  c.fillStyle = '#f9d5ff'
  for (let x = -520; x < 520; x += 44) {
    c.fillRect(x, -138, 24, 17)
    c.fillRect(x, 121, 24, 17)
  }
  const colours = ['#fa9885', '#cc70b2', '#7458c6']
  for (let i = 0; i < 3; i++) {
    c.save()
    c.translate(-445 + 305 * i, -106)
    c.beginPath()
    c.rect(0, 0, 281, 212)
    c.clip()
    c.fillStyle = colours[i]
    c.fillRect(0, 0, 281, 212)
    disc(c, '#ffde8c', 86 + i * 50, 67 + i * 26, 51)
    shape(c, '#663689', 'M0 157L95 99L180 166L258 116L292 150V212H0Z')
    shape(c, '#352667', 'M0 178L40 160L129 186L223 140L289 177V212H0Z')
    star(c, 240, 40, 21)
    c.restore()
  }
}

function lounge(c) {
  sky(c, '#ff986f', '#fff0af')
  disc(c, '#fff7c0', 596, 153, 94)
  shape(
    c,
    '#c16666',
    'M0 215L178 70L347 217L447 139L578 225L741 102L960 244V390H0Z',
  )
  shape(
    c,
    '#ffdbb0',
    'M97 136L178 70L249 132L190 111L161 140L146 115ZM685 144L741 102L819 153L746 130L721 145L720 132Z',
  )
  shape(c, '#397e7d', 'M0 126Q85 167 215 210T468 272Q725 255 960 134V390H0Z')
  shape(c, '#83cfbc', 'M0 259H960V390H0Z')
  line(
    c,
    '#ffdf95',
    9,
    'M538 273H638M579 292H690M546 313H618M521 336H653M546 364H606',
  )
  shape(c, '#185462', 'M0 181L334 288L172 327L0 307ZM960 197L632 302L960 339Z')
  shape(c, '#143847', 'M0 276L488 390H0ZM960 289L590 390H960Z')
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      c.save()
      c.translate(side < 0 ? 21 + i * 36 : 938 - i * 30, 302 + i * 9)
      c.scale(1, (302 - i * 26 - ((i * 31) % 71)) / 230)
      shape(
        c,
        '#143847',
        'M0 -230L-32 -128H-18L-46 -61H-26L-49 0H49L26 -61H46L18 -128H32Z',
      )
      c.restore()
    }
  }
}

// A single texture keeps the six prints compatible with static batching.
export function decorate(wallSet, rooms, tables = {}) {
  const prints = { research, build, review, debug, video, lounge }
  const canvas = document.createElement('canvas')
  canvas.width = width * 2
  canvas.height = height * 3
  const c = canvas.getContext('2d')
  c.lineCap = c.lineJoin = 'round'
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const print = new T.MeshBasicMaterial({ map, toneMapped: false })
  const frame = new T.MeshStandardMaterial({ color: '#20243c' })
  const paper = new T.MeshStandardMaterial({ color: cream })
  const ochre = new T.MeshStandardMaterial({ color: '#f4a747' })

  Object.entries(prints).forEach(([key, paint], i) => {
    if (!rooms[key]) return
    const u = i % 2,
      v = Math.floor(i / 2)
    c.save()
    c.translate(u * width, v * height)
    c.beginPath()
    c.rect(0, 0, width, height)
    c.clip()
    paint(c)
    c.restore()

    const [, roomX, roomZ] = rooms[key]
    const x = key === 'lounge' ? roomX - 6 : roomX
    const z =
      roomZ -
      (key === 'lounge'
        ? 2.18
        : key === 'debug' || key === 'video'
          ? 2.38
          : 2.43)
    const board = new T.Mesh(new T.BoxGeometry(2.52, 1.07, 0.08), frame)
    board.position.set(x, 1.02, z)
    const plane = new T.PlaneGeometry(2.43, 0.987)
    const uv = plane.attributes.uv
    for (let j = 0; j < uv.count; j++) {
      const s = 4 + uv.getX(j) * (width - 8)
      const t = 4 + (1 - uv.getY(j)) * (height - 8)
      uv.setXY(
        j,
        (u * width + s) / canvas.width,
        1 - (v * height + t) / canvas.height,
      )
    }
    const artwork = new T.Mesh(plane, print)
    artwork.position.set(x, 1.02, z + 0.042)
    wallSet.add(board, artwork)
  })

  let index = 0
  for (const desk of Object.values(tables).flatMap((room) => room.children)) {
    const coffee = new T.Mesh(new T.CircleGeometry(0.056, 16), frame)
    coffee.rotation.x = -Math.PI / 2
    coffee.position.set(0.52, 0.751, 0.5)
    desk.add(coffee)
    if (index++ % 3 !== 0) continue
    const book = new T.Group()
    book.position.set(-0.492, 0.582, 0.47)
    book.rotation.y = Math.sin(index) * 0.23
    const cover = new T.Mesh(new T.BoxGeometry(0.251, 0.013, 0.317), ochre)
    const pages = new T.Mesh(new T.BoxGeometry(0.237, 0.029, 0.298), paper)
    const pencil = new T.Mesh(new T.BoxGeometry(0.021, 0.021, 0.219), frame)
    cover.position.y = 0.007
    pages.position.y = 0.028
    pencil.position.set(-0.035, 0.053, 0)
    pencil.rotation.y = -0.42
    book.add(cover, pages, pencil)
    desk.add(book)
  }
}
