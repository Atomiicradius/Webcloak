/**
 * ringAnimation.js — The glowing ring's looping motion, shared by the landing
 * hero / final call to action and the boot screen.
 *
 * Call it inside a GSAP context (useGSAP / gsap.context) so every tween is
 * reverted with it. The tilt precesses (+/- 3deg), a light streak travels
 * each arc and the beads ride the full loop (back copy behind the globe,
 * front copy in front, switched at the horizon).
 *
 * Returns `setSpeed(factor, duration)`: GSAP timeScale on every ring tween
 * (the boot screen ramps this with real progress; cheap, no extra tweens).
 */

import gsap from 'gsap'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
import { RING_BEADS, RING_PATH } from './ringGeometry.js'

gsap.registerPlugin(MotionPathPlugin)

let ringRaw
const rawPath = () => {
  ringRaw ??= MotionPathPlugin.cacheRawPathMeasurements(MotionPathPlugin.getRawPath(RING_PATH))
  return ringRaw
}

export function animateRing(rootEl, scope, delay = 0) {
  const raw = rawPath()
  const tweens = []
  // precession: -15deg +/- 3deg (CSS holds the static -15deg)
  tweens.push(gsap.fromTo(`${scope} .lp-ring__tilt`, { rotation: -18 }, {
    rotation: -12, duration: 7.5, ease: 'sine.inOut', yoyo: true, repeat: -1,
  }))
  gsap.utils.toArray(`${scope} .lp-ring__shine-path`).forEach((path, i) => {
    tweens.push(gsap.fromTo(path, { strokeDashoffset: 70 }, {
      strokeDashoffset: -1000, duration: 2.4, ease: 'power1.inOut', repeat: -1, repeatDelay: 2.4, delay: delay + i * 2.4,
    }))
  })
  RING_BEADS.forEach((bead, i) => {
    const back = rootEl.querySelector(`${scope} .lp-ring--back [data-bead="${i}"]`)
    const front = rootEl.querySelector(`${scope} .lp-ring--front [data-bead="${i}"]`)
    if (!back || !front) return
    const state = { p: bead.offset }
    tweens.push(gsap.to(state, {
      p: bead.offset + 1, duration: bead.speed, ease: 'none', repeat: -1,
      onUpdate: () => {
        const pt = MotionPathPlugin.getPositionOnPath(raw, state.p % 1)
        const t = `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`
        const inFront = pt.y > 0
        back.setAttribute('transform', t)
        front.setAttribute('transform', t)
        back.setAttribute('opacity', inFront ? 0 : 0.7)
        front.setAttribute('opacity', inFront ? 1 : 0)
      },
    }))
  })
  return {
    setSpeed: (factor, duration = 0.8) => gsap.to(tweens, { timeScale: factor, duration, ease: 'power2.out', overwrite: 'auto' }),
  }
}
