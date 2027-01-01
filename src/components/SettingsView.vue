<script setup lang="ts">
import SoundBoxes from './SoundBoxes.vue'
import SoundTrouble from './SoundTrouble.vue'
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useAccount } from '../account/useAccount'
import { actions, defaultKeys, keyName, ownerOf, usableKey, type Action } from '../settings/keys'
import { chartChoices } from '../settings/settings'
import { useSettings } from '../settings/useSettings'
import { forgetFlights, kept, saveNow } from '../journal/store'
import { lineText, soundOf } from '../audio/lines'
import { usePlayer } from '../audio/player'
import { loadScenario } from '../exercise/scenario'
import { format, ui } from '../ui'

const emit = defineEmits<{ close: [] }>()
const settings = useSettings()
const { account, unsaved } = useAccount()
const texts = ui.settings
const heading = ref<HTMLElement>()
onMounted(() => {
  window.scrollTo(0, 0)
  heading.value?.focus({ preventScroll: true })
})

saveNow()
const hasFlights = ref(kept().length > 0)
function forget() {
  forgetFlights()
  hasFlights.value = false
}

// --- Sound -------------------------------------------------------------------------------------
/** A message to set the volume with: the first one of a tower. */
const player = usePlayer()
function tryVolume() {
  const s = loadScenario('tour-de-piste')
  const line = Object.values(s.texts.steps).flatMap((x) => x.radio ?? []).find((x) => x.who === 'tower')
  if (line) void player.play([soundOf(s, lineText(s, line))])
}
onBeforeUnmount(player.stop)

// --- Keys --------------------------------------------------------------------------------------
/** The action that waits for its new key. */
const waiting = ref<Action>()
/** What has just happened, for this action or for all of them. */
const answer = ref<{ action?: Action; text: string; bad?: boolean }>()

function change(action: Action, event: MouseEvent) {
  // Safari does not give the focus to a button that is clicked.
  ;(event.currentTarget as HTMLElement).focus()
  answer.value = undefined
  waiting.value = waiting.value === action ? undefined : action
}
function onKey(event: KeyboardEvent, action: Action) {
  if (waiting.value !== action) return
  // Still possible to leave the button, which gives up.
  if (event.key === 'Tab' || ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(event.key)) return
  event.preventDefault()
  // The key that opened the choice may still be held.
  if (event.repeat) return
  // It gives up, as everywhere else, unless the pilot wants it back to close the messages.
  if (event.key === 'Escape' && action !== 'close') {
    waiting.value = answer.value = undefined
    return
  }
  const key = usableKey(event)
  const owner = key && ownerOf(settings.keys, key, action)
  if (!key) answer.value = { action, text: texts.reserved, bad: true }
  else if (owner) answer.value = { action, text: format(texts.taken, { key: keyName(key), action: texts.actions[owner] }), bad: true }
  else {
    settings.keys[action] = key
    waiting.value = undefined
    answer.value = { action, text: format(texts.done, { action: texts.actions[action], key: keyName(key) }) }
  }
}
async function resetKeys() {
  Object.assign(settings.keys, defaultKeys)
  waiting.value = undefined
  answer.value = undefined
  await nextTick()
  answer.value = { text: texts.keysReset }
}
</script>

<template>
  <section class="mx-auto mt-3 max-w-xl rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8">
    <h2 ref="heading" tabindex="-1" class="mb-1 text-2xl font-bold">{{ texts.title }}</h2>
    <p class="mb-6 text-sm text-ink-soft">{{ !account ? texts.saved : unsaved ? texts.notInAccount : texts.savedInAccount }}</p>

    <section class="mb-7">
      <h3 class="mb-1 font-bold">{{ texts.keys }}</h3>
      <p class="mb-3 text-sm text-ink-soft">{{ texts.keysHint }} {{ texts.fixed }}</p>
      <ul class="border-t border-line">
        <li v-for="x in actions" :key="x" class="border-b border-line py-1.5">
          <div class="flex items-center gap-3">
            <span class="min-w-0 flex-1">{{ texts.actions[x] }}</span>
            <kbd class="rounded border border-ink px-2 py-0.5 text-center font-mono text-sm">{{ waiting === x ? '…' : keyName(settings.keys[x]) }}</kbd>
            <button
              type="button" class="link shrink-0 text-sm" :aria-label="format(texts.changeKey, { action: texts.actions[x] })"
              :aria-pressed="waiting === x" @click="change(x, $event)" @keydown="onKey($event, x)" @blur="waiting === x && (waiting = undefined)"
            >
              {{ waiting === x ? texts.cancel : texts.change }}
            </button>
          </div>
          <p v-if="waiting === x" role="status" class="text-sm font-bold text-magenta">{{ texts.press }}</p>
          <p v-if="answer?.action === x" role="status" class="text-sm" :class="answer.bad ? 'text-bad' : 'text-good'">{{ answer.text }}</p>
        </li>
      </ul>
      <button type="button" class="link mt-1 text-sm" @click="resetKeys">{{ texts.resetKeys }}</button>
      <p v-if="answer && !answer.action" role="status" class="text-sm text-good">{{ answer.text }}</p>
    </section>

    <fieldset class="mb-7">
      <legend class="mb-1 font-bold">{{ texts.sound }}</legend>
      <p class="mb-1 text-sm text-ink-soft">{{ texts.soundHint }}</p>
      <SoundBoxes beep />
      <button type="button" class="link text-sm" @click="tryVolume">{{ texts.tryVolume }}</button>
      <SoundTrouble :why="player.failed.value" class="text-sm" />
    </fieldset>

    <label class="mb-7 block">
      <span class="mb-1 block font-bold">{{ texts.chart }}</span>
      <span class="mb-2 block text-sm text-ink-soft">{{ texts.chartHint }}</span>
      <select v-model="settings.chart" class="field">
        <option v-for="x in chartChoices" :key="x" :value="x">{{ texts.chartChoices[x] }}</option>
      </select>
    </label>

    <section class="mb-7">
      <h3 class="mb-1 font-bold">{{ texts.flights.title }}</h3>
      <p class="mb-2 text-sm text-ink-soft">{{ texts.flights.hint }}</p>
      <button v-if="hasFlights" type="button" class="link text-sm" @click="forget">{{ texts.flights.forget }}</button>
      <p v-else role="status" class="text-sm">{{ texts.flights.none }}</p>
    </section>

    <button type="button" class="btn-main w-full sm:w-auto" @click="emit('close')">{{ texts.back }}</button>
  </section>
</template>
