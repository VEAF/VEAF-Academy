<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'
import ExerciseView from './components/ExerciseView.vue'
import FlightChoice from './components/FlightChoice.vue'
import LiveView from './components/LiveView.vue'
import ModeChoice from './components/ModeChoice.vue'
import SourcesDialog from './components/SourcesDialog.vue'
import { useStored } from './components/useStored'
import { exerciseTexts } from './data'
import { exerciseIds, newFlight } from './exercise/scenario'
import { ui } from './ui'

const exercise = useStored('exercise', exerciseIds as [string, ...string[]])
/** The engine draws nothing by itself: the weather of each flight is drawn here. */
const draw = () => newFlight(exercise.value, Math.random, { start: from.value, from: direction.value, traffic: traffic.value })
/** What the pilot asks for, in an exercise with an arrival. */
const from = useStored('start', ['parking', 'arrival'])
const direction = useStored('from', ['any', 'north', 'east', 'south', 'west'])
const traffic = useStored('traffic', ['any', 'some', 'none'])
const scenario = shallowRef(draw())
watch(exercise, () => (scenario.value = draw()))
/** Changes with each flight: everything starts again with it. */
const flight = ref(0)
const started = ref(false)
const mode = useStored('mode', ['steps', 'live'])
const goal = useStored('goal', ['practice', 'exam'])
const level = useStored('level', ['choose', 'compose'])
const speed = ref(1)
const showReference = ref(true)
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
      <button v-if="started" type="button" class="link" @click="started = false"><span class="max-sm:hidden">{{ ui.changeMode }}</span><span class="sm:hidden">{{ ui.changeModeShort }}</span></button>
      <button type="button" class="link" @click="sourcesDialog?.open()"><span class="max-sm:hidden">{{ ui.sources }}</span><span class="sm:hidden">{{ ui.sourcesShort }}</span></button>
    </div>
  </header>
  <main class="px-3 pb-3 sm:px-4 sm:pb-4">
    <ExerciseView v-if="started && mode === 'steps'" :key="flight" v-model:show-reference="showReference" :scenario="scenario" @again="start" />
    <LiveView
      v-else-if="started" :key="-flight" v-model:show-reference="showReference" v-model:speed="speed"
      :scenario="scenario" :exam="goal === 'exam'" :level="level" @again="start"
    />
    <section v-else class="mx-auto mt-3 max-w-xl rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8">
      <fieldset class="mb-5">
        <legend class="mb-3 text-2xl font-bold">{{ ui.exercise }}</legend>
        <label v-for="id in exerciseIds" :key="id" class="option">
          <input v-model="exercise" type="radio" name="exercise" :value="id" class="mt-1.5 size-4 shrink-0 accent-ink" />
          <span><strong>{{ exerciseTexts[id]?.title }}</strong><span class="block text-sm text-ink-soft">{{ exerciseTexts[id]?.summary }}</span></span>
        </label>
      </fieldset>
      <p v-for="p in scenario.texts.intro" :key="p" class="mb-3">{{ scenario.interpolate(p) }}</p>
      <FlightChoice v-if="scenario.exercise.arrival" v-model:start="from" v-model:from="direction" v-model:traffic="traffic" />
      <ModeChoice v-model:mode="mode" v-model:goal="goal" v-model:level="level" />
      <button type="button" class="btn-main w-full sm:w-auto" @click="start">{{ ui.start }}</button>
      <p class="mt-6 text-sm text-ink-soft">{{ ui.disclaimer }}</p>
    </section>
  </main>
  <SourcesDialog ref="sourcesDialog" />
</template>
