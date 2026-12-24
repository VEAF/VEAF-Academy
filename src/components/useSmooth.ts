import { onBeforeUnmount, onMounted, watch } from 'vue'
import { STEP_S } from '../sim/flight'
import { turnTo } from '../sim/geo'

/** Where an aircraft is drawn. */
export interface Pose {
  x: number
  y: number
  headingDeg: number
}
export type Poses = Map<string, Pose>
/** Where they all are at one second of the flight. */
export interface Moving {
  t: number
  poses: Poses
}

/** Nothing here flies faster, in metres per second. Further than that, it is another place: straight there. */
const FASTEST_MS = 300

/** Between two poses: `share` from 0 to 1. */
export function between(a: Pose, b: Pose, share: number): Pose {
  return {
    x: a.x + (b.x - a.x) * share,
    y: a.y + (b.y - a.y) * share,
    headingDeg: a.headingDeg + turnTo(a.headingDeg, b.headingDeg) * share,
  }
}

/** Where they are at this second, between two moments. A new aircraft, or one that jumped: where it is now. */
export function posesAt(before: Moving, now: Moving, t: number): Poses {
  const s = now.t - before.t
  if (s <= 0) return now.poses
  const share = Math.min(Math.max((t - before.t) / s, 0), 1)
  return new Map([...now.poses].map(([name, pose]) => {
    const from = before.poses.get(name)
    return [name, from && Math.hypot(pose.x - from.x, pose.y - from.y) <= FASTEST_MS * s ? between(from, pose, share) : pose]
  }))
}

/**
 * Moves the aircraft on screen between two steps of the simulation, at each image. The picture is one step late, so
 * that both ends are known: it goes on at the same pace however many steps fall in an image. `owed`: the seconds of
 * flight that have gone by since the last step. It is only a picture: nothing of it goes back to the flight. `draw`
 * writes straight on the page, so that nothing else is drawn again. Who asks for less motion sees each step as it comes.
 */
export function useSmooth(moving: () => Moving, owed: () => number, draw: (now: Poses) => void) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  let now = moving()
  let before = now
  let shown: Poses = new Map()
  let shownT: number | undefined
  let frame = 0

  function show() {
    const t = calm.matches ? now.t : Math.min(now.t - STEP_S + owed(), now.t)
    if (t === shownT) return
    shownT = t
    draw((shown = posesAt(before, now, t)))
  }
  function onFrame() {
    show()
    frame = requestAnimationFrame(onFrame)
  }
  watch(moving, (next) => {
    before = next.t > now.t ? now : next
    now = next
    // Drawn with the next image, even at the same second: something else has changed.
    shownT = undefined
  }, { flush: 'post' })
  onMounted(() => {
    show()
    frame = requestAnimationFrame(onFrame)
  })
  onBeforeUnmount(() => cancelAnimationFrame(frame))
  /** The chart has moved: the same places, drawn elsewhere. A later one here would be one image too early. */
  return { redraw: () => draw(shown) }
}
