import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { makePerson } from '../src/people.js'
import { rank } from '../src/data.js'
export async function paint(bytes) {
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)).buffer,
    '',
  )
  const kit = scene.children.slice()
  if (kit.length !== 69) throw Error('Export the entire commons scene')
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  const cam = new T.OrthographicCamera(-5.5, 5.5, 3.85, -3.85, 0.01, 100)
  renderer.setSize(900, 630)
  scene.add(new T.HemisphereLight(0xfffbff, 0xa9d9ff, 1.56))
  const sun = new T.DirectionalLight(0xffecd4, 2.1)
  sun.position.set(-5, 12, 8)
  scene.add(sun)
  const fill = new T.DirectionalLight(0xbde8ff, 1.52)
  fill.position.set(6, 5, -4)
  scene.add(fill)
  const images = {}
  const colors = [0x4bddba, 0xb699ff, 0xffac5d, 0x71bcff]
  function save(name) {
    renderer.render(scene, cam)
    images[name] = renderer.domElement.toDataURL('image/webp', 0.94)
  }
  cam.position.set(0, 15, 12)
  cam.lookAt(0, 0.39, 0)
  for (const [index, tint] of colors.entries()) {
    for (const p of kit) {
      p.visible = p.name.startsWith('bay_')
      if (p.material.name === 'rim') p.material.color.setHex(tint)
      if (p.material.name === 'floor')
        p.material.color.setHex(tint).multiplyScalar(0.29)
      if (p.material.name === 'deck')
        p.material.color.setHex(tint).multiplyScalar(0.18)
    }
    save('bay-' + index)
  }
  for (const p of kit) {
    p.visible = p.name.startsWith('center_')
    if (p.material.name === 'floor') p.material.color.setHex(0x405987)
    if (p.material.name === 'deck') p.material.color.setHex(0x233d66)
    if (p.name.startsWith('center_panel'))
      p.material.color.setHex(
        colors[[0, 2, 1][Math.floor((+p.name.slice(-2) - 59) / 4)]],
      )
  }
  const actors = []
  function actor(id, x, z, colour, scale = 1) {
    const root = makePerson(id, rank(id))
    root.userData.dress(colour)
    root.userData.detail(true)
    root.userData.pose(1.3, 'idle')
    root.position.set(x, 0.35, z)
    root.scale.setScalar(scale)
    scene.add(root)
    actors.push(root)
    return root
  }
  for (let i = 0; i < 3; i++)
    actor(
      [2, 4, 5][i],
      12 + (i - 1) * 2.34,
      i === 1 ? 2.75 : 1.55,
      colors[[0, 2, 1][i]],
      1.29,
    )
  for (const side of [-1, 1])
    actor(side === 1 ? 32 : 33, 12 + 2.42 * side, -1.3, 0xab9aff, 2.1)
  cam.position.set(12, 10, 16)
  cam.lookAt(12, 1.25, 0)
  save('brain-court')
  scene.remove(...kit, ...actors)
  // One texture for all 32 seats and their three shirt colours plus neutral.
  const sheet = document.createElement('canvas')
  sheet.width = 96 * 32
  sheet.height = 128 * 4
  const g = sheet.getContext('2d')
  renderer.setSize(96, 128)
  for (let id = 0; id < 32; id++) {
    const p = actor(id, 0, 0, 0xbec9d6)
    p.position.y = 0
    const h = p.userData.height * 1.14
    Object.assign(cam, {
      top: h / 2,
      bottom: -h / 2,
      left: -h * 0.375,
      right: h * 0.375,
    })
    cam.updateProjectionMatrix()
    cam.position.set(0.9, 3.6, 12)
    cam.lookAt(0, h * 0.48, 0)
    for (let j = 0; j < 4; j++) {
      p.userData.dress(j === 3 ? 0xbec9d6 : colors[j])
      p.userData.pose(1.7 + j * 0.04, 'idle')
      renderer.render(scene, cam)
      g.drawImage(renderer.domElement, id * 96, j * 128)
    }
    scene.remove(p)
  }
  images['campus-team'] = sheet.toDataURL('image/webp', 0.94)
  return images
}
