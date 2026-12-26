import { computed, onScopeDispose, shallowRef, watch } from 'vue'
import type { Sound } from '../audio/lines'
import { justSaid } from '../exercise/heard'
import type { Scenario } from '../exercise/scenario'
import type { Said } from '../exercise/session'
import { useVoices } from './useVoices'

/**
 * The sentences of the step by step mode: each new message of the radio log is heard, one after the other. Nothing covers
 * nor cuts a sentence. `now`: the log and the second of flight, or nothing while the pilot looks at another moment.
 */
export function useExchange(s: Scenario, now: () => { log: readonly Said[]; t: number } | undefined, radios = useVoices(s)) {
  const { voices, common } = radios
  /** The one that is heard, then those that wait for its end. */
  const queue = shallowRef<readonly Said[]>([])
  /** Those that could not be played since the last silence: the pilot has to read them. */
  const unheard = shallowRef<readonly Said[]>([])
  let turn = 0
  let aloud = false
  const waiting: (() => void)[] = []

  function silence() {
    for (const go of waiting.splice(0)) go()
  }
  function stop() {
    turn++
    queue.value = []
    radios.stop()
    silence()
  }
  async function goOn() {
    const mine = turn
    unheard.value = []
    for (let said = queue.value[0]; said; said = queue.value[0]) {
      const heard = await radios.hear(said, true)
      if (mine !== turn) return
      if (!heard && voices.value) unheard.value = [...unheard.value, said]
      queue.value = queue.value.slice(1)
    }
    silence()
  }
  watch(
    () => now()?.log,
    (log, before) => {
      if (!log) return stop()
      // Back from another moment: nothing has just been said.
      if (!before) return
      if (log.length < before.length) stop()
      const fresh = justSaid(before, log, now()!.t, aloud)
      if (log.length > before.length) aloud = false
      if (!fresh.length) return
      if (!voices.value) return void (fresh.some((x) => x.flight) && radios.beep())
      const quiet = !queue.value.length
      queue.value = [...queue.value, ...fresh]
      if (quiet) void goOn()
    },
    { flush: 'sync' },
  )
  onScopeDispose(stop)

  /** On demand, once nobody talks any more. A message of the flight cuts it. */
  async function play(sounds: Sound[]): Promise<boolean> {
    const mine = turn
    if (queue.value.length) await new Promise<void>((resolve) => waiting.push(resolve))
    return mine === turn && !queue.value.length && common.play(sounds)
  }
  return {
    onAir: computed(() => queue.value[0]),
    /** Another aircraft talks, or is about to: what the pilot has to do waits. */
    othersTalk: computed(() => queue.value.some((x) => x.who === 'other')),
    unheard,
    failed: radios.failed,
    /** The pilot has said aloud the message they are about to pass. */
    saidAloud: () => void (aloud = true),
    stop,
    /** A message of the log again. Never over a sentence of the flight. */
    listen: (said: Said) => void (!queue.value.length && radios.hear(said)),
    /** For the sentences to choose from: the same frequency, in turn. */
    player: { ...common, play, autoPlay: async (sounds: Sound[]) => voices.value && play(sounds), stop: () => void (!queue.value.length && common.stop()) },
  }
}
