/** An exam: an exercise of the library, with a way to talk and a mark to reach. The service keeps the results: see `server/accounts/exams.py`. */
import { Refusal } from '../account/client'

export const examLevels = ['choose', 'compose'] as const
export interface Exam {
  level: (typeof examLevels)[number]
  /** Of right messages, to pass. */
  percent: number
}
/** What the report counts. `stopped`: the pilot went on without a clearance. */
export interface Mark {
  right: number
  total: number
  stopped: boolean
}
export interface ExamResult extends Exam {
  id: number
  pilot: string
  title: string
  /** Of the exercise: it goes up with each change. */
  version: number
  /** Of the draw. */
  number: number
  started: string
  state: 'passed' | 'failed' | 'unfinished'
  right: number | null
  total: number | null
  stopped: boolean
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null
const isLevel = (x: unknown): x is Exam['level'] => examLevels.some((level) => level === x)
export const isPercent = (x: unknown): x is number => Number.isInteger(x) && Number(x) >= 1 && Number(x) <= 100
/** Nothing, when the exercise is no exam, or one that this version of the app does not know. */
export const readExam = (x: unknown): Exam | undefined => (isObject(x) && isLevel(x.level) && isPercent(x.percent) ? { level: x.level, percent: x.percent } : undefined)

/** The same rule as the service, which has the last word: the pilot knows at once, even when it does not answer. */
export const isPassed = ({ right, total, stopped }: Mark, { percent }: Exam) => !stopped && total > 0 && right * 100 >= percent * total

/** `count`: how many there are in all. The list may hold only the last ones. */
export function readResults(answer: unknown): { count: number; results: ExamResult[] } {
  if (!isObject(answer) || typeof answer.count !== 'number' || !Array.isArray(answer.results)) throw new Refusal('unavailable')
  return { count: answer.count, results: answer.results as ExamResult[] }
}
