/** A wheel as a number of cards: one notch, one card, as fast as it rolls. */

/** `wheelDelta` of one notch of a mouse, whatever the zoom of the page and the settings of the system. */
const NOTCH = 120
/** A touchpad, or a wheel without notches, gives many small moves: that many pixels for one card. */
const CARD_PX = 100
/** `deltaY` may count lines or pages. */
const UNIT_PX = [1, 100 / 3, 800]
/** After that long without a move, what is left of the last gesture is forgotten. */
const IDLE_MS = 400

type Move = Pick<WheelEvent, 'deltaY' | 'deltaMode' | 'timeStamp'> & { wheelDeltaY?: number }

/** Counts the cards of each move: more than one for a fast wheel, 0 while a touchpad has not gone far enough. */
export function wheelCounter() {
  let [px, at] = [0, -Infinity]
  return ({ deltaY, deltaMode, timeStamp, wheelDeltaY = 0 }: Move): number => {
    const notches = wheelDeltaY / NOTCH
    if (notches && Number.isInteger(notches)) {
      px = 0
      return -notches
    }
    const back = Math.sign(deltaY) === -Math.sign(px)
    if (back || timeStamp - at > IDLE_MS) px = 0
    at = timeStamp
    px += deltaY * (UNIT_PX[deltaMode] ?? 1)
    const cards = Math.trunc(px / CARD_PX) || 0
    px -= cards * CARD_PX
    return cards
  }
}
