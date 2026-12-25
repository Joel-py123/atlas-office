// Bake small views from Sculta and the same character rigs used on the floor.
import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'
const bundle = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    lib: { entry: 'checks/commons.js', name: 'Commons', formats: ['iife'] },
  },
})
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: bundle[0].output[0].code })
  const images = await page.evaluate(
    (bytes) => window.Commons.paint(bytes),
    (await readFile('models/commons.glb')).toString('base64'),
  )
  for (const [name, url] of Object.entries(images))
    await writeFile(
      'public/' + name + '.webp',
      Buffer.from(url.split(',')[1], 'base64'),
    )
} finally {
  await browser.close()
}
