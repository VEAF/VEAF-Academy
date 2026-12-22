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

  async function play(lines: SpokenLine[]) {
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
        })
      } catch (error) {
        // A sound stopped on purpose also ends up here.
        if (mine === run) {
          failed.value = true
          console.warn('Sound not played', error)
        }
        return
      }
      if (mine !== run) return
    }
  }

  // Unticking the box also silences the sentence being said.
  watch(enabled, (on) => {
    if (!on) stop()
  })

  /** For the sounds that start on their own: silent when the pilot turned them off. */
  const autoPlay = (lines: SpokenLine[]) => (enabled.value && lines.length ? play(lines) : stop())

  return { enabled, effect, failed, play, autoPlay, stop }
}
