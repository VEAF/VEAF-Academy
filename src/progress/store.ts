/**
 * Where the progress is kept, and how it reaches the account.
 *
 * In the browser, the progress made without an account is apart from the one of each account. Nothing goes from the first
 * to an account without the pilot saying so: the computer may be shared. What an account did and could not send stays
 * under its own name, shown only when it is logged in again.
 */
import { shallowRef } from 'vue'
import { readAccountProgress, Refusal, saveAccountProgress } from '../account/client'
import { lessons } from '../data'
import type { Outcome } from './results'
import { roleOf } from './role'
import { emptyProgress, entryOf, fitting, isEmpty, latestAt, merge, readProgress, record, startAgain, writeProgress, type Attempt, type Entry, type Progress } from './progress'

export interface Owner {
  id: number
  name: string
}

/** Without an account. */
export const ANONYMOUS_KEY = 'veaf-academy.progress'
export const accountKey = ({ id, name }: Owner) => `${ANONYMOUS_KEY}.account-${id}-${name}`
/** For each account that said no: the date of the last thing done without an account, at that time. */
export const APART_KEY = `${ANONYMOUS_KEY}.apart`
/** How often a save that lost against another device is made again. */
const TRIES = 4

const renames = new Map(Object.values(lessons).flatMap(({ id, formerIds = [] }) => formerIds.map((x) => [x, id] as const)))

/** What the browser did not take (storage blocked, or full): it lasts as long as the page. `null`: removed. */
const memory = new Map<string, string | null>()
function readText(key: string): string | null {
  if (memory.has(key)) return memory.get(key)!
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function writeText(key: string, text: string | null) {
  try {
    if (text === null) localStorage.removeItem(key)
    else localStorage.setItem(key, text)
    memory.delete(key)
  } catch {
    memory.set(key, text)
  }
}

function parse(text: string | null): unknown {
  try {
    return JSON.parse(text ?? 'null')
  } catch {
    return undefined
  }
}

/** `synced`: what the account was last known to hold, as written. Absent: not known. */
interface Kept {
  data: Progress | 'newer'
  synced?: string
}

function read(key: string): Kept {
  const saved = parse(readText(key))
  const { data, synced } = (typeof saved === 'object' && saved !== null ? saved : {}) as { data?: unknown; synced?: unknown }
  // Without an account, the progress is saved bare.
  return key === ANONYMOUS_KEY
    ? { data: readProgress(saved, renames) }
    : { data: readProgress(data, renames), ...(typeof synced === 'string' && { synced }) }
}

function write(key: string, { data, synced }: Kept) {
  // Written by a later version of the app: this one leaves it alone.
  if (data === 'newer') return
  if (key === ANONYMOUS_KEY) return writeText(key, isEmpty(data) && !data.resetAt ? null : writeProgress(data))
  writeText(key, JSON.stringify({ data, synced }))
}

const known = (data: Progress | 'newer') => (data === 'newer' ? emptyProgress() : data)

let owner: Owner | undefined
const keyNow = () => (owner ? accountKey(owner) : ANONYMOUS_KEY)

/** What is on screen: the progress of the account that is logged in, or the one made without an account. */
const current = shallowRef(known(read(ANONYMOUS_KEY).data))
/** The progress made without an account that the pilot may add to theirs. */
const offered = shallowRef<Progress>()
/** The account has not received the last change, and the last exchange failed. */
const unsent = shallowRef(false)
let failed = false

/** Has the account all of it? A « start again » counts: it has to reach the account too. */
const isSent = ({ data, synced }: Kept) => data === 'newer' || synced === writeProgress(data) || (isEmpty(data) && !data.resetAt)

function refresh() {
  const mine = read(keyNow())
  current.value = known(mine.data)
  unsent.value = failed && owner !== undefined && !isSent(mine)
  const alone = owner && known(read(ANONYMOUS_KEY).data)
  const apart = owner && (parse(readText(APART_KEY)) as Record<string, number> | null)?.[accountKey(owner)]
  // What the pilot had already forgotten with « start again » would add nothing.
  offered.value = alone && !isEmpty(alone) && latestAt(alone) > Math.max(apart ?? 0, known(mine.data).resetAt) ? alone : undefined
}

/** Changes what is kept under this key. Read again first: another tab may have written since. */
function change(key: string, how: (data: Progress) => Progress) {
  const kept = read(key)
  if (kept.data === 'newer') return
  write(key, { ...kept, data: fitting(how(kept.data)) })
  refresh()
}

/** The service no longer takes this account for the one of the page: whoever keeps the session looks again. */
let onRefused = () => {}
export const whenRefused = (handler: () => void) => void (onRefused = handler)

/** One exchange with the service after the other. */
let exchanges: Promise<void> = Promise.resolve()

async function exchange(of: Owner) {
  const key = accountKey(of)
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const { revision, progress } = await readAccountProgress(of.id)
    const theirs = readProgress(progress, renames)
    // Written by a later version of the app: nothing is sent.
    if (theirs === 'newer') return
    // Read after the answer: what was done meanwhile is in it.
    const mine = read(key)
    if (mine.data === 'newer') return
    const both = fitting(merge(mine.data, theirs))
    const synced = writeProgress(theirs)
    write(key, { data: both, synced })
    refresh()
    const text = writeProgress(both)
    if (text === synced) return
    try {
      await saveAccountProgress(of.id, revision, both)
    } catch (error) {
      if (error instanceof Refusal && error.code === 'stale') continue
      throw error
    }
    write(key, { data: known(read(key).data), synced: text })
    refresh()
    return
  }
  throw new Refusal('stale')
}

/** Sends what the account does not have, and takes what it has. A failure changes nothing: the next one tries again. */
export function syncProgress(): Promise<void> {
  const of = owner
  if (!of) return Promise.resolve()
  const tried = (ok: boolean) => {
    failed = !ok
    refresh()
  }
  return (exchanges = exchanges.then(() => exchange(of)).then(() => tried(true), (error) => {
    tried(false)
    if (error instanceof Refusal && (error.code === 'other-account' || error.code === 'logged-out') && owner?.id === of.id) onRefused()
  }))
}

/** Who is logged in. `undefined`: nobody, or nobody knows. */
export function setProgressOwner(pilot: Owner | undefined): Promise<void> {
  owner = pilot && { id: pilot.id, name: pilot.name }
  failed = false
  refresh()
  return syncProgress()
}

/** The account is over on this device. Its copy is removed, unless the account does not have all of it yet. */
export function dropProgressOf(of: Owner, deleted = false) {
  const kept = read(accountKey(of))
  // A copy written by a later version of the app stays.
  if (deleted || (kept.data !== 'newer' && isSent(kept))) writeText(accountKey(of), null)
  if (!deleted) return
  const apart = (parse(readText(APART_KEY)) ?? {}) as Record<string, number>
  delete apart[accountKey(of)]
  writeText(APART_KEY, JSON.stringify(apart))
}

/** Whose progress is on screen. A flight keeps it from its beginning: another tab may change the account meanwhile. */
export const progressKey = () => keyNow()

function note(lesson: string, what: (at: number) => Entry, role: string, key: string) {
  change(key, (data) => record(data, lesson, what, Date.now(), role))
  void syncProgress()
}

export const lessonStarted = (lesson: string, role = roleOf(lesson)) => note(lesson, (at) => ({ started: at }), role, keyNow())
export const lessonSeen = (lesson: string, key = keyNow(), role = roleOf(lesson)) => note(lesson, (at) => ({ seen: at }), role, key)

/** A flight of the exercise of this lesson. A part that was not done, without any mistake, says nothing. */
export function lessonFlown(lesson: string, { errors, review, complete }: Outcome, key = keyNow(), role = roleOf(lesson)) {
  if (!complete && !errors) return
  const attempt = (at: number): Attempt => ({ at, errors, review })
  note(lesson, (at) => ({ last: attempt(at), best: attempt(at) }), role, key)
}

/** « Start again »: on every device, once it has reached the account. */
export function forgetProgress() {
  change(keyNow(), (data) => startAgain(data, Date.now()))
  void syncProgress()
}

/** The progress made without an account becomes the one of the pilot. */
export function takeOffered() {
  const of = owner
  if (!of || !offered.value) return
  // Its own « start again » was about what was done without an account: it must not erase the account.
  const alone = { ...offered.value, resetAt: 0 }
  const key = accountKey(of)
  change(key, (data) => merge(data, alone))
  // Removed only once the browser really holds it under the account: not when a later version wrote there, or when it is full.
  const { data } = read(key)
  if (data !== 'newer' && !memory.has(key) && writeProgress(merge(data, alone)) === writeProgress(data)) writeText(ANONYMOUS_KEY, null)
  refresh()
  void syncProgress()
}

/** The pilot says that it is not theirs: it stays where it is, without an account. */
export function leaveOffered() {
  if (!owner || !offered.value) return
  const apart = (parse(readText(APART_KEY)) ?? {}) as Record<string, number>
  writeText(APART_KEY, JSON.stringify({ ...apart, [accountKey(owner)]: latestAt(offered.value) }))
  refresh()
}

export const useProgress = () => ({ progress: current, offered, unsent, entryOf })

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('online', () => void syncProgress())
  // Another tab has flown.
  window.addEventListener('storage', (event) => event.key?.startsWith(ANONYMOUS_KEY) && refresh())
}
