<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { circuitCorners, neutralCorners } from '../exercise/reference'
import { cardOfStep, lessonOfFlight, type LessonPlace } from '../exercise/lesson'
import { stepsOutcome, type Outcome } from '../progress/results'
import * as history from '../journal/history'
import { circuitGivesRunway, hasWeather, knowsRunway, scenarioAt, stepAt, stepBack, textsAt } from '../exercise/route'
import { isAnswer, talksToFlight } from '../exercise/live'
import { startT, type Scenario } from '../exercise/scenario'
import { tunedTo } from '../stations'
import * as engine from '../journal/session'
import type { Message } from '../exercise/live'
import { useJournal } from '../journal/useJournal'
import { busy } from '../exercise/spacing'
import { momentOf } from '../feedback'
import { stillCheckingIn } from '../exercise/wingmen'
import type { Reply } from '../exercise/slips'
import { STEP_S } from '../sim/flight'
import { stepCounts, stepsText } from '../report'
import { format, ui } from '../ui'
import { useChart } from './useChart'
import { useGuard } from './useGuard'
import FlightBroken from './FlightBroken.vue'
import { useExchange } from './useExchange'
import SoundBoxes from './SoundBoxes.vue'
import SoundTrouble from './SoundTrouble.vue'
import { useCircuit } from './useCircuit'
import AfterFlight from './AfterFlight.vue'
import CircuitBox from './CircuitBox.vue'
import FlightDisplay from './FlightDisplay.vue'
import HeardPanel from './HeardPanel.vue'
import LessonCardDialog from './LessonCardDialog.vue'
import LastHeard from './LastHeard.vue'
import LessonLink from './LessonLink.vue'
import PickKey from './PickKey.vue'
import RadioLog from './RadioLog.vue'
import ReportCopy from './ReportCopy.vue'
import RadioPanel from './RadioPanel.vue'
import TimeBar from './TimeBar.vue'
import { placesOf, titleOf } from './titles'
import { useWideScreen } from './useSize'
import ScratchpadBox from './ScratchpadBox.vue'
import { useStepKeys } from './stepKeys'
import { useStored } from './useStored'
import WeatherMessage from './WeatherMessage.vue'

/** `asking`: the app asks the pilot something, over this flight. */
const props = defineProps<{ scenario: Scenario; asking?: boolean }>()
const emit = defineEmits<{ flying: [now: boolean]; again: []; home: []; lesson: [place: LessonPlace]; result: [outcome: Outcome] }>()
const showReference = defineModel<boolean>('showReference', { required: true })
const s = props.scenario
/** At the moment shown: on some airfields, the runway changes on the way. */
const here = computed(() => scenarioAt(s, viewRoute.value))
const circuit = computed(() => circuitCorners(here.value))
const chart = useChart(s, () => viewRoute.value)
const hidesRunway = computed(() => circuitGivesRunway(here.value, view.value))
const { shown: circuitShown, note: circuitNote } = useCircuit(showReference, () => hidesRunway.value, { neutral: Boolean(neutralCorners(s)), controlled: s.exercise.controlled })

/** How many simulated seconds go by in one real second. Voices are heard in real time. */
const PACE = { flying: 7, consequence: 4, radio: 1, radioDone: 1 }
/** Time to read an exchange that was not heard, in milliseconds. */
const readingTime = (lines: readonly { text: string }[]) => 1500 + 60 * lines.reduce((n, l) => n + l.text.length, 0)

const session = shallowRef(engine.startSession(s))
const film = shallowRef(history.record([], session.value))
/** The same film, with the rest of the exercise flown by the app: what the time bar shows. */
const whole = shallowRef(history.toTheEnd(s, film.value))
/** Index in the whole film of the moment being looked at. Nothing: the present, and the exercise goes on. */
const shown = ref<number>()
const present = computed(() => {
  if (shown.value !== undefined) return film.value.length - 1
  const { at, session: now } = film.value.at(-1)!
  return Math.max(whole.value.filter((m) => m.at <= at && m.session.stepIndex <= now.stepIndex).length - 1, 0)
})
const marks = computed(() => history.marksOf(whole.value.slice(0, present.value + 1), (x) => Boolean(x.refused)))
/** What is drawn. The exercise itself is always `session`. */
const view = computed(() => (shown.value === undefined ? session.value : whole.value[shown.value]!.session))
watch(
  session,
  (now, before) => {
    film.value = history.record(film.value, now)
    if (!history.sameEvent(now, before)) whole.value = history.toTheEnd(s, film.value)
  },
  { flush: 'sync' },
)
const seed = ref(Math.floor(Math.random() * 1e6))
const exchange = useExchange(s, () => (shown.value === undefined ? { log: session.value.log, t: session.value.flight.t } : undefined))
const { onAir, othersTalk } = exchange
const { broken, guard } = useGuard()
const heading = ref<HTMLElement>()
watch(() => session.value.phase !== 'finished' && !broken.value, (now) => emit('flying', now), { immediate: true })

const wide = useWideScreen()
/** What the pilot has to do now. */
const panel = ref<HTMLElement>()
useStepKeys(panel)

const mode = useStored('radio-mode', ['choose', 'say'])

// --- The clock ---------------------------------------------------------------------------------
/** In the middle of an exchange, the tower has nothing to say yet: another aircraft is not on the final. */
const heldHere = computed(() => session.value.phase === 'flying' && session.value.next === 'radio' && session.value.lineIndex > 0)
/** A card of the lesson is open over the exercise: the aircraft waits. */
const reading = ref(false)
let frame = 0
let last = 0
let owed = 0
/** For the aircraft to move between two steps. */
const sinceStep = () => owed
const advance = guard((now: number) => {
  const phase = session.value.phase
  if (shown.value === undefined && !reading.value && !props.asking && engine.isMoving(s, session.value, Boolean(onAir.value)) && phase in PACE) {
    // At most a quarter of a second: a tab left in the background must not jump ahead.
    // A sentence is heard in its own time: the flight does not run ahead of it. The wingmen answer in turn, at their pace.
    const { runUp, power } = session.value.orders
    const answering = stillCheckingIn(session.value) || (runUp && power !== 'takeoff')
    owed += Math.min((now - last) / 1000, 0.25) * (onAir.value || answering ? 1 : PACE[phase as keyof typeof PACE])
    let next = session.value
    for (; owed >= STEP_S && engine.isMoving(s, next, Boolean(onAir.value)); owed -= STEP_S) next = engine.tick(s, next, Boolean(onAir.value))
    session.value = next
    // What is left when the aircraft has to stop: the picture stays where it is.
    owed = Math.min(owed, STEP_S)
  }
})
function onFrame(now: number) {
  advance(now)
  last = now
  frame = requestAnimationFrame(onFrame)
}
onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(onFrame)
  heading.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  clearTimeout(leaving)
})

// --- What is on screen -------------------------------------------------------------------------
const stepIndex = computed(() => engine.shownStep(view.value))
const viewRoute = computed(() => view.value.route)
const step = computed(() => stepAt(s, viewRoute.value, stepIndex.value))
/** Whose words the texts take: the step on screen may be the one before. */
const words = computed(() => scenarioAt(s, viewRoute.value, stepIndex.value))
const texts = computed(() => textsAt(s, viewRoute.value, stepIndex.value))
/** All the steps, up to the end of the exercise if the pilot announces nothing new. */
const wholeRoute = computed(() => whole.value.at(-1)!.session.route)
const steps = computed(() => placesOf(s, wholeRoute.value))
defineExpose({
  moment() {
    const over = view.value.phase === 'finished'
    return momentOf(here.value, view.value, over ? ui.feedback.screens.report : steps.value[stepIndex.value]!.title, over)
  },
})
const options = computed(() => engine.shuffled(step.value.options, seed.value + stepIndex.value))
const mistake = computed(() => {
  const id = view.value.mistake?.optionId
  return id ? texts.value.options[id] : undefined
})
/** True between the right decision and the end of the step. */
const decided = computed(() => view.value.phase === 'flying' && view.value.next === 'radio')
/** What to say about the right decision while the aircraft carries it out. */
const praise = computed(() => {
  // A step without a message has nothing else to say until the next decision.
  const silent = view.value.phase === 'flying' && !step.value.radioAt && view.value.stepIndex > 0
  if (!decided.value && !silent) return undefined
  const right = step.value.options.find((o) => o.correct)!
  return { explain: texts.value.options[right.id]!.explain, silence: texts.value.silence }
})
const line = computed(() => engine.currentLine(s, session.value))
const log = computed(() => view.value.log)
const weather = computed(() => hasWeather(here.value, log.value))
/** Who is heard now, for who does not hear them well. */
const talking = computed(() => (onAir.value && onAir.value.who !== 'pilot' ? format(ui.talk.talks, { who: onAir.value.callsign ?? s.interpolate(onAir.value.magic ? '{magic}' : '{station}') }) : undefined))
/** What the tower said, when the message is an answer to it. */
const toAnswer = computed(() => (line.value && isAnswer(s, line.value) ? session.value.log.findLast((x) => x.who === 'tower' && !x.to && x !== question.value) : undefined))
/** What somebody asks about the message of the pilot, which lacked something. */
const question = computed(() => (session.value.question ? session.value.log.findLast(({ text }) => text === session.value.question!.text) : undefined))
/** The place is taken: the aircraft waits for the next decision. */
const waiting = computed(() => {
  const { phase, next, stepIndex: now, flight, orders, detours } = session.value
  if (phase !== 'flying' || next !== 'decision') return undefined
  const step = stepAt(s, session.value.route, now)
  return step.waitsFor && busy(scenarioAt(s, session.value.route), step.waitsFor, flight, orders, detours) ? ui.waiting : undefined
})
const skipped = computed(() => history.skippedSteps(film.value).map((i) => steps.value[i]?.title).join(', '))
const tally = computed(() => stepCounts(session.value, history.skippedSteps(film.value)))
const nth = computed(() => engine.lineOfStep(s, session.value))
watch(() => session.value.phase === 'finished', (over) => over && emit('result', stepsOutcome(s, session.value, skipped.value !== '')))
const errors = computed(() => session.value.scores.map((score) => ({ ...score, title: titleOf(s, score.step, score.lap), about: cardsAbout(score) })))
/** Two wrong messages of a step may have the same card: one link is enough. */
function cardsAbout({ step, missed, actionErrors }: engine.Score): (number | undefined)[] {
  const card = (line: number) => {
    const place = cardOfStep(s, session.value.route, step, line)
    return place && `${place.lesson.id} ${place.card}`
  }
  return missed.length ? missed.filter((x, i) => missed.findIndex((y) => card(y) === card(x)) === i) : actionErrors ? [undefined] : []
}

// Everybody is heard as soon as they talk. After the last line of a step, the exercise goes on by itself.
let leaving: ReturnType<typeof setTimeout> | undefined
watch(
  () => shown.value === undefined && session.value.phase === 'radioDone' && !exchange.onAir.value && session.value.stepIndex,
  (now) => {
    clearTimeout(leaving)
    // Only for a sound that could not be played: without the voices, the radio log is enough.
    if (now !== false) leaving = setTimeout(() => (session.value = engine.leaveRadio(s, session.value)), exchange.unheard.value.length ? readingTime(exchange.unheard.value) : 600)
  },
)

// --- Going back --------------------------------------------------------------------------------
function look(place: number) {
  if (shown.value === undefined) whole.value = history.toTheEnd(s, film.value)
  shown.value = history.momentAt(history.places(whole.value), place)
  if (shown.value === film.value.length - 1) backToPresent()
}
const inFuture = computed(() => shown.value !== undefined && shown.value > present.value)
function backToPresent() {
  if (shown.value === undefined) return
  shown.value = undefined
}
function goOnFromHere() {
  if (shown.value === undefined) return
  film.value = history.resumeFrom(whole.value, shown.value)
  session.value = film.value.at(-1)!.session
  whole.value = history.toTheEnd(s, film.value)
  backToPresent()
}

const placeNow = () => [session.value.stepIndex, session.value.phase, session.value.lineIndex, session.value.heard?.told].join('/')
// Keyboard and screen reader users follow the exercise from one phase to the next.
watch(
  () => `${shown.value === undefined}/${placeNow()}`,
  async () => {
    await nextTick()
    // Whoever moves along the time bar with the keyboard stays on it.
    if (document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'range') return
    if (document.activeElement instanceof HTMLTextAreaElement) return // Nor whoever writes in the Scratchpad.
    heading.value?.focus({ preventScroll: true })
    if (!wide.value) heading.value?.scrollIntoView({ block: 'nearest' })
  },
)

const canComeBack = computed(() => stepBack(s, session.value.route[session.value.stepIndex]!) !== undefined)
/** The lesson that shows such a flight. */
const lesson = computed(() => (session.value.phase === 'finished' ? lessonOfFlight(s, session.value.route) : undefined))
const cardDialog = ref<InstanceType<typeof LessonCardDialog>>()
function readCard(place: LessonPlace) {
  reading.value = true
  void cardDialog.value?.open(place)
}
function closeCard() {
  exchange.stop()
  reading.value = false
}
const choose = guard((id: string) => void (session.value = engine.chooseAction(s, session.value, id)))
const skip = guard(() => {
  exchange.stop()
  session.value = engine.skipAhead(s, session.value, (now) => (film.value = history.record(film.value, now)))
})
const retry = () => (session.value = engine.backToDecision(session.value))
/** Somebody asks for what this message lacks. Otherwise, it is only wrong. */
function ask(message: Message): boolean {
  if (!engine.questionFor(s, session.value, message)) return false
  session.value = engine.messageAsked(s, session.value, message, nth.value)
  return true
}
const missed = (text?: string) => (session.value = engine.messageMissed(session.value, text, line.value?.flight, nth.value))
/** After a message that is right: another choice was better. It stays until the pilot decides again. */
const remark = ref<{ text: string; stepIndex: number }>()
const remarkNow = computed(() => {
  const { stepIndex: now, phase } = session.value
  const after = now - (remark.value?.stepIndex ?? Infinity)
  return shown.value === undefined && (after === 0 || (after === 1 && phase === 'decision')) ? remark.value?.text : undefined
})
/** What the pilot did after listening was right: why, until something else happens. */
const listened = ref<{ text: string; place: string }>()
const listenedNow = computed(() => (shown.value === undefined && listened.value?.place === placeNow() ? listened.value.text : undefined))
function afterListening(next: engine.Session, text: string) {
  const known = session.value.heard?.told
  session.value = next
  listened.value = next.phase === 'heard' || known ? undefined : { text, place: placeNow() }
}
const keepQuiet = guard(() => afterListening(engine.keepQuiet(s, session.value), session.value.heard?.slip ? ui.listening.lenient : ui.listening.right))
const answerOther = guard((message?: Reply) => afterListening(engine.answerOther(s, session.value, message), ui.listening.answered))
function passed(alreadyHeard: boolean, intent?: string | null, text?: string, better?: string) {
  remark.value = better ? { text: better, stepIndex: session.value.stepIndex } : undefined
  if (alreadyHeard) exchange.saidAloud()
  session.value = engine.messagePassed(s, session.value, intent, text)
}
useJournal(s, session, { mode: 'steps', settings: { radio: mode.value, seed: seed.value } }, { card: () => reading.value, looks: () => (shown.value === undefined ? undefined : view.value.flight.t) })
</script>

<template>
  <div class="flex flex-col gap-3 beside:grid beside:grid-cols-2 beside:items-start lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[minmax(0,1fr)] lg:h-[calc(100dvh-4.5rem)]">
    <FlightBroken :broken="broken" @again="emit('again')" />
    <FlightDisplay :key="here.runway" :scenario="here" :flight="view.flight" :orders="view.orders" :trail="view.trail" :route="viewRoute" :detours="view.detours" :wing="view.wing" :circuit="circuit" :approach="chart.shown.value" :show-circuit="circuitShown" :hides-runway="hidesRunway" :weather="weather" :mistake-from="view.mistake?.resume.trail.length" :owed="sinceStep">
      <template v-if="wide" #corner><ScratchpadBox /></template>
      <TimeBar :film="whole" :steps="steps" :present="present" :shown="shown" :marks="marks" @look="look" />
    </FlightDisplay>

    <div class="flex min-h-0 flex-col rounded-md border border-line bg-paper">
      <div class="border-b border-line px-4 pb-3 pt-3 sm:px-5">
        <p class="mb-1.5 text-sm text-ink-soft">
          {{ format(ui.step, { n: stepIndex + 1, total: steps.length }) }}
        </p>
        <ol class="flex" :class="steps.length > 30 ? 'gap-px' : 'gap-1'" aria-hidden="true">
          <li
            v-for="({ title }, i) in steps" :key="i" class="h-1.5 flex-1 rounded-full" :title="title"
            :class="i < stepIndex || view.phase === 'finished' ? 'bg-ink' : i === stepIndex ? 'bg-magenta' : 'bg-line'"
          ></li>
        </ol>
      </div>
      <ScratchpadBox v-if="!wide" class="mx-4 mt-2 shrink-0 sm:mx-5" />
      <WeatherMessage :key="here.runway" :scenario="here" :on-ground="view.flight.onGround" :told="weather" />

      <div ref="panel" class="min-h-0 px-4 py-4 sm:px-5 lg:overflow-y-auto">
        <h2 ref="heading" tabindex="-1" class="mb-3 text-xl font-bold max-lg:portrait:scroll-mt-[calc(var(--display,0px)+0.75rem)]">
          {{ view.phase === 'finished' ? ui.finishedTitle : texts.title }}
        </h2>

        <p v-if="s.mission && view.phase !== 'finished'" class="mb-3 text-sm">{{ ui.talk.tuned }} : <strong>{{ tunedTo(s, view.orders.tuned) }}</strong></p>
        <p v-if="listenedNow" role="status" class="mb-4 border-l-4 border-good bg-good-pale px-3 py-2">{{ listenedNow }}</p>
        <p v-if="remarkNow" role="status" class="mb-4 border-l-4 border-good bg-good-pale px-3 py-2">{{ remarkNow }}</p>
        <template v-if="shown !== undefined">
          <p v-if="view.phase === 'decision'" class="mb-4">{{ words.interpolate(texts.situation) }}</p>
          <template v-if="mistake">
            <p class="mb-1 font-bold">{{ ui.yourChoice }}</p>
            <p class="mb-3">{{ words.interpolate(mistake.text) }}</p>
            <div class="mb-4 border-l-4 border-bad bg-bad-pale px-3 py-2">
              <p class="mb-1 font-bold">{{ ui.correction }}</p>
              <p>{{ words.interpolate(mistake.explain) }}</p>
              <LessonLink :scenario="s" :route="wholeRoute" :step="viewRoute[stepIndex]!" @open="readCard" />
            </div>
          </template>
          <p v-if="praise" class="mb-4 border-l-4 border-good bg-good-pale px-3 py-2">{{ words.interpolate(praise.explain) }}</p>
          <p role="status" class="mb-3 text-ink-soft">{{ inFuture ? ui.future : ui.past }}</p>
          <div class="mb-3 grid gap-2">
            <button type="button" class="btn-main" @click="goOnFromHere">{{ inFuture ? ui.skipHere : ui.resumeHere }}</button>
            <button type="button" class="btn-second" @click="backToPresent">{{ ui.backToPresent }}</button>
          </div>
          <p class="text-sm text-ink-soft">{{ inFuture ? ui.skipHint : ui.resumeHint }}</p>
        </template>

        <!-- What the pilot has to do waits for the end of the sentence. -->
        <p v-else-if="othersTalk && (session.phase === 'decision' || session.phase === 'radio' || session.phase === 'heard')" role="status" class="mb-4 text-ink-soft">{{ talking }}</p>

        <HeardPanel
          v-else-if="session.phase === 'heard'" :key="session.heard!.from" :scenario="here" :session="session" :seed="seed + session.heard!.from"
          @quiet="keepQuiet" @answer="answerOther" @listen="exchange.listen"
        />

        <template v-else-if="session.phase === 'decision'">
          <p class="mb-4">{{ words.interpolate(texts.situation) }}</p>
          <p class="mb-3 font-bold">{{ words.interpolate(texts.question) }}</p>
          <div class="grid gap-2">
            <button v-for="(o, i) in options" :key="o.id" type="button" data-pick class="choice flex" @click="choose(o.id)">
              <PickKey :n="i + 1" /><span>{{ words.interpolate(texts.options[o.id]?.text ?? '') }}</span>
            </button>
          </div>
        </template>

        <template v-else-if="session.phase === 'flying'">
          <template v-if="praise && !heldHere">
            <p class="mb-3 border-l-4 border-good bg-good-pale px-3 py-2">{{ words.interpolate(praise.explain) }}</p>
            <p v-if="praise.silence" class="mb-3">{{ words.interpolate(praise.silence) }}</p>
          </template>
          <p class="mb-4 text-ink-soft">{{ talking ?? (stillCheckingIn(session) ? ui.wingChecksIn : heldHere ? ui.heldHere : engine.listensForRunway(s, session) ? ui.listenForRunway : waiting) ?? ui.flying }}</p>
          <button type="button" data-go class="btn-second" @click="skip">{{ ui.skip }}<PickKey /></button>
        </template>

        <template v-else-if="session.phase === 'consequence' && mistake">
          <p class="mb-2 font-bold text-bad">{{ ui.consequence }}</p>
          <p class="mb-4">{{ words.interpolate(mistake.text) }}</p>
          <button type="button" data-go class="btn-second" @click="skip">{{ ui.seeExplanation }}<PickKey /></button>
        </template>

        <template v-else-if="session.phase === 'correction' && mistake">
          <p class="mb-3 text-ink-soft">{{ words.interpolate(mistake.text) }}</p>
          <div role="status" class="mb-4 border-l-4 border-bad bg-bad-pale px-3 py-2">
            <p class="mb-1 font-bold">{{ ui.correction }}</p>
            <p>{{ words.interpolate(mistake.explain) }}</p>
            <LessonLink :scenario="s" :route="wholeRoute" :step="viewRoute[stepIndex]!" @open="readCard" />
          </div>
          <button type="button" data-go class="btn-main w-full" @click="retry">{{ ui.retryStep }}<PickKey /></button>
        </template>

        <template v-else-if="session.phase === 'radio' || session.phase === 'radioDone'">
          <LastHeard v-if="toAnswer" :said="toAnswer" @listen="exchange.listen(toAnswer)" />
          <LastHeard v-if="question" :said="question" role="status" @listen="exchange.listen(question)" />
          <RadioPanel
            v-if="line"
            v-model:mode="mode" :detours="session.detours" :log="session.log" :scenario="here" :line="line" :flight="session.flight" :seed="seed + session.stepIndex * 10 + session.lineIndex" :intent="session.intent"
            :question="session.question" :ask="ask" :player="exchange.player" @missed="missed" @passed="passed"
          >
            <LessonLink :scenario="s" :route="wholeRoute" :step="viewRoute[stepIndex]!" :nth="nth" class="block" @open="readCard" />
          </RadioPanel>
        </template>

        <template v-else-if="session.phase === 'finished'">
          <p class="mb-2 text-lg font-bold">{{ format(ui.report.stepScore, { n: tally.right, total: tally.total }) }}</p>
          <p class="mb-4">{{ errors.length ? ui.finishedErrors : skipped ? ui.finishedSkipped : ui.finishedPerfect }}</p>
          <p v-if="skipped" class="mb-4">{{ format(ui.skippedSteps, { steps: skipped }) }}</p>
          <table v-if="errors.length" class="mb-5 w-full text-sm">
            <thead>
              <tr class="border-b border-ink text-left align-bottom">
                <th class="py-1.5 pr-2">{{ ui.stepColumn }}</th>
                <th class="py-1.5 pr-2 text-right">{{ ui.actionErrors }}</th>
                <th class="py-1.5 text-right">{{ ui.radioErrors }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="e in errors" :key="e.title" class="border-b border-line">
                <td class="py-1.5 pr-2">{{ e.title }} <LessonLink v-for="message in e.about" :key="message" :scenario="s" :route="session.route" :step="e.step" :nth="message" class="block" @open="readCard" /></td>
                <td class="py-1.5 pr-2 text-right font-mono">{{ e.actionErrors }}</td>
                <td class="py-1.5 text-right font-mono">{{ e.radioErrors }}</td>
              </tr>
            </tbody>
          </table>
          <ReportCopy :text="stepsText(s, session, history.skippedSteps(film))" class="mb-5" />
          <AfterFlight :can-come-back="canComeBack" :has-lesson="lesson !== undefined" @lesson="lesson && emit('lesson', { lesson })" @again="emit('again')" @home="emit('home')" @back="session = engine.comeBack(s, session)" />
        </template>
      </div>
      <RadioLog :lines="log" :since="startT(s)" @listen="exchange.listen" />

      <div class="flex flex-wrap gap-x-5 border-t border-line px-4 py-1 text-sm sm:px-5">
        <SoundBoxes :beep="talksToFlight(s)" />
        <CircuitBox v-model="circuitShown" :axis="s.instruments" :note="circuitNote" />
        <label v-if="s.chart" class="flex min-h-11 items-center gap-2"><input v-model="chart.shown.value" type="checkbox" class="size-4 accent-ink" />{{ s.airfield.visualRoutes ? ui.vac.show : ui.vac.showPoints }}</label>
        <SoundTrouble :why="exchange.failed.value" class="pb-2" />
      </div>
    </div>
    <LessonCardDialog
      ref="cardDialog" :scenario="here" :knows="session.phase === 'finished' || knowsRunway(s, session.route)" :over="session.phase === 'finished'"
      @play="exchange.player.play([$event])" @lesson="emit('lesson', $event)" @close="closeCard"
    />
  </div>
</template>
