import { format, ui } from '../ui'

/**
 * What the pilot does with a key, and the key it has at first. A key is what it writes, in small letters: on
 * a French keyboard, `a` is where an American one has its Q.
 */
export const defaultKeys = { talk: 'r', other: 't', send: 'enter', fast5: 'a', fast10: 'z', fast20: 'e', keep10: 'f', pause: 'p', close: 'escape', undo: 'backspace' }
export type Action = keyof typeof defaultKeys
export type Keys = Record<Action, string>
export const actions = Object.keys(defaultKeys) as Action[]

type Pressed = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>

/** The keys of the Scratchpad in DCS: the same here, and they do not change. */
export const opensScratchpad = (event: Pick<Pressed, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>) =>
  event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey && event.key.toLowerCase() === 'x'

/** The key of an event, to compare with those of the pilot. */
export const keyOf = ({ key }: Pick<KeyboardEvent, 'key'>) => key.toLowerCase()

/** The keys without a character that a pilot may use, with their names. The others belong to the browser or to the page. */
const names: Record<string, string> = ui.settings.keyNames

/** False for a key that has another job: the browser, the system, the time bar, a button, or a label. */
export const isUsable = (key: string) => Object.hasOwn(names, key) || (key.length === 1 && !/[\s\d]/.test(key) && key === key.toLowerCase())

/** The key the pilot wants, or nothing if it cannot be used. */
export function usableKey(event: Pressed): string | undefined {
  if (event.ctrlKey || event.altKey || event.metaKey) return undefined
  // The digits place the labels: with the shift key or not, and it is not the same on each keyboard.
  if (/^(?:Digit|Numpad)\d$/.test(event.code)) return undefined
  const key = keyOf(event)
  // Only a letter is the same key with and without the shift key.
  if (event.shiftKey && !/^\p{L}$/u.test(key)) return undefined
  return isUsable(key) ? key : undefined
}

/**
 * The key of each label or sentence, in order: 1 to 9, 0 for the tenth one, then letters that the pilot does not
 * use. Not « 11 »: one key press is one label.
 */
export const placeKeys = (keys: Keys): string[] => [...'1234567890', ...[...'bnvcxwqsd'].filter((x) => !actions.some((a) => keys[a] === x))]

/** Which label does this key place? -1 for none. */
export function placeOf(event: Pick<Pressed, 'key' | 'code'>, keys: Keys): number {
  // `code` for the digits: on a French keyboard, one of the top row needs the shift key.
  return placeKeys(keys).indexOf(/^(?:Digit|Numpad)(\d)$/.exec(event.code)?.[1] ?? keyOf(event))
}

/** Who already has this key? */
export const ownerOf = (keys: Keys, key: string, besides: Action) => actions.find((x) => x !== besides && keys[x] === key)

export const keyName = (key: string) => names[key] ?? key.toUpperCase()

/** Fills `{talk}`, `{send}`... in a text with the names of the keys. */
export const withKeys = (text: string, keys: Keys) =>
  format(text, Object.fromEntries(actions.map((x) => [x, keyName(keys[x])])))
