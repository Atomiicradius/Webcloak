// Checks src/engine/background.js: set/get/clear, restore after a "reload"
// (a fresh module load over the same sessionStorage), corrupt storage, and a
// throwing sessionStorage. Run: node scripts/background-check.mjs
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const modulePath = pathToFileURL(path.resolve('src/engine/background.js')).href
let loads = 0
const load = () => import(`${modulePath}?load=${loads++}`) // fresh module state

function memoryStorage() {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    _m: m,
  }
}
const frame = (w = 640, h = 480) => ({ width: w, height: h, toDataURL: (type, q) => {
  frame.last = { type, q }
  return 'data:image/jpeg;base64,AAAA'
} })

let passed = 0
const test = async (name, fn) => {
  await fn()
  passed++
  console.log(`ok  ${name}`)
}

await test('set -> get returns the record (raw size, jpeg 0.9)', async () => {
  globalThis.sessionStorage = memoryStorage()
  const bg = await load()
  assert.equal(bg.get(), null)
  const rec = bg.set(frame(1280, 720))
  assert.deepEqual(bg.get(), rec)
  assert.equal(rec.width, 1280)
  assert.equal(rec.height, 720)
  assert.ok(rec.capturedAt > 0)
  assert.deepEqual(frame.last, { type: 'image/jpeg', q: 0.9 })
})

await test('clear -> get is null, storage emptied', async () => {
  globalThis.sessionStorage = memoryStorage()
  const bg = await load()
  bg.set(frame())
  bg.clear()
  assert.equal(bg.get(), null)
  assert.equal(globalThis.sessionStorage._m.size, 0)
})

await test('subscribe is notified on set and clear, and can unsubscribe', async () => {
  globalThis.sessionStorage = memoryStorage()
  const bg = await load()
  const seen = []
  const off = bg.subscribe((r) => seen.push(r && r.width))
  bg.set(frame(320, 240))
  bg.clear()
  off()
  bg.set(frame())
  assert.deepEqual(seen, [320, null])
})

await test('a fresh module load (reload) restores from sessionStorage', async () => {
  globalThis.sessionStorage = memoryStorage()
  const first = await load()
  const rec = first.set(frame(800, 600))
  const second = await load()
  assert.deepEqual(second.get(), rec)
})

await test('corrupted storage is discarded', async () => {
  for (const bad of ['{not json', '{"dataUrl":"x"}', '{"dataUrl":"data:image/jpeg;base64,A","width":0,"height":1,"capturedAt":1}', 'null', '[]']) {
    globalThis.sessionStorage = memoryStorage()
    globalThis.sessionStorage.setItem('webcloak.background', bad)
    const bg = await load()
    assert.equal(bg.get(), null, bad)
    assert.equal(globalThis.sessionStorage._m.size, 0, `${bad} not removed`)
  }
})

await test('throwing sessionStorage falls back to memory', async () => {
  const boom = () => { throw new Error('denied') }
  globalThis.sessionStorage = { getItem: boom, setItem: boom, removeItem: boom }
  const bg = await load()
  assert.equal(bg.get(), null)
  const rec = bg.set(frame())
  assert.deepEqual(bg.get(), rec)
  bg.clear()
  assert.equal(bg.get(), null)
})

await test('storage that cannot even be accessed falls back to memory', async () => {
  delete globalThis.sessionStorage
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error('blocked') } })
  const bg = await load()
  const rec = bg.set(frame())
  assert.deepEqual(bg.get(), rec)
  delete globalThis.sessionStorage
})

await test('fitToCamera: same aspect passes through, different aspect cover-fits', async () => {
  const bg = await load()
  const src = { tag: 'src' }
  assert.equal(bg.fitToCamera(src, 640, 480, 1280, 960), src)
  assert.equal(bg.fitToCamera(src, 640, 480, 0, 0), src)
  const calls = []
  globalThis.document = { createElement: () => ({ getContext: () => ({ drawImage: (...a) => calls.push(a) }) }) }
  const out = bg.fitToCamera(src, 640, 480, 1280, 720) // 4:3 into 16:9
  assert.equal(out.width, 1280)
  assert.equal(out.height, 720)
  const [, dx, dy, dw, dh] = calls[0]
  assert.equal(dw, 1280)       // scaled to fill the width
  assert.equal(dh, 960)        // 480 * 2
  assert.equal(dx, 0)
  assert.equal(dy, -120)       // centred, overflow cropped
  delete globalThis.document
})

console.log(`\n${passed} checks passed`)
