// Render the Sculta scene once. Each building on the map reuses one small image.
import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'
const bundle = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    lib: { entry: 'checks/terrace.js', name: 'Terrace', formats: ['iife'] },
  },
})
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: bundle[0].output[0].code })
  const glb = await readFile('models/terrace.glb')
  const images = await page.evaluate(
    (bytes) => window.Terrace.paint(bytes),
    glb.toString('base64'),
  )
  for (const [name, url] of Object.entries(images))
    await writeFile(
      'public/' + name + '.webp',
      Buffer.from(url.split(',')[1], 'base64'),
    )
} finally {
  await browser.close()
}
