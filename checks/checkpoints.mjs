// Reproducible, offline screenshots of a fictional work product. No model or desktop access.
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    offline: true,
    serviceWorkers: 'block',
    viewport: { width: 720, height: 440 },
  })
  let requests = 0
  await page.route('**/*', (r) => {
    requests++
    return r.abort()
  })
  await page.setContent(`<style>
 *{box-sizing:border-box}body{margin:0;background:#f8f6f1;color:#18272a;font:20px/1.5 system-ui;padding:40px 48px}header{font-weight:650}h1{font-size:38px;letter-spacing:-1px;margin:12px 0 24px}main{display:flex;gap:12px}div{border:2px solid #d5dad6;padding:13px 15px;border-radius:20px;text-align:center;flex:1;background:white}b{display:block;font-size:28px}button{margin-top:32px;padding:18px;border:0;border-radius:18px;background:#dfe3dd;color:#53625b;font:600 19px system-ui;width:100%}.on,button:enabled{color:white;background:#1a6152;border-color:#1a6152}
 </style><header>Orbit &nbsp; / &nbsp; Evening workshop</header><h1>Choose a day</h1><main>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, i) => '<div>' + day + '<b>' + (12 + i) + '</b></div>').join('')}</main><button disabled>Choose a day to continue</button><script>document.querySelectorAll('div').forEach(el=>el.onclick=()=>{el.className='on';let b=document.querySelector('button');b.disabled=false;b.textContent='Continue with '+el.innerText.replace(/\\s+/g,' ')})</script>`)
  const draft = await page.screenshot()
  assert(draft.equals(await page.screenshot()))
  await page.getByText('Wed').click()
  const selected = await page.screenshot()
  assert(!draft.equals(selected))
  assert.equal(requests, 0)
  await writeFile(new URL('../public/orbit-draft.png', import.meta.url), draft)
  await writeFile(
    new URL('../public/orbit-selected.png', import.meta.url),
    selected,
  )
} finally {
  await browser.close()
}
