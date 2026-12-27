/** Where a bubble of the tutorial goes, and what can be used beside it. */

export interface Box {
  left: number
  top: number
  width: number
  height: number
}
type Size = Pick<Box, 'width' | 'height'>

/** Between the bubble and what it shows, which has a ring around it. */
export const GAP = 14
/** Between the bubble and the edges of the window. */
export const EDGE = 8
/** With less room than that, nobody could read it: the text scrolls inside. */
const LEAST = 120

const within = (x: number, size: number, room: number) => Math.max(EDGE, Math.min(x, room - EDGE - size))

/**
 * Beside what it shows if there is room, else below or above it: never over it. On a window too low for both, the bubble
 * takes what is left and its text scrolls. Without a target, in the middle.
 */
export function placeBubble(target: Box | undefined, bubble: Size, room: Size): { left: number; top: number; maxHeight: number } {
  const maxHeight = room.height - 2 * EDGE
  const height = Math.min(bubble.height, maxHeight)
  if (!target) return { left: (room.width - bubble.width) / 2, top: Math.max((room.height - height) / 2, EDGE), maxHeight }
  const [right, bottom] = [target.left + target.width, target.top + target.height]
  const level = within(target.top, height, room.height)
  if (right + GAP + bubble.width <= room.width - EDGE) return { left: right + GAP, top: level, maxHeight }
  if (target.left - GAP - bubble.width >= EDGE) return { left: target.left - GAP - bubble.width, top: level, maxHeight }
  const left = within(target.left + target.width / 2 - bubble.width / 2, bubble.width, room.width)
  const below = room.height - EDGE - bottom - GAP
  const above = target.top - GAP - EDGE
  if (below >= height) return { left, top: bottom + GAP, maxHeight }
  if (above >= height) return { left, top: target.top - GAP - height, maxHeight }
  const least = Math.max(above, below, LEAST)
  return { left, top: below >= above ? within(bottom + GAP, least, room.height) : EDGE, maxHeight: least }
}

/** On screen, under these names. The same button may be at two places, one for a phone and one for a computer. */
export const targetIn = (root: ParentNode, name: string): HTMLElement | undefined =>
  [...root.querySelectorAll<HTMLElement>(`[data-tutorial="${name}"]`)].find((x) => x.getClientRects().length > 0)

/**
 * Nothing can be used but what is in `open`: neither with the mouse, nor with the keyboard, nor with a screen reader.
 * `closed`: what was closed before, by this function. The dialogs stay as they are: they have their own way.
 */
export function closeAllBut(root: Element, open: readonly Element[], closed: Set<Element>): void {
  const now = new Set<Element>()
  const visit = (parent: Element) => {
    for (const child of parent.children) {
      if (child instanceof HTMLDialogElement || open.includes(child)) continue
      if (open.some((x) => child.contains(x))) visit(child)
      // What the app has closed by itself is not ours to open again.
      else if (closed.has(child) || !child.hasAttribute('inert')) now.add(child)
    }
  }
  visit(root)
  for (const x of closed) if (!now.has(x)) x.removeAttribute('inert')
  for (const x of now) if (!x.hasAttribute('inert')) x.setAttribute('inert', '')
  closed.clear()
  for (const x of now) closed.add(x)
}
