<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { aircraft, callsigns } from '../data'
import { aircraftFor, exerciseIds, loadScenario, planeNames } from '../exercise/scenario'
import { actions, defaultKeys, keyName, ownerOf, usableKey, type Action } from '../settings/keys'
import { chartChoices } from '../settings/settings'
import { useSettings } from '../settings/useSettings'
import { format, ui } from '../ui'

const emit = defineEmits<{ close: [] }>()
const settings = useSettings()
const texts = ui.settings
const heading = ref<HTMLElement>()
onMounted(() => {
  window.scrollTo(0, 0)
  heading.value?.focus({ preventScroll: true })
})

const { numbers } = callsigns.value
/** The name as it is written: the data have another spelling, only for the synthetic voice. */
const spoken = computed(() => `${settings.callsign.name} ${numbers[settings.callsign.number - 1]}`)

const planes = exerciseIds.map((id) => {
  const { exercise, texts: { title } } = loadScenario(id)
  return { id, title, exercise, accepted: exercise.aircraft.map((x) => aircraft[x]!) }
})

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
    <p class="mb-6 text-sm text-ink-soft">{{ texts.saved }}</p>

    <fieldset class="mb-7">
      <legend class="mb-1 font-bold">{{ texts.callsign }}</legend>
      <p class="mb-3 text-sm text-ink-soft">{{ texts.callsignHint }}</p>
      <div class="grid grid-cols-[2fr_1fr] gap-3">
        <label>
          <span class="mb-1 block text-sm">{{ texts.name }}</span>
          <select v-model="settings.callsign.name" class="field">
            <option v-for="x in planeNames" :key="x.short">{{ x.short }}</option>
          </select>
        </label>
        <label>
          <span class="mb-1 block text-sm">{{ texts.number }}</span>
          <select v-model="settings.callsign.number" class="field">
            <option v-for="(_, i) in numbers" :key="i" :value="i + 1">{{ i + 1 }}</option>
          </select>
        </label>
      </div>
      <p class="mt-2">{{ format(texts.youAre, { spoken }) }}</p>
    </fieldset>

    <section class="mb-7">
      <h3 class="mb-2 font-bold">{{ texts.aircraft }}</h3>
      <div v-for="{ id, title, exercise, accepted } in planes" :key="id" class="mb-3">
        <template v-if="accepted.length === 1">
          <p class="text-sm">{{ title }}</p>
          <p class="text-sm text-ink-soft">{{ format(texts.onlyOne, { aircraft: accepted[0]!.name }) }}</p>
        </template>
        <label v-else>
          <span class="mb-1 block text-sm">{{ title }}</span>
          <select :value="aircraftFor(exercise, settings.aircraft[id])" class="field" @change="settings.aircraft[id] = ($event.target as HTMLSelectElement).value">
            <option v-for="x in accepted" :key="x.id" :value="x.id">{{ x.name }}</option>
          </select>
        </label>
      </div>
    </section>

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
      <label class="flex min-h-11 items-center gap-2"><input v-model="settings.sound" type="checkbox" class="size-4 accent-ink" />{{ ui.sound }}</label>
      <label class="flex min-h-11 items-center gap-2"><input v-model="settings.radioEffect" type="checkbox" class="size-4 accent-ink" />{{ ui.radioEffect }}</label>
    </fieldset>

    <fieldset class="mb-7">
      <legend class="mb-1 font-bold">{{ texts.slips }}</legend>
      <p class="mb-1 text-sm text-ink-soft">{{ texts.slipsHint }}</p>
      <label class="flex min-h-11 items-center gap-2"><input v-model="settings.slips" type="checkbox" class="size-4 accent-ink" />{{ texts.slipsBox }}</label>
    </fieldset>

    <label class="mb-7 block">
      <span class="mb-1 block font-bold">{{ texts.chart }}</span>
      <span class="mb-2 block text-sm text-ink-soft">{{ texts.chartHint }}</span>
      <select v-model="settings.chart" class="field">
        <option v-for="x in chartChoices" :key="x" :value="x">{{ texts.chartChoices[x] }}</option>
      </select>
    </label>

    <button type="button" class="btn-main w-full sm:w-auto" @click="emit('close')">{{ texts.back }}</button>
  </section>
</template>
