<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import ExerciseView from './components/ExerciseView.vue'
import FlightChoice from './components/FlightChoice.vue'
import LessonView from './components/LessonView.vue'
import LiveView from './components/LiveView.vue'
import ModeChoice from './components/ModeChoice.vue'
import SettingsView from './components/SettingsView.vue'
import SourcesDialog from './components/SourcesDialog.vue'
import { useStored } from './components/useStored'
import { lessonScenario, lessonsOf } from './exercise/lesson'
import { exerciseIds, loadScenario, newFlight, wingmenCounts, wingmenOf, type Scenario } from './exercise/scenario'
import { useSettings } from './settings/useSettings'
import { ui } from './ui'

const exercise = useStored('exercise', exerciseIds as [string, ...string[]])
const settings = useSettings()
const chosenMode = useStored('mode', ['lesson', 'steps', 'live'])
const hasLessons = computed(() => lessonsOf(exercise.value).length > 0)
/** An exercise without a lesson begins with the next mode. The choice comes back with the lessons. */
const mode = computed({
  get: () => (chosenMode.value === 'lesson' && !hasLessons.value ? 'steps' : chosenMode.value),
  set: (now) => (chosenMode.value = now),
})
const lessonId = useStored('lesson', exerciseIds.flatMap(lessonsOf).map((x) => x.id) as [string, ...string[]])
/** The one chosen, if it belongs to this exercise. */
const lesson = computed(() => lessonsOf(exercise.value).find((x) => x.id === lessonId.value) ?? lessonsOf(exercise.value)[0])
const drawLesson = () => lessonScenario(lesson.value!, { callsign: settings.callsign, slips: settings.slips })
const chosen = (id: string) => ({ callsign: { ...settings.callsign }, aircraft: settings.aircraft[id] })
/** The engine draws nothing by itself: the weather of each flight is drawn here. */
const draw = () => newFlight(exercise.value, Math.random, { start: from.value, from: direction.value, traffic: traffic.value, slips: settings.slips && mode.value === 'live', points: points.value === 'on', wingmen: wingmenCounts.find((x) => String(x) === wingmen.value), ...chosen(exercise.value) })
/** What the pilot asks for, in an exercise with an arrival. */
const from = useStored('start', ['parking', 'arrival'])
const direction = useStored('from', ['any', 'north', 'east', 'south', 'west'])
const traffic = useStored('traffic', ['any', 'some', 'none'])
const points = useStored('points', ['off', 'on'])
const wingmen = useStored('wingmen', ['0', '1', '3'])
const scenario = shallowRef(draw())
watch([exercise, () => settings.callsign, () => settings.aircraft], () => (scenario.value = draw()), { deep: true })
const summaries = computed(() =>
  exerciseIds.map((id) => {
    const s = loadScenario(id, undefined, { start: 'parking', weatherKnown: true, others: [], ...chosen(id) })
    return { id, title: s.texts.title, summary: s.interpolate(s.texts.summary) }
  }),
)
const lessonSummaries = computed(() => lessonsOf(exercise.value).map((x) => ({ id: x.id, title: x.title, summary: lessonScenario(x).interpolate(x.summary) })))
/** The pilot flies what the lesson has just shown: the same flight, as an exercise. */
const yours = ref(false)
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
  yours.value = false
  begin(mode.value === 'lesson' ? drawLesson() : draw())
}
function flyLesson() {
  yours.value = true
  begin(drawLesson())
}
function begin(next: Scenario) {
  scenario.value = next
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
    <LessonView
      v-else-if="started && lesson && mode === 'lesson' && !yours" :key="`lesson ${flight}`" v-model:show-reference="showReference" :lesson="lesson" :scenario="scenario"
      @again="start" @yours="flyLesson"
    />
    <LiveView
      v-else-if="started" :key="-flight" v-model:show-reference="showReference"
      :scenario="scenario" :exam="goal === 'exam' && !yours" :level="level" @again="yours ? flyLesson() : start()" @home="started = false"
    />
    <SettingsView v-else-if="settingsOpen" @close="closeSettings" />
    <section v-else class="mx-auto mt-3 max-w-xl rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8">
      <fieldset class="mb-5">
        <legend class="mb-3 text-2xl font-bold">{{ ui.exercise }}</legend>
        <label v-for="{ id, title, summary } in summaries" :key="id" class="option">
          <input v-model="exercise" type="radio" name="exercise" :value="id" class="mt-1.5 size-4 shrink-0 accent-ink" />
          <span><strong>{{ title }}</strong><span class="block text-sm text-ink-soft">{{ summary }}</span></span>
        </label>
      </fieldset>
      <ModeChoice v-model:mode="mode" v-model:goal="goal" v-model:level="level" :lesson="lesson?.id" :lessons="lessonSummaries" @update:lesson="lessonId = $event!" />
      <template v-if="mode !== 'lesson'"><p v-for="p in scenario.texts.intro" :key="p" class="mb-3">{{ scenario.interpolate(p) }}</p></template>
      <FlightChoice v-if="mode !== 'lesson' && scenario.exercise.arrival" v-model:start="from" v-model:from="direction" v-model:traffic="traffic" v-model:points="points" v-model:wingmen="wingmen" :has-wingmen="wingmenOf(scenario.exercise, scenario.aircraft).length > 0" :has-points="Boolean(scenario.chart && scenario.exercise.arrival.value.points)" />
      <button type="button" class="btn-main w-full sm:w-auto" @click="start">{{ ui.start }}</button>
      <p class="mt-6 text-sm text-ink-soft">{{ ui.disclaimer }}</p>
    </section>
  </main>
  <SourcesDialog ref="sourcesDialog" />
</template>
