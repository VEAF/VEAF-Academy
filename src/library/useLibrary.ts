import { ref, shallowRef } from 'vue'
import { publishExercise, readExercises, Refusal } from '../account/client'
import { useAccount } from '../account/useAccount'
import { readScenario, Refused, writeScenario, type ScenarioFile } from '../scenario/format'

/** What an instructor has published. `refused`: why this version of the app cannot read it. */
export type Exercise = { id: number; /** Nobody, once the account is deleted. */ author: string | null; mine: boolean } & ({ file: ScenarioFile; refused?: undefined } | { file?: undefined; refused: string })

/** The answer of the service. The scenarios are read like files from anywhere: the app may have changed since. */
export function toExercises(answer: unknown): Exercise[] {
  if (!Array.isArray(answer)) throw new Refusal('unavailable')
  return answer.map(({ id, author, mine, scenario }: Record<string, unknown>) => {
    const about = { id: Number(id), author: typeof author === 'string' ? author : null, mine: mine === true }
    try {
      return { ...about, file: readScenario(scenario) }
    } catch (error) {
      if (error instanceof Refused) return { ...about, refused: error.message }
      throw error
    }
  })
}

const exercises = shallowRef<Exercise[]>([])
/** `waiting`: nobody knows yet. `failed`: no service, or no answer. */
const state = ref<'waiting' | 'ready' | 'failed'>('waiting')
/** An older answer must not replace a newer one. */
let asked = 0

/** Reads the list again. When the service does not answer, the one on screen stays. */
async function load(): Promise<void> {
  const { offer, pending } = useAccount()
  const turn = ++asked
  state.value = 'waiting'
  if (pending.value) return
  if (!offer.value) {
    exercises.value = []
    state.value = 'failed'
    return
  }
  try {
    const found = toExercises(await readExercises())
    if (turn !== asked) return
    exercises.value = found
    state.value = 'ready'
  } catch {
    if (turn === asked) state.value = 'failed'
  }
}

/** Gives the scenario to everybody. `id`: in place of this exercise. Gives the number of the exercise. */
async function publish(file: ScenarioFile, id?: number): Promise<number> {
  const made = await publishExercise(JSON.parse(writeScenario(file)), id)
  await load()
  return made
}

export const useLibrary = () => ({ exercises, state, load, publish })
/** Do they say the same thing? */
export const isSame = (a: ScenarioFile, b: ScenarioFile) => writeScenario(a) === writeScenario(b)
