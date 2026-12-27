/** A name on the chart, centred on a place in pixels. */
export interface Label {
  text: string
  x: number
  y: number
  /** Size of the letters, in pixels. */
  px?: number
  kind?: string
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export const LETTER_PX = 13

/** The place a name takes, from the usual width of a letter. */
export function boxOf({ text, x, y, px = LETTER_PX }: Label): Box {
  const width = text.length * px * 0.55 + 6
  return { x: x - width / 2, y: y - px / 2 - 2, width, height: px + 4 }
}

const touch = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** One name in several places, from the best one: the first that leaves the names before it, and what is already there, alone. */
export const firstFitting = <T extends Label>(places: T[], before: Label[], size: { width: number; height: number }, taken: Box[] = []): T | undefined =>
  places.find((x) => fitting([...before, x], size, taken).includes(x))

/** Keeps the names that fit on the chart without covering each other, nor what is already there. The first ones win. */
export function fitting<T extends Label>(labels: T[], size: { width: number; height: number }, taken: Box[] = []): T[] {
  const boxes = [...taken]
  return labels.filter((label) => {
    const box = boxOf(label)
    if (box.x < 0 || box.y < 0 || box.x + box.width > size.width || box.y + box.height > size.height) return false
    if (boxes.some((x) => touch(x, box))) return false
    boxes.push(box)
    return true
  })
}
