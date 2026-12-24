import { ref, toRefs, watch } from 'vue'
import { useSettings } from '../settings/useSettings'
import { soundFile, type Sound, type SpokenLine } from './lines'
import { playBeep, playParts } from './parts'

/** A sound that stalls must not hold the exercise: no sentence lasts that long. */
const LONGEST_MS = 20_000
const tooLong = () => new Promise<void>((resolve) => setTimeout(resolve, LONGEST_MS))

// The same ones as on the screen of the settings.
const { sound: enabled, radioEffect: effect } = toRefs(useSettings())

/** Plays one or more sentences in a row. Starting a new one stops the previous one. */
export function usePlayer() {
  const failed = ref(false)
  let stopCurrent: (() => void) | undefined
  let run = 0

  function stop() {
    run++
    stopCurrent?.()
    stopCurrent = undefined
  }

  async function playWhole(line: SpokenLine) {
    const audio = new Audio(`${import.meta.env.BASE_URL}audio/${soundFile(line, effect.value)}`)
    stopCurrent = () => audio.pause()
    await audio.play()
    await new Promise<void>((resolve, reject) => {
      audio.onended = audio.onpause = () => resolve()
      audio.onerror = () => reject(audio.error)
      void tooLong().then(resolve)
    })
  }

  /** Resolves to true when everything has been heard, to false when it was stopped or failed. */
  async function play(sounds: Sound[]): Promise<boolean> {
    stop()
    const mine = run
    failed.value = false
    for (const sound of sounds) {
      try {
        if ('parts' in sound) {
          const files = sound.parts.map((x) => soundFile(x, effect.value))
          const played = playParts(files, effect.value, (stopParts) => {
            // Stopped while the labels were loading.
            if (mine === run) stopCurrent = stopParts
            else stopParts()
          })
          await Promise.race([played, tooLong()])
        } else await playWhole(sound)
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
  async function autoPlay(sounds: Sound[]): Promise<boolean> {
    if (enabled.value && sounds.length) return play(sounds)
    stop()
    return false
  }

  /** In place of a sentence that is not played. */
  function beep() {
    if (enabled.value) playBeep().catch((error: unknown) => console.warn('Beep not played', error))
  }

  return { enabled, effect, failed, play, autoPlay, beep, stop }
}
