<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { soundOf, soundOfLabels } from '../audio/lines'
import { usePlayer } from '../audio/player'
import { draftFor, tryAgain, type Draft } from '../exercise/draft'
import * as history from '../journal/history'
import * as engine from '../journal/live'
import { useJournal } from '../journal/useJournal'
import { cardAt, lessonOfFlight, type LessonPlace } from '../exercise/lesson'
import type { Mark } from '../exam/format'
import { markOf } from '../report'
import { liveOutcome, type Outcome } from '../progress/results'
import { circuitCorners, neutralCorners } from '../exercise/reference'
import { turnNow } from '../exercise/traffic'
import { asSeen, offeredAt, pointRemark, politeExtras } from '../exercise/direction'
import { judgeWait, waitOffer, waitsForNobody } from '../exercise/waiting'
import { answersToChoose } from '../exercise/questions'
import { composeReply, replyLabels, replyName, replySentences, type Reply } from '../exercise/slips'
import { seenInFlight, skipTo, type Seen } from '../exercise/tutorial'
import { circuitGivesRunway, hasWeather, knowsRunway, scenarioAt, stepAfter, stepBack } from '../exercise/route'
import { MAGIC, startT, type Scenario } from '../exercise/scenario'
import { khzTuned, mhzShown, stationAt, stationsOf } from '../stations'
import { keyOf, withKeys } from '../settings/keys'
import type { FlightState } from '../sim/flight'
import { useSettings } from '../settings/useSettings'
import { momentOf } from '../feedback'
import SoundBoxes from './SoundBoxes.vue'
import SoundTrouble from './SoundTrouble.vue'
import { useScratchpad } from './useScratchpad'
import { useCircuit } from './useCircuit'
import { useWideScreen } from './useSize'
import { useChart } from './useChart'
import { useGuard } from './useGuard'
import FlightBroken from './FlightBroken.vue'
import { useFlightRadio } from './useFlightRadio'
import { format, ui } from '../ui'
import AfterFlight from './AfterFlight.vue'
import CircuitBox from './CircuitBox.vue'
import FaultNote from './FaultNote.vue'
import FlightDisplay from './FlightDisplay.vue'
import FlownBar from './FlownBar.vue'
import LessonCardDialog from './LessonCardDialog.vue'
import LessonCards from './LessonCards.vue'
import LessonLink from './LessonLink.vue'
import { cardsBeside } from './lessonCards'
import LastHeard from './LastHeard.vue'
import LiveReport from './LiveReport.vue'
import MessageComposer, { type Offer } from './MessageComposer.vue'
import RadioLog from './RadioLog.vue'
import RadioKnobs from './RadioKnobs.vue'
import RadioPresets from './RadioPresets.vue'
import ScratchpadBox from './ScratchpadBox.vue'
import { liveTitle } from './titles'
import WeatherMessage from './WeatherMessage.vue'

/** `asking`: the app asks the pilot something, over this flight. `tutorial`: it shows how to use the app, so this flight is not one of the pilot's. `official`: the result of this exam counts, so it ends once. */
const props = defineProps<{ scenario: Scenario; exam: boolean; level: 'choose' | 'compose'; asking?: boolean; tutorial?: boolean; official?: boolean }>()
const emit = defineEmits<{ flying: [now: boolean]; again: []; home: []; lesson: [place: LessonPlace]; result: [outcome: Outcome, mark: Mark] }>()
const showReference = defineModel<boolean>('showReference', { required: true })
const s = props.scenario
/** At the moment shown, and in the flight itself: on some airfields, the runway changes on the way. */
const here = computed(() => scenarioAt(s, view.value.route))
const flown = computed(() => scenarioAt(s, session.value.route))
const circuit = computed(() => circuitCorners(here.value))
const chart = useChart(s, () => view.value.route)
// An exam begins without the circuit, whatever the pilot likes in the other modes.
const hidesRunway = computed(() => circuitGivesRunway(here.value, view.value))
const { shown: circuitShown, note: circuitNote, locked: circuitLocked } = useCircuit(props.exam ? ref(false) : showReference, () => hidesRunway.value, { exam: props.exam, neutral: Boolean(neutralCorners(s)), controlled: s.exercise.controlled })

const session = shallowRef(engine.startLive(s))
const player = usePlayer()
const { broken, guard } = useGuard()
const wide = useWideScreen()
const { open: notesOpen } = useScratchpad()
const { keys } = useSettings()
const seed = ref(Math.floor(Math.random() * 1e6))
const heading = ref<HTMLElement>()
watch(() => session.value.phase === 'flying' && !broken.value, (now) => emit('flying', now), { immediate: true })
// The tutorial is not a flight of the pilot. A flight taken again after its report counts again.
watch(() => session.value.phase !== 'flying', (over) => over && !props.tutorial && emit('result', liveOutcome(s, session.value), markOf(s, session.value)))
const talkButton = ref<HTMLButtonElement>()
/** On a computer, at the same place as the one that opens the choice: right below the sentence that is ready. On a phone, the one of the bar does both, under the thumb. */
const openButton = ref<HTMLButtonElement>()
const readyBox = ref<HTMLElement>()
const sendButton = ref<HTMLButtonElement>()
defineExpose({
  moment() {
    const over = view.value.phase !== 'flying'
    return momentOf(here.value, view.value, over ? ui.feedback.screens.report : liveTitle(s, view.value), over)
  },
  /** For the tutorial: what the pilot has done, and who is talking. */
  seen(): Seen {
    const { message, chosen, toOther } = draft.value ?? {}
    const placed = composing.value && !toOther && chosen?.length ? offer.value?.compose(chosen) : undefined
    return {
      ...seenInFlight(s, session.value),
      composing: composing.value, prepared: message !== undefined, ready: message !== undefined && !message.problems, placed: placed !== undefined && !placed.problems,
      kept: kept.value, paused: paused.value, looking: shown.value !== undefined, explained: explained.value !== undefined, cardRead: cardRead.value,
    }
  },
  session: () => session.value,
  isTalking: () => session.value.onAir !== undefined,
  isBroken: () => broken.value,
  /** For the tutorial: the app flies up to this step in place of the pilot. */
  skipTo: guard((step: string) => {
    const { film: whole, index } = skipTo(s, film.value, step)
    toNormal()
    jumpTo(whole, index)
  }),
})

// --- The film: practice only -------------------------------------------------------------------
const film = shallowRef(history.liveFilm.record([], session.value))
/** Index in the film of the past moment being looked at. Nothing: the present, and the aircraft flies. */
const shown = ref<number>()
const view = computed(() => (shown.value === undefined ? session.value : film.value[shown.value]!.session))
watch(
  session,
  (now) => {
    if (!props.exam) film.value = history.liveFilm.record(film.value, now)
  },
  { flush: 'sync' },
)

// --- The clock ---------------------------------------------------------------------------------
const draft = shallowRef<Draft>()
const composing = computed(() => draft.value !== undefined && !draft.value.message)
/** The button or the key is being held. */
const fast = ref<engine.FastSpeed>()
const slowDown = () => (fast.value = undefined)
/** ×10 without holding anything. */
const KEPT_SPEED = 10
const kept = ref(false)
const asked = computed(() => fast.value ?? (kept.value ? KEPT_SPEED : undefined))
function toNormal() {
  slowDown()
  kept.value = false
}
/** Practice only: nothing moves and nobody talks. The pilot may read, and prepare their sentence. */
const paused = ref(false)
/** Practice only: a card of the lesson is open over the exercise. It stops everything like a pause, and is not one. */
const reading = ref(false)
const cardRead = ref(false)
const still = computed(() => paused.value || reading.value || (props.asking && !props.exam))
/** Not while another aircraft waits for an answer. The button does not show it: it would tell that somebody is wrong. An exam does not slow down for it either. */
const speeding = computed(() => asked.value !== undefined && (props.exam || !session.value.slip))
/** Practice only: the voices of the others give way to a beep. The radio log of an exam keeps one of them only, so everybody is heard. */
const skims = computed(() => speeding.value && !props.exam)
/** Practice only: no voice to wait for. The sentences last their time in the flight, so they go by as fast as it does. */
const silent = computed(() => !props.exam && !player.voices.value)
const rate = computed(() =>
  engine.timeRate({
    paused: still.value, composing: composing.value, fast: speeding.value ? asked.value : engine.taxiesHome(s, session.value) ? engine.TAXI_SPEED : undefined, talking: !silent.value && Boolean(session.value.onAir),
  }),
)
let frame = 0
let last = 0
let owed = 0
/** For the aircraft to move between two steps. */
const sinceStep = () => owed
const advance = guard((now: number) => {
  if (shown.value === undefined && session.value.phase === 'flying') {
    // At most a quarter of a second: a tab left in the background must not jump ahead.
    owed += Math.min((now - last) / 1000, 0.25) * rate.value
    let next = session.value
    owed = engine.flyFor(s, next, owed, (now) => {
      // Straight to the radio log: no voice, and the time goes on.
      if (skims.value && engine.isOthers(now.onAir) && now.onAir !== next.onAir) void player.beep()
      next = now
      // The film needs each event at its own time, even when a frame lasts several steps.
      if (!history.sameLiveEvent(next, session.value)) session.value = next
    }, skims.value, !silent.value)
    if (next !== session.value) session.value = next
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
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKeyUp)
  heading.value?.focus({ preventScroll: true })
  // The release may happen anywhere, or never be seen when the window loses the focus.
  for (const end of RELEASES) window.addEventListener(end, slowDown)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKeyUp)
  for (const end of RELEASES) window.removeEventListener(end, slowDown)
  hearing++
  player.stop()
})

// --- What is heard -----------------------------------------------------------------------------
const heardAs = (said: engine.Transmission) => (said.parts ? soundOfLabels(s, said.parts) : soundOf(s, said))
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Changes when the exercise jumps to another moment: what was on air there is heard again. */
const jumps = ref(0)
let hearing = 0
// After a pause, or a look at the past, the sentence is heard again from its beginning. Without the voices, `flyFor` ends it.
watch([() => (shown.value === undefined && !still.value && !silent.value ? session.value.onAir : undefined), jumps], async ([said]) => {
  const mine = ++hearing
  if (!said) return player.stop()
  const began = performance.now()
  const heard = await player.autoPlay([heardAs(said)])
  // Not heard: leave the time to read it.
  await pause(heard ? 400 : Math.max(engine.silentS(said) * 1000 - (performance.now() - began), 400))
  if (mine === hearing) session.value = engine.lineOver(s, session.value)
})
const flightRadio = useFlightRadio(s, () => (shown.value === undefined && !still.value ? { log: session.value.log, t: session.value.flight.t } : undefined), () => skims.value)
function listen(said: engine.Transmission) {
  if (said.flight) return void flightRadio.play(said)
  if (shown.value !== undefined || paused.value || silent.value || !session.value.onAir) void player.play([heardAs(said)])
}

// --- The pilot talks ---------------------------------------------------------------------------
const onAir = computed(() => (shown.value === undefined ? session.value.onAir : undefined))
/** The answer of the tower cannot be cut. Another pilot can: it is a mistake, and the message is kept. */
const held = computed(() => onAir.value !== undefined && !engine.isOthers(onAir.value))
const flying = computed(() => shown.value === undefined && session.value.phase === 'flying')
/** Opens the choice of the words, at any time: even while somebody talks. Again: back to a sentence already prepared. */
function openTalk() {
  if (!flying.value) return
  if (draft.value) {
    const { toOther, message, own } = draft.value
    draft.value = { ...draft.value, message: undefined, own: (toOther ? undefined : message) ?? own }
    return
  }
  const index = engine.nextMessage(s, session.value)
  if (index !== undefined || canAnswer.value) draft.value = { index, at: session.value.flight, toOther: index === undefined, replyT: session.value.flight.t, chosen: [], reply: [] }
}
/** Why the pilot cannot answer anybody. These answers name the runway. It never tells whether somebody is wrong. */
const noAnswer = computed(() => {
  if (!s.slips) return ui.talk.repliesOff
  if (tuned.value !== undefined || session.value.flight.t < 0 || (s.handover && engine.stationOn(s, session.value, 'vhf') !== 'field')) return ui.talk.nobodyThere
  return knowsRunway(s, session.value.route) ? undefined : ui.talk.noRunway
})
const canAnswer = computed(() => !noAnswer.value)
/** Straight to the answers. The pilot's own sentence waits if it was ready. */
function openReply() {
  if (!flying.value || !canAnswer.value) return
  const { index, at, chosen, reply, own, message, toOther, toFlight, replyT }: Draft = draft.value ?? { index: engine.nextMessage(s, session.value), at: session.value.flight, toOther: false, chosen: [], reply: [] }
  // An answer already begun, or ready, keeps its beginning.
  const begun = reply.length > 0 || (toOther && message)
  draft.value = { index, at, chosen, reply, toOther: true, toFlight, replyT: (begun ? replyT : undefined) ?? session.value.flight.t, own: (toOther ? undefined : message) ?? own }
}
type Recipient = 'toAll' | 'toOther' | 'toFlight'
/** The wingmen have their own frequency: the choice is there during the whole flight, so it never tells when to use it. */
const hasFlightRadio = engine.talksToFlight(s)
const recipients: Recipient[] = ['toAll', ...(s.texts.replies ? ['toOther' as const] : []), ...(hasFlightRadio ? ['toFlight' as const] : [])]
/** With two radios, the pilot chooses the one they talk on, and not who hears them. */
const radioOf = (to: Recipient): engine.RadioName => (to === 'toFlight' ? 'uhf' : 'vhf')
const nameOf = (to: Recipient) => (s.handover && to !== 'toOther' ? ui.talk.radios[radioOf(to)] : ui.talk[to])
/** Is somebody already talking there? */
const isTaken = (to: Recipient) => (s.handover ? engine.isTaken(s, session.value, radioOf(to)) : onAir.value !== undefined && to !== 'toFlight')
const mayTalkTo = (to: Recipient) => (to === 'toOther' ? canAnswer.value : draft.value?.index !== undefined)
const recipient = computed((): Recipient => (draft.value?.toOther ? 'toOther' : draft.value?.toFlight ? 'toFlight' : 'toAll'))
function talkTo(to: Recipient) {
  if (!draft.value || !mayTalkTo(to)) return
  const toOther = to === 'toOther'
  // The answer to somebody else is apart: the pilot's own message keeps its frequency meanwhile.
  draft.value = { ...draft.value, toOther, ...(!toOther && { toFlight: to === 'toFlight' || undefined }), ...(toOther && !draft.value.reply.length && { replyT: session.value.flight.t }) }
}
const tuned = computed(() => session.value.orders.tuned)
/** What the radio to set shows. */
const khz = computed(() => khzTuned(s, tuned.value))
const frequency = computed(() => (s.handover ? format(ui.talk.onPreset, { radio: ui.talk.radios[radioOf(recipient.value)], preset: session.value.orders.presets![radioOf(recipient.value)] }) : recipient.value === 'toFlight' ? ui.talk.onFlight : s.radio ? format(ui.talk.onMhz, { mhz: mhzShown(khz.value) }) : tuned.value === MAGIC ? ui.talk.onMagic : tuned.value ? ui.talk.onOther : s.exercise.controlled ? ui.talk.onTower : ui.talk.onCommon))
/** Back from a mission: every frequency that the pilot knows, in the same order during the whole flight, so that it never tells which one to take. */
const frequencies = stationsOf(s)
function tuneTo(station: string) {
  session.value = engine.tune(s, session.value, station === s.airfield.id ? undefined : station)
}
const setsRadio = computed(() => s.radio === true && !over.value && shown.value === undefined)
/** The knobs are there until the airfield has heard the pilot, but while they pick their words, or read why they were wrong. */
const setting = computed(() => !composing.value && !explained.value && (props.exam || !engine.calledField(s, session.value)))
/** An exam never tells that the airfield has heard them: the knobs look the same, and do nothing any more. */
const knobsLocked = computed(() => (props.exam ? onAir.value !== undefined : !engine.mayTune(s, session.value)))
function tuneKhz(next: number) {
  session.value = engine.tune(s, session.value, stationAt(s, next))
}
const presets = computed(() => (!over.value && shown.value === undefined ? session.value.orders.presets : undefined))
/** As the knobs: an exam never tells when they can be changed. */
const presetsLocked = (radio: engine.RadioName) => !props.exam && !engine.mayChange(s, session.value, radio)
function changePreset(radio: engine.RadioName, preset: number) {
  session.value = engine.change(s, session.value, radio, preset)
}
const nextRecipient = () => {
  const now = recipients.indexOf(recipient.value)
  return [...recipients.slice(now + 1), ...recipients.slice(0, now)].find(mayTalkTo)
}
const rawLine = computed(() =>
  draft.value?.index !== undefined && composing.value ? engine.pilotLine(s, draft.value.index, engine.wholeRouteOf(s, session.value)) : undefined,
)
/** To tell the others that the pilot waits: always in the list, or it would tell that somebody comes. */
const waits = computed(() => (draft.value && rawLine.value ? waitOffer(flown.value, rawLine.value, session.value, draft.value.at) : undefined))
const composedLine = computed(() => draft.value && rawLine.value && offeredAt(flown.value, asSeen(flown.value, rawLine.value, draft.value.at, session.value.detours), draft.value.at, waits.value?.labels.length, turnNow(flown.value, rawLine.value, draft.value.at, session.value.detours)))
/** Who the answers name: the last one that talked. */
const answered = computed(() => replyName(s, session.value.log))
/** The callsign of the pilot in the answers: their own aircraft once they have left their flight for a break. */
const alone = computed(() => session.value.slip?.alone ?? (!session.value.slip && engine.talksAlone(s, session.value)))
const myName = computed(() => s.interpolate(alone.value ? '{self}' : '{callsign}'))
watch([answered, myName], (now, before) => {
  if (draft.value) draft.value = { ...draft.value, reply: draft.value.reply.map((x) => now[before.indexOf(x)] ?? x) }
})
const answers = computed((): Offer | undefined =>
  s.slips && { sentences: replySentences(s, answered.value, alone.value), labels: replyLabels(s, answered.value, alone.value), compose: (parts) => composeReply(s, parts, answered.value, alone.value) },
)
const offer = computed((): Offer | undefined => {
  if (!composing.value) return undefined
  if (draft.value!.toOther) return answers.value
  const line = composedLine.value
  if (!line) return undefined
  const { question } = session.value
  const asked = question && question.line === draft.value!.index && !draft.value!.toFlight ? answersToChoose(flown.value, line, question, engine.rightMessages(flown.value, line)) : undefined
  return {
    sentences: asked ?? [...engine.shownSentences(flown.value, line), ...(waits.value?.sentences ?? [])],
    labels: [...engine.labels(flown.value, line), ...(waits.value?.labels ?? [])],
    last: politeExtras(line).map(flown.value.interpolate),
    compose: (parts) => engine.compose(flown.value, line, parts),
  }
})
const place = (chosen: string[]) => draft.value && (draft.value = { ...draft.value, [draft.value.toOther ? 'reply' : 'chosen']: chosen })
/** The button that sends the sentence once it is ready, or that opens the choice: the focus goes there, and stays while the tower talks. */
const toTheButton = () => nextTick(() => [sendButton.value, openButton.value, talkButton.value].find((x) => x?.offsetParent)?.focus({ preventScroll: true }))
/** Why a sentence that is ready does not go, or would be said over somebody. */
const busy = computed(() => (isTaken(recipient.value) ? ui.talk.busy : held.value ? talking.value : undefined))
function keep(message: engine.Message) {
  if (draft.value) {
    const { toOther, index } = draft.value
    const about = toOther || index === undefined ? undefined : engine.lineIdAt(s, session.value, index)
    draft.value = { ...draft.value, message: { ...message, ...(about && { about }) }, ...(!toOther && { own: undefined }) }
  }
  // On a phone, the words are between the dials and the button: they have to be in sight before they go.
  void toTheButton().then(() => wide.value || readyBox.value?.scrollIntoView({ block: 'end' }))
}
function closeTalk() {
  // The answer does not cost the pilot the message they had prepared.
  const now = draft.value
  draft.value = now?.toOther && now.own ? { ...now, toOther: false, reply: [], own: undefined, message: now.own } : undefined
  void toTheButton()
}
/** The second click of a double one, on what has just taken the place of the first: it would send a sentence, or choose one. A key never does that. */
const DOUBLE_CLICK_MS = 400
let changedAt = -Infinity
watch([composing, () => draft.value?.message], () => (changedAt = performance.now()), { flush: 'sync' })
function onlyOnce(event: MouseEvent) {
  if (!event.detail || performance.now() - changedAt >= DOUBLE_CLICK_MS) return
  event.preventDefault()
  event.stopPropagation()
}
/** Too early, on time or too late: only this instant counts. */
function send(message = draft.value?.message) {
  if (!draft.value || !message || !flying.value || held.value) return
  explained.value = advice.value = undefined
  paused.value = false
  const { index, toOther, toFlight } = draft.value
  // Another frequency is never taken.
  const over = isTaken(recipient.value)
  const { faults: { length: before }, flight } = session.value
  let needed = true
  if (toOther) {
    session.value = engine.reply(s, session.value, message as Reply)
    if (!props.exam) advice.value = session.value.slip?.advice
  }
  else if (index !== undefined) {
    const line = engine.pilotLine(s, index, engine.wholeRouteOf(s, session.value))
    const { advice: useless } = judgeWait(flown.value, session.value, line, { ...message, begun: draft.value.at })
    const nobody = waitsForNobody(flown.value, line, message.text, session.value.detours, flight, draft.value.at)
    session.value = engine.speak(s, session.value, index, { ...message, flight: toFlight, ...(s.handover && { on: radioOf(recipient.value) }), begun: draft.value.at, ...(props.exam && { exam: true }) })
    needed = !useless
    if (!props.exam && !over && session.value.faults.length === before) advice.value = useless ?? message.advice ?? nobody ?? pointRemark(flown.value, line, flight, message.intent)
  }
  if (session.value.faults.length > before) remember(session.value.faults.at(-1)!, draft.value)
  sayRight(!props.exam && !over && needed && session.value.faults.length === before)
  if (over) return keep(message)
  closeTalk()
}
function pressTalk() {
  if (!draft.value) openTalk()
  else send()
}
/** Who is on the frequency of the airfield, for who does not hear the voices. */
const talking = computed(() => {
  const now = onAir.value
  return now && (now.who === 'pilot' ? ui.talk.youTalk : format(ui.talk.talks, { who: now.callsign ?? s.interpolate(now.magic ? '{magic}' : '{station}') }))
})
/** Exam only, where the radio log keeps two messages: the last message on this frequency, from those the pilot is about to talk to. It is there whether they have to answer it or not. */
const heardLast = computed(() => {
  if (!composing.value || !props.exam) return undefined
  const from = (x: engine.Transmission) => {
    if (x.unheard) return false
    const station = s.handover && recipient.value !== 'toOther' ? engine.stationOn(s, session.value, radioOf(recipient.value)) : undefined
    if (station === 'magic') return x.magic && x.who !== 'pilot'
    if (s.handover && recipient.value !== 'toOther' && !station) return false
    if (station ? station === 'flight' : recipient.value === 'toFlight') return x.flight && x.who === 'other'
    if (x.flight || x.who === 'pilot' || (s.handover && x.magic)) return false
    if (recipient.value === 'toOther') return x.callsign === answered.value
    return !s.exercise.controlled || (x.who === 'tower' && x.line >= 0)
  }
  return session.value.log.findLast(from)
})
/** Practice only: the message just sent was right. In real seconds. */
const RIGHT_MS = 2000
const praised = ref(false)
let praise: ReturnType<typeof setTimeout> | undefined
function sayRight(now: boolean) {
  clearTimeout(praise)
  praised.value = now
  if (now) praise = setTimeout(() => (praised.value = false), RIGHT_MS)
}
onBeforeUnmount(() => clearTimeout(praise))
// A message of the pilot or the tower that is heard, or a mistake, ends the fast time for good: still holding, the pilot would lose the seconds they have to answer.
watch(() => session.value.onAir, (said) => said && !silent.value && slowDown())
// The speed that is kept goes on after the others have talked. Not after the tower has talked to the pilot, even without the voices: they have to answer.
watch(() => session.value.onAir, (said) => {
  if (said && (said.who === 'tower' || !silent.value) && !engine.isOthers(said)) kept.value = false
}, { flush: 'sync' })
/** The mistakes that the pilot is told. An oversight that only the results show does not change the speed: it would tell. */
const toldFaults = computed(() => session.value.faults.filter((x) => !x.quiet).length)
watch([composing, () => (props.exam ? 0 : toldFaults.value), paused], toNormal)
// In an exam, every message ends it, on both frequencies: none is lost, and it tells nothing about what the pilot has to do.
if (props.exam) watch([() => session.value.onAir, () => session.value.log.findLast((x) => x.flight)], toNormal, { flush: 'sync' })
const canSpeedUp = computed(() => flying.value && !composing.value && !paused.value && !(props.exam && session.value.onAir))
// A look at the past, or the end of the flight.
watch(canSpeedUp, (now) => now || toNormal())
/** Its sound stops with it. Those who waited behind have a beep, as always at this speed. */
function cutVoice() {
  if (session.value.onAir && !silent.value) {
    session.value = engine.cutShort(s, session.value, (now) => {
      session.value = now
      player.beep()
    })
  }
}
function speedUp(rate: engine.FastSpeed, event?: KeyboardEvent | PointerEvent) {
  if (!canSpeedUp.value || (event instanceof KeyboardEvent && event.repeat)) return
  cutVoice()
  fast.value = rate
}
function keepSpeed() {
  if (!canSpeedUp.value) return
  if (!kept.value) cutVoice()
  kept.value = !kept.value
}
const canPause = computed(() => !props.exam && flying.value)
const togglePause = () => canPause.value && (paused.value = !paused.value)
const fastKeys: Record<string, engine.FastSpeed> = { [keys.fast5]: 5, [keys.fast10]: 10, [keys.fast20]: 20 }
/** The key held down, by its place: what it writes may change before it is released, with the shift key. */
let heldKey: string | undefined
const RELEASES = ['pointerup', 'pointercancel', 'blur'] as const
function onKey(event: KeyboardEvent) {
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat || document.querySelector('dialog[open]')) return
  const key = keyOf(event)
  // On a button, Enter already presses it.
  if (key === 'enter' && event.target instanceof HTMLElement && event.target.closest('button, a, summary, input')) return
  if (key === keys.talk) {
    if (composing.value) closeTalk()
    else openTalk()
  } else if (key === keys.other && recipients.length > 1) {
    const next = composing.value && nextRecipient()
    if (next) talkTo(next)
    else if (s.texts.replies) openReply()
  }
  else if (key === keys.pause && canPause.value) togglePause()
  else if (key === keys.send && draft.value?.message) send()
  else if (key === keys.keep10) keepSpeed()
  else if (fastKeys[key]) {
    heldKey = event.code
    speedUp(fastKeys[key])
  } else return
  event.preventDefault()
}
function onKeyUp(event: KeyboardEvent) {
  // Another key may still be held.
  if ([' ', 'Enter'].includes(event.key) || event.code === heldKey) slowDown()
}

// --- Mistakes ----------------------------------------------------------------------------------
/** Practice only: the mistake just made. */
const explained = shallowRef<engine.Fault>()
/** Practice only: how the right answer just given could be better. */
const advice = ref<string>()
watch(
  toldFaults,
  (now, before) => {
    const fault = session.value.faults.findLast((x) => !x.quiet)
    if (props.exam || !fault || now <= before) return
    explained.value = fault
    // Too late, while the pilot was still preparing it.
    const about = !fault.message && draft.value && draftFor(draft.value, fault)
    if (about) remember(fault, about)
  },
)
/** What the pilot had prepared for the message of a mistake. By the flight: a mistake is copied when the message comes after all. */
const prepared = new WeakMap<FlightState, Draft>()
const remember = (fault: engine.Fault, now: Draft) => prepared.set(fault.flight, now)
const lastFault = computed(() => session.value.faults.at(-1))
/** What stopped the exercise, in words. */
const stopReason = computed(() => {
  if (session.value.phase !== 'stopped') return undefined
  const { route, stepIndex, intent } = session.value
  const next = stepAfter(s, route[stepIndex]!, intent)
  return next === undefined ? undefined : s.texts.steps[s.exercise.steps[next]!.id]!.noClearance
})

// --- Going to another moment -------------------------------------------------------------------
/** `again`: the message to go on preparing there. Any other one was for a flight that no longer exists. */
function jumpTo(from: history.Moment<engine.LiveSession>[], index: number, again?: Draft) {
  film.value = history.liveFilm.resumeFrom(from, index)
  session.value = film.value.at(-1)!.session
  shown.value = undefined
  explained.value = advice.value = undefined
  sayRight(false)
  draft.value = again
  paused.value = false
  jumps.value++
  // The labels take the focus by themselves.
  if (!again) void toTheTitle()
}
/** The button just pressed goes away: the focus goes to the title. */
async function toTheTitle() {
  await nextTick()
  heading.value?.focus({ preventScroll: true })
}
function goOn() {
  explained.value = undefined
  void toTheTitle()
}
function retry(fault: engine.Fault) {
  const { index, draft: again } = tryAgain(s, film.value, fault, prepared.get(fault.flight))
  // With a radio to set, the frequency comes before the words: the knobs are there again.
  if (engine.mayChange(s, film.value[index]!.session)) return jumpTo(film.value, index)
  jumpTo(film.value, index, s.radio && engine.isUnheardThere(s, film.value[index]!.session) ? undefined : again)
}
/** While looking at the past, the sentence being prepared waits: it is still there in the present. */
/** The mistakes of now count for the whole film: a message may be refused after it was said. */
const everyFault = computed(() => session.value.faults)
const marks = computed(() => history.marksOf(film.value, (x) => engine.isRefused({ faults: everyFault.value }, x)))
const look = (index: number) => (shown.value = index === film.value.length - 1 ? undefined : index)
/** Just before this mistake, where the pilot can take over. */
const review = (index: number) => look(history.retryIndex(film.value, film.value[index]!.session.faults.at(-1)!.backToT))
const backToPresent = () => (shown.value = undefined)
const nothingLeft = computed(() => flying.value && engine.nothingLeft(s, session.value))
const canComeBack = computed(() => !props.official && session.value.phase === 'finished' && stepBack(s, session.value.route[session.value.stepIndex]!) !== undefined)
function comeBack() {
  explained.value = undefined
  draft.value = undefined
  session.value = engine.comeBack(s, session.value)
}
/** As the flight will be to its end, if the pilot announces nothing new. */
const route = computed(() => (over.value ? session.value.route : engine.wholeRouteOf(s, session.value)))
const knows = computed(() => over.value || knowsRunway(s, session.value.route))
const cardDialog = ref<InstanceType<typeof LessonCardDialog>>()
function readCard(place: LessonPlace) {
  reading.value = true
  void cardDialog.value?.open(place)
}
function closeCard() {
  player.stop()
  reading.value = false
  cardRead.value = true
}
// A sentence of a card does not go on over the flight. At once: the one of the flight starts again right after, see above.
watch(still, (now) => now || player.stop(), { flush: 'sync' })
/** During a pause, the cards of the lesson that shows such a flight, from the one of now. */
const pile = computed(() => {
  if (!paused.value || !flying.value || composing.value) return undefined
  const place = cardAt(flown.value, session.value)
  return place && { ...cardsBeside(flown.value, place.lesson, knows.value), now: place.card! }
})
/** On a low screen, the card may be under the edge of the panel: the pilot sees it at once. */
const pileBox = ref<HTMLElement>()
watch(() => pile.value !== undefined, async (now) => {
  await nextTick()
  if (now) pileBox.value?.scrollIntoView({ block: 'nearest' })
})
const hear = (scenario: Scenario, said: engine.Transmission) => void player.play([soundOf(scenario, said)])
/** The lesson that shows such a flight. The report stays there, for the pilot to come back to it. */
const lesson = computed(() => (over.value ? lessonOfFlight(s, session.value.route) : undefined))
function see(place: LessonPlace) {
  player.stop()
  emit('lesson', place)
}
const seeReport = () => (session.value = engine.finishNow(s, session.value))

// The journal keeps the last flights of the pilot: the one of the tutorial would take the place of one of them.
if (!props.tutorial) useJournal(s, session, { mode: 'live', exam: props.exam, settings: { level: props.level, seed: seed.value } }, {
  speed: () => (asked.value ? { rate: asked.value, kept: fast.value === undefined } : undefined),
  pause: () => paused.value, compose: () => composing.value, card: () => reading.value, looks: () => (shown.value === undefined ? undefined : view.value.flight.t),
})

// --- What is on screen -------------------------------------------------------------------------
/** It comes down before the zone on its own: the screen says why. */
const descends = computed(() => !props.exam && engine.descendsToZone(here.value, view.value))
/** Why the aircraft turns out of the zone. */
const outside = computed(() => (props.exam ? undefined : engine.whyOutside(s, view.value)?.why))
/** Why the flight goes around instead of its break. */
const around = computed(() => {
  const { around: blocker, route: gone } = view.value
  const step = s.exercise.steps[gone.at(-1)!]!.id
  if (props.exam || !blocker || !s.exercise.steps.some((x) => x.givesUp?.next === step)) return undefined
  return format(ui.around, { other: blocker.callsign, where: s.texts.where?.[blocker.where] ?? '' })
})
/** Can the pilot see the aircraft that the tower speaks of? A picture of the runway would show it. */
const sight = computed(() => {
  const found = props.exam ? undefined : engine.lookedFor(s, view.value)
  return found && s.interpolate(format(ui.sight[found.seen ? 'near' : 'far'], { type: '{firstType}', nm: found.nm.toFixed(1).replace('.', ',') }))
})
const over = computed(() => view.value.phase !== 'flying')
const said = computed(() => view.value.log.filter((x) => !x.unheard))
const faults = computed(() => view.value.faults)
/** Once the tower has finished its sentence. */
const weather = computed(() => hasWeather(here.value, said.value.filter((x) => x !== view.value.onAir)))
/** Everything said on the frequency. In an exam, not before the end: only the last sentence of the pilot and the last one they heard. */
const lastSent = computed(() => said.value.findLast((x) => x.who === 'pilot'))
const lastReceived = computed(() => said.value.findLast((x) => x.who !== 'pilot'))
const log = computed(() => {
  const hidden = props.exam && !over.value
  return (hidden ? said.value.filter((x) => x === lastSent.value || x === lastReceived.value) : said.value).map((x) => ({ ...x, refused: !hidden && !x.lacking && engine.isRefused({ faults: faults.value }, x) ? (true as const) : undefined, ...(hidden && { lacking: undefined }) }))
})
const title = computed(() => {
  if (over.value) return view.value.phase === 'stopped' ? ui.report.stopped : props.exam ? ui.examFinished : ui.finishedTitle
  return props.official ? ui.exams.name : props.exam ? ui.goals.exam : liveTitle(s, view.value)
})
watch([() => session.value.phase, () => shown.value === undefined], async () => {
  await nextTick()
  if (document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'range') return
  if (document.activeElement instanceof HTMLTextAreaElement) return // The pilot writes in the Scratchpad.
  if (over.value || shown.value !== undefined) heading.value?.focus({ preventScroll: true })
  if (over.value) heading.value?.scrollIntoView({ block: 'nearest' })
})
</script>

<template>
  <!-- From 1280 px, wide enough for the longest call of a flight on two lines: the nine sentences are in sight. -->
  <div class="flex flex-col gap-3 beside:grid beside:grid-cols-2 beside:items-start lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] xl:grid-cols-[minmax(0,1fr)_32rem] lg:grid-rows-[minmax(0,1fr)] lg:h-[calc(100dvh-4.5rem)]">
    <FlightBroken :broken="broken" @again="emit('again')" />
    <FlightDisplay :key="here.runway" :exam="exam" :scenario="here" :flight="view.flight" :orders="view.orders" :trail="view.trail" :route="view.route" :detours="view.detours" :wing="view.wing" :circuit="circuit" :approach="chart.shown.value" :show-circuit="circuitShown" :hides-runway="hidesRunway" :weather="weather && !(exam && s.exercise.qnhHpa)" :owed="sinceStep" :leaves="pile !== undefined || tutorial">
      <template v-if="wide && !tutorial" #corner><ScratchpadBox /></template>
      <FlownBar v-if="!exam" data-tutorial="bar" :film="film" :shown="shown" :marks="marks" @look="look" @review="review" />
    </FlightDisplay>

    <!-- With the cards, the whole panel scrolls between its two bars: a pile needs its room. -->
    <div class="flex min-h-0 flex-col rounded-md border border-line bg-paper [scrollbar-width:thin]" :class="pile && 'lg:overflow-y-auto'" @click.capture="onlyOnce">
      <div v-if="!exam && !over" class="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-2 text-sm sm:px-5 lg:sticky lg:top-0 lg:z-10" :class="[paused && 'bg-magenta-pale', composing && 'lg:py-1']">
        <!-- Always there: a reader only tells what changes in it. -->
        <p role="status"><template v-if="paused"><strong>{{ ui.pause.on }}</strong> <span class="lg:max-xl:hidden">{{ pile ? ui.pause.hintCards : ui.pause.hint }}</span></template></p>
        <!-- On a phone, the Scratchpad itself is right below. -->
        <button v-if="wide && !tutorial" type="button" class="ml-auto min-h-11 shrink-0 rounded-md border border-ink px-3 font-bold leading-tight" :class="[notesOpen && 'bg-ink text-white', composing && 'lg:min-h-8']" :aria-pressed="notesOpen" :title="ui.scratchpad.open" @click="notesOpen = !notesOpen">
          {{ ui.scratchpad.title }} <span class="block text-xs font-normal opacity-80" :class="composing && 'hidden'">({{ ui.scratchpad.key }})</span>
        </button>
        <button type="button" data-tutorial="pause" class="min-h-11 shrink-0 rounded-md border border-ink px-4 font-bold leading-tight disabled:opacity-40" :class="[paused && 'bg-ink text-white', composing && 'lg:min-h-8']" :disabled="!canPause" @click="togglePause">
          {{ paused ? ui.pause.resume : ui.pause.pause }} <span class="block text-xs font-normal opacity-80 max-lg:hidden" :class="composing && 'lg:hidden'">({{ withKeys(ui.pause.key, keys) }})</span>
        </button>
      </div>
      <!-- On a phone, above everything else: the pilot needs it for their first call. -->
      <RadioKnobs v-if="setsRadio && setting && !wide" class="mx-4 mt-2 shrink-0 sm:mx-5" :khz="khz" :known="frequencies.map((x) => x.text)" :locked="knobsLocked" @tune="tuneKhz" />
      <RadioPresets v-if="presets && !composing && !explained && !wide" class="mx-4 mt-2 shrink-0 sm:mx-5" :scenario="s" :presets="presets" :locked="presetsLocked" @change="changePreset" />
      <!-- On a phone, the chart is too small for it. -->
      <ScratchpadBox v-if="!wide && !tutorial" class="mx-4 mt-2 shrink-0 sm:mx-5" />
      <WeatherMessage :key="here.runway" :scenario="here" :on-ground="view.flight.onGround" :exam="exam" :told="weather" :folded="pile !== undefined || (wide && (explained !== undefined || Boolean(advice || sight)))" :brief="composing || (draft !== undefined && !wide)" />

      <!-- On a computer, « Parler à la radio », then « Envoyer » at the same place. It never scrolls away. -->
      <div class="shrink-0 px-4 pt-4 sm:px-5" :class="composing ? 'lg:px-3 lg:pt-2' : flying && 'lg:pt-3 lg:pb-3'">
        <h2 ref="heading" tabindex="-1" :class="composing ? 'mb-3 lg:mb-1' : 'mb-3 lg:mb-2'" class="text-xl font-bold max-lg:portrait:scroll-mt-[calc(var(--display,0px)+0.75rem)]">{{ title }}</h2>
        <template v-if="setsRadio && (wide || !setting)">
          <!-- While the pilot picks their words, and once the airfield has heard them, only the number. -->
          <p v-if="!setting" class="mb-2 text-sm">{{ ui.talk.tuned }} : <strong class="font-mono">{{ mhzShown(khz) }}</strong></p>
          <RadioKnobs v-else :khz="khz" :known="frequencies.map((x) => x.text)" :locked="knobsLocked" @tune="tuneKhz" />
        </template>
        <RadioPresets v-else-if="presets && (wide || composing || explained)" :scenario="s" :presets="presets" :locked="presetsLocked" :brief="composing || explained !== undefined" open @change="changePreset" />
        <label v-else-if="s.mission && !s.handover && !over && shown === undefined" class="mb-2 flex items-center gap-2 text-sm">
          {{ ui.talk.tuned }}
          <select class="min-h-9 flex-1 rounded-md border border-ink bg-white px-2 font-bold disabled:opacity-60" :value="tuned ?? s.airfield.id" :disabled="!engine.mayTune(s, session)" @change="tuneTo(($event.target as HTMLSelectElement).value)">
            <option v-for="x in frequencies" :key="x.id" :value="x.id">{{ x.text }}</option>
          </select>
        </label>
        <template v-if="flying && !composing">
          <section v-if="draft?.message" ref="readyBox" :aria-label="ui.talk.ready" class="talk border-magenta max-lg:scroll-mb-42">
            <div class="talk-words">
              <!-- One line for all: nothing moves under the mouse when somebody begins to talk. -->
              <p id="busy" role="status" class="text-sm" :class="busy ? 'font-bold' : 'text-ink-soft'">
                <span v-if="hasFlightRadio" :class="recipient === 'toFlight' && 'font-bold text-zone'">{{ frequency }}. </span>{{ busy || (hasFlightRadio ? '' : ui.talk.ready) }}
              </p>
              <p class="mt-auto pt-1 font-bold">« {{ draft.message.text }} »</p>
            </div>
            <div class="flex gap-2">
              <button
                ref="sendButton" type="button" data-tutorial="send" class="btn-talk flex-1 px-3 leading-tight max-lg:hidden" :aria-disabled="held" aria-describedby="busy"
                @keydown.enter="$event.repeat && $event.preventDefault()" @click="send()"
              >
                {{ ui.talk.send }} <span class="block text-sm font-normal opacity-80">({{ withKeys(ui.talk.sendKey, keys) }})</span>
              </button>
              <div class="grid flex-1 grid-cols-2 gap-2 lg:gap-1">
                <button type="button" class="btn-second px-3 lg:min-h-7 lg:py-0 lg:text-sm" @click="openTalk">{{ ui.talk.edit }}</button>
                <button type="button" class="btn-second px-3 lg:min-h-7 lg:py-0 lg:text-sm" @click="closeTalk">{{ ui.talk.drop }}</button>
                <button v-if="s.texts.replies" type="button" class="btn-reply col-span-2 px-1 text-sm lg:max-xl:text-xs max-lg:hidden lg:min-h-7 lg:py-0" :disabled="!canAnswer" :title="noAnswer ?? withKeys(ui.talk.otherKey, keys)" @click="openReply">{{ ui.talk.toOther }}</button>
              </div>
            </div>
          </section>
          <div v-else class="talk border-line max-lg:hidden">
            <p role="status" class="talk-words" :class="!talking && !praised && 'text-ink-soft'">
              <strong v-if="praised" class="text-good">{{ ui.talk.right }}</strong>
              <strong v-if="talking">{{ talking }}</strong>
              <template v-else-if="!praised">{{ exam ? ui.examFlying : ui.liveFlying }}</template>
            </p>
            <div class="flex gap-2">
              <button ref="openButton" type="button" data-tutorial="talk" class="btn-talk flex-1 px-3 leading-tight" @keydown.enter="$event.repeat && $event.preventDefault()" @click="openTalk">
                {{ ui.talk.button }} <span class="block text-sm font-normal opacity-80">({{ withKeys(ui.talk.key, keys) }})</span>
              </button>
              <button v-if="s.texts.replies" type="button" class="btn-reply flex-1 px-1 text-sm lg:max-xl:text-xs leading-tight" :disabled="!canAnswer" @click="openReply">
                {{ ui.talk.toOther }} <span class="block font-normal">({{ noAnswer ?? withKeys(ui.talk.otherKey, keys) }})</span>
              </button>
            </div>
          </div>
        </template>
      </div>
      <div class="px-4 pb-4 sm:px-5 lg:empty:hidden" :class="[pile ? 'shrink-0 pt-6' : 'min-h-0 lg:overflow-y-auto', composing ? 'lg:px-3 lg:pb-2' : flying && !pile && 'max-lg:pt-3']">
        <template v-if="shown !== undefined">
          <p role="status" class="mb-3 text-ink-soft">{{ ui.past }}</p>
          <div class="mb-3 grid gap-2">
            <button type="button" class="btn-main" @click="jumpTo(film, shown)">{{ ui.resumeHere }}</button>
            <button type="button" data-tutorial="present" class="btn-second" @click="backToPresent">{{ ui.backToPresent }}</button>
          </div>
          <p class="text-sm text-ink-soft">{{ ui.resumeHint }}</p>
        </template>

        <template v-else-if="over">
          <template v-if="stopReason">
            <p class="mb-3 border-l-4 border-bad bg-bad-pale px-3 py-2">{{ flown.interpolate(stopReason) }}</p>
            <button v-if="!exam && lastFault" type="button" class="btn-main mb-5 w-full" @click="retry(lastFault)">{{ ui.faults.retry }}</button>
          </template>
          <slot name="verdict"></slot>
          <LiveReport :scenario="s" :session="session" :can-retry="!exam" :exam="exam" @retry="retry" @card="readCard" />
          <AfterFlight :can-come-back="canComeBack" :has-lesson="lesson !== undefined" :exam="exam" @lesson="lesson && see({ lesson })" @again="emit('again')" @home="emit('home')" @back="comeBack" />
        </template>

        <template v-else>
          <fieldset v-if="composing && (canAnswer || hasFlightRadio)" class="mb-3 lg:mb-2">
            <legend class="mb-1 text-sm">
              {{ s.handover ? ui.talk.onWhich : ui.talk.to }} <span class="text-ink-soft max-lg:hidden">{{ withKeys(ui.talk.toKey, keys) }}</span>
              <span v-if="hasFlightRadio" role="status" class="max-xl:hidden" :class="recipient === 'toFlight' && 'font-bold text-zone'"> {{ frequency }}.</span>
            </legend>
            <div class="grid rounded-md border border-ink p-0.5" :class="recipients.length > 2 ? 'grid-cols-3' : 'grid-cols-2'">
              <button
                v-for="to in recipients" :key="to" type="button" :aria-pressed="recipient === to" class="min-h-9 rounded px-2 text-sm font-bold disabled:opacity-40"
                :class="recipient === to ? 'bg-ink text-white' : 'text-ink'" :disabled="!mayTalkTo(to)" @click="talkTo(to)"
              >
                {{ nameOf(to) }}
              </button>
            </div>
            <!-- On a computer, on the line of the question: the sentences need the room. -->
            <p v-if="hasFlightRadio" role="status" class="mt-1 text-sm xl:hidden" :class="recipient === 'toFlight' && 'font-bold text-zone'">{{ frequency }}</p>
          </fieldset>
          <p v-if="descends" class="mb-3 border-l-4 border-ink px-3 py-2">{{ s.interpolate(ui.descends) }}</p>
          <p v-if="outside" role="status" class="mb-3 border-l-4 border-ink px-3 py-2">{{ ui.outside[outside] }}</p>
          <p v-if="sight" class="mb-3 border-l-4 border-ink px-3 py-2">{{ sight }}</p>
          <p v-if="around" role="status" class="mb-3 border-l-4 border-ink px-3 py-2">{{ around }}</p>
          <p v-if="advice && !composing" role="status" class="mb-3 border-l-4 border-good bg-good-pale px-3 py-2">{{ advice }}</p>
          <LastHeard v-if="offer && heardLast" :said="heardLast" :exam="exam" @listen="listen(heardLast)" />
          <MessageComposer
            v-if="offer" :key="String(draft!.toOther)" :chosen="draft!.toOther ? draft!.reply : draft!.chosen" :offer="offer" :level="level" :seed="seed + (draft!.toOther ? -1 : draft!.index!)" :busy="held" :paused="!rate" :rate="rate"
            @update:chosen="place" @ready="keep" @send="send" @close="closeTalk"
          />
          <div v-else-if="explained" role="status">
            <FaultNote data-tutorial="fault" :scenario="flown" :fault="explained" :log="session.log">
              <p v-if="explained.id && explained.kind === 'late' && explained.line === session.lineIndex">{{ ui.faults.stillTime }}</p>
              <LessonLink v-if="explained.id" data-tutorial="card" :scenario="s" :route="route" :step="explained.id.step" :nth="explained.id.nth" @open="readCard" />
              <LessonLink v-else-if="explained.slip" :scenario="s" :route="route" :slip="explained.slip.kind" @open="readCard" />
            </FaultNote>
            <div data-tutorial="after-fault" class="mt-3 grid gap-2">
              <button type="button" class="btn-main" @click="retry(explained)">{{ ui.faults.retry }}</button>
              <button type="button" class="btn-second" @click="goOn">{{ ui.faults.goOn }}</button>
            </div>
          </div>
          <template v-else-if="nothingLeft">
            <p class="mb-3 text-ink-soft">{{ ui.nothingLeft }}</p>
            <button type="button" class="btn-main w-full" @click="seeReport">{{ ui.seeReport }}</button>
          </template>
          <!-- On a computer, it is above the button. -->
          <p v-else-if="!pile && !wide && !draft" class="text-ink-soft">{{ exam ? ui.examFlying : ui.liveFlying }}</p>
          <!-- The flight does not move: the pilot reads the lesson again. -->
          <!-- Its margins are the two bars of the panel, which cover its edges. -->
          <div v-if="pile" ref="pileBox" class="-mx-3 -mt-3 scroll-mt-20 scroll-mb-24">
            <LessonCards
              :scenario="pile.scenario" :cards="pile.cards" :circuit="pile.circuit" :marks="pile.marks" :now="pile.now" :example="pile.example" apart
              class="h-96" @listen="hear(pile.scenario, $event)"
            />
          </div>
        </template>
      </div>

      <!-- In an exam, only the last message sent and the last one received: is the tower silent, or not heard? -->
      <RadioLog v-if="log" data-tutorial="log" :lines="log" :since="startT(s)" :compact="(composing && exam) || pile !== undefined" :below="composing" @listen="listen" />
      <div v-else class="flex-1"></div>

      <!-- Always there, and never says when to talk, nor to whom. -->
      <div v-if="!over || shown !== undefined" class="bottom-0 z-10 flex shrink-0 flex-wrap gap-2 border-t border-line bg-paper px-4 py-2 sm:px-5" :class="pile ? 'sticky' : 'max-lg:sticky'">
        <!-- On a computer, it is above « Parler à la radio ». -->
        <p v-if="composing || !flying || !wide" role="status" class="flex min-h-5 basis-full justify-between gap-3 text-sm font-bold">
          <span>{{ talking }}</span><span v-if="praised" class="text-good">{{ ui.talk.right }}</span>
        </p>
        <!-- While the pilot prepares a message, its buttons are with its labels, and the time has its own speed. -->
        <div v-if="!composing" data-tutorial="speeds" class="grid basis-full grid-cols-4 gap-2">
          <button
            v-for="x in engine.FAST_SPEEDS" :key="x" type="button" class="btn-hold" :class="fast === x && 'bg-ink text-white'"
            :title="format(exam ? ui.fast.examHint : ui.fast.hint, { rate: x })" :aria-label="format(ui.fast.button, { rate: x })" :disabled="!canSpeedUp"
            @pointerdown.left="speedUp(x, $event)" @keydown.space.prevent="speedUp(x, $event)" @keydown.enter.prevent="speedUp(x, $event)" @contextmenu.prevent
          >
            ×{{ x }}<span class="block text-xs font-normal opacity-80">{{ ui.fast.hold }}<span class="max-lg:hidden">,<br />{{ withKeys(ui.fast.keys[x], keys) }}</span></span>
          </button>
          <button type="button" data-tutorial="keep" class="btn-hold" :class="kept && 'border-magenta! bg-magenta text-white'" :title="exam ? ui.fast.examKeepHint : ui.fast.keepHint" :aria-label="ui.fast.keepButton" :aria-pressed="kept" :disabled="!canSpeedUp" @click="keepSpeed">
            ×{{ KEPT_SPEED }}<span class="block text-xs font-normal opacity-80">{{ kept ? ui.fast.kept : ui.fast.keep }}<span class="max-lg:hidden">,<br />{{ withKeys(ui.fast.keepKey, keys) }}</span></span>
          </button>
        </div>
        <!-- Under the thumb. On a computer, they are at the top of the panel. -->
        <button
          v-show="!composing" ref="talkButton" type="button" :data-tutorial="draft ? 'send' : 'talk'" class="btn-talk flex-3 px-2 lg:hidden" :disabled="!flying" :aria-disabled="draft !== undefined && held"
          @keydown.enter="$event.repeat && $event.preventDefault()" @click="pressTalk"
        >
          {{ draft ? ui.talk.send : ui.talk.button }}
        </button>
        <button v-if="s.texts.replies && !composing" type="button" class="btn-reply flex-2 px-2 text-sm leading-tight lg:hidden" :disabled="!flying || !canAnswer" @click="openReply">
          {{ ui.talk.toOther }} <span v-if="noAnswer" class="font-normal">({{ noAnswer }})</span>
        </button>
      </div>

      <div v-show="!composing" class="flex flex-wrap gap-x-5 border-t border-line px-4 py-1 text-sm sm:px-5 lg:[&_label]:min-h-8" :class="draft && 'max-lg:hidden'">
        <div data-tutorial="sounds" class="contents"><SoundBoxes :beep="!exam || hasFlightRadio" /></div>
        <CircuitBox v-model="circuitShown" :axis="s.instruments" :note="circuitNote" :locked="circuitLocked" />
        <label v-if="s.chart" class="flex min-h-11 items-center gap-2"><input v-model="chart.shown.value" type="checkbox" class="size-4 accent-ink" />{{ s.airfield.visualRoutes ? ui.vac.show : ui.vac.showPoints }}</label>
        <SoundTrouble :why="player.failed.value" class="pb-2" />
      </div>
    </div>
    <LessonCardDialog v-if="!exam || over" ref="cardDialog" :scenario="flown" :knows="knows" :over="over" @play="player.play([$event])" @lesson="see" @close="closeCard" />
  </div>
</template>

<style scoped>
@reference "../style.css";
/* The words of a usual message, on two lines: the button below stays where it is, with a sentence or without. */
.talk {
  @apply rounded-md border-2 p-3;
}
.talk-words {
  @apply mb-2 flex flex-col lg:min-h-18;
}
</style>
