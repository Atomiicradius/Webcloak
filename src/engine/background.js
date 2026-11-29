/**
 * background.js — owns the captured cloak background for the tab session.
 *
 * What is kept: the RAW, UNMIRRORED camera frame at the camera's native size,
 * as a JPEG data URL plus { width, height, capturedAt }. The mirror is never
 * baked in; it is applied at draw time through mirror.js, so the M key keeps
 * working on a restored background.
 *
 * Storage: an in-memory cache in front of sessionStorage. The image never
 * leaves the browser and is dropped when the tab closes. If sessionStorage
 * throws (quota, private mode, blocked), the memory copy carries on alone.
 *
 * No DOM or camera access happens at import time, and nothing here ever
 * touches the camera.
 */

const KEY = 'webcloak.background'
const JPEG_QUALITY = 0.9

let cache // undefined = not read from storage yet, null = none, object = record
const listeners = new Set()

function storage() {
  try {
    return globalThis.sessionStorage || null
  } catch {
    return null
  }
}

function isRecord(r) {
  return (
    r &&
    typeof r.dataUrl === 'string' &&
    r.dataUrl.startsWith('data:image/') &&
    Number.isFinite(r.width) && r.width > 0 &&
    Number.isFinite(r.height) && r.height > 0 &&
    Number.isFinite(r.capturedAt)
  )
}

function readStored() {
  const s = storage()
  if (!s) return null
  let raw
  try {
    raw = s.getItem(KEY)
  } catch {
    return null
  }
  if (raw == null) return null
  try {
    const parsed = JSON.parse(raw)
    if (isRecord(parsed)) return parsed
  } catch {
    // fall through: corrupt
  }
  try { s.removeItem(KEY) } catch { /* ignore */ }
  return null
}

function notify() {
  for (const fn of [...listeners]) {
    try { fn(cache) } catch { /* a bad listener must not break the others */ }
  }
}

/** The saved background record, or null. */
export function get() {
  if (cache === undefined) cache = readStored()
  return cache
}

/**
 * Save a raw (unmirrored) camera frame. `frame` is a canvas-like object with
 * width, height and toDataURL (a canvas in the app). Returns the record.
 */
export function set(frame) {
  const record = {
    dataUrl: frame.toDataURL('image/jpeg', JPEG_QUALITY),
    width: frame.width,
    height: frame.height,
    capturedAt: Date.now(),
  }
  cache = record
  const s = storage()
  if (s) {
    try {
      s.setItem(KEY, JSON.stringify(record))
    } catch {
      // quota / private mode: keep it in memory only
    }
  }
  notify()
  return record
}

/** Forget the background, in memory and in storage. */
export function clear() {
  cache = null
  const s = storage()
  if (s) {
    try { s.removeItem(KEY) } catch { /* ignore */ }
  }
  notify()
}

/** Call fn(record | null) on every change. Returns an unsubscribe function. */
export function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/**
 * Decode a record into something drawable (an HTMLImageElement). Resolves
 * null — after discarding the saved background — if the data won't decode.
 */
export function decode(record) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => {
      if (get() === record) clear()
      resolve(null)
    }
    img.src = record.dataUrl
  })
}

/**
 * The frame to draw for a camera of w x h. When the aspect ratio matches (or
 * the camera size isn't known yet) the source is used as is; otherwise it is
 * cover-fitted onto a w x h canvas (scaled to fill, centred, overflow cropped)
 * instead of being stretched.
 */
export function fitToCamera(source, sw, sh, w, h) {
  if (!w || !h || Math.abs(sw / sh - w / h) < 0.01) return source
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const scale = Math.max(w / sw, h / sh)
  const dw = sw * scale
  const dh = sh * scale
  canvas.getContext('2d').drawImage(source, (w - dw) / 2, (h - dh) / 2, dw, dh)
  return canvas
}
