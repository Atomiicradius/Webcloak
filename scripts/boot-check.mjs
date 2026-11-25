// boot-check.mjs — dev-only check of the /app boot screen (never imported by the app).
//
// Headless Chrome/Edge over the DevTools protocol (Node 22+ built-in WebSocket,
// no dependencies). The camera and the hand model are STUBBED, so every state
// is reachable without hardware:
//   - getUserMedia: a canvas stream ("fake"), a never-resolving prompt
//     ("pending"), or a rejection (NotAllowedError / NotFoundError /
//     NotReadableError)
//   - hand model: the request for hand_landmarker.task is passed through,
//     held (progress stays below 100%) or failed (ConnectionFailed)
//
// Part 1, layout assertions at every size (idle, permission waiting, busy
// error, model error):
//   - logo and bar fully inside the viewport, bar centred within 1%, no scroll
//   - nothing important in the top-left 420x260 popup zone while waiting
//     for the permission (desktop sizes)
//   - the error panel inside the viewport (and clear of that zone)
// Part 2, behaviour (at 1440x900): launch click starts the camera, a direct
// visit waits for a press, the 1.2s minimum, cancel tears down, retry works
// after a denial and after a shutter / busy error.
// Part 3, screenshots of every state at 1440x900 and 390x844.
//
// BOOT_PARTS=assert,shots,behave,reduced (default all) runs a subset. Needs the dev server (npm run dev).
//   node scripts/boot-check.mjs [outDir] [1366x768,390x844,...]
//   CHROME_PATH=... DEV_URL=http://localhost:5173 node scripts/boot-check.mjs
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const OUT = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'webcloak-boot-check'))
fs.mkdirSync(OUT, { recursive: true })
const BASE = (process.env.DEV_URL || 'http://localhost:5173').replace(/\/$/, '')
const SIZES = (process.argv[3] || '1366x768,1536x864,1440x900,1280x720,1920x1080,2560x1440,390x844')
  .split(',').map((s) => s.split('x').map(Number))
const SHOT_SIZES = ['1440x900', '390x844']
const PARTS = new Set((process.env.BOOT_PARTS || 'assert,shots,behave,reduced').split(','))
const PORT = 9334
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'webcloak-boot-profile-')) // never inside the repo

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--force-device-scale-factor=1',
  '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist',
  'about:blank',
], { stdio: 'ignore' })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let target
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200)
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
    target = list.find((t) => t.type === 'page')
  } catch { /* not up yet */ }
}
if (!target) throw new Error('chrome did not start')

const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let id = 0
const pending = new Map()
let modelMode = 'pass' // pass | hold | fail  (the hand model download)
const held = []
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data)
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return }
  if (msg.method === 'Fetch.requestPaused') {
    const { requestId } = msg.params
    if (modelMode === 'fail') send('Fetch.failRequest', { requestId, errorReason: 'ConnectionFailed' })
    else if (modelMode === 'hold') held.push(requestId)
    else send('Fetch.continueRequest', { requestId })
  }
})
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })) })
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400))
  return r.result.result.value
}
const waitFor = async (expression, timeout = 15000, step = 100) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (await evaluate(expression)) return Date.now() - t0 } catch { /* page navigating */ }
    await sleep(step)
  }
  throw new Error('timeout waiting for: ' + expression.slice(0, 120))
}
const shot = async (name) => {
  const s = await send('Page.captureScreenshot', { format: 'png' })
  const file = path.join(OUT, `${name}.png`)
  fs.writeFileSync(file, Buffer.from(s.result.data, 'base64'))
  return file
}

// ── Stubs ──────────────────────────────────────────────────────────
// window.__gumMode can be changed from the test (retry scenarios)
const STUB = (mode) => `(() => {
  window.__gumMode = ${JSON.stringify(mode)}
  window.__gum = 0
  const c = document.createElement('canvas'); c.width = 640; c.height = 480
  const x = c.getContext('2d'); let t = 0
  setInterval(() => { t++; x.fillStyle = '#1B2A6B'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#9EC0FF'; x.fillRect(80 + (t % 300), 120, 120, 200) }, 33)
  const stream = c.captureStream(30)
  window.__stream = stream
  const reject = (name) => Promise.reject(new DOMException(name, name))
  const gum = () => {
    window.__gum++
    switch (window.__gumMode) {
      case 'pending': return new Promise(() => {})
      case 'deny': return reject('NotAllowedError')
      case 'notfound': return reject('NotFoundError')
      case 'busy': return reject('NotReadableError')
      default: return Promise.resolve(stream)
    }
  }
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: gum, configurable: true })
})()`
let stubId
const setStub = async (mode) => {
  if (stubId) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: stubId })
  const r = await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB(mode) })
  stubId = r.result.identifier
}
const setSize = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 760 })
const open = async (route, { camera = 'fake', model = 'pass', size, state = null }) => {
  modelMode = model
  held.length = 0
  await setStub(camera)
  await setSize(...size)
  await send('Page.navigate', { url: `${BASE}${route}`, transitionType: 'typed' })
  if (state) await waitFor(state, 20000)
}

await send('Page.enable')
await send('Fetch.enable', { patterns: [{ urlPattern: '*hand_landmarker.task*' }] })

// ── Measuring (runs in the page) ───────────────────────────────────
const MEASURE = `(() => {
  const R = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height } }
  const vw = innerWidth, vh = innerHeight
  const items = {}
  for (const [k, sel] of Object.entries({
    logo: '.bt-logo img', bar: '.bt-bar', status: '.bt-status', sub: '.bt-sub', cancel: '.bt-cancel',
    hint: '.bt-hint', log: '.bt-log', panel: '.bt-panel', globe: '.lp-hero__globe',
  })) { const r = R(sel); const el = document.querySelector(sel); if (r && el && getComputedStyle(el).display !== 'none' && r.w > 0) items[k] = r }
  const problems = []
  const inside = (k, pad = 0) => { const r = items[k]; if (!r) return; if (r.l < -pad || r.t < -pad || r.r > vw + pad || r.b > vh + pad) problems.push(k + ' outside the viewport: ' + [r.l, r.t, r.r, r.b].map(Math.round).join(',')) }
  const zone = { l: 0, t: 0, r: 420, b: 260 }
  const hits = (r) => r && r.l < zone.r && r.r > zone.l && r.t < zone.b && r.b > zone.t
  return { vw, vh, items, problems, zone, hits: Object.fromEntries(Object.entries(items).map(([k, r]) => [k, hits(r)])),
    scroll: document.documentElement.scrollWidth > vw + 1 || document.documentElement.scrollHeight > vh + 1,
    barCentre: items.bar ? Math.abs((items.bar.l + items.bar.r) / 2 - vw / 2) / vw : null,
    inside: ['logo', 'bar', 'status', 'sub', 'cancel', 'panel', 'hint', 'log'].filter((k) => items[k]).map((k) => { const n = problems.length; inside(k); return problems.length > n ? null : k }),
  }
})()`

let failures = 0
const report = []
const check = (label, ok, detail = '') => {
  report.push({ label, ok, detail })
  if (!ok) failures++
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? '  ' + detail : ''}`)
}
const sizeKey = ([w, h]) => `${w}x${h}`

// ── Part 1: layout assertions at every size ────────────────────────
const SCENARIOS = [
  { name: 'idle', route: '/app', camera: 'fake', model: 'pass', state: `!!document.querySelector('.bt-bar--start')` },
  { name: 'permission', route: '/app', camera: 'pending', model: 'pass', go: true, state: `!!document.querySelector('.bt-hint')` },
  { name: 'error-busy', route: '/app', camera: 'busy', model: 'pass', go: true, state: `document.querySelector('.bt')?.dataset.error === 'NotReadableError'` },
  { name: 'error-model', route: '/app', camera: 'fake', model: 'fail', go: true, state: `document.querySelector('.bt')?.dataset.error === 'model'` },
]
const click = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`)
for (const size of PARTS.has('assert') ? SIZES : []) {
  console.log(`\n${sizeKey(size)}`)
  const desktop = size[0] >= 1000
  for (const sc of SCENARIOS) {
    await open(sc.route, { camera: sc.camera, model: sc.model, size, state: `!!document.querySelector('.bt')` })
    if (sc.go) await waitFor(`!!document.querySelector('.bt-bar--start')`).then(() => click('.bt-bar--start'))
    await waitFor(sc.state, 20000)
    await waitFor(`document.querySelector('.bt')?.dataset.intro === 'done'`, 90000); await sleep(1200) // intro done (software rendering is slow) + typewriter
    const m = await evaluate(MEASURE)
    const tag = `${sc.name}`
    if (sc.name !== 'error-busy' && sc.name !== 'error-model') {
      check(`${tag}: logo + bar inside the viewport`, !!m.items.logo && !!m.items.bar && m.problems.every((p) => !/^(logo|bar) /.test(p)), m.problems.join('; '))
      check(`${tag}: bar centred (${(m.barCentre * 100).toFixed(2)}% off)`, m.barCentre != null && m.barCentre <= 0.01)
      check(`${tag}: status line + cancel inside the viewport`, !!m.items.status && !!m.items.cancel && m.problems.every((p) => !/^(status|cancel|sub) /.test(p)), m.problems.join('; '))
    } else {
      check(`${tag}: error panel inside the viewport`, !!m.items.panel && m.problems.every((p) => !/^panel /.test(p)), m.problems.join('; '))
    }
    check(`${tag}: no page scroll`, !m.scroll)
    if (desktop && (sc.name === 'permission' || sc.name.startsWith('error'))) {
      const bad = ['logo', 'bar', 'status', 'sub', 'cancel', 'log', 'panel', 'hint'].filter((k) => m.hits[k])
      check(`${tag}: nothing important in the top-left 420x260 popup zone`, bad.length === 0, bad.join(','))
    }
    if (sc.name === 'permission') check(`${tag}: hint shown beside the popup zone`, !!m.items.hint)
    if (SHOT_SIZES.includes(sizeKey(size))) await shot(`${sc.name}-${sizeKey(size)}`)
  }
}

// ── Part 3 (screenshots of the remaining states) + Part 2 (behaviour) ──
const big = [1440, 900]
for (const size of PARTS.has('shots') ? SHOT_SIZES.map((s) => s.split('x').map(Number)) : []) {
  console.log(`\nscreenshots ${sizeKey(size)}`)
  // loading ~25%: the model is in, the camera prompt is pending
  await open('/app', { camera: 'pending', model: 'pass', size, state: `!!document.querySelector('.bt-bar--start')` })
  await click('.bt-bar--start')
  await waitFor(`document.querySelector('.bt-pct')?.textContent === '25%'`, 30000)
  await sleep(500)
  await shot(`loading-25-${sizeKey(size)}`)
  // loading ~75%: camera, shaders and first frame are done, the model is held
  await open('/app', { camera: 'fake', model: 'hold', size, state: `!!document.querySelector('.bt-bar--start')` })
  await click('.bt-bar--start')
  await waitFor(`document.querySelector('.bt-pct')?.textContent === '75%'`, 30000)
  await sleep(500)
  await shot(`loading-75-${sizeKey(size)}`)
  // denied / no camera
  for (const [mode, key] of [['deny', 'NotAllowedError'], ['notfound', 'NotFoundError']]) {
    await open('/app', { camera: mode, model: 'pass', size, state: `!!document.querySelector('.bt-bar--start')` })
    await click('.bt-bar--start')
    await waitFor(`document.querySelector('.bt')?.dataset.error === '${key}'`)
    await sleep(600)
    await shot(`error-${mode}-${sizeKey(size)}`)
  }
  // success: freeze GSAP at the white flash, then a moment later in the zoom
  await open('/app', { camera: 'fake', model: 'pass', size, state: `!!document.querySelector('.bt-bar--start')` })
  await evaluate(`(async () => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /deps\\/gsap\\.js/.test(n))
    window.__gsap = (await import(url)).default
    new MutationObserver(() => {
      const f = document.querySelector('.bt-flash')
      if (f && parseFloat(getComputedStyle(f).opacity) > 0.45) { window.__gsap.globalTimeline.pause(); window.__flashed = true }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style'] })
  })()`)
  await click('.bt-bar--start')
  await waitFor('window.__flashed === true', 30000, 20)
  await shot(`success-flash-${sizeKey(size)}`)
  await evaluate('void window.__gsap.globalTimeline.resume()')
  await sleep(110)
  await evaluate('void window.__gsap.globalTimeline.pause()')
  await shot(`success-zoom-${sizeKey(size)}`)
  await evaluate('void window.__gsap.globalTimeline.resume()')
  // hand model failure
  await open('/app', { camera: 'fake', model: 'fail', size, state: `!!document.querySelector('.bt-bar--start')` })
  await click('.bt-bar--start')
  await waitFor(`document.querySelector('.bt')?.dataset.error === 'model'`)
  await sleep(600)
  await shot(`error-model-${sizeKey(size)}`)
  // shutter / busy
  await open('/app', { camera: 'busy', model: 'pass', size, state: `!!document.querySelector('.bt-bar--start')` })
  await click('.bt-bar--start')
  await waitFor(`document.querySelector('.bt')?.dataset.error === 'NotReadableError'`)
  await sleep(600)
  await shot(`error-busy-shutter-${sizeKey(size)}`)
}

if (PARTS.has('behave')) {
console.log('\nbehaviour (1440x900)')
// direct visit waits for a press: no camera request until start is pressed
await open('/app', { camera: 'fake', model: 'pass', size: big, state: `!!document.querySelector('.bt-bar--start')` })
await sleep(1500)
check('direct visit: waits for a press (no getUserMedia, no progress bar)', (await evaluate('window.__gum')) === 0 && !(await evaluate(`!!document.querySelector('.bt-pct')`)))
// press start: camera requested once; the boot lasts at least 1.2s
const t0 = Date.now()
await click('.bt-bar--start')
await waitFor(`!document.querySelector('.bt')`, 40000, 25)
const took = Date.now() - t0
check(`start press: camera requested once (${await evaluate('window.__gum')}x), boot overlay lasted ${took}ms (>= 1200)`, (await evaluate('window.__gum')) === 1 && took >= 1200)
check('success: the app is shown (feed frame present)', await evaluate(`!!document.querySelector('.ap-main')`))
// launch click on the landing page starts the camera and morphs into the bar;
// the model is held so the boot is still running when cancel is pressed
await open('/', { camera: 'fake', model: 'hold', size: big, state: `!!document.querySelector('.lp-hero .lp-launch')` })
await sleep(3500) // hero intro
const before = await evaluate('window.__gum')
await click('.lp-hero .lp-launch')
await waitFor(`!!document.querySelector('.bt-pct')`, 20000, 25)
await sleep(1500)
const barNow = await evaluate(`(() => { const r = document.querySelector('.bt-bar').getBoundingClientRect(); return { w: r.width, cx: (r.left + r.right) / 2 } })()`)
const after = await evaluate('window.__gum')
check(`launch click: camera requested (${before} -> ${after}), boot shown without a start press`, before === 0 && after >= 1)
check(`launch click: the bar sits centred where the button was (${Math.round(barNow.cx)} of 720)`, Math.abs(barNow.cx - 720) <= 2)
await click('.bt-cancel')
await waitFor(`location.pathname === '/'`, 5000)
await sleep(400)
check('cancel: back on the landing page, camera stream stopped', await evaluate(`window.__stream.getTracks().every((t) => t.readyState === 'ended')`))
// cancel while the permission prompt is pending
await open('/app', { camera: 'pending', model: 'pass', size: big, state: `!!document.querySelector('.bt-bar--start')` })
await click('.bt-bar--start')
await waitFor(`!!document.querySelector('.bt-hint')`)
await click('.bt-cancel')
await waitFor(`location.pathname === '/' && !document.querySelector('.bt')`, 8000)
check('cancel during the permission prompt: back on the landing page', await evaluate(`!document.querySelector('.bt') && !!document.querySelector('.lp-hero')`))
// retry after a denial, then after a busy / shutter error
for (const [mode, key, label] of [['deny', 'NotAllowedError', 'denial'], ['busy', 'NotReadableError', 'shutter / busy error']]) {
  await open('/app', { camera: mode, model: 'pass', size: big, state: `!!document.querySelector('.bt-bar--start')` })
  await click('.bt-bar--start')
  await waitFor(`document.querySelector('.bt')?.dataset.error === '${key}'`)
  await evaluate(`window.__gumMode = 'fake'`) // the user allowed it / opened the shutter
  await click('.bt-panel__btn')
  await waitFor(`!document.querySelector('.bt')`, 40000, 50)
  check(`retry after ${label}: boots into the app`, await evaluate(`!!document.querySelector('.ap-main') && window.__gum === 2`))
}
// retry after a model failure
await open('/app', { camera: 'fake', model: 'fail', size: big, state: `!!document.querySelector('.bt-bar--start')` })
await click('.bt-bar--start')
await waitFor(`document.querySelector('.bt')?.dataset.error === 'model'`)
modelMode = 'pass'
await click('.bt-panel__btn')
await waitFor(`!document.querySelector('.bt')`, 60000, 50)
check('retry after a hand model failure: boots into the app', await evaluate(`!!document.querySelector('.ap-main')`))
// back to landing from an error
await open('/app', { camera: 'deny', model: 'pass', size: big, state: `!!document.querySelector('.bt-bar--start')` })
await click('.bt-bar--start')
await waitFor(`document.querySelector('.bt')?.dataset.error === 'NotAllowedError'`)
await click('.bt-panel__btn.ch-pill--silver')
await waitFor(`location.pathname === '/'`, 5000)
check('error panel: back to landing works', true)
}

// ── Part 4: reduced motion ─────────────────────────────────────────
if (PARTS.has('reduced')) {
  console.log('\nreduced motion (1440x900)')
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await open('/app', { camera: 'fake', model: 'pass', size: big, state: `!!document.querySelector('.bt-bar--start')` })
  await sleep(800)
  const m = await evaluate(`(() => {
    const logo = document.querySelector('.bt-logo'), bar = document.querySelector('.bt-bar')
    return { intro: document.querySelector('.bt').dataset.intro, logoTransform: logo.style.transform || 'none', barOpacity: getComputedStyle(bar).opacity,
      ringTilt: document.querySelector('.bt .lp-ring__tilt').style.transform || 'none' }
  })()`)
  check('reduced motion: final state at once, no intro tweens, ring not animated', m.intro === 'done' && m.logoTransform === 'none' && m.barOpacity === '1' && m.ringTilt === 'none', JSON.stringify(m))
  await shot('idle-reduced-1440x900')
  await click('.bt-bar--start')
  await waitFor(`document.querySelector('.bt-pct')?.textContent === '100%' || !document.querySelector('.bt')`, 60000, 50)
  await waitFor(`!document.querySelector('.bt')`, 20000, 50)
  check('reduced motion: the bar updates and the boot ends with a plain fade into the app', await evaluate(`!!document.querySelector('.ap-main')`))
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: '' }] })
}

console.log(`\n${failures ? failures + ' FAILED' : 'all checks passed'}; screenshots + boot-results.json in ${OUT}`)
fs.writeFileSync(path.join(OUT, 'boot-results.json'), JSON.stringify(report, null, 2))
process.exitCode = failures ? 1 : 0
ws.close()
chrome.kill()
