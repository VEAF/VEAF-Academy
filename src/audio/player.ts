import { ref, watch } from 'vue'
import { soundFile, type SpokenLine } from './lines'

/** Plays one or more sentences in a row. Starting a new one stops the previous one. */
export function usePlayer() {
  const enabled = ref(true)
  const effect = ref(true)
  const failed = ref(false)
  let current: HTMLAudioElement | undefined
  let run = 0

  function stop() {
    run++
    current?.pause()
    current = undefined
  }

  /** Resolves to true when everything has been heard, to false when it was stopped or failed. */
  async function play(lines: SpokenLine[]): Promise<boolean> {
    stop()
    const mine = run
    failed.value = false
    for (const line of lines) {
      const audio = new Audio(`${import.meta.env.BASE_URL}audio/${soundFile(line, effect.value)}`)
      current = audio
      try {
        await audio.play()
        await new Promise<void>((resolve, reject) => {
          audio.onended = audio.onpause = () => resolve()
          audio.onerror = () => reject(audio.error)
          // A sound that stalls must not hold the exercise: no sentence lasts that long.
          setTimeout(resolve, 20_000)
        })
      } catch (error) {
        // A sound stopped on purpose also ends up here.
        if (mine === run) {
          failed.value = true
          console.warn('Sound not played', error)
        }
        return false
      }
      if (mine !== run) return false
    }
    return true
  }

  // Unticking the box also silences the sentence being said.
  watch(enabled, (on) => {
    if (!on) stop()
  })

  /** For the sounds that start on their own: silent when the pilot turned them off. */
  async function autoPlay(lines: SpokenLine[]): Promise<boolean> {
    if (enabled.value && lines.length) return play(lines)
    stop()
    return false
  }

  return { enabled, effect, failed, play, autoPlay, stop }
}
