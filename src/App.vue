<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import ExerciseView from './components/ExerciseView.vue'
import FlightChoice from './components/FlightChoice.vue'
import LiveView from './components/LiveView.vue'
import ModeChoice from './components/ModeChoice.vue'
import PlaceChoice, { type Field } from './components/PlaceChoice.vue'
import SettingsView from './components/SettingsView.vue'
import SourcesDialog from './components/SourcesDialog.vue'
import { useStored } from './components/useStored'
import { exerciseFor, loadScenario, newFlight, wingmenCounts, wingmenOf } from './exercise/scenario'
import { useSettings } from './settings/useSettings'
import { ui } from './ui'

const settings = useSettings()
const mode = useStored('mode', ['steps', 'live'])
const chosen = (id: string) => ({ callsign: { ...settings.callsign }, aircraft: settings.aircraft[id] })
/** What the pilot asks for. */
const from = useStored('start', ['parking', 'arrival'])
const wantedField = useStored('field', ['free', 'controlled'])
const exerciseOn = (x: Field) => exerciseFor(from.value, x === 'controlled')
/** The choice is kept while it has no exercise: it comes back with the other beginning. */
const field = computed<Field>({ get: () => (exerciseOn(wantedField.value) ? wantedField.value : 'free'), set: (x) => (wantedField.value = x) })
const exercise = computed(() => {
  const id = exerciseOn(field.value)
  if (!id) throw new Error(`No exercise: ${from.value}, ${field.value}`)
  return id
})
/** The engine draws nothing by itself: the weather of each flight is drawn here. */
const draw = () => newFlight(exercise.value, Math.random, { start: from.value, from: direction.value, traffic: traffic.value, slips: settings.slips && mode.value === 'live', points: points.value === 'on', wingmen: wingmenCounts.find((x) => String(x) === wingmen.value), ...chosen(exercise.value) })
const direction = useStored('from', ['any', 'north', 'east', 'south', 'west'])
const traffic = useStored('traffic', ['any', 'some', 'none'])
const points = useStored('points', ['off', 'on'])
const wingmen = useStored('wingmen', ['0', '1', '3'])
const scenario = shallowRef(draw())
watch([exercise, () => settings.callsign, () => settings.aircraft], () => (scenario.value = draw()), { deep: true })
const summaryOf = (id: string | undefined) => {
  if (!id) return undefined
  const s = loadScenario(id, undefined, { start: 'parking', weatherKnown: true, others: [], ...chosen(id) })
  return s.interpolate(s.texts.summary)
}
const summaries = computed(() => ({ free: summaryOf(exerciseOn('free')), controlled: summaryOf(exerciseOn('controlled')) }))
/** Changes with each flight: everything starts again with it. */
const flight = ref(0)
const started = ref(false)
const goal = useStored('goal', ['practice', 'exam'])
const level = useStored('level', ['choose', 'compose'])
const showReference = ref(true)
const settingsOpen = ref(false)
const settingsButton = ref<HTMLButtonElement>()
async function closeSettings() {
  settingsOpen.value = false
  await nextTick()
  settingsButton.value?.focus()
}
const sourcesDialog = ref<InstanceType<typeof SourcesDialog>>()

function start() {
  scenario.value = draw()
  flight.value++
  started.value = true
  window.scrollTo(0, 0)
}
</script>

<template>
  <header class="flex h-14 items-center justify-between px-3 sm:px-4">
    <h1 class="font-bold">VEAF-Academy</h1>
    <div class="flex gap-4 text-sm">
      <button v-if="!started && !settingsOpen" ref="settingsButton" type="button" class="link" @click="settingsOpen = true">{{ ui.settings.title }}</button>
      <button v-if="started" type="button" class="link" @click="started = false"><span class="max-sm:hidden">{{ ui.changeMode }}</span><span class="sm:hidden">{{ ui.changeModeShort }}</span></button>
      <button type="button" class="link" @click="sourcesDialog?.open()"><span class="max-sm:hidden">{{ ui.sources }}</span><span class="sm:hidden">{{ ui.sourcesShort }}</span></button>
    </div>
  </header>
  <main class="px-3 pb-3 sm:px-4 sm:pb-4">
    <ExerciseView v-if="started && mode === 'steps'" :key="flight" v-model:show-reference="showReference" :scenario="scenario" @again="start" @home="started = false" />
    <LiveView
      v-else-if="started" :key="-flight" v-model:show-reference="showReference"
      :scenario="scenario" :exam="goal === 'exam'" :level="level" @again="start" @home="started = false"
    />
    <SettingsView v-else-if="settingsOpen" @close="closeSettings" />
    <section v-else class="mx-auto mt-3 max-w-xl rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8 md:max-w-4xl xl:max-w-7xl">
      <!-- The order of reading is also the one of the keyboard: place, flight, what to know, mode. The mode has the last column. -->
      <div class="grid gap-x-8 md:grid-cols-2 md:grid-rows-[auto_auto_1fr] xl:grid-cols-3 xl:grid-rows-[auto_1fr]">
        <PlaceChoice v-model:start="from" v-model:field="field" :summaries="summaries" />
        <div v-if="scenario.exercise.arrival">
          <FlightChoice v-model:from="direction" v-model:traffic="traffic" v-model:points="points" v-model:wingmen="wingmen" :start="from" :has-wingmen="wingmenOf(scenario.exercise, scenario.aircraft).length > 0" :has-points="Boolean(scenario.chart && scenario.exercise.arrival.value.points)" />
        </div>
        <div class="mb-5 md:col-start-1" :class="scenario.exercise.arrival ? 'xl:col-span-2' : 'xl:col-start-2'">
          <h2 class="mb-2 font-bold">{{ ui.flight.title }}</h2>
          <p v-for="p in scenario.texts.intro" :key="p" class="mb-3">{{ scenario.interpolate(p) }}</p>
        </div>
        <div class="md:col-start-2 md:row-span-3 md:row-start-1 xl:col-start-3 xl:row-span-2 xl:row-start-1"><ModeChoice v-model:mode="mode" v-model:goal="goal" v-model:level="level" /></div>
      </div>
      <button type="button" class="btn-main w-full sm:w-auto" @click="start">{{ ui.start }}</button>
      <p class="mt-6 text-sm text-ink-soft">{{ ui.disclaimer }}</p>
    </section>
  </main>
  <SourcesDialog ref="sourcesDialog" />
</template>
