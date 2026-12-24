import { computed, shallowRef } from 'vue'
import type { Point } from '../sim/geo'
import { move, type Size, type View } from './chartView'

/** One notch of a usual wheel zooms by a quarter. */
const WHEEL = 0.0022
/** Some browsers count a wheel in lines, or in pages. */
const WHEEL_UNIT_PX = [1, 33, 400]
const BUTTON = 1.5

/** The view of the chart: only the pilot moves it, with the mouse, the wheel or the fingers. `start`: before they do. */
export function useChartView(size: Size, start: () => View) {
  const chosen = shallowRef<View>()
  const view = computed(() => chosen.value ?? start())
  const fingers = new Map<number, Point>()

  /** From the corner of the chart. */
  const placeOf = (event: MouseEvent): Point => {
    const { left, top } = (event.currentTarget as Element).getBoundingClientRect()
    return { x: event.clientX - left, y: event.clientY - top }
  }
  const zoom = (factor: number, at: Point = { x: size.width / 2, y: size.height / 2 }) =>
    (chosen.value = move(view.value, size, at, at, factor))

  function onDown(event: PointerEvent) {
    if (event.button !== 0) return
    ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
    fingers.set(event.pointerId, placeOf(event))
  }
  function onMove(event: PointerEvent) {
    const before = fingers.get(event.pointerId)
    if (!before) return
    const now = placeOf(event)
    fingers.set(event.pointerId, now)
    const other = [...fingers].find(([id]) => id !== event.pointerId)?.[1]
    if (!other) return void (chosen.value = move(view.value, size, before, now))
    const middle = (p: Point) => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 })
    const apart = (p: Point) => Math.max(Math.hypot(p.x - other.x, p.y - other.y), 10)
    chosen.value = move(view.value, size, middle(before), middle(now), apart(now) / apart(before))
  }
  const onUp = (event: PointerEvent) => void fingers.delete(event.pointerId)
  const onWheel = (event: WheelEvent) => zoom(Math.exp(-event.deltaY * (WHEEL_UNIT_PX[event.deltaMode] ?? 1) * WHEEL), placeOf(event))

  return {
    view, onDown, onMove, onUp, onWheel,
    zoomIn: () => zoom(BUTTON),
    zoomOut: () => zoom(1 / BUTTON),
    show: (next: View) => (chosen.value = next),
  }
}
