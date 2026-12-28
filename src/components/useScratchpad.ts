import { ref, watch, type Ref } from 'vue'
import { useStored } from './useStored'

/** The only place that knows where the notes are kept in the browser. They go nowhere else: not to the account, not in the journal of a flight, not with a report. */
const KEY = 'veaf-academy.scratchpad'

interface Notes {
  text: Ref<string>
  open: Ref<boolean>
  /** Where the pilot was writing when the box went away, and when. */
  left: Ref<{ at: number; when: number } | undefined>
}
let notes: Notes | undefined

/** The free notes of the pilot: the same ones in every flight, until the pilot erases them. */
export function useScratchpad(): Notes {
  if (notes) return notes
  let kept = ''
  try {
    kept = localStorage.getItem(KEY) ?? ''
  } catch {
    // Storage blocked by the browser: the notes last as long as the page.
  }
  const text = ref(kept)
  watch(text, (now) => {
    try {
      localStorage.setItem(KEY, now)
    } catch {
      // Same as above.
    }
  }, { flush: 'sync' })
  const choice = useStored('scratchpad-box', ['closed', 'open'])
  const open = ref(choice.value === 'open')
  watch(open, (now) => (choice.value = now ? 'open' : 'closed'), { flush: 'sync' })
  return (notes = { text, open, left: ref() })
}
