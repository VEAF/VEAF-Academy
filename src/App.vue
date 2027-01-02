<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { readArrival, type Arrival } from './account/arrival'
import { Refusal } from './account/client'
import { startAccount, useAccount } from './account/useAccount'
import AccountView from './components/AccountView.vue'
import BriefingView from './components/BriefingView.vue'
import ExamVerdict from './components/ExamVerdict.vue'
import ExerciseView from './components/ExerciseView.vue'
import FeedbackDialog from './components/FeedbackDialog.vue'
import HelpView from './components/HelpView.vue'
import HomeView from './components/HomeView.vue'
import LeaveDialog from './components/LeaveDialog.vue'
import LessonCardsView from './components/LessonCardsView.vue'
import LessonView from './components/LessonView.vue'
import ProgressOffer from './components/ProgressOffer.vue'
import LexiconDialog from './components/LexiconDialog.vue'
import ListeningView from './components/ListeningView.vue'
import LiveView from './components/LiveView.vue'
import ReviewDialog from './components/ReviewDialog.vue'
import ReviewEditor from './components/ReviewEditor.vue'
import ScenariosView from './components/ScenariosView.vue'
import SettingsView from './components/SettingsView.vue'
import SourcesDialog from './components/SourcesDialog.vue'
import TracingView from './components/TracingView.vue'
import TutorialView from './components/TutorialView.vue'
import { exampleText } from './components/lessonCards'
import { useBack } from './components/useBack'
import { useChoices } from './components/useChoices'
import { useStored } from './components/useStored'
import { tutorial } from './data'
import type { Lesson } from './data/schema'
import { lessonSeen, type LessonPlace } from './exercise/lesson'
import type { Scenario } from './exercise/scenario'
import type { Context, Moment } from './feedback'
import type { Outcome } from './progress/results'
import { drawScenario, type Drawn } from './scenario/draw'
import type { ScenarioFile } from './scenario/format'
import type { Mark } from './exam/format'
import { useExam } from './exam/useExam'
import { readLink } from './library/link'
import { useLibrary } from './library/useLibrary'
import { lessonFlown, lessonSeen as lessonSeenNow, lessonStarted, progressKey } from './progress/store'
import { useReview } from './review/useReview'
import { whyRefused } from './components/publishing'
import { slipsBefore, useSettings } from './settings/useSettings'
import { format, ui } from './ui'

const settings = useSettings()
const { exercises: library, state: libraryState, load: loadLibrary } = useLibrary()
const choices = useChoices(settings, useStored, slipsBefore, library)
const { mode, goal, level, slips, plan, lessonId, lesson, drawLesson, draw, isToDraw, example, scenario, toHear, toTrace, pickedId, picked } = choices
/** The flight of a lesson that the pilot does in their turn, as an exercise. */
const flown = shallowRef<Scenario>()
/** The lesson of that flight: its result goes to it. */
let flownLesson = ''
/** Whose progress the flight began under. */
let flightOf = ''
/** The lesson seen again from a report, which waits behind it. */
const review = shallowRef<LessonPlace & { scenario: Scenario; example?: string }>()
/** Changes each time a lesson is seen again: it starts from there. */
const reviews = ref(0)
let openedFrom: { button: Element | null; y: number } | undefined
function seeAgain(place: LessonPlace) {
  // The flight is over: the pilot may know everything about it.
  const seen = lessonSeen(place.lesson, scenario.value, true, slips.value !== 'off')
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
const showReference = ref(true)
const settingsOpen = ref(false)
const settingsButton = ref<HTMLButtonElement>()
async function closeSettings() {
  settingsOpen.value = false
  await nextTick()
  settingsButton.value?.focus()
}
const helpOpen = ref(false)
const helpButton = ref<HTMLButtonElement>()
async function closeHelp() {
  helpOpen.value = false
  await nextTick()
  helpButton.value?.focus()
}
function helpToSettings() {
  helpOpen.value = false
  settingsOpen.value = true
}
function helpToLessons() {
  plan.value = 'lesson'
  void closeHelp()
}
/** Offered until the pilot has followed it, or has said no. */
const tutorialOffer = useStored('tutorial', ['new', 'done'])
const tutorialOn = ref(false)
const tutorialView = ref<InstanceType<typeof TutorialView>>()
const tutorialButton = ref<HTMLButtonElement>()
function openTutorial() {
  helpOpen.value = false
  tutorialOn.value = true
}
async function skipTutorial() {
  tutorialOffer.value = 'done'
  await nextTick()
  tutorialButton.value?.focus()
}
async function leaveTutorial() {
  tutorialOn.value = false
  await skipTutorial()
  window.scrollTo(0, 0)
}
/** The end of the tutorial: the pilot asks for this lesson, as on the home page. */
function toFirstLesson() {
  tutorialOffer.value = 'done'
  tutorialOn.value = false
  plan.value = 'lesson'
  lessonId.value = tutorial.lesson
  start()
}
/** An instructor reads the lessons again, and writes what they would change. The lesson waits meanwhile. */
const { on: reviewOn, changes: reviewChanges, asked: reviewAsked, listOpen: reviewOpen } = useReview()
const waits = computed(() => feedbackOpen.value || lexiconOpen.value || reviewOpen.value || reviewAsked.value !== undefined)
const { account, offer, pending, connect } = useAccount()
/** The exercise that a link asks for. It waits for the end of the flight, and for the list. */
const linked = ref<number>()
/** Why the link gives nothing. */
const linkTrouble = ref('')
/** The exam that counts, from the briefing to its report. The flight is the one of a mock exam. */
const { official, state: examState, begin: beginExam, finish: finishExam, send: sendMarks } = useExam()
const examBusy = ref(false)
const examTrouble = ref('')
watch(pickedId, () => (examTrouble.value = ''))
/** What an exam could not send goes as soon as its pilot is back. */
watch(() => account.value?.id, (id) => id !== undefined && void sendMarks(id))
async function takeExam() {
  const exercise = picked.value
  if (!exercise?.file || examBusy.value) return
  examBusy.value = true
  examTrouble.value = ''
  try {
    const now = await beginExam(exercise)
    // The pilot has gone elsewhere meanwhile.
    if (away.value) return
    flown.value = review.value = undefined
    official.value = now
    drawn.value = drawScenario(now.file, now.number, { aircraft: settings.aircraft, callsign: settings.callsign.name }, { steps: false })
    window.scrollTo(0, 0)
  } catch (error) {
    examTrouble.value = whyRefused(error)
    // The page must show what the service knows now: the exam, or the account.
    await (error instanceof Refusal && ['logged-out', 'other-account'].includes(error.code) ? connect() : loadLibrary())
  } finally {
    examBusy.value = false
  }
}
/** Another attempt: the pilot has read the rules. */
function examAgain() {
  leave()
  void takeExam()
}
/** The page of the account, and the link that opened it, if any. */
const accountOpen = ref(false)
const arrival = shallowRef<Arrival>()
const accountButton = ref<HTMLButtonElement>()
/** During a flight, the page of the account waits for its end. */
function readAddress() {
  if (location.hash === '#relecture') {
    history.replaceState(history.state, '', location.pathname + location.search)
    reviewOn.value = true
    // A flight of the pilot goes on: the button is there after it.
    reviewOpen.value = !running.value
    return true
  }
  const exercise = readLink(location.hash)
  if (exercise) {
    history.replaceState(history.state, '', location.pathname + location.search)
    linked.value = exercise
    void loadLibrary()
    return true
  }
  const found = readArrival(location.hash)
  if (!found) return false
  // The link holds a secret: it must stay neither in the address bar nor in the history.
  history.replaceState(history.state, '', location.pathname + location.search)
  settingsOpen.value = helpOpen.value = false
  aside.value = undefined
  cards.value = drawn.value = desk.value = undefined
  // Back from Discord, all is well: the name of the pilot in the header is enough.
  accountOpen.value = !(found.kind === 'discord' && found.result === 'ok')
  arrival.value = found
  return true
}
onMounted(() => void startAccount(computed(() => started.value || tutorialOn.value || official.value !== undefined)))
/** Who is logged in changes which exercises are theirs. Not during a flight: « again » must find the same exercise. */
watch([pending, offer, started, tutorialOn], ([waiting, , flies, learns], [waitedBefore, before]) => {
  if (!waiting && !flies && !learns && (waitedBefore || before !== offer.value || libraryState.value !== 'ready')) void loadLibrary()
})
watch([linked, libraryState, started, tutorialOn, official], () => {
  if (!linked.value || libraryState.value === 'waiting' || started.value || tutorialOn.value || official.value) return
  settingsOpen.value = helpOpen.value = accountOpen.value = false
  aside.value = undefined
  cards.value = drawn.value = desk.value = undefined
  if (library.value.some((x) => x.id === linked.value)) {
    plan.value = 'library'
    pickedId.value = linked.value
    linkTrouble.value = ''
  } else linkTrouble.value = libraryState.value === 'failed' ? ui.library.linkFailed : ui.library.linkGone
  linked.value = undefined
  window.scrollTo(0, 0)
})
async function closeAccount() {
  accountOpen.value = false
  arrival.value = undefined
  await nextTick()
  accountButton.value?.focus()
}
/** The cards of the chosen lesson, without its flight. */
const cards = shallowRef<{ lesson: Lesson; scenario: Scenario; y: number; at?: number }>()
/** `at`: the card to show first, from 0. */
async function openCards(id: string, at?: number) {
  lessonId.value = id
  cards.value = { lesson: lesson.value, scenario: drawLesson(lesson.value), y: window.scrollY, at }
  // The browser keeps the place in the list for its « back » button: not before that.
  await nextTick()
  window.scrollTo(0, 0)
}
/** From the list of the changes: the card they are about. */
function seeReviewed(id: string, at: number) {
  settingsOpen.value = helpOpen.value = accountOpen.value = false
  // A flight that waits to begin is forgotten: after the cards, the pilot is among the lessons.
  aside.value = undefined
  drawn.value = desk.value = undefined
  plan.value = 'lesson'
  void openCards(id, at)
}
async function closeCards() {
  const y = cards.value?.y ?? 0
  cards.value = undefined
  await nextTick()
  document.getElementById(`cards-${lessonId.value}`)?.focus({ preventScroll: true })
  window.scrollTo(0, y)
}
/** The flight waits while the pilot reads. */
const lexiconOpen = ref(false)
const lexiconDialog = ref<InstanceType<typeof LexiconDialog>>()
const sourcesDialog = ref<InstanceType<typeof SourcesDialog>>()

/** The scenarios of the pilot, on screen, or behind the flight that tries one. */
const desk = shallowRef<{ edit?: ScenarioFile }>()
const scenariosView = ref<InstanceType<typeof ScenariosView>>()
/** The flight on screen is a trial: without a number, each one is drawn. */
let trial: { file: ScenarioFile; number?: number } | undefined
let triedFrom: { button: Element | null; y: number } | undefined
function openScenarios(edit?: ScenarioFile) {
  desk.value = { edit }
  window.scrollTo(0, 0)
}
async function closeScenarios() {
  const from = desk.value?.edit ? 'edit-scenario' : 'prepare-scenario'
  desk.value = undefined
  await nextTick()
  const button = document.getElementById(from)
  // It is in a part that opens and closes.
  button?.closest('details')?.setAttribute('open', '')
  button?.focus()
}
function tryScenario(flight: NonNullable<typeof trial>) {
  triedFrom = { button: document.activeElement, y: window.scrollY }
  trial = flight
  start()
}
async function backToScenarios() {
  await nextTick()
  if (triedFrom?.button instanceof HTMLElement) triedFrom.button.focus({ preventScroll: true })
  window.scrollTo(0, triedFrom?.y ?? 0)
}

function start() {
  flown.value = undefined
  linkTrouble.value = ''
  // Its author knows it: nothing to read before.
  if (trial) return begin(draw(trial).scenario)
  if (plan.value === 'listen' || plan.value === 'trace') {
    aside.value = plan.value
    window.scrollTo(0, 0)
    return
  }
  if (mode.value === 'lesson') lessonStarted(lesson.value.id)
  if (mode.value === 'lesson') begin(drawLesson(lesson.value))
  else prepare()
}
/** To listen, or to draw an arrival: nothing flies for the pilot, and nothing is kept. */
const aside = ref<'listen' | 'trace'>()
const asideView = ref<InstanceType<typeof ListeningView> | InstanceType<typeof TracingView>>()
/** What was drawn, when the pilot has to read it before the flight. */
const drawn = shallowRef<Drawn>()
/** Neither its briefing nor its flight is on screen: the exam is behind the pilot. */
watch([drawn, started], () => !drawn.value && !started.value && (official.value = undefined))
/** `again`: the situation of a flight of before. Its pilot knows it. */
function prepare(again?: Pick<Drawn, 'file' | 'number'>) {
  const next = draw(again)
  if (again || !isToDraw.value) return begin(next.scenario)
  review.value = undefined
  started.value = running.value = false
  drawn.value = next
  window.scrollTo(0, 0)
}
function flyLesson(x: Scenario, of: Lesson) {
  flown.value = x
  // « Your turn », from the report of an exam.
  official.value = undefined
  flownLesson = of.id
  begin(x)
}
/** A flight of the pilot is over: its lesson keeps the result. */
function keepResult(outcome: Outcome, mark?: Mark) {
  if (mark) finishExam(mark)
  const id = flown.value ? flownLesson : outcome.lesson
  if (id) lessonFlown(id, outcome, flightOf)
}
function begin(next: Scenario) {
  review.value = undefined
  aside.value = undefined
  cards.value = drawn.value = undefined
  scenario.value = next
  flightOf = progressKey()
  flight.value++
  started.value = true
  window.scrollTo(0, 0)
}
function leave() {
  review.value = undefined
  started.value = false
  running.value = false
  drawn.value = undefined
  trial = undefined
  if (desk.value) void backToScenarios()
}
/** The pilot flies, and would lose their flight. A lesson can be seen again from any moment: nothing to lose. */
const running = ref(false)
const asking = ref(false)
const leaveDialog = ref<InstanceType<typeof LeaveDialog>>()
const askToLeave = () => (running.value || (official.value && drawn.value) ? leaveDialog.value?.ask() : leave())
/** A mock exam never stops: the pilot tells it once it is over. */
const isExam = computed(() => official.value !== undefined || (mode.value === 'live' && goal.value === 'exam' && !flown.value))
const inExam = computed(() => running.value && isExam.value)
const feedbackOpen = ref(false)
const feedbackDialog = ref<InstanceType<typeof FeedbackDialog>>()
type Shown = { moment: () => Moment } | null
const flightShown = shallowRef<Shown>(null)
const reviewShown = shallowRef<Shown>(null)
/** What is on screen, for who reads the remark. */
function context(): Context {
  const { modes, feedback: { exam, screens } } = ui
  if (tutorialView.value) {
    const { aircraft, airfield, texts } = tutorialView.value.scenario()
    return { mode: ui.tutorial.title, exercise: texts.title, aircraft: aircraft.name, airfield: airfield.name, version: __COMMIT__, ...tutorialView.value.moment() }
  }
  if (desk.value && !started.value) return { mode: ui.scenario.editor.title, exercise: '', aircraft: '', airfield: '', version: __COMMIT__, step: screens.editor }
  if (aside.value && asideView.value) return { mode: ui.plans[aside.value], exercise: '', aircraft: '', version: __COMMIT__, ...asideView.value.moment() }
  const wait = drawn.value?.scenario
  // Nothing is drawn yet: there is no flight to tell.
  if (!review.value && !started.value && !wait && !away.value && mode.value !== 'lesson' && isToDraw.value) {
    return { mode: goal.value === 'exam' && mode.value === 'live' ? exam : modes[mode.value], exercise: ui.scenario.freeTitle, aircraft: '', airfield: '', version: __COMMIT__, step: screens.home }
  }
  const seen = review.value?.scenario ?? wait ?? (started.value ? scenario.value : mode.value === 'lesson' ? drawLesson(lesson.value) : example.value)
  const inLesson = review.value?.lesson ?? (mode.value === 'lesson' && !(started.value && flown.value) ? lesson.value : undefined)
  const flies = official.value || (started.value && flown.value) ? 'live' : mode.value
  return {
    mode: inLesson ? modes.lesson : official.value ? ui.exams.name : flies === 'live' && goal.value === 'exam' && !flown.value ? exam : modes[flies],
    exercise: inLesson?.title ?? seen.texts.title,
    aircraft: seen.aircraft.name,
    airfield: seen.airfield.name,
    version: __COMMIT__,
    ...((review.value ? reviewShown : flightShown).value?.moment() ?? { step: settingsOpen.value ? screens.settings : helpOpen.value ? screens.help : accountOpen.value ? screens.account : screens.home }),
  }
}
const away = computed(() => started.value || tutorialOn.value || helpOpen.value || settingsOpen.value || accountOpen.value || cards.value !== undefined || drawn.value !== undefined || desk.value !== undefined || aside.value !== undefined)
/** A trial goes back to the editor. */
const toMenuText = computed(() => (started.value && desk.value ? { long: ui.scenario.editor.toEditor, short: ui.scenario.editor.toEditorShort } : { long: ui.toMenu, short: ui.menu }))
/** From a lesson seen again too: the way back to the report has its own button. */
function toMenu() {
  if (tutorialOn.value) void leaveTutorial()
  else if (started.value) askToLeave()
  else if (cards.value) void closeCards()
  else if (aside.value) aside.value = undefined
  else if (drawn.value && official.value) askToLeave()
  else if (drawn.value) drawn.value = undefined
  else if (desk.value) void closeScenarios()
  else if (settingsOpen.value) void closeSettings()
  else if (helpOpen.value) void closeHelp()
  else void closeAccount()
}
useBack(() => away.value || waits.value, () => {
  if (feedbackDialog.value?.close() || lexiconDialog.value?.close()) return
  if (reviewAsked.value) return void (reviewAsked.value = undefined)
  if (reviewOpen.value) return void (reviewOpen.value = false)
  if (review.value) void backToReport()
  // From a scenario to the list, then to the home page.
  else if (started.value || !scenariosView.value?.toList()) toMenu()
}, readAddress)
</script>

<template>
  <header class="flex h-14 items-center justify-between px-3 sm:px-4">
    <div class="flex min-w-0 items-center gap-2 sm:gap-3">
      <button
        v-if="away" type="button" :aria-label="toMenuText.long" :title="toMenuText.long"
        class="flex size-11 shrink-0 items-center justify-center gap-2 rounded-md border border-ink bg-paper font-bold hover:bg-desk sm:w-auto sm:px-3" @click="toMenu"
      >
        <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
        <span class="max-sm:hidden">{{ toMenuText.short }}</span>
      </button>
      <!-- The title does the same for the mouse. For the keyboard, the arrow is enough. -->
      <h1 class="truncate font-bold" :class="away && 'cursor-pointer'" @click="away && toMenu()">VEAF-Academy</h1>
    </div>
    <div class="flex shrink-0 gap-3 text-sm sm:gap-4">
      <button v-if="offer && !away" ref="accountButton" type="button" class="link max-w-20 truncate sm:max-w-60" @click="accountOpen = true">{{ account?.name ?? ui.account.button }}</button>
      <button v-if="!away" ref="settingsButton" type="button" class="link" @click="settingsOpen = true">{{ ui.settings.title }}</button>
      <button v-if="review" type="button" class="link" @click="backToReport"><span class="max-sm:hidden">{{ ui.lesson.backToReport }}</span><span class="sm:hidden">{{ ui.lesson.backToReportShort }}</span></button>
      <button v-if="reviewOn && !inExam" type="button" class="link gap-1 text-magenta" :aria-label="format(ui.review.button, { n: reviewChanges.length })" @click="reviewOpen = true"><span class="max-sm:hidden">{{ ui.review.title }}</span><span class="sm:hidden">{{ ui.review.short }}</span> ({{ reviewChanges.length }})</button>
      <button v-if="!inExam" type="button" class="link gap-1.5" :title="ui.feedback.title" @click="feedbackDialog?.open(context())">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" class="sm:hidden"><path d="M3 3.5 H17 V13.5 H9 L5 17 V13.5 H3 Z M10 6 V9 M10 11 V11.6" class="fill-none stroke-ink" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" /></svg>
        <span class="max-sm:sr-only">{{ ui.feedback.title }}</span>
      </button>
      <!-- On the home page, it is beside the help. A mock exam explains nothing before its end. -->
      <button v-if="away && !inExam" type="button" class="link" @click="lexiconDialog?.open()">{{ ui.lexicon.title }}</button>
      <button type="button" class="link" @click="sourcesDialog?.open()"><span class="max-sm:hidden">{{ ui.sources }}</span><span class="sm:hidden">{{ ui.sourcesShort }}</span></button>
    </div>
  </header>
  <main class="px-3 pb-3 sm:px-4 sm:pb-4">
    <TutorialView v-if="tutorialOn" ref="tutorialView" :pilot="settings" :asking="waits" @leave="leaveTutorial" @lesson="toFirstLesson" />
    <LessonView
      v-if="review" ref="reviewShown" :key="`review ${reviews}`" v-model:show-reference="showReference" :asking="waits" :lesson="review.lesson" :scenario="review.scenario" :from="review.card" :example="review.example"
      @again="seeAgain({ lesson: review.lesson })" @yours="flyLesson(review.scenario, review.lesson)" @seen="lessonSeenNow(review.lesson.id, flightOf)"
    />
    <!-- Hidden during a trial, not closed: the author comes back to the same examples. -->
    <ScenariosView v-if="desk" v-show="!started" ref="scenariosView" :choices="choices" :edit="desk.edit" @try="tryScenario" />
    <!-- Hidden, not closed: the pilot comes back to the same report. -->
    <ExerciseView
      v-if="started && mode === 'steps' && !flown && !official" v-show="!review" ref="flightShown" :key="flight" v-model:show-reference="showReference" :scenario="scenario" :asking="asking || waits" @flying="running = $event"
      @again="start" @home="leave" @lesson="openLesson" @result="keepResult"
    />
    <LessonView
      v-else-if="started && mode === 'lesson' && !flown && !official" ref="flightShown" :key="`lesson ${flight}`" v-model:show-reference="showReference" :asking="waits" :lesson="lesson" :scenario="scenario"
      @again="start" @yours="flyLesson(scenario, lesson)" @seen="lessonSeenNow(lesson.id, flightOf)"
    />
    <LiveView
      v-else-if="started" v-show="!review" ref="flightShown" :key="-flight" v-model:show-reference="showReference"
      :scenario="scenario" :exam="isExam" :official="official !== undefined" :level="official?.exam.level ?? level" :asking="asking || waits" @flying="running = $event" @again="official ? examAgain() : flown ? begin(flown) : start()" @home="leave" @lesson="openLesson" @result="keepResult"
    >
      <template #verdict><ExamVerdict v-if="official?.mark" :exam="official.exam" :mark="official.mark" :state="examState" @send="sendMarks(official.account)" /></template>
    </LiveView>
    <SettingsView v-else-if="settingsOpen" @close="closeSettings" />
    <AccountView v-else-if="accountOpen && !tutorialOn" :arrival="arrival" @close="closeAccount" />
    <ListeningView v-else-if="aside === 'listen'" ref="asideView" :choice="toHear" :asking="waits" />
    <TracingView v-else-if="aside === 'trace'" ref="asideView" :choice="toTrace" :aircraft="settings.aircraft" />
    <LessonCardsView v-else-if="cards" :key="`${cards.lesson.id} ${cards.at}`" :lesson="cards.lesson" :scenario="cards.scenario" :at="cards.at" @start="start" />
    <BriefingView v-else-if="drawn" :key="drawn.number" :drawn="drawn" :exam="official?.exam" @fly="begin(drawn.scenario)" @another="prepare()" />
    <HelpView v-else-if="helpOpen" @close="closeHelp" @tutorial="openTutorial" @lessons="helpToLessons" @settings="helpToSettings" @lexicon="lexiconDialog?.open()" @review="reviewOpen = true" />
    <HomeView v-else-if="!tutorialOn && !desk" :choices="choices" :exam-busy="examBusy" :exam-trouble="examTrouble" @start="start" @exam="takeExam" @account="accountOpen = true" @again="prepare" @cards="openCards" @prepare="openScenarios">
      <div v-if="tutorialOffer === 'new'" role="group" aria-labelledby="tutorial-offer" class="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border-2 border-magenta bg-magenta-pale px-4 py-3">
        <p class="min-w-60 flex-1"><strong id="tutorial-offer">{{ ui.tutorial.offer }}</strong> {{ ui.tutorial.offerText }}</p>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
          <button type="button" class="btn-main" @click="openTutorial">{{ ui.tutorial.follow }}</button>
          <button type="button" class="link" @click="skipTutorial">{{ ui.tutorial.skip }}</button>
        </div>
      </div>
      <p v-if="linkTrouble" role="alert" class="mb-4 rounded-md border-2 border-magenta px-3 py-2 font-bold">{{ linkTrouble }}</p>
      <ProgressOffer v-if="account" :name="account.name" />
      <div class="-mt-2 mb-1 flex justify-end gap-5 text-sm sm:-mt-4">
        <button ref="tutorialButton" type="button" class="link" @click="openTutorial">{{ ui.tutorial.title }}</button>
        <button ref="helpButton" type="button" class="link" @click="helpOpen = true">{{ ui.help.title }}</button>
        <button type="button" class="link" @click="lexiconDialog?.open()">{{ ui.lexicon.title }}</button>
      </div>
    </HomeView>
  </main>
  <LeaveDialog ref="leaveDialog" v-model:open="asking" :exam="isExam && started" :official="official !== undefined" @leave="leave" />
  <FeedbackDialog ref="feedbackDialog" v-model:open="feedbackOpen" />
  <ReviewDialog :free="!started && !tutorialOn" @see="seeReviewed" />
  <ReviewEditor />
  <LexiconDialog ref="lexiconDialog" v-model:open="lexiconOpen" />
  <SourcesDialog ref="sourcesDialog" />
</template>
