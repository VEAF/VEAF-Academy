import { computed } from 'vue'
import { soundOf } from '../audio/lines'
import { usePlayer } from '../audio/player'
import type { Scenario } from '../exercise/scenario'
import type { Said } from '../exercise/session'

export type Player = Pick<ReturnType<typeof usePlayer>, 'voices' | 'failed' | 'play' | 'autoPlay' | 'beep' | 'stop'>

/**
 * The two radios of the pilot. On the frequency of their flight, a low tone comes first and the voice has no radio
 * effect: nobody takes one frequency for the other. A new message stops the one before it, on both.
 */
export function useVoices(s: Scenario, common: Player = usePlayer(), flight: Player = usePlayer({ clean: true })) {
  let turn = 0
  function stop() {
    turn++
    common.stop()
    flight.stop()
  }
  /** Resolves to true once it has been heard to its end. `auto`: it starts on its own, so it is silent without the voices. */
  async function hear(said: Said, auto = false): Promise<boolean> {
    stop()
    const mine = turn
    const player = said.flight ? flight : common
    if (said.flight) await player.beep('flight')
    if (mine !== turn) return false
    return auto ? player.autoPlay([soundOf(s, said)]) : player.play([soundOf(s, said)])
  }
  return { common, voices: common.voices, failed: computed(() => common.failed.value || flight.failed.value), hear, beep: () => flight.beep('flight'), stop }
}
