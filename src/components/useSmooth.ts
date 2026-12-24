import { onBeforeUnmount, onMounted, watch } from 'vue'
import { turnTo } from '../sim/geo'

/** Where an aircraft is drawn. */
export interface Pose {
  x: number
  y: number
  headingDeg: number
}
export type Poses = Map<string, Pose>

/** The simulation gives a new place ten times per second. A little more than that, to never stop in between. */
const STEP_MS = 110
/** Further than that in one step, in metres, it is another moment of the flight: straight there. */
const JUMP_M = 150

/** Between two poses: `share` from 0 to 1. */
export function between(a: Pose, b: Pose, share: number): Pose {
  return {
    x: a.x + (b.x - a.x) * share,
    y: a.y + (b.y - a.y) * share,
    headingDeg: a.headingDeg + turnTo(a.headingDeg, b.headingDeg) * share,
  }
}

/** Where to go from what is on screen now. A new aircraft, or a jump: at once. */
export const startsFrom = (shown: Poses, to: Poses): Poses =>
  new Map([...to].map(([name, pose]) => {
    const before = shown.get(name)
    return [name, before && Math.hypot(pose.x - before.x, pose.y - before.y) < JUMP_M ? before : pose]
  }))

/**
 * Moves the aircraft on screen between two steps of the simulation. It is only a picture: nothing of it goes back to
 * the flight. `draw` writes straight on the page, so that nothing else is drawn again. Who asks for less motion sees
 * each step as it comes.
 */
export function useSmooth(poses: () => Poses, draw: (now: Poses) => void) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  let shown: Poses = new Map()
  let from: Poses = new Map()
  let to: Poses = new Map()
  let since = 0
  let length = STEP_MS
  let frame = 0

  function show(now: Poses) {
    shown = now
    draw(now)
  }
  function onFrame(time: number) {
    const share = Math.min(Math.max(time - since, 0) / length, 1)
    show(new Map([...to].map(([name, pose]) => [name, between(from.get(name)!, pose, share)])))
    frame = share < 1 ? requestAnimationFrame(onFrame) : 0
  }
  function go(next: Poses) {
    const now = performance.now()
    // Faster than real time, the steps come at each image.
    length = Math.min(now - since, STEP_MS)
    since = now
    from = startsFrom(shown, next)
    to = next
    if (calm.matches || length <= 0) return show(next)
    frame ||= requestAnimationFrame(onFrame)
  }
  watch(poses, go, { flush: 'post' })
  onMounted(() => show(poses()))
  onBeforeUnmount(() => cancelAnimationFrame(frame))
  /** The chart has moved: the same places, drawn elsewhere. */
  return { redraw: () => draw(shown) }
}
