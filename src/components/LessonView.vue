<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Lesson } from '../data/schema'
import { marksOf, momentAt, places } from '../exercise/history'
import * as engine from '../journal/lesson'
import { useJournal } from '../journal/useJournal'
import { TAXI_SPEED, taxiesHome, type FastSpeed, type Transmission } from '../exercise/live'
import { circuitCorners } from '../exercise/reference'
import { hasWeather } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import { keyOf, withKeys } from '../settings/keys'
import { useSettings } from '../settings/useSettings'
import { momentOf } from '../feedback'
import { cardOf, pieceOfCard, shownBriefing, shownMessage } from '../review/places'
import { useReview } from '../review/useReview'
import { format, ui } from '../ui'
import FlightDisplay from './FlightDisplay.vue'
import CircuitBox from './CircuitBox.vue'
import LessonCards from './LessonCards.vue'
import LessonSpread from './LessonSpread.vue'
import SoundBoxes from './SoundBoxes.vue'
import SoundTrouble from './SoundTrouble.vue'
import { useStored } from './useStored'
import { useVoices } from './useVoices'
import RadioLog from './RadioLog.vue'
import TimeBar from './TimeBar.vue'
import { useChart } from './useChart'
import { useGuard } from './useGuard'
import FlightBroken from './FlightBroken.vue'
import WeatherMessage from './WeatherMessage.vue'

/** A lesson: the app flies and talks, and explains what it does. The pilot looks, or somebody tells the lesson to a room. */
const props = defineProps<{
  lesson: Lesson
  scenario: Scenario
  /** The card to begin with, from 0. The cards before it are in the pile. */
  from?: number
  /** Seen from an exercise, when it is not the flight of the pilot: what it is. */
  example?: string
  /** The app asks the pilot something, over the lesson: it waits. */
  asking?: boolean
}>()
const emit = defineEmits<{ again: []; yours: []; seen: [] }>()
const showReference = defineModel<boolean>('showReference', { required: true })
const { lesson, scenario: s } = props
const circuit = circuitCorners(s)
const chart = useChart(s, () => session.value.route)
const player = useVoices(s)
const { broken, guard } = useGuard()
const { keys } = useSettings()
const heading = ref<HTMLElement>()
const log = useStored('lesson-log', ['open', 'closed'])
const panelCards = ref<HTMLElement>()

/** The whole flight, known from the beginning: any moment of it can be flown again. */
const film = engine.lessonFilm(lesson, s)
const where = places(film)
const marks = marksOf(film, () => false)
const cards = engine.cardsOf(lesson, s, film)
const cardMarks = cards.map((x) => engine.markedAt(s, circuit, x.pause, x.session))
const parts = lesson.pauses.map(({ title }) => ({ title, lap: 1 }))

const session = shallowRef(cards[props.from ?? -1]?.session ?? film[0]!.session)
const present = computed(() => engine.placeInFilm(film, session.value))

// --- The clock ---------------------------------------------------------------------------------
const paused = ref(false)
useJournal(s, session, { mode: 'lesson', lesson: lesson.id }, { pause: () => paused.value })
const speed = ref<1 | FastSpeed>(1)
const flying = computed(() => session.value.phase === 'flying')
watch(flying, (now) => now || emit('seen'))
const moves = computed(() => flying.value && !session.value.explaining && !paused.value && !props.asking)
let frame = 0
let last = 0
let owed = 0
/** For the aircraft to move between two steps. */
const sinceStep = () => owed
const advance = guard((now: number) => {
  if (moves.value) {
    const voices = player.voices.value
    // At most a quarter of a second: a tab left in the background must not jump ahead.
    owed += Math.min((now - last) / 1000, 0.25) * engine.lessonRate(session.value, { fast: speed.value !== 1 ? speed.value : taxiesHome(s, session.value) ? TAXI_SPEED : undefined, voices })
    ;({ session: session.value, owed } = engine.flyLessonFor(lesson, s, session.value, owed, voices))
  }
})
function onFrame(now: number) {
  advance(now)
  last = now
  frame = requestAnimationFrame(onFrame)
}
/** On a phone, the chart and the cards do not fit together: the page goes to what matters now. */
function follow() {
  if (matchMedia('(min-width: 64rem)').matches) return
  if (flying.value && session.value.explaining) panelCards.value?.scrollIntoView()
  else window.scrollTo(0, 0)
}
onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(onFrame)
  window.addEventListener('keydown', onKey)
  heading.value?.focus({ preventScroll: true })
  follow()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  hearing++
  player.stop()
})

// --- The review of an instructor ---------------------------------------------------------------
const { on: reviewing, find } = useReview()
const route = cards[0]!.route
/** What the changes make of a message: the flight does not know them. */
function withChanges(said: Transmission) {
  if (!reviewing.value) return { text: said.text, changed: false }
  const at = cardOf(lesson.pauses[0]!)
  const briefed = said.line === -1 ? cards.find((x) => x.said?.line === -1 && x.said.text === said.text) : undefined
  return (briefed && shownBriefing(s, briefed, cardOf(briefed.pause), find)) ?? shownMessage(s, route, said, at, find)
}
const logLines = computed(() => session.value.log.map((x) => {
  const { text, changed } = withChanges(x)
  return changed ? { ...x, text, said: x } : x
}))
const shownTitle = computed(() => {
  const piece = pieceOfCard(s, pause.value, 'title')!
  return piece.render(find(piece, cardOf(pause.value))?.after ?? piece.raw)
})

// --- What is heard -----------------------------------------------------------------------------
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
let hearing = 0
/** Changes when the lesson jumps to another moment: what was on air there is heard again. */
const jumps = ref(0)
// One message at a time, on the two frequencies. After a pause, the sentence is heard again from its beginning. Without the voices, the clock does not wait for this.
watch([() => (paused.value || props.asking ? undefined : engine.saidNow(session.value)), jumps], async ([said]) => {
  const mine = ++hearing
  if (!said) return player.stop()
  const began = performance.now()
  // Changed by an instructor: its words have no voice yet, and the old ones would say something else.
  const { text, changed } = withChanges(said)
  if (changed) player.stop()
  const heard = !changed && await player.hear(said, true)
  // Not heard: leave the time to read it.
  if (!heard) await wait(Math.max(1500 + 60 * text.length - (performance.now() - began), 0))
  await wait(said.flight ? 100 : 400)
  if (mine === hearing) session.value = engine.flyLesson(lesson, s, session.value, true)
})
/** Until the tower has given it, nobody knows it. */
const weather = computed(() => hasWeather(s, session.value.log.filter((x) => x !== session.value.onAir)))
/** Again, on demand: never over a sentence of the flight. */
function listen(said: Transmission) {
  if (!moves.value || !engine.saidNow(session.value)) void player.hear(said)
}

// --- Going on, or elsewhere --------------------------------------------------------------------
const pause = computed(() => engine.pauseOf(lesson, session.value))
const marked = computed(() => (session.value.explaining ? engine.markedAt(s, circuit, pause.value, session.value) : undefined))
function goOn() {
  player.stop()
  paused.value = false
  if (session.value.explaining) session.value = engine.goOn(session.value)
}
/** At a pause, the instruments show what it explains, although nothing moves. */
const orders = computed(() => (session.value.explaining ? cards[session.value.reached - 1]!.orders : session.value.orders))
const stopped = computed(() => session.value.explaining || paused.value)
/** Any moment of the flight, past or to come. It waits there: the pilot goes on when they want. */
function look(place: number) {
  owed = 0
  session.value = film[momentAt(where, place)]!.session
  paused.value = flying.value && !session.value.explaining
  jumps.value++
}
/** Back to the moment of this card. */
function review(card: engine.LessonCard) {
  owed = 0
  session.value = card.session
  paused.value = false
  jumps.value++
}
function onKey(event: KeyboardEvent) {
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat || document.querySelector('dialog[open]')) return
  if (keyOf(event) !== keys.pause || !flying.value) return
  event.preventDefault()
  if (stopped.value) goOn()
  else paused.value = true
}

const count = computed(() => format(ui.lesson.count, { n: Math.max(session.value.reached, 1), total: lesson.pauses.length }))
const state = computed(() => (session.value.explaining ? count.value : paused.value ? ui.pause.on : ui.lesson.flying))
const title = computed(() => (flying.value ? `${count.value} : ${shownTitle.value}` : ui.lesson.over))
// A lesson hides nothing: its runway is known from the beginning.
defineExpose({ moment: () => momentOf(s, session.value, title.value, true) })
// Whoever uses the keyboard or a screen reader follows the lesson: the new explanation. On the time bar, they stay there.
watch(() => `${session.value.reached}/${session.value.explaining}/${flying.value}`, async () => {
  await nextTick()
  if (document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'range') return
  follow()
  if (session.value.explaining || !flying.value) heading.value?.focus({ preventScroll: true })
})
</script>

<template>
  <div class="flex flex-col gap-3 lg:grid lg:h-[calc(100dvh-4.5rem)] lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[minmax(0,1fr)]" :class="flying && 'beside:grid beside:grid-cols-2 beside:items-start'">
    <FlightBroken :broken="broken" @again="emit('again')" />
    <!-- The circuit box does what it says: a lesson has no runway to hide. -->
    <FlightDisplay
      :scenario="s" :flight="session.flight" :orders="orders" :trail="session.trail" :route="session.route" :detours="session.detours" :wing="session.wing" :circuit="circuit" :marked="marked" :windsock-marked="session.explaining && pause.mark === 'windsock'"
      :approach="chart.shown.value" :show-circuit="showReference" :weather="weather" :owed="sinceStep" lesson
    >
      <!-- On a phone, what to do next comes before all the cards. -->
      <template v-if="!flying" #instead>
        <LessonSpread :scenario="s" :cards="cards" :circuit="circuit" :marks="cardMarks" :example="example" @listen="listen" @review="review" />
      </template>
      <!-- One bar for the whole lesson: it can be dragged back from the end. -->
      <template #default>
        <TimeBar :film="film" :steps="parts" :present="present" :marks="marks" @look="look" />
      </template>
    </FlightDisplay>

    <!-- On a low screen, the whole panel scrolls rather than a card without room for its text. -->
    <div class="flex min-h-0 flex-col rounded-md border border-line bg-paper [scrollbar-width:thin] lg:overflow-y-auto">
      <!-- Read at the first pause. Then it folds, even in flight: the cards need the room. -->
      <WeatherMessage :scenario="s" :on-ground="session.reached <= 1" :told="weather" class="shrink-0" />

      <h2 ref="heading" tabindex="-1" :class="flying ? 'sr-only' : 'px-4 pt-3 text-xl font-bold sm:px-5'">{{ title }}</h2>
      <template v-if="flying">
        <p ref="panelCards" role="status" class="shrink-0 truncate px-4 pt-2 text-sm text-ink-soft sm:px-5">{{ lesson.title }} · {{ state }}</p>
        <LessonCards
          :scenario="s" :cards="cards" :circuit="circuit" :marks="cardMarks" :now="Math.max(session.reached - 1, 0)" :explaining="session.explaining" :example="example"
          class="h-[28rem] beside:h-[calc(100svh-6rem)] shrink-0 px-2 sm:px-3 lg:h-auto lg:min-h-104 lg:flex-1" @listen="listen" @review="review"
        />
        <div class="sticky bottom-0 z-10 flex shrink-0 flex-wrap items-center gap-2 border-t border-line bg-paper px-4 py-2 sm:px-5">
          <!-- One button for both: it keeps the focus. -->
          <button type="button" class="min-h-12 flex-1" :class="stopped ? 'btn-talk' : 'btn-second text-lg'" @click="stopped ? goOn() : (paused = true)">
            {{ stopped ? ui.lesson.goOn : ui.pause.pause }} <span class="text-sm font-normal opacity-80 max-lg:hidden">({{ withKeys(ui.pause.key, keys) }})</span>
          </button>
          <div role="group" :aria-label="ui.lesson.speed" class="flex rounded-md border border-ink p-0.5">
            <button v-for="x in [1, 5, 10] as const" :key="x" type="button" :aria-pressed="speed === x" class="min-h-11 min-w-11 rounded font-bold" :class="speed === x && 'bg-ink text-white'" @click="speed = x">
              {{ format(ui.lesson.rate, { rate: x }) }}
            </button>
          </div>
        </div>
      </template>
      <div v-else class="grid flex-1 content-start gap-2 px-4 py-3 sm:px-5">
        <p class="mb-1">{{ ui.lesson.overHint }}</p>
        <button type="button" class="btn-main" @click="emit('yours')">{{ ui.lesson.yours }}</button>
        <button type="button" class="btn-second" @click="emit('again')">{{ ui.lesson.again }}</button>
      </div>

      <section class="shrink-0 border-t border-line">
        <button type="button" class="flex min-h-11 w-full items-center justify-between px-4 text-sm font-bold sm:px-5" :aria-expanded="log === 'open'" @click="log = log === 'open' ? 'closed' : 'open'">
          {{ ui.log.title }}
          <svg width="14" height="8" viewBox="0 0 14 8" aria-hidden="true" :class="log === 'open' && 'rotate-180'"><path d="M1 1 L7 7 L13 1" class="fill-none stroke-ink" stroke-width="2" /></svg>
        </button>
        <div v-if="log === 'open'" class="flex h-40 flex-col"><RadioLog compact :lines="logLines" :silent="(x) => 'said' in x" @listen="listen" /></div>
      </section>

      <div class="flex shrink-0 flex-wrap gap-x-5 border-t border-line px-4 py-1 text-sm sm:px-5">
        <SoundBoxes />
        <template v-if="flying">
          <CircuitBox v-model="showReference" :axis="s.instruments" />
          <label v-if="s.chart" class="flex min-h-11 items-center gap-2"><input v-model="chart.shown.value" type="checkbox" class="size-4 accent-ink" />{{ s.airfield.visualRoutes ? ui.vac.show : ui.vac.showPoints }}</label>
        </template>
        <SoundTrouble :why="player.failed.value" class="pb-2" />
      </div>
    </div>
  </div>
</template>
