/** The results of exams that the service has not taken yet. They stay in the browser, and go at the next occasion. */
import { shallowRef } from 'vue'
import { finishAttempt, Refusal } from '../account/client'
import { type Mark } from './format'

interface Unsent extends Mark {
  /** The account that flew: nobody else may send it. */
  account: number
  attempt: number
}
const KEY = 'veaf-academy.exam-results'
/** For a browser that keeps nothing: it lasts as long as the page. */
let memory: Unsent[] = []
let isBlocked = false

const isUnsent = (x: unknown): x is Unsent => {
  const { account, attempt, right, total, stopped } = (x ?? {}) as Record<string, unknown>
  return [account, attempt, right, total].every((n) => Number.isInteger(n)) && typeof stopped === 'boolean'
}
function read(): Unsent[] {
  if (isBlocked) return memory
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(kept) ? kept.filter(isUnsent) : []
  } catch (error) {
    return error instanceof SyntaxError ? [] : memory
  }
}
function write(list: Unsent[]) {
  memory = list
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list))
    else localStorage.removeItem(KEY)
    isBlocked = false
  } catch {
    isBlocked = true
  }
}

/** Trying again would change nothing. */
const final = ['gone', 'already-finished', 'invalid']
/** The attempts whose result has not gone, for the page. */
export const unsent = shallowRef<readonly number[]>(read().map((x) => x.attempt))
const tell = () => (unsent.value = read().map((x) => x.attempt))

/** Before anything else: the page may close at once. */
export function keepMark(account: number, attempt: number, { right, total, stopped }: Mark) {
  write([...read().filter((x) => x.attempt !== attempt), { account, attempt, right, total, stopped }])
  tell()
}

/** One after the other: two tries at the same time would send twice. */
let turn: Promise<void> = Promise.resolve()
export const sendMarks = (account: number): Promise<void> => (turn = turn.then(async () => {
  for (const { attempt, right, total, stopped } of read().filter((x) => x.account === account)) {
    try {
      await finishAttempt(account, attempt, { right, total, stopped })
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      if (!final.includes(error.code)) break
    }
    write(read().filter((x) => x.attempt !== attempt))
  }
  tell()
}))
