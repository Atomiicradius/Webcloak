/**
 * BootScreen.jsx — the first phase of /app, in the landing page's scene.
 *
 * Purely presentational: CameraApp passes the REAL state of each task
 * (hand model, camera permission, shaders, first frame). The bar only counts
 * finished tasks; it never moves on a timer.
 *
 * Scene: the landing hero's grid, floor, globe, glowing ring and wordmark
 * (shared .scene variables, GlowRing and ring animation), with the wordmark
 * smaller and higher. The launch pill of the landing page becomes the
 * progress bar (same centre line); the cloak.exe style "boot.log" window
 * lists the four tasks; the hand-skeleton art lights up with progress.
 *
 * phase: 'idle'   — waiting for the user to press start (direct visit)
 *        'boot'   — tasks running
 *        'error'  — camera or hand model failed: frosted panel with retry
 *
 * Motion (GSAP, scoped, StrictMode safe): intro, ring speed ramp and bar
 * fill live in useGSAP; progress is the CSS variable --p on the root (no
 * per-frame React state). With reduced motion nothing loops or zooms; the
 * bar still updates (instantly) and everything is in its final state.
 * CameraApp runs the exit sequence on .bt-* selectors.
 */

import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { Window } from '../win98/index.js'
import { ChromeLogo, GridFloor, WireGlobe } from '../chrome/Decor.jsx'
import { ART } from '../chrome/decorAssets.js'
import GlowRingHalf from '../scene/GlowRing.jsx'
import { animateRing } from '../scene/ringAnimation.js'
import '../scene/scene.css'
import './boot.css'

gsap.registerPlugin(useGSAP)

const ERRORS = {
  NotAllowedError: {
    title: 'camera blocked',
    text: 'camera access was blocked. allow it in the address bar, then retry.',
  },
  NotFoundError: {
    title: 'no camera',
    text: 'no camera found.',
  },
  NotReadableError: {
    title: 'camera busy',
    text: 'your camera is busy or blocked. close other apps using it, and check that the privacy shutter or camera switch on your laptop is open. then retry.',
  },
  NotSupportedError: {
    title: 'camera unavailable',
    text: 'this browser cannot use the camera here. it needs https or localhost.',
  },
  model: {
    title: 'hand model failed',
    text: 'couldn’t load the hand model. check your connection and retry.',
  },
}
const FALLBACK_ERROR = { title: 'camera error', text: 'the camera could not start.' }

const MARK = { pending: '○', active: '▸', ok: '✓', fail: '✗' }
const STATE_WORD = { pending: '', active: 'wait', ok: 'ok', fail: 'failed' }
// short names for the small window (the task logic keeps its own labels)
const LOG_LABEL = { model: 'hand model', camera: 'camera permission', shaders: 'shaders', frame: 'first frame' }
const STATUS_ACTIVE = {
  model: 'loading hand model...',
  camera: 'starting camera...',
  shaders: 'compiling shaders...',
  frame: 'waiting for the first frame...',
}

function errorKey(webcamError, modelFailed) {
  if (webcamError) return webcamError.name in ERRORS ? webcamError.name : 'other'
  return modelFailed ? 'model' : null
}

export default function BootScreen({
  phase,
  lines,
  progress,
  error,
  modelFailed,
  handoff,
  launched,
  onStart,
  onRetry,
  onRetryModel,
  onSkipModel,
  onCancel,
}) {
  const root = useRef(null)
  const ring = useRef(null)
  const fill = useRef({ p: 0 })
  const isError = phase === 'error'
  const key = errorKey(error, modelFailed)
  const info = (key && ERRORS[key]) || FALLBACK_ERROR

  const byId = Object.fromEntries(lines.map((l) => [l.id, l.state]))
  const waitingCamera = phase === 'boot' && byId.camera === 'active'

  // Is the browser's permission prompt up? (permissions API where it exists;
  // otherwise assume so while the camera task is waiting)
  const [perm, setPerm] = useState('unknown')
  useEffect(() => {
    if (!waitingCamera) return undefined
    let alive = true
    let status
    navigator.permissions?.query({ name: 'camera' }).then((s) => {
      if (!alive) return
      status = s
      setPerm(s.state)
      s.onchange = () => setPerm(s.state)
    }).catch(() => {})
    return () => {
      alive = false
      if (status) status.onchange = null
    }
  }, [waitingCamera])
  const permissionWaiting = waitingCamera && perm !== 'granted'

  const activeLine = lines.find((l) => l.state === 'active')
  let status = ''
  let sub = ''
  if (phase === 'idle') {
    status = 'press start to turn the camera on'
    sub = 'runs locally in your browser. nothing is uploaded.'
  } else if (phase === 'boot') {
    if (permissionWaiting) {
      status = 'waiting for camera permission...'
      sub = 'take your time. the camera only starts after you allow it.'
    } else if (activeLine) {
      status = STATUS_ACTIVE[activeLine.id]
      sub = 'hands up when the bar fills.'
    } else {
      status = progress >= 4 ? 'ready.' : 'starting...'
      sub = 'hands up when the bar fills.'
    }
  }

  // ── Scene motion: intro + ring loops ─────────────────────────────
  useGSAP(() => {
    const mm = gsap.matchMedia()
    // data-intro marks the end of the entrance (the boot check waits for it)
    const done = () => root.current?.setAttribute('data-intro', 'done')
    mm.add('(prefers-reduced-motion: reduce)', done)
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      ring.current = animateRing(root.current, '.bt', 0.5)
      if (handoff) {
        // The landing page already moved the logo and the pill into place:
        // only the side pieces arrive.
        gsap.from('.bt-side', { opacity: 0, y: 14, duration: 0.6, stagger: 0.12, ease: 'power2.out', delay: 0.15, clearProps: 'transform,opacity', onComplete: done })
        return () => { ring.current = null }
      }
      if (launched) gsap.fromTo('.bt-flash', { opacity: 1 }, { opacity: 0, duration: 0.7, ease: 'power2.out' })
      const intro = gsap.timeline({ defaults: { ease: 'power3.out' }, onComplete: done })
      intro
        .from('.bt .lp-hero__globe', { opacity: 0, scale: 0.55, duration: 1.1 })
        .from('.bt .lp-floor', { opacity: 0, yPercent: 30, duration: 1 }, 0)
        .from('.bt-logo', { yPercent: -160, opacity: 0, duration: 0.8, ease: 'back.out(1.8)' }, 0.25)
        .from('.bt .lp-ring', { opacity: 0, scale: 0.8, duration: 1, ease: 'power2.out' }, 0.3)
        .fromTo('.bt .lp-ring--back .lp-ring__line', { strokeDasharray: '0 1' }, { strokeDasharray: '1 0', duration: 0.6, ease: 'power2.in' }, 0.3)
        .fromTo('.bt .lp-ring--front .lp-ring__line', { strokeDasharray: '0 1' }, { strokeDasharray: '1 0', duration: 0.6, ease: 'power2.out' }, 0.9)
        .from('.bt-bar, .bt-under', { opacity: 0, y: 16, duration: 0.5, clearProps: 'transform,opacity' }, 0.8)
        .from('.bt-side', { opacity: 0, y: 14, duration: 0.6, stagger: 0.12, clearProps: 'transform,opacity' }, 1)
      return () => { ring.current = null }
    })
    return () => mm.revert()
  }, { scope: root })

  // ── Progress: real task count -> --p (smooth), ring speed ────────
  useGSAP(() => {
    const el = root.current
    const target = Math.min(1, progress / 4)
    const apply = () => {
      const p = fill.current.p
      el.style.setProperty('--p', p.toFixed(4))
      const pct = Math.round(p * 100)
      const text = el.querySelector('.bt-pct')
      if (text) text.textContent = `${pct}%`
      el.querySelector('.bt-bar[role="progressbar"]')?.setAttribute('aria-valuenow', String(pct))
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    gsap.to(fill.current, { p: target, duration: reduce ? 0 : 0.7, ease: 'power2.out', overwrite: true, onUpdate: apply, onComplete: apply })
    apply()
    // ring: 1x idle, up to 3x when every task is done
    ring.current?.setSpeed(1 + target * 2)
  }, { dependencies: [progress, phase], scope: root })

  // Camera ready: the hand art flashes
  const cameraOk = byId.camera === 'ok'
  useGSAP(() => {
    if (!cameraOk) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    gsap.fromTo('.bt-hands', { '--flash': 1 }, { '--flash': 0, duration: 1, ease: 'power2.out' })
  }, { dependencies: [cameraOk], scope: root })

  return (
    <div className="bt scene" ref={root} data-phase={phase} data-error={key || undefined}>
      <div className="lp-floor" aria-hidden="true"><GridFloor /></div>

      <GlowRingHalf side="back" />
      <div className="lp-hero__globe-wrap">
        <div className="lp-hero__globe"><WireGlobe /></div>
      </div>
      <div className="lp-halo bt-halo" aria-hidden="true" />

      <div className="bt-art ch-screen bt-hands bt-side" aria-hidden="true">
        <img src={ART.stepHands.src} width={ART.stepHands.w} height={ART.stepHands.h} alt="" decoding="async" draggable="false" />
      </div>

      <h1 className="bt-logo ch-screen">
        <ChromeLogo sizes="(max-width: 760px) 61vw, min(29vw, 57vh, 728px)" />
      </h1>
      <GlowRingHalf side="front" />

      {/* hint where Chrome shows its prompt (top-left), just beside it */}
      {permissionWaiting && (
        <p className="bt-hint" role="status">
          <span className="bt-hint__arrow" aria-hidden="true">{'←'}</span>
          allow camera access in your browser
        </p>
      )}

      {!isError && (
        <Window className="bt-log bt-side" title="boot.log" decorativeControls role="group" aria-label="boot log">
          <ol className="bt-log__list">
            {lines.map((l) => (
              <li key={l.id} className={`bt-log__row bt-log__row--${l.state}`}>
                <span className="bt-log__mark" aria-hidden="true">{MARK[l.state]}</span>
                <span className="bt-log__label" title={l.label}>{LOG_LABEL[l.id] || l.label}</span>
                <span className="bt-log__state">{l.state === 'active' && l.detail ? l.detail : STATE_WORD[l.state]}</span>
              </li>
            ))}
          </ol>
        </Window>
      )}

      {!isError && (
        phase === 'idle' ? (
          <button type="button" className="ch-pill bt-bar bt-bar--start" onClick={onStart} autoFocus>
            <span aria-hidden="true">{'▶'}</span> start camera
          </button>
        ) : (
          <div
            className="bt-bar"
            role="progressbar"
            aria-label="boot progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
          >
            <span className="bt-bar__track">
              <span className="bt-bar__clip"><span className="bt-bar__fill" /></span>
              <span className="bt-bar__gloss" />
            </span>
            <span className="bt-pct" aria-hidden="true">0%</span>
          </div>
        )
      )}

      {!isError && (
        <div className="bt-under">
          <p className="bt-status" aria-live="polite">
            <span key={status} className="bt-type" style={{ '--n': status.length }}>{status}</span>
          </p>
          <p className="bt-sub">{sub}</p>
          <button type="button" className="bt-cancel" onClick={onCancel}>cancel</button>
        </div>
      )}

      {isError && (
        <section className="bt-panel" role="alertdialog" aria-modal="true" aria-labelledby="bt-panel-title" aria-describedby="bt-panel-text">
          <h2 id="bt-panel-title" className="bt-panel__title">{info.title}</h2>
          <p id="bt-panel-text" className="bt-panel__text">{info.text}</p>
          {key === 'other' && error?.message && <p className="bt-panel__detail">{error.message.toLowerCase()}</p>}
          <div className="bt-panel__actions">
            <button type="button" className="ch-pill bt-panel__btn" onClick={key === 'model' ? onRetryModel : onRetry} autoFocus>retry</button>
            <button type="button" className="ch-pill ch-pill--silver bt-panel__btn" onClick={onCancel}>back to landing</button>
          </div>
          {key === 'model' && (
            <button type="button" className="bt-panel__skip" onClick={onSkipModel}>continue without hand tracking</button>
          )}
          <p className="bt-panel__code">error: {error?.name || (key === 'model' ? 'HandModelLoadError' : 'unknown')}</p>
        </section>
      )}

      <div className="bt-flash" aria-hidden="true" />
    </div>
  )
}
