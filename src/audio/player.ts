import { shallowRef, toRefs, watch } from 'vue'
import { noteNoSound } from '../journal/record'
import { useSettings } from '../settings/useSettings'
import { soundAddress, type Sound, type SpokenLine } from './lines'
import { playBeep, playParts, playReceived, setVolume, throughVolume, type Beep } from './parts'
import { troubleOf, type SoundTrouble } from './trouble'
import { askVoice } from './voice'

/** A sound that stalls must not hold the exercise: no sentence lasts that long. */
const LONGEST_MS = 20_000
const tooLong = () => new Promise<void>((resolve) => setTimeout(resolve, LONGEST_MS))

// The same ones as on the screen of the settings.
const { voices, beep: beeps, radioEffect: effect, volume } = toRefs(useSettings())
watch(volume, setVolume, { immediate: true, flush: 'sync' })

/** Plays one or more sentences in a row. Starting a new one stops the previous one. `clean`: never with the radio effect. */
export function usePlayer({ clean = false } = {}) {
  const radio = () => effect.value && !clean
  const failed = shallowRef<SoundTrouble>()
  let stopCurrent: (() => void) | undefined
  let run = 0

  function stop() {
    run++
    stopCurrent?.()
    stopCurrent = undefined
  }

  async function playWhole(line: SpokenLine, mine: number) {
    const audio = new Audio(`${import.meta.env.BASE_URL}audio/${soundAddress(line, radio())}`)
    stopCurrent = () => audio.pause()
    await throughVolume(audio)
    if (mine !== run) return
    await audio.play()
    await new Promise<void>((resolve, reject) => {
      audio.onended = audio.onpause = () => resolve()
      audio.onerror = () => reject(audio.error)
    })
  }

  /** Resolves to true when everything has been heard, to false when it was stopped or failed. */
  async function play(sounds: Sound[]): Promise<boolean> {
    stop()
    const mine = run
    failed.value = undefined
    for (const sound of sounds) {
      try {
        const received = await askVoice(sound, radio())
        if (mine !== run) return false
        // Stopped while the sound was loading.
        const onStart = (stopThis: () => void) => {
          if (mine === run) stopCurrent = stopThis
          else stopThis()
        }
        if (received) await Promise.race([playReceived(received, onStart), tooLong()])
        // The sounds made in advance, when the voice does not answer.
        else if ('parts' in sound) {
          const files = sound.parts.map((x) => soundAddress(x, radio()))
          await Promise.race([playParts(files, radio(), onStart), tooLong()])
        } else await Promise.race([playWhole(sound, mine), tooLong()])
      } catch (error) {
        // A sound stopped on purpose also ends up here.
        if (mine === run) {
          const files = ('parts' in sound ? sound.parts : [sound]).map((x) => soundAddress(x, radio()))
          const why = await troubleOf(files)
          // Another sentence has begun, or silence was asked for.
          if (mine !== run) return false
          failed.value = why
          if (why === 'broken') console.warn('Sound not played', error)
          noteNoSound(files, why === 'broken' ? error : 'no voice yet')
        }
        return false
      }
      if (mine !== run) return false
    }
    return true
  }

  // Unticking the box also silences the sentence being said.
  watch(voices, (on) => {
    if (!on) stop()
  })

  /** For the sounds that start on their own: silent when the pilot turned the voices off. */
  async function autoPlay(sounds: Sound[]): Promise<boolean> {
    if (voices.value && sounds.length) return play(sounds)
    stop()
    return false
  }

  /** In place of a sentence that is not played, or before one on the frequency of the flight. Resolves at its end. */
  async function beep(kind: Beep = 'common') {
    if (beeps.value) await Promise.race([playBeep(kind), tooLong()]).catch((error: unknown) => console.warn('Beep not played', error))
  }

  return { voices, failed, play, autoPlay, beep, stop }
}
