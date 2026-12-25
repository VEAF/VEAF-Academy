import { onBeforeUnmount, watch } from 'vue'
import { soundOf, soundOfLabels } from '../audio/lines'
import { usePlayer } from '../audio/player'
import type { Scenario } from '../exercise/scenario'
import type { Said } from '../exercise/session'

/** A message older than that, in seconds of flight, was not said just now: the pilot has moved in the film. */
const JUST_NOW_S = 2

/**
 * The second radio: the frequency of the pilot's flight. It has its own player, so it is heard over the common
 * frequency. A low tone comes first, and the voice has no radio effect: nobody takes one frequency for the other.
 * `now`: the messages and the second of flight, or nothing while the pilot looks at the past, or has stopped the time. `fast`: only the tone.
 */
export function useFlightRadio(s: Scenario, now: () => { log: readonly (Said & { parts?: string[] })[]; t: number } | undefined, fast: () => boolean = () => false) {
  const player = usePlayer({ clean: true })
  const play = (said: Said & { parts?: string[] }) => player.play([said.parts ? soundOfLabels(s, said.parts) : soundOf(s, said)])
  /** Changes when the pilot moves in the film, or leaves: a voice must not start after its tone then. */
  let hearing = 0
  const stop = () => {
    hearing++
    player.stop()
  }
  watch(
    () => now()?.log.findLast((x) => x.flight),
    async (said, before) => {
      if (!said) return stop()
      if (said === before || now()!.t - said.t > JUST_NOW_S) return
      const mine = ++hearing
      await player.beep('flight')
      if (mine === hearing && player.voices.value && !fast()) void play(said)
    },
  )
  onBeforeUnmount(stop)
  /** What the pilot says there, in the step by step mode. Resolves to true once it has been heard. */
  async function say(said: Pick<Said, 'who' | 'text'>[]): Promise<boolean> {
    const mine = ++hearing
    await player.beep('flight')
    return mine === hearing && player.autoPlay(said.map((x) => soundOf(s, x)))
  }
  return { play, say, stop }
}
