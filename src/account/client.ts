/** The service that keeps the accounts. It is optional: see `server/`. */
import type { Exam, Mark } from '../exam/format'

export interface Account {
  id: number
  name: string
  admin: boolean
  /** May publish exercises. Absent from an older service. */
  instructor?: boolean
  /** Comes in with Discord: no password. */
  discord: boolean
  /** The saved settings, to read with `readSettings`. `null`: none yet. */
  settings: unknown
}
/** What the service offers to somebody who has no account. */
export interface Offer {
  discord: boolean
  /** Is there a place left for a public sign-up? */
  places: boolean
  /** Does it send the remarks of the pilots? Absent from an older service. */
  feedback?: boolean
}
export interface Session extends Offer {
  account: Account | null
}

export type Origin = 'public' | 'veaf' | 'link' | 'admin'
export interface Overview {
  places: number
  taken: number
  users: { id: number; name: string; origin: Origin; admin: boolean; instructor: boolean; password: boolean; created: string; lastLogin: string }[]
  invites: { id: number; label: string; uses: number; maxUses: number; expires: string }[]
}

/** A refusal of the service, with its code. `unavailable`: no service, or not an answer from it. */
export class Refusal extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null

/** The account on screen. Another tab may have logged in to another one: the service then refuses. */
let shown: number | undefined
export const setShown = (id?: number) => (shown = id)

/** `anonymous`: neither the cookie nor the number of the account go with it. */
async function ask(method: string, path: string, body?: unknown, anonymous = false, as = shown): Promise<unknown> {
  let answer: Response
  let content: unknown
  try {
    answer = await fetch(`${import.meta.env.BASE_URL}api/${path}`, {
      method,
      signal: AbortSignal.timeout(10_000),
      ...(anonymous && { credentials: 'omit' as const }),
      // The last change of a pilot who closes the page is still sent. The browser refuses a large body with it.
      keepalive: method === 'PUT' && JSON.stringify(body).length < 30_000,
      headers: {
        ...(as !== undefined && !anonymous && { 'X-Academy-Account': String(as) }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    content = answer.status === 204 ? undefined : await answer.json()
  } catch {
    throw new Refusal('unavailable')
  }
  if (answer.ok) return content
  throw new Refusal(isObject(content) && typeof content.code === 'string' ? content.code : 'unavailable')
}

/** Without the service, any web server may answer here, with a page or with nothing. */
export function isSession(x: unknown): x is Session {
  return isObject(x) && typeof x.discord === 'boolean' && typeof x.places === 'boolean' && (x.account === null || (isObject(x.account) && typeof x.account.id === 'number' && typeof x.account.name === 'string'))
}

export async function readSession(): Promise<Session> {
  const answer = await ask('GET', 'session')
  if (!isSession(answer)) throw new Refusal('unavailable')
  return answer
}

export const logIn = (name: string, password: string) => ask('POST', 'login', { name, password }) as Promise<Account>
export const signUp = (name: string, password: string, invite?: string) => ask('POST', 'sign-up', { name, password, invite }) as Promise<Account>
export const changePassword = (token: string, password: string) => ask('POST', 'password', { token, password }) as Promise<Account>
export const logOut = () => ask('POST', 'logout')
export const deleteAccount = () => ask('DELETE', 'account')
export const saveSettings = (settings: object) => ask('PUT', 'account/settings', settings)
/** The progress of the account `id`, whatever the page shows by then: the service refuses if the cookie is another one's. */
export async function readAccountProgress(id: number): Promise<{ revision: number; progress: unknown }> {
  const answer = await ask('GET', 'account/progress', undefined, false, id)
  if (!isObject(answer) || typeof answer.revision !== 'number') throw new Refusal('unavailable')
  return { revision: answer.revision, progress: answer.progress }
}
/** `revision`: the one that was read. `stale`: another device has saved since. */
export const saveAccountProgress = (id: number, revision: number, progress: object) => ask('PUT', 'account/progress', { revision, progress }, false, id)
export const sendFeedback = (feedback: object) => ask('POST', 'feedback', feedback, true)
export const discordUrl = `${import.meta.env.BASE_URL}api/discord/start`

/** With or without an account. Nothing in it is checked here: see `useLibrary.ts`. */
export const readExercises = () => ask('GET', 'exercises')
/** `id`: in place of this exercise. Gives the number of the exercise. */
export async function publishExercise(scenario: object, id?: number): Promise<number> {
  const answer = await ask(id === undefined ? 'POST' : 'PUT', id === undefined ? 'exercises' : `exercises/${id}`, { scenario })
  if (id !== undefined) return id
  if (!isObject(answer) || typeof answer.id !== 'number') throw new Refusal('unavailable')
  return answer.id
}
export const withdrawExercise = (id: number) => ask('DELETE', `exercises/${id}`)
/** Nothing: the exercise is no longer an exam. */
export const setExam = (id: number, exam?: Exam) => (exam ? ask('PUT', `exercises/${id}/exam`, exam) : ask('DELETE', `exercises/${id}/exam`))

/** The service writes the attempt down, and draws the number of its flight. `changed`: the exam is no longer what the pilot has read. */
export async function startAttempt(exercise: number, version: number, { level, percent }: Exam): Promise<{ id: number; number: number }> {
  const answer = await ask('POST', 'exams/attempts', { exercise, version, level, percent })
  if (!isObject(answer) || typeof answer.id !== 'number' || typeof answer.number !== 'number') throw new Refusal('unavailable')
  return { id: answer.id, number: answer.number }
}
/** For the account `as`, whatever the page shows by then. The same mark may be sent again. */
export const finishAttempt = (as: number, attempt: number, mark: Mark) => ask('PUT', `exams/attempts/${attempt}`, mark, false, as)
/** `all`: of every pilot, for the instructors. */
export const readExams = (all: boolean) => ask('GET', `exams/${all ? 'all' : 'mine'}`)

export const readOverview = () => ask('GET', 'admin') as Promise<Overview>
export const setPlaces = (places: number) => ask('PUT', 'admin/places', { places })
export const addInvite = (label: string, days: number, uses: number) => ask('POST', 'admin/invites', { label, days, uses }) as Promise<{ url: string }>
export const cancelInvite = (id: number) => ask('DELETE', `admin/invites/${id}`)
export const deleteUser = (id: number) => ask('DELETE', `admin/users/${id}`)
export const setInstructor = (id: number, instructor: boolean) => ask('PUT', `admin/users/${id}/instructor`, { instructor })
export const passwordLink = (id: number) => ask('POST', `admin/users/${id}/password`) as Promise<{ url: string }>
