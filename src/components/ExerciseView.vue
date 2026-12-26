<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { lineText, soundOf } from '../audio/lines'
import { usePlayer } from '../audio/player'
import { circuitCorners, neutralCorners } from '../exercise/reference'
import { cardOfStep, lessonOfFlight, type LessonPlace } from '../exercise/lesson'
import * as history from '../exercise/history'
import { circuitGivesRunway, hasWeather, knowsRunway, stepAt, stepBack, textsAt } from '../exercise/route'
import { isAnswer, talksToFlight } from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import * as engine from '../exercise/session'
import { busy } from '../exercise/spacing'
import { STEP_S } from '../sim/flight'
import { format, ui } from '../ui'
import { useChart } from './useChart'
import { useGuard } from './useGuard'
import FlightBroken from './FlightBroken.vue'
import { useFlightRadio } from './useFlightRadio'
import SoundBoxes from './SoundBoxes.vue'
import { useCircuit } from './useCircuit'
import AfterFlight from './AfterFlight.vue'
import CircuitBox from './CircuitBox.vue'
import FlightDisplay from './FlightDisplay.vue'
import LessonCardDialog from './LessonCardDialog.vue'
import LastHeard from './LastHeard.vue'
import LessonLink from './LessonLink.vue'
import RadioLog from './RadioLog.vue'
import RadioPanel from './RadioPanel.vue'
import TimeBar from './TimeBar.vue'
import { placesOf, titleOf } from './titles'
import { useWideScreen } from './useSize'
import { useStored } from './useStored'
import WeatherMessage from './WeatherMessage.vue'

/** `asking`: the app asks whether to leave this flight. */
const props = defineProps<{ scenario: Scenario; asking?: boolean }>()
const emit = defineEmits<{ flying: [now: boolean]; again: []; home: []; lesson: [place: LessonPlace] }>()
const showReference = defineModel<boolean>('showReference', { required: true })
const s = props.scenario
const circuit = circuitCorners(s)
const chart = useChart(s, () => viewRoute.value)
const hidesRunway = computed(() => circuitGivesRunway(s, view.value))
const { shown: circuitShown, note: circuitNote } = useCircuit(showReference, () => hidesRunway.value, { neutral: Boolean(neutralCorners(s)) })

/** How many simulated seconds go by in one real second. Voices are heard in real time. */
const PACE = { flying: 7, consequence: 4, radio: 1, radioDone: 1 }
/** Time to read an exchange that was not heard, in milliseconds. */
const readingTime = (lines: { text: string }[]) => 1500 + 60 * lines.reduce((n, l) => n + l.text.length, 0)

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
const player = usePlayer()
const { broken, guard } = useGuard()
const heading = ref<HTMLElement>()
watch(() => session.value.phase !== 'finished' && !broken.value, (now) => emit('flying', now), { immediate: true })

const wide = useWideScreen()

const mode = useStored('radio-mode', ['choose', 'say'])

// --- The clock ---------------------------------------------------------------------------------
/** A sentence of the exchange is being heard: the aircraft flies meanwhile. It waits again while the pilot chooses. */
const heard = ref(false)
/** A card of the lesson is open over the exercise: the aircraft waits. */
const reading = ref(false)
let frame = 0
let last = 0
let owed = 0
/** For the aircraft to move between two steps. */
const sinceStep = () => owed
const advance = guard((now: number) => {
  const phase = session.value.phase
  if (shown.value === undefined && !reading.value && !props.asking && engine.isMoving(s, session.value, heard.value) && phase in PACE) {
    // At most a quarter of a second: a tab left in the background must not jump ahead.
    // The wingmen answer in turn, in real time: faster, each one would cut the one before it.
    const { runUp, power } = session.value.orders
    owed += Math.min((now - last) / 1000, 0.25) * (runUp && power !== 'takeoff' ? 1 : PACE[phase as keyof typeof PACE])
    let next = session.value
    for (; owed >= STEP_S && engine.isMoving(s, next, heard.value); owed -= STEP_S) next = engine.tick(s, next, heard.value)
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
  player.stop()
})

// --- What is on screen -------------------------------------------------------------------------
const stepIndex = computed(() => engine.shownStep(view.value))
const viewRoute = computed(() => view.value.route)
const step = computed(() => stepAt(s, viewRoute.value, stepIndex.value))
const texts = computed(() => textsAt(s, viewRoute.value, stepIndex.value))
/** All the steps, up to the end of the exercise if the pilot announces nothing new. */
const wholeRoute = computed(() => whole.value.at(-1)!.session.route)
const steps = computed(() => placesOf(s, wholeRoute.value))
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
const linesOf = ({ route, announced, said }: Pick<engine.Session, 'route' | 'announced' | 'said'>, index: number, count?: number) =>
  engine.spokenAt(s, route, index, announced[index]).slice(0, count).map((l, i) => {
    const text = said[engine.saidKey(index, i)]
    return { ...(text ? { who: l.who, text } : lineText(s, l, announced[index])), flight: l.who === 'pilot' && l.flight }
  })
const onRadio = (x: engine.Session) => x.phase === 'radio' || x.phase === 'radioDone'
// The session changes at every frame. These numbers do not, nor do the lists made from them.
const liveStep = computed(() => session.value.stepIndex)
const liveCount = computed(() => (onRadio(session.value) ? session.value.lineIndex : 0))
const liveRoute = computed(() => session.value.route)
const liveAnnounced = computed(() => session.value.announced)
const liveSaid = computed(() => session.value.said)
/** The lines said in the present step. */
const said = computed(() => linesOf({ route: liveRoute.value, announced: liveAnnounced.value, said: liveSaid.value }, liveStep.value, liveCount.value))
/** Time goes too fast here to hear the others: their calls are there to read, and to hear on demand. */
const log = computed(() => view.value.log)
const weather = computed(() => hasWeather(s, log.value))
const flightRadio = useFlightRadio(s, () => (shown.value === undefined ? { log: session.value.log.filter((x) => x.who !== 'pilot'), t: session.value.flight.t } : undefined))
const listen = (said: engine.Said) => (said.flight ? flightRadio.play(said) : player.play([soundOf(s, said)]))
/** What the tower said, when the message is an answer to it. */
const toAnswer = computed(() => (line.value && isAnswer(s, line.value) ? session.value.log.findLast((x) => x.who === 'tower') : undefined))
/** The place is taken: the aircraft waits for the next decision. */
const waiting = computed(() => {
  const { phase, next, stepIndex: now, flight, orders, detours } = session.value
  if (phase !== 'flying' || next !== 'decision') return undefined
  const step = stepAt(s, session.value.route, now)
  return step.waitsFor && busy(s, step.waitsFor, flight, orders, detours) ? ui.waiting : undefined
})
const skipped = computed(() => history.skippedSteps(film.value).map((i) => steps.value[i]?.title).join(', '))
const nth = computed(() => engine.lineOfStep(s, session.value))
const errors = computed(() => session.value.scores.map((score) => ({ ...score, title: titleOf(s, score.step, score.lap), about: cardsAbout(score) })))
/** Two wrong messages of a step may have the same card: one link is enough. */
function cardsAbout({ step, missed }: engine.Score): (number | undefined)[] {
  const card = (line: number) => {
    const place = cardOfStep(s, session.value.route, step, line)
    return place && `${place.lesson.id} ${place.card}`
  }
  return missed.length ? missed.filter((x, i) => missed.findIndex((y) => card(y) === card(x)) === i) : [undefined]
}

// The tower speaks as soon as its lines appear. A sentence that was picked is heard first.
// After the last line, the exercise goes on by itself.
let sayAloudFirst = false
let hearing = 0
let leaving: ReturnType<typeof setTimeout> | undefined
function leaveRadioSoon(delay = 600) {
  clearTimeout(leaving)
  leaving = setTimeout(() => (session.value = engine.leaveRadio(s, session.value)), delay)
}
/** True while the exercise jumps to another moment: nothing has just been said. */
let jumping = false
watch(said, async (now, before) => {
  if (jumping || now.length <= before.length) return
  const fresh = now.slice(before.length).filter((l) => l.who === 'tower' || sayAloudFirst)
  sayAloudFirst = false
  const mine = ++hearing
  heard.value = player.voices.value && fresh.length > 0
  const toTheEnd = await (fresh.some((x) => x.flight) ? flightRadio.say(fresh) : player.autoPlay(fresh.map((x) => soundOf(s, x))))
  if (mine === hearing) heard.value = false
  if (shown.value !== undefined || session.value.phase !== 'radioDone' || said.value !== now) return
  // Only for a sound that could not be played: without the voices, the radio log is enough.
  leaveRadioSoon(toTheEnd || !fresh.length || !player.voices.value ? 600 : readingTime(fresh))
})

// --- Going back --------------------------------------------------------------------------------
function look(place: number) {
  if (shown.value === undefined) {
    clearTimeout(leaving)
    player.stop()
    whole.value = history.toTheEnd(s, film.value)
  }
  shown.value = history.momentAt(history.places(whole.value), place)
  if (shown.value === film.value.length - 1) backToPresent()
}
const inFuture = computed(() => shown.value !== undefined && shown.value > present.value)
function backToPresent() {
  if (shown.value === undefined) return
  shown.value = undefined
  player.stop()
  if (session.value.phase === 'radioDone') leaveRadioSoon()
}
async function goOnFromHere() {
  if (shown.value === undefined) return
  film.value = history.resumeFrom(whole.value, shown.value)
  jumping = true
  session.value = film.value.at(-1)!.session
  whole.value = history.toTheEnd(s, film.value)
  backToPresent()
  await nextTick()
  jumping = false
}

// Keyboard and screen reader users follow the exercise from one phase to the next.
watch(
  () => `${shown.value === undefined}/${session.value.stepIndex}/${session.value.phase}/${session.value.lineIndex}`,
  async () => {
    await nextTick()
    // Whoever moves along the time bar with the keyboard stays on it.
    if (document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'range') return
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
  player.stop()
  reading.value = false
}
const choose = guard((id: string) => void (session.value = engine.chooseAction(s, session.value, id)))
const skip = guard(() => void (session.value = engine.skipAhead(s, session.value, (now) => (film.value = history.record(film.value, now)))))
const retry = () => (session.value = engine.backToDecision(session.value))
const missed = (text?: string) => (session.value = engine.messageMissed(session.value, text, line.value?.flight, nth.value))
/** After a message that is right: another choice was better. It stays until the pilot decides again. */
const remark = ref<{ text: string; stepIndex: number }>()
const remarkNow = computed(() => {
  const { stepIndex: now, phase } = session.value
  const after = now - (remark.value?.stepIndex ?? Infinity)
  return shown.value === undefined && (after === 0 || (after === 1 && phase === 'decision')) ? remark.value?.text : undefined
})
function passed(alreadyHeard: boolean, intent?: string | null, text?: string, better?: string) {
  remark.value = better ? { text: better, stepIndex: session.value.stepIndex } : undefined
  sayAloudFirst = !alreadyHeard
  session.value = engine.messagePassed(s, session.value, intent, text)
}
</script>

<template>
  <div class="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[minmax(0,1fr)] lg:h-[calc(100dvh-4.5rem)]">
    <FlightBroken :broken="broken" @again="emit('again')" />
    <FlightDisplay :scenario="s" :flight="view.flight" :orders="view.orders" :trail="view.trail" :route="viewRoute" :detours="view.detours" :wing="view.wing" :circuit="circuit" :approach="chart.shown.value" :show-circuit="circuitShown" :hides-runway="hidesRunway" :weather="weather" :mistake-from="view.mistake?.resume.trail.length" :owed="sinceStep">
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
      <WeatherMessage :scenario="s" :on-ground="view.flight.onGround" :told="weather" />

      <div class="min-h-0 px-4 py-4 sm:px-5 lg:overflow-y-auto">
        <h2 ref="heading" tabindex="-1" class="mb-3 text-xl font-bold max-lg:portrait:scroll-mt-[calc(30dvh+15rem)]">
          {{ view.phase === 'finished' ? ui.finishedTitle : texts.title }}
        </h2>

        <p v-if="remarkNow" role="status" class="mb-4 border-l-4 border-good bg-good-pale px-3 py-2">{{ remarkNow }}</p>
        <template v-if="shown !== undefined">
          <p v-if="view.phase === 'decision'" class="mb-4">{{ s.interpolate(texts.situation) }}</p>
          <template v-if="mistake">
            <p class="mb-1 font-bold">{{ ui.yourChoice }}</p>
            <p class="mb-3">{{ s.interpolate(mistake.text) }}</p>
            <div class="mb-4 border-l-4 border-bad bg-bad-pale px-3 py-2">
              <p class="mb-1 font-bold">{{ ui.correction }}</p>
              <p>{{ s.interpolate(mistake.explain) }}</p>
              <LessonLink :scenario="s" :route="wholeRoute" :step="viewRoute[stepIndex]!" @open="readCard" />
            </div>
          </template>
          <p v-if="praise" class="mb-4 border-l-4 border-good bg-good-pale px-3 py-2">{{ s.interpolate(praise.explain) }}</p>
          <p role="status" class="mb-3 text-ink-soft">{{ inFuture ? ui.future : ui.past }}</p>
          <div class="mb-3 grid gap-2">
            <button type="button" class="btn-main" @click="goOnFromHere">{{ inFuture ? ui.skipHere : ui.resumeHere }}</button>
            <button type="button" class="btn-second" @click="backToPresent">{{ ui.backToPresent }}</button>
          </div>
          <p class="text-sm text-ink-soft">{{ inFuture ? ui.skipHint : ui.resumeHint }}</p>
        </template>

        <template v-else-if="session.phase === 'decision'">
          <p class="mb-4">{{ s.interpolate(texts.situation) }}</p>
          <p class="mb-3 font-bold">{{ s.interpolate(texts.question) }}</p>
          <div class="grid gap-2">
            <button v-for="o in options" :key="o.id" type="button" class="choice" @click="choose(o.id)">
              {{ s.interpolate(texts.options[o.id]?.text ?? '') }}
            </button>
          </div>
        </template>

        <template v-else-if="session.phase === 'flying'">
          <template v-if="praise">
            <p class="mb-3 border-l-4 border-good bg-good-pale px-3 py-2">{{ s.interpolate(praise.explain) }}</p>
            <p v-if="praise.silence" class="mb-3">{{ s.interpolate(praise.silence) }}</p>
          </template>
          <p class="mb-4 text-ink-soft">{{ waiting ?? ui.flying }}</p>
          <button type="button" class="btn-second" @click="skip">{{ ui.skip }}</button>
        </template>

        <template v-else-if="session.phase === 'consequence' && mistake">
          <p class="mb-2 font-bold text-bad">{{ ui.consequence }}</p>
          <p class="mb-4">{{ s.interpolate(mistake.text) }}</p>
          <button type="button" class="btn-second" @click="skip">{{ ui.seeExplanation }}</button>
        </template>

        <template v-else-if="session.phase === 'correction' && mistake">
          <p class="mb-3 text-ink-soft">{{ s.interpolate(mistake.text) }}</p>
          <div role="status" class="mb-4 border-l-4 border-bad bg-bad-pale px-3 py-2">
            <p class="mb-1 font-bold">{{ ui.correction }}</p>
            <p>{{ s.interpolate(mistake.explain) }}</p>
            <LessonLink :scenario="s" :route="wholeRoute" :step="viewRoute[stepIndex]!" @open="readCard" />
          </div>
          <button type="button" class="btn-main w-full" @click="retry">{{ ui.retryStep }}</button>
        </template>

        <template v-else-if="session.phase === 'radio' || session.phase === 'radioDone'">
          <LastHeard v-if="toAnswer" :said="toAnswer" @listen="listen(toAnswer)" />
          <RadioPanel
            v-if="line"
            v-model:mode="mode" :detours="session.detours" :scenario="s" :line="line" :flight="session.flight" :seed="seed + session.stepIndex * 10 + session.lineIndex" :intent="session.intent"
            :player="player" @missed="missed" @passed="passed"
          >
            <LessonLink :scenario="s" :route="wholeRoute" :step="viewRoute[stepIndex]!" :nth="nth" class="block" @open="readCard" />
          </RadioPanel>
        </template>

        <template v-else-if="session.phase === 'finished'">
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
          <AfterFlight :can-come-back="canComeBack" :has-lesson="lesson !== undefined" @lesson="lesson && emit('lesson', { lesson })" @again="emit('again')" @home="emit('home')" @back="session = engine.comeBack(s, session)" />
        </template>
      </div>
      <RadioLog :lines="log" @listen="listen" />

      <div class="flex flex-wrap gap-x-5 border-t border-line px-4 py-1 text-sm sm:px-5">
        <SoundBoxes :beep="talksToFlight(s)" />
        <CircuitBox v-model="circuitShown" :note="circuitNote" />
        <label v-if="s.chart" class="flex min-h-11 items-center gap-2"><input v-model="chart.shown.value" type="checkbox" class="size-4 accent-ink" />{{ s.airfield.visualRoutes ? ui.vac.show : ui.vac.showPoints }}</label>
        <p v-if="player.failed.value" role="status" class="w-full pb-2 text-bad">{{ ui.soundFailed }}</p>
      </div>
    </div>
    <LessonCardDialog
      ref="cardDialog" :scenario="s" :knows="session.phase === 'finished' || knowsRunway(s, session.route)" :over="session.phase === 'finished'"
      @play="player.play([$event])" @lesson="emit('lesson', $event)" @close="closeCard"
    />
  </div>
</template>
