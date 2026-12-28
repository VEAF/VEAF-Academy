import { computed, ref, shallowRef } from 'vue'
import { useStored } from '../components/useStored'
import { cleanComment, keyOf, readReview, reviewOf, type Change, type Place } from './format'
import { standingOf, type Find, type Piece } from './places'

/** The review of an instructor: whether it is on, and their changes. They stay in this browser until the instructor sends the file. */
const KEY = 'veaf-academy.review-changes'

const mode = useStored('review', ['off', 'on'])
const on = computed({ get: () => mode.value === 'on', set: (x) => (mode.value = x ? 'on' : 'off') })
const changes = shallowRef<readonly Change[]>([])
/** The browser refuses to keep them: they are lost with the page. */
const unsaved = ref(false)

function read() {
  try {
    const kept = readReview(localStorage.getItem(KEY) ?? '')
    changes.value = 'review' in kept ? kept.review.changes : []
  } catch {
    changes.value = [] // Storage blocked by the browser: the changes last as long as the page.
  }
}
function save(next: readonly Change[]) {
  changes.value = next
  try {
    if (next.length) localStorage.setItem(KEY, JSON.stringify(reviewOf(__COMMIT__, next)))
    else localStorage.removeItem(KEY)
    unsaved.value = false
  } catch {
    unsaved.value = true
  }
}
read()
// Another tab has written: this one must not put its old list back.
if (typeof window !== 'undefined') window.addEventListener('storage', (event) => event.key === KEY && read())

const byKey = computed(() => new Map(changes.value.map((x) => [keyOf(x), x])))
const changeOf = (place: Place, raw: string, at: { lesson: string; card: number }) => byKey.value.get(keyOf({ ...place, ...at, before: raw }))
/** Out of the review, the app shows its own texts. A change of a text that is no longer the same is not shown. */
const find: Find = ({ place, raw }, at) => {
  const change = on.value ? changeOf(place, raw, at) : undefined
  return change?.before === raw ? change : undefined
}

/** What the window of the changes has to write. */
export interface Asked {
  lesson: string
  card: number
  title: string
  texts: { label: string; piece: Piece }[]
  /** A sentence with a voice. */
  spoken?: boolean
}
const asked = shallowRef<Asked>()
/** The window of the review, over the page. */
const listOpen = ref(false)

/** Puts these changes in the place of the ones of the same texts. */
function put(next: readonly Change[], gone: readonly string[] = []) {
  const all = new Map(byKey.value)
  for (const key of gone) all.delete(key)
  for (const x of next) all.set(keyOf(x), x)
  save([...all.values()])
}
/** What is written in the window. One comment for all its texts: it goes with the first one that changes, or else with the first one. */
function write({ lesson, card, texts }: Asked, after: readonly string[], comment: string) {
  const said = cleanComment(comment)
  const changed = texts.map(({ piece }, i) => after[i] !== piece.raw)
  const commented = said ? Math.max(changed.indexOf(true), 0) : -1
  const made = texts.map(({ piece }, i): Change => ({
    ...piece.place, lesson, card, before: piece.raw, ...(changed[i] && { after: after[i]! }), ...(i === commented && { comment: said }),
  }))
  put(made.filter((x) => x.after !== undefined || x.comment), made.map(keyOf))
}
const remove = (change: Change) => save(changes.value.filter((x) => keyOf(x) !== keyOf(change)))
const clear = () => save([])

/** The other changes of a file: `same` are already here, `clashing` would take the place of other ones. */
export function compare(incoming: readonly Change[]) {
  const here = (x: Change) => byKey.value.get(keyOf(x))
  const isSame = (x: Change, y: Change) => x.before === y.before && x.after === y.after && x.comment === y.comment
  return {
    fresh: incoming.filter((x) => !here(x)),
    clashing: incoming.filter((x) => here(x) && !isSame(x, here(x)!)),
    same: incoming.filter((x) => here(x) && isSame(x, here(x)!)),
  }
}

export const useReview = () => ({ on, changes, unsaved, asked, listOpen, find, changeOf, standingOf, write, put, remove, clear, compare })
