import { computed, ref, shallowRef } from 'vue'
import { startAttempt } from '../account/client'
import { useAccount } from '../account/useAccount'
import type { Exercise } from '../library/useLibrary'
import type { ScenarioFile } from '../scenario/format'
import type { Exam, Mark } from './format'
import { keepMark, sendMarks, unsent } from './unsent'

/** An exam that has begun: the service has written it down. */
export interface Official {
  attempt: number
  /** Who flies, whatever happens to the account meanwhile. */
  account: number
  exam: Exam
  file: ScenarioFile
  number: number
  /** Once the flight is over. */
  mark?: Mark
}

const official = shallowRef<Official>()
const isSending = ref(false)
const state = computed(() => (isSending.value ? 'sending' : official.value && unsent.value.includes(official.value.attempt) ? 'kept' : 'sent'))

/** Throws the refusal of the service. Without an answer from it, there is no exam. */
async function begin({ id, version, exam, file }: Exercise): Promise<Official> {
  const account = useAccount().account.value
  if (!exam || !file || !account) throw new Error('not an exam to take')
  const made = await startAttempt(id, version, exam)
  return { attempt: made.id, number: made.number, account: account.id, exam, file }
}
async function send(account: number) {
  isSending.value = true
  await sendMarks(account).finally(() => (isSending.value = false))
}
/** The flight is over. It counts once. */
function finish(mark: Mark) {
  const now = official.value
  if (!now || now.mark) return
  official.value = { ...now, mark }
  keepMark(now.account, now.attempt, mark)
  void send(now.account)
}

export const useExam = () => ({ official, state, begin, finish, send })
