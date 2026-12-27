<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { readArrival, type Arrival } from './account/arrival'
import { startAccount, useAccount } from './account/useAccount'
import AccountView from './components/AccountView.vue'
import AircraftChoice from './components/AircraftChoice.vue'
import ExerciseView from './components/ExerciseView.vue'
import FeedbackDialog from './components/FeedbackDialog.vue'
import FlightChoice from './components/FlightChoice.vue'
import LeaveDialog from './components/LeaveDialog.vue'
import LessonCardsView from './components/LessonCardsView.vue'
import LessonChoice from './components/LessonChoice.vue'
import LessonView from './components/LessonView.vue'
import LiveView from './components/LiveView.vue'
import ModeChoice from './components/ModeChoice.vue'
import PlaceChoice, { type Field } from './components/PlaceChoice.vue'
import SettingsView from './components/SettingsView.vue'
import SourcesDialog from './components/SourcesDialog.vue'
import { exampleText } from './components/lessonCards'
import { useBack } from './components/useBack'
import { useStored } from './components/useStored'
import { lessons } from './data'
import type { Lesson } from './data/schema'
import { everyLesson, lessonScenario, lessonSeen, type LessonPlace } from './exercise/lesson'
import { exerciseFor, loadScenario, newFlight, wingmenCounts, wingmenOf, type Scenario } from './exercise/scenario'
import type { Context, Moment } from './feedback'
import { slipsBefore, useSettings } from './settings/useSettings'
import { ui } from './ui'

const settings = useSettings()
const mode = useStored('mode', ['lesson', 'steps', 'live'])
/** The others may make mistakes at the radio, in real time. */
const slips = useStored('slips', ['on', 'off'], slipsBefore)
const lessonId = useStored('lesson', everyLesson.map((x) => x.id) as [string, ...string[]])
const lesson = computed(() => lessons[lessonId.value]!)
const drawLesson = (x: Lesson) => lessonScenario(x, { callsign: settings.callsign, aircraft: settings.aircraft, slips: slips.value === 'on' })
const chosen = () => ({ callsign: { ...settings.callsign }, aircraft: settings.aircraft })
/** What the pilot asks for. */
const from = useStored('start', ['parking', 'arrival'])
/** Two choices were saved once: the airfield, and a box for the controller. They still are, so everybody finds theirs again. */
const savedField = useStored('field', ['free', 'controlled'])
const manned = useStored('manned', ['off', 'on'])
const wantedField = computed<Field>({
  get: () => (savedField.value === 'free' && manned.value === 'on' ? 'manned' : savedField.value),
  set: (x) => {
    savedField.value = x === 'controlled' ? x : 'free'
    manned.value = x === 'manned' ? 'on' : 'off'
  },
})
const exerciseOn = (x: Field) => exerciseFor(from.value, x === 'controlled', x === 'manned')
/** The choice is kept while it has no exercise: it comes back with the other beginning. */
const field = computed<Field>({ get: () => (exerciseOn(wantedField.value) ? wantedField.value : 'free'), set: (x) => (wantedField.value = x) })
const exercise = computed(() => {
  const id = exerciseOn(field.value)
  if (!id) throw new Error(`No exercise: ${from.value}, ${field.value}`)
  return id
})
/** The engine draws nothing by itself: the weather of each flight is drawn here. */
const draw = () => newFlight(exercise.value, Math.random, { start: from.value, from: direction.value, traffic: traffic.value, slips: slips.value === 'on' && mode.value === 'live', points: points.value === 'on', wingmen: wingmenCounts.find((x) => String(x) === wingmen.value), together: takeoff.value === 'together', ...chosen() })
const direction = useStored('from', ['any', 'north', 'east', 'south', 'west'])
const traffic = useStored('traffic', ['any', 'some', 'none'])
const points = useStored('points', ['off', 'on'])
const wingmen = useStored('wingmen', ['0', '1', '3'])
const takeoff = useStored('takeoff', ['apart', 'together'])
const scenario = shallowRef(draw())
// The mode too: after a lesson, the scenario is the one of the lesson.
watch([exercise, mode, () => settings.callsign, () => settings.aircraft], () => (scenario.value = draw()), { deep: true })
const hasWingmen = computed(() => wingmenOf(scenario.value.exercise, scenario.value.aircraft).length > 0)
const summaryOf = (id: string | undefined) => {
  if (!id) return undefined
  const s = loadScenario(id, undefined, { start: 'parking', weatherKnown: true, others: [], ...chosen() })
  return s.interpolate(s.texts.summary)
}
const summaries = computed(() => ({ free: summaryOf(exerciseOn('free')), manned: summaryOf(exerciseOn('manned')), controlled: summaryOf(exerciseOn('controlled')) }))
/** The flight of a lesson that the pilot does in their turn, as an exercise. */
const flown = shallowRef<Scenario>()
/** The lesson seen again from a report, which waits behind it. */
const review = shallowRef<LessonPlace & { scenario: Scenario; example?: string }>()
/** Changes each time a lesson is seen again: it starts from there. */
const reviews = ref(0)
let openedFrom: { button: Element | null; y: number } | undefined
function seeAgain(place: LessonPlace) {
  // The flight is over: the pilot may know everything about it.
  const seen = lessonSeen(place.lesson, scenario.value, true, slips.value === 'on')
  review.value = { ...place, scenario: seen.scenario, example: exampleText(seen) }
  reviews.value++
}
function openLesson(place: LessonPlace) {
  openedFrom = { button: document.activeElement, y: window.scrollY }
  seeAgain(place)
}
async function backToReport() {
  review.value = undefined
  await nextTick()
  if (openedFrom?.button instanceof HTMLElement) openedFrom.button.focus({ preventScroll: true })
  window.scrollTo(0, openedFrom?.y ?? 0)
}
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
const { account, offer } = useAccount()
/** The page of the account, and the link that opened it, if any. */
const accountOpen = ref(false)
const arrival = shallowRef<Arrival>()
const accountButton = ref<HTMLButtonElement>()
/** During a flight, the page of the account waits for its end. */
function readAddress() {
  const found = readArrival(location.hash)
  if (!found) return false
  // The link holds a secret: it must stay neither in the address bar nor in the history.
  history.replaceState(history.state, '', location.pathname + location.search)
  settingsOpen.value = false
  cards.value = undefined
  // Back from Discord, all is well: the name of the pilot in the header is enough.
  accountOpen.value = !(found.kind === 'discord' && found.result === 'ok')
  arrival.value = found
  return true
}
onMounted(() => void startAccount(started))
async function closeAccount() {
  accountOpen.value = false
  arrival.value = undefined
  await nextTick()
  accountButton.value?.focus()
}
/** The cards of the chosen lesson, without its flight. */
const cards = shallowRef<{ lesson: Lesson; scenario: Scenario; y: number }>()
async function openCards(id: string) {
  lessonId.value = id
  cards.value = { lesson: lesson.value, scenario: drawLesson(lesson.value), y: window.scrollY }
  // The browser keeps the place in the list for its « back » button: not before that.
  await nextTick()
  window.scrollTo(0, 0)
}
async function closeCards() {
  const y = cards.value?.y ?? 0
  cards.value = undefined
  await nextTick()
  document.getElementById(`cards-${lessonId.value}`)?.focus({ preventScroll: true })
  window.scrollTo(0, y)
}
const sourcesDialog = ref<InstanceType<typeof SourcesDialog>>()

function start() {
  flown.value = undefined
  begin(mode.value === 'lesson' ? drawLesson(lesson.value) : draw())
}
function flyLesson(x: Scenario) {
  flown.value = x
  begin(x)
}
function begin(next: Scenario) {
  review.value = undefined
  cards.value = undefined
  scenario.value = next
  flight.value++
  started.value = true
  window.scrollTo(0, 0)
}
function leave() {
  review.value = undefined
  started.value = false
  running.value = false
}
/** The pilot flies, and would lose their flight. A lesson can be seen again from any moment: nothing to lose. */
const running = ref(false)
const asking = ref(false)
const leaveDialog = ref<InstanceType<typeof LeaveDialog>>()
const askToLeave = () => (running.value ? leaveDialog.value?.ask() : leave())
/** A mock exam never stops: the pilot tells it once it is over. */
const inExam = computed(() => running.value && mode.value === 'live' && goal.value === 'exam' && !flown.value)
const feedbackOpen = ref(false)
const feedbackDialog = ref<InstanceType<typeof FeedbackDialog>>()
type Shown = { moment: () => Moment } | null
const flightShown = shallowRef<Shown>(null)
const reviewShown = shallowRef<Shown>(null)
/** What is on screen, for who reads the remark. */
function context(): Context {
  const { modes, feedback: { exam, screens } } = ui
  const seen = review.value?.scenario ?? (started.value || mode.value !== 'lesson' ? scenario.value : drawLesson(lesson.value))
  const inLesson = review.value?.lesson ?? (mode.value === 'lesson' && !(started.value && flown.value) ? lesson.value : undefined)
  const flies = started.value && flown.value ? 'live' : mode.value
  return {
    mode: inLesson ? modes.lesson : flies === 'live' && goal.value === 'exam' && !flown.value ? exam : modes[flies],
    exercise: inLesson?.title ?? seen.texts.title,
    aircraft: seen.aircraft.name,
    airfield: seen.airfield.name,
    version: __COMMIT__,
    ...((review.value ? reviewShown : flightShown).value?.moment() ?? { step: settingsOpen.value ? screens.settings : accountOpen.value ? screens.account : screens.home }),
  }
}
const away = computed(() => started.value || settingsOpen.value || accountOpen.value || cards.value !== undefined)
/** From a lesson seen again too: the way back to the report has its own button. */
const toMenu = () => (started.value ? askToLeave() : cards.value ? void closeCards() : settingsOpen.value ? void closeSettings() : void closeAccount())
useBack(() => away.value || feedbackOpen.value, () => {
  if (feedbackDialog.value?.close()) return
  if (review.value) void backToReport()
  else if (started.value) askToLeave()
  else if (cards.value) void closeCards()
  else if (settingsOpen.value) void closeSettings()
  else void closeAccount()
}, readAddress)
</script>

<template>
  <header class="flex h-14 items-center justify-between px-3 sm:px-4">
    <div class="flex min-w-0 items-center gap-2 sm:gap-3">
      <button
        v-if="away" type="button" :aria-label="ui.toMenu" :title="ui.toMenu"
        class="flex size-11 shrink-0 items-center justify-center gap-2 rounded-md border border-ink bg-paper font-bold hover:bg-desk sm:w-auto sm:px-3" @click="toMenu"
      >
        <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
        <span class="max-sm:hidden">{{ ui.menu }}</span>
      </button>
      <!-- The title does the same for the mouse. For the keyboard, the arrow is enough. -->
      <h1 class="truncate font-bold" :class="away && 'cursor-pointer'" @click="away && toMenu()">VEAF-Academy</h1>
    </div>
    <div class="flex shrink-0 gap-3 text-sm sm:gap-4">
      <button v-if="offer && !away" ref="accountButton" type="button" class="link max-w-20 truncate sm:max-w-60" @click="accountOpen = true">{{ account?.name ?? ui.account.button }}</button>
      <button v-if="!away" ref="settingsButton" type="button" class="link" @click="settingsOpen = true">{{ ui.settings.title }}</button>
      <button v-if="review" type="button" class="link" @click="backToReport"><span class="max-sm:hidden">{{ ui.lesson.backToReport }}</span><span class="sm:hidden">{{ ui.lesson.backToReportShort }}</span></button>
      <button v-if="!inExam" type="button" class="link gap-1.5" :title="ui.feedback.title" @click="feedbackDialog?.open(context())">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" class="sm:hidden"><path d="M3 3.5 H17 V13.5 H9 L5 17 V13.5 H3 Z M10 6 V9 M10 11 V11.6" class="fill-none stroke-ink" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" /></svg>
        <span class="max-sm:sr-only">{{ ui.feedback.title }}</span>
      </button>
      <button type="button" class="link" @click="sourcesDialog?.open()"><span class="max-sm:hidden">{{ ui.sources }}</span><span class="sm:hidden">{{ ui.sourcesShort }}</span></button>
    </div>
  </header>
  <main class="px-3 pb-3 sm:px-4 sm:pb-4">
    <LessonView
      v-if="review" ref="reviewShown" :key="`review ${reviews}`" v-model:show-reference="showReference" :asking="feedbackOpen" :lesson="review.lesson" :scenario="review.scenario" :from="review.card" :example="review.example"
      @again="seeAgain({ lesson: review.lesson })" @yours="flyLesson(review.scenario)"
    />
    <!-- Hidden, not closed: the pilot comes back to the same report. -->
    <ExerciseView
      v-if="started && mode === 'steps' && !flown" v-show="!review" ref="flightShown" :key="flight" v-model:show-reference="showReference" :scenario="scenario" :asking="asking || feedbackOpen" @flying="running = $event"
      @again="start" @home="leave" @lesson="openLesson"
    />
    <LessonView
      v-else-if="started && mode === 'lesson' && !flown" ref="flightShown" :key="`lesson ${flight}`" v-model:show-reference="showReference" :asking="feedbackOpen" :lesson="lesson" :scenario="scenario"
      @again="start" @yours="flyLesson(scenario)"
    />
    <LiveView
      v-else-if="started" v-show="!review" ref="flightShown" :key="-flight" v-model:show-reference="showReference"
      :scenario="scenario" :exam="goal === 'exam' && !flown" :level="level" :asking="asking || feedbackOpen" @flying="running = $event" @again="flown ? flyLesson(flown) : start()" @home="leave" @lesson="openLesson"
    />
    <SettingsView v-else-if="settingsOpen" @close="closeSettings" />
    <AccountView v-else-if="accountOpen" :arrival="arrival" @close="closeAccount" />
    <LessonCardsView v-else-if="cards" :lesson="cards.lesson" :scenario="cards.scenario" @start="start" />
    <section v-else class="mx-auto mt-3 max-w-xl rounded-md border border-line bg-paper p-5 sm:mt-4 sm:p-8 md:max-w-4xl xl:max-w-7xl">
      <!-- The order of reading is also the one of the keyboard: the mode, alone in the first column, then what it asks for. -->
      <div class="grid gap-x-8 md:grid-cols-2 md:grid-rows-[auto_auto_1fr] xl:grid-cols-3 xl:grid-rows-[auto_1fr]">
        <div class="md:row-span-3 xl:row-span-2">
          <ModeChoice v-model:mode="mode" v-model:goal="goal" v-model:level="level" />
          <AircraftChoice :exercise="scenario.exercise" />
        </div>
        <LessonChoice v-if="mode === 'lesson'" v-model="lessonId" class="md:row-span-3 xl:col-span-2 xl:row-span-2" @cards="openCards" />
        <template v-else>
          <PlaceChoice v-model:start="from" v-model:field="field" :summaries="summaries" :departs="hasWingmen && wingmen !== '0'" />
          <div v-if="scenario.exercise.arrival && (from === 'arrival' || scenario.exercise.traffic || hasWingmen)">
            <FlightChoice
              v-model:from="direction" v-model:traffic="traffic" v-model:points="points" v-model:wingmen="wingmen" v-model:takeoff="takeoff" v-model:slips="slips"
              :live="mode === 'live'" :start="from" :controlled="Boolean(scenario.exercise.controlled)" :has-wingmen="hasWingmen"
              :has-points="Boolean(scenario.chart && scenario.exercise.arrival.value.points)"
            />
          </div>
          <div class="mb-5" :class="scenario.exercise.arrival && 'xl:col-span-2'">
            <h2 class="mb-2 font-bold">{{ ui.flight.title }}</h2>
            <p v-for="p in scenario.texts.intro" :key="p" class="mb-3">{{ scenario.interpolate(p) }}</p>
          </div>
        </template>
      </div>
      <!-- Always in sight on a wide window, however many choices there are. -->
      <div class="md:sticky md:-bottom-px md:-mx-8 md:border-t md:border-line md:bg-paper md:px-8 md:py-3">
        <button type="button" class="btn-main w-full sm:w-auto" @click="start">{{ ui.start }}</button>
      </div>
      <p class="mt-6 text-sm text-ink-soft">{{ ui.disclaimer }}</p>
    </section>
  </main>
  <LeaveDialog ref="leaveDialog" v-model:open="asking" :exam="mode === 'live' && goal === 'exam' && !flown" @leave="leave" />
  <FeedbackDialog ref="feedbackDialog" v-model:open="feedbackOpen" />
  <SourcesDialog ref="sourcesDialog" />
</template>
