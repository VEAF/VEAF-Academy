<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import { checkScenario } from '../scenario/draw'
import { LONGEST_TITLE, newScenario, type ScenarioFile } from '../scenario/format'
import { forgetScenario, keepScenario, keptScenarios, MOST_KEPT, type KeptScenario } from '../scenario/store'
import { format, ui } from '../ui'
import ScenarioEditor from './ScenarioEditor.vue'
import { lastFlight, saveFile } from './scenarioFiles'
import ScenarioImport from './ScenarioImport.vue'
import type { Choices } from './useChoices'

/** The scenarios of the pilot, and the one they work on. `edit`: a scenario from the home page, to work on at once. */
const props = defineProps<{ choices: Choices; edit?: ScenarioFile }>()
const emit = defineEmits<{ try: [flight: { file: ScenarioFile; number?: number }] }>()
const texts = ui.scenario.editor
const { file: chosen, loaded, pilot } = props.choices
const me = () => ({ aircraft: pilot.aircraft, callsign: pilot.callsign.name })

const all = shallowRef<KeptScenario[]>([])
const read = () => (all.value = keptScenarios())
read()
const isFull = computed(() => all.value.length >= MOST_KEPT)
const last = lastFlight(me())
const heading = ref<HTMLElement>()
const titleOf = ({ title }: Partial<Pick<ScenarioFile, 'title'>> = {}) => title || ui.scenario.untitled
const about = (action: string, title: string) => format(texts.about, { action, title })

const edited = shallowRef<{ id: string; file: ScenarioFile }>()
/** The browser has taken the last change. */
const kept = ref(true)
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
function keep(id: string, scenario: ScenarioFile, exported?: true) {
  kept.value = keepScenario({ id, scenario, exported })
  read()
  return kept.value
}
/** `exported`: it comes from a file, that says the same thing. */
function begin(file: ScenarioFile, exported?: true) {
  said.value = undefined
  edited.value = { id: newId(), file }
  keep(edited.value.id, file, exported)
  window.scrollTo(0, 0)
}
function open({ id, file }: KeptScenario) {
  if (!file) return
  said.value = undefined
  kept.value = true
  edited.value = { id, file }
  window.scrollTo(0, 0)
}
function change(file: ScenarioFile) {
  const { id } = edited.value!
  edited.value = { id, file }
  keep(id, file)
}
function exportOne({ id, file }: { id: string; file: ScenarioFile }) {
  saveFile(file)
  // Not kept: the page still says so.
  if (kept.value) keep(id, file, true)
}
const canExport = (file: ScenarioFile) => {
  try {
    checkScenario(file, me())
    return true
  } catch {
    return false
  }
}

/** What has just been done in the list. */
const said = shallowRef<{ text: string; undo?: KeptScenario }>()
const undoButton = ref<HTMLButtonElement>()
function duplicate(file: ScenarioFile) {
  const title = format(texts.copyOf, { title: titleOf(file).slice(0, LONGEST_TITLE - texts.copyOf.length) })
  said.value = { text: keep(newId(), { ...file, title }) ? format(texts.copied, { title }) : texts.notKept }
}
async function remove(x: KeptScenario) {
  said.value = forgetScenario(x.id) ? { text: format(texts.deleted, { title: titleOf(x.file) }), undo: x } : { text: texts.notDeleted }
  read()
  // Its own button is gone.
  await nextTick()
  undoButton.value?.focus()
}
async function undo(x: KeptScenario) {
  said.value = keepScenario(x) ? undefined : { text: texts.notKept, undo: x }
  read()
  await nextTick()
  heading.value?.focus()
}

/** Back to the list. Says whether there was one to go back to. */
function toList() {
  const from = edited.value?.id
  if (!from) return false
  edited.value = undefined
  read()
  window.scrollTo(0, 0)
  void nextTick(() => (document.getElementById(`scenario-${from}`) ?? heading.value)?.focus())
  return true
}
defineExpose({ toList })
onMounted(() => {
  if (props.edit) begin(props.edit, true)
  else heading.value?.focus({ preventScroll: true })
})
</script>

<template>
  <section class="mx-auto mt-3 rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8" :class="edited ? 'max-w-6xl' : 'max-w-3xl'">
    <ScenarioEditor v-if="edited" :key="edited.id" :model-value="edited.file" :choices="choices" :kept="kept" @update:model-value="change" @try="emit('try', $event)" @export="exportOne(edited)" @list="toList" />
    <template v-else>
      <h2 ref="heading" tabindex="-1" class="mb-2 text-2xl font-bold">{{ texts.title }}</h2>
      <p class="mb-3">{{ texts.intro }}</p>
      <p class="mb-5 rounded-md border-2 border-magenta bg-magenta-pale px-3 py-2">{{ texts.warning }}</p>
      <h3 class="mb-1 font-bold">{{ texts.start }}</h3>
      <p v-if="isFull" class="mb-5">{{ format(texts.full, { most: MOST_KEPT }) }}</p>
      <div v-else class="mb-5 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" class="btn-main max-sm:w-full" @click="begin(newScenario({}))">{{ texts.blank }}</button>
        <button type="button" class="link" @click="begin(chosen)">{{ loaded ? texts.fromLoaded : texts.fromChoices }}</button>
        <button v-if="last" type="button" class="link" @click="begin({ ...last.file, number: last.number })">{{ texts.fromLast }}</button>
        <ScenarioImport @read="begin($event, true)" />
      </div>
      <div role="status">
        <p v-if="said" class="mb-3 flex flex-wrap items-center gap-x-4 rounded-md border border-line bg-desk px-3 py-1 break-words">
          {{ said.text }}
          <button v-if="said.undo" ref="undoButton" type="button" class="link" @click="undo(said.undo)">{{ texts.undo }}</button>
        </p>
      </div>
      <p v-if="!all.length">{{ texts.none }}</p>
      <ul v-else class="border-t border-line">
        <li v-for="x in all" :key="x.id" class="border-b border-line py-3">
          <h3 class="font-bold break-words">{{ titleOf(x.file) }}</h3>
          <template v-if="x.file">
            <p v-if="x.file.about" class="text-sm break-words">{{ x.file.about }}</p>
            <p class="text-sm text-ink-soft">{{ x.exported ? texts.exported : texts.notExported }}</p>
          </template>
          <p v-else class="text-sm break-words">{{ texts.unreadable }} {{ x.refused }}</p>
          <div class="flex flex-wrap gap-x-4">
            <template v-if="x.file">
              <button :id="`scenario-${x.id}`" type="button" class="link" :aria-label="about(texts.open, titleOf(x.file))" @click="open(x)">{{ texts.open }}</button>
              <button v-if="!isFull" type="button" class="link" :aria-label="about(texts.duplicate, titleOf(x.file))" @click="duplicate(x.file)">{{ texts.duplicate }}</button>
              <button v-if="canExport(x.file)" type="button" class="link" :aria-label="about(texts.export, titleOf(x.file))" @click="exportOne(x)">{{ texts.export }}</button>
            </template>
            <button type="button" class="link" :aria-label="about(texts.delete, titleOf(x.file))" @click="remove(x)">{{ texts.delete }}</button>
          </div>
        </li>
      </ul>
    </template>
  </section>
</template>
