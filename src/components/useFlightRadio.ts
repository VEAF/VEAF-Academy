import { onBeforeUnmount, watch } from 'vue'
import { soundOf } from '../audio/lines'
import { usePlayer } from '../audio/player'
import type { Scenario } from '../exercise/scenario'
import type { Said } from '../exercise/session'

/** A message older than that, in seconds of flight, was not said just now: the pilot has moved in the film. */
const JUST_NOW_S = 2

/**
 * The second radio: the frequency of the pilot's flight. It has its own player, so it is heard over the common
 * frequency. A low tone comes first, and the voice has no radio effect: nobody takes one frequency for the other.
 * `now`: the messages and the second of flight, or nothing while the pilot looks at the past. `fast`: only the tone.
 */
export function useFlightRadio(s: Scenario, now: () => { log: readonly Said[]; t: number } | undefined, fast: () => boolean = () => false) {
  const player = usePlayer({ clean: true })
  const play = (said: Said) => player.play([soundOf(s, said)])
  watch(
    () => now()?.log.findLast((x) => x.flight),
    async (said, before) => {
      if (!said) return player.stop()
      if (said === before || now()!.t - said.t > JUST_NOW_S) return
      await player.beep('flight')
      if (player.voices.value && !fast()) void play(said)
    },
  )
  onBeforeUnmount(player.stop)
  return { play }
}
