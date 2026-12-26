/** What a list that follows its last line knows of itself. */
export interface LogView {
  scrollHeight: number
  scrollTop: number
  clientHeight: number
}
const END_PX = 24

/**
 * Tells whether a list still follows its last line, after each of its scroll events. Only the pilot can leave the end: when
 * the list or its content has changed size since the last event, the browser moved it, or the event is late.
 */
export function endFollower() {
  let follows = true
  let seen: LogView | undefined
  return {
    follows: () => follows,
    scrolled({ scrollHeight, scrollTop, clientHeight }: LogView) {
      // Hidden: it has no size, and this says nothing.
      if (!clientHeight) return
      if (scrollHeight - scrollTop - clientHeight < END_PX) follows = true
      else if (seen?.scrollHeight === scrollHeight && seen.clientHeight === clientHeight) follows = false
      seen = { scrollHeight, scrollTop, clientHeight }
    },
  }
}
