import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export async function paint(bytes) {
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)).buffer,
    '',
  )
  const parts = scene.children.slice()
  if (parts.length !== 84)
    throw Error('Export the complete Sculta terrace scene')
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setSize(768, 672)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  scene.add(new T.HemisphereLight(0xfffbff, 0xa9d9ff, 1.52))
  const sun = new T.DirectionalLight(0xffeddc, 2.38)
  sun.position.set(-5, 12, 8)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { top: 9, bottom: -9, left: -9, right: 9 })
  sun.shadow.normalBias = 0.018
  scene.add(sun)
  const rim = new T.DirectionalLight(0x99ccff, 1.73)
  rim.position.set(6, 5, -4)
  scene.add(rim)
  const cam = new T.OrthographicCamera(-5.25, 5.25, 4.59, -4.59, 0.01, 100)
  cam.position.set(9, 12.9, 14)
  cam.lookAt(0, 1.85, 0)
  const images = {}
  for (const [name, tint, height] of [
    ['headquarters', 0xb7cbff, 3],
    ['mint', 0x58ecc4, 2],
    ['peach', 0xffaf69, 1],
    ['iris', 0xb99aff, 2],
    ['ice', 0x6ccfff, 1],
  ]) {
    for (const p of parts) {
      p.castShadow = p.receiveShadow = true
      p.visible =
        height === 3 ||
        (!/^(tower|dome|beacon|antenna|signal)/.test(p.name) &&
          (height === 2 || !/^terrace/.test(p.name)))
      if (p.material.name === 'trim') p.material.color.setHex(tint)
    }
    renderer.render(scene, cam)
    images[name] = renderer.domElement.toDataURL('image/webp', 0.96)
  }
  return images
}
