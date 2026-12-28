import { ref, watch, type Ref } from 'vue'

/** The only place that knows where the notes are kept in the browser. They go nowhere else: not to the account, not in the journal of a flight, not with a report. */
const KEY = 'veaf-academy.scratchpad'
let notes: Ref<string> | undefined

/** The free notes of the pilot: the same ones in every flight, until the pilot erases them. */
export function useScratchpad(): Ref<string> {
  if (notes) return notes
  let kept = ''
  try {
    kept = localStorage.getItem(KEY) ?? ''
  } catch {
    // Storage blocked by the browser: the notes last as long as the page.
  }
  const mine = (notes = ref(kept))
  watch(mine, (now) => {
    try {
      localStorage.setItem(KEY, now)
    } catch {
      // Same as above.
    }
  }, { flush: 'sync' })
  return mine
}
