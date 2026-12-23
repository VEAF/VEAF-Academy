<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { spokenPart, spokenText } from '../audio/lines'
import { usePlayer, type Sound } from '../audio/player'
import * as history from '../exercise/history'
import * as engine from '../exercise/live'
import { flyPerfectly } from '../exercise/reference'
import { stepAfter } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import { STEP_S } from '../sim/flight'
import { format, ui } from '../ui'
import FaultNote from './FaultNote.vue'
import FlightDisplay from './FlightDisplay.vue'
import LiveReport from './LiveReport.vue'
import MessageComposer from './MessageComposer.vue'
import RadioExchange from './RadioExchange.vue'
import TimeBar from './TimeBar.vue'
import { placesOf } from './titles'
import WeatherMessage from './WeatherMessage.vue'

const props = defineProps<{ scenario: Scenario; exam: boolean; level: 'choose' | 'compose' }>()
const emit = defineEmits<{ again: [] }>()
const speed = defineModel<number>('speed', { required: true })
const showReference = defineModel<boolean>('showReference', { required: true })
const s = props.scenario
const reference = flyPerfectly(s).trail

const session = shallowRef(engine.startLive(s))
const player = usePlayer()
const seed = ref(Math.floor(Math.random() * 1e6))
const heading = ref<HTMLElement>()
const talkButton = ref<HTMLButtonElement>()

// --- The film: practice only -------------------------------------------------------------------
const film = shallowRef(history.liveFilm.record([], session.value))
/** The same film, with the rest of the exercise flown by the app: what the time bar shows. */
const whole = shallowRef(film.value)
const updateWhole = () => (whole.value = history.liveFilm.toTheEnd(s, film.value))
if (!props.exam) updateWhole()
/** The steps of the time bar, up to the end of the exercise if the pilot announces nothing new. */
const wholeRoute = computed(() => whole.value.at(-1)!.session.route)
const steps = computed(() => placesOf(s, wholeRoute.value))
/** Index in the whole film of the moment being looked at. Nothing: the present, and the aircraft flies. */
const shown = ref<number>()
const present = computed(() =>
  shown.value === undefined ? history.indexAtTime(whole.value, session.value.flight.t) : film.value.length - 1,
)
const inFuture = computed(() => shown.value !== undefined && shown.value > present.value)
const view = computed(() => (shown.value === undefined ? session.value : whole.value[shown.value]!.session))
watch(
  session,
  (now, before) => {
    if (props.exam) return
    film.value = history.liveFilm.record(film.value, now)
    if (!history.sameLiveEvent(now, before)) updateWhole()
  },
  { flush: 'sync' },
)

// --- The clock ---------------------------------------------------------------------------------
/** The message being prepared. It stays the same if the exchange moves on meanwhile. */
const composing = ref<number>()
/** Practice only: the button or the key is being held. */
const fast = ref(false)
const slowDown = () => (fast.value = false)
const rate = computed(() =>
  engine.timeRate(props.exam ? 1 : speed.value, {
    composing: composing.value !== undefined, fast: fast.value, talking: Boolean(session.value.onAir),
  }),
)
let frame = 0
let last = 0
let owed = 0
function onFrame(now: number) {
  if (shown.value === undefined && session.value.phase === 'flying') {
    // At most a quarter of a second: a tab left in the background must not jump ahead.
    owed += Math.min((now - last) / 1000, 0.25) * rate.value
    let next = session.value
    for (; owed >= STEP_S; owed -= STEP_S) {
      next = engine.tickLive(s, next)
      // The film needs each event at its own time, even when a frame lasts several steps.
      if (!history.sameLiveEvent(next, session.value)) session.value = next
    }
    if (next !== session.value) session.value = next
  }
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
const soundOf = ({ who, text, parts }: engine.Transmission): Sound =>
  parts ? { parts: parts.map((x) => spokenPart(s, x)) } : spokenText(s, who, text)
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Changes when the exercise jumps to another moment: what was on air there is heard again. */
const jumps = ref(0)
let hearing = 0
watch([() => (shown.value === undefined ? session.value.onAir : undefined), jumps], async ([said]) => {
  const mine = ++hearing
  if (!said) return player.stop()
  const began = performance.now()
  const heard = await player.autoPlay([soundOf(said)])
  // Not heard: leave the time to read it.
  if (!heard) await pause(Math.max(1500 + 60 * said.text.length - (performance.now() - began), 0))
  await pause(400)
  if (mine === hearing) session.value = engine.lineOver(s, session.value)
})
function listen(said: engine.Transmission) {
  if (shown.value !== undefined || !session.value.onAir) void player.play([soundOf(said)])
}

// --- The pilot talks ---------------------------------------------------------------------------
const onAir = computed(() => (shown.value === undefined ? session.value.onAir : undefined))
const flying = computed(() => shown.value === undefined && session.value.phase === 'flying')
function toggleTalk() {
  if (!flying.value) return
  if (composing.value !== undefined) closeTalk()
  else if (!onAir.value) composing.value = engine.nextMessage(s, session.value)
}
const composedLine = computed(() =>
  composing.value === undefined ? undefined : engine.pilotLine(s, composing.value, engine.wholeRouteOf(s, session.value)),
)
function closeTalk() {
  composing.value = undefined
  talkButton.value?.focus({ preventScroll: true })
}
function send(message: engine.Message) {
  if (composing.value === undefined) return
  explained.value = undefined
  session.value = engine.speak(s, session.value, composing.value, message)
  closeTalk()
}
// A message ends the fast time for good: still holding, the pilot would lose the seconds they have to answer.
watch([() => session.value.onAir, composing], slowDown)
const canSpeedUp = computed(() => flying.value && !onAir.value && composing.value === undefined)
function speedUp(event?: KeyboardEvent | PointerEvent) {
  if (canSpeedUp.value && !(event instanceof KeyboardEvent && event.repeat)) fast.value = true
}
const RELEASES = ['pointerup', 'pointercancel', 'blur'] as const
function onKey(event: KeyboardEvent) {
  const key = event.key.toLowerCase()
  if (!(key === 'r' || (key === 'a' && !props.exam)) || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return
  if (document.querySelector('dialog[open]')) return
  event.preventDefault()
  if (key === 'r') toggleTalk()
  else speedUp()
}
function onKeyUp(event: KeyboardEvent) {
  if (['a', ' ', 'enter'].includes(event.key.toLowerCase())) slowDown()
}

// --- Mistakes ----------------------------------------------------------------------------------
/** Practice only: the mistake just made. */
const explained = shallowRef<engine.Fault>()
watch(
  () => session.value.faults.length,
  (now, before) => {
    if (!props.exam && now > before) explained.value = session.value.faults.at(-1)
  },
)
const lastFault = computed(() => session.value.faults.at(-1))
/** What stopped the exercise, in words. */
const stopReason = computed(() => {
  if (session.value.phase !== 'stopped') return undefined
  const { route, stepIndex, intent } = session.value
  const next = stepAfter(s, route[stepIndex]!, intent)
  return next === undefined ? undefined : s.texts.steps[s.exercise.steps[next]!.id]!.noClearance
})

// --- Going to another moment -------------------------------------------------------------------
function jumpTo(from: history.Moment<engine.LiveSession>[], index: number) {
  film.value = history.liveFilm.resumeFrom(from, index)
  session.value = film.value.at(-1)!.session
  updateWhole()
  shown.value = undefined
  explained.value = undefined
  composing.value = undefined
  jumps.value++
}
const retry = (fault: engine.Fault) => jumpTo(film.value, history.retryIndex(film.value, fault.backToT))
function look(place: number) {
  if (shown.value === undefined) {
    composing.value = undefined
    updateWhole()
  }
  const index = history.momentAt(history.places(whole.value), place)
  shown.value = index === film.value.length - 1 ? undefined : index
}
const backToPresent = () => (shown.value = undefined)
const nothingLeft = computed(() => flying.value && engine.nothingLeft(s, session.value))
const seeReport = () => (session.value = engine.finishNow(s, session.value))

// --- What is on screen -------------------------------------------------------------------------
const over = computed(() => view.value.phase !== 'flying')
/** The last exchange. In an exam, only for who cannot hear it. */
const exchange = computed(() => {
  if (inFuture.value || over.value || (props.exam && player.enabled.value && !player.failed.value)) return []
  const { log } = view.value
  const at = log.at(-1)
  return at ? log.filter((x) => at.t - x.t < 30 && Math.abs(x.line - at.line) <= 2).slice(-3) : []
})
const title = computed(() => {
  if (over.value) return view.value.phase === 'stopped' ? ui.report.stopped : ui.finishedTitle
  return props.exam ? ui.goals.exam : steps.value[view.value.stepIndex]!.title
})
watch([() => session.value.phase, () => shown.value === undefined], async () => {
  await nextTick()
  if (document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'range') return
  if (over.value || shown.value !== undefined) heading.value?.focus({ preventScroll: true })
  if (over.value) heading.value?.scrollIntoView({ block: 'nearest' })
})
</script>

<template>
  <div class="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[minmax(0,1fr)] lg:h-[calc(100dvh-4.5rem)]">
    <FlightDisplay :scenario="s" :flight="view.flight" :trail="view.trail" :reference="reference" :show-reference="showReference && !exam">
      <TimeBar v-if="!exam" :film="whole" :steps="steps" :present="present" :shown="shown" @look="look" />
    </FlightDisplay>

    <div class="flex min-h-0 flex-col rounded-md border border-line bg-paper">
      <div v-if="!exam" role="group" :aria-label="ui.speed" class="flex items-center justify-between gap-3 border-b border-line px-4 py-2 text-sm sm:px-5">
        <span>{{ ui.speed }}</span>
        <span class="flex rounded-md border border-ink p-0.5">
          <button
            v-for="x in engine.SPEEDS" :key="x" type="button" :aria-pressed="speed === x" class="min-h-9 min-w-14 rounded font-bold"
            :class="speed === x ? 'bg-ink text-white' : 'text-ink'" @click="speed = x"
          >
            ×{{ String(x).replace('.', ',') }}
          </button>
        </span>
      </div>
      <WeatherMessage :scenario="s" :on-ground="view.flight.onGround" />

      <div class="min-h-0 flex-1 px-4 py-4 sm:px-5 lg:overflow-y-auto">
        <h2 ref="heading" tabindex="-1" class="mb-3 text-xl font-bold max-lg:portrait:scroll-mt-[calc(34dvh+12rem)]">{{ title }}</h2>

        <template v-if="shown !== undefined">
          <RadioExchange v-if="exchange.length" :lines="exchange" @listen="listen" />
          <p role="status" class="mb-3 text-ink-soft">{{ inFuture ? ui.future : ui.past }}</p>
          <div class="mb-3 grid gap-2">
            <button type="button" class="btn-main" @click="jumpTo(whole, shown)">{{ inFuture ? ui.skipHere : ui.resumeHere }}</button>
            <button type="button" class="btn-second" @click="backToPresent">{{ ui.backToPresent }}</button>
          </div>
          <p class="text-sm text-ink-soft">{{ inFuture ? ui.skipHintLive : ui.resumeHint }}</p>
        </template>

        <template v-else-if="over">
          <template v-if="stopReason">
            <p class="mb-3 border-l-4 border-bad bg-bad-pale px-3 py-2">{{ s.interpolate(stopReason) }}</p>
            <button v-if="!exam && lastFault" type="button" class="btn-main mb-5 w-full" @click="retry(lastFault)">{{ ui.faults.retry }}</button>
          </template>
          <LiveReport :scenario="s" :session="session" :can-retry="!exam" @retry="retry" />
          <button type="button" class="btn-main w-full" @click="emit('again')">{{ ui.again }}</button>
        </template>

        <template v-else>
          <RadioExchange v-if="exchange.length && composing === undefined" :lines="exchange" aria-live="polite" @listen="listen" />
          <MessageComposer
            v-if="composedLine" :scenario="s" :line="composedLine" :level="level" :seed="seed + composing!" :busy="Boolean(onAir)" :rate="rate"
            @send="send" @close="closeTalk"
          />
          <div v-else-if="explained" role="status">
            <FaultNote :scenario="s" :fault="explained">
              <p v-if="explained.kind === 'late' && explained.line === session.lineIndex">{{ ui.faults.stillTime }}</p>
            </FaultNote>
            <div class="mt-3 grid gap-2">
              <button type="button" class="btn-main" @click="retry(explained)">{{ ui.faults.retry }}</button>
              <button type="button" class="btn-second" @click="explained = undefined">{{ ui.faults.goOn }}</button>
            </div>
          </div>
          <template v-else-if="nothingLeft">
            <p class="mb-3 text-ink-soft">{{ ui.nothingLeft }}</p>
            <button type="button" class="btn-main w-full" @click="seeReport">{{ ui.seeReport }}</button>
          </template>
          <p v-else class="text-ink-soft">{{ exam ? ui.examFlying : ui.liveFlying }}</p>
        </template>
      </div>

      <!-- Always there, and never says when to talk. -->
      <div v-if="!over || shown !== undefined" class="z-10 flex gap-2 border-t border-line bg-paper px-4 py-2 max-lg:sticky max-lg:bottom-0 sm:px-5">
        <button
          ref="talkButton" type="button" class="btn-talk" :aria-expanded="composing !== undefined"
          :disabled="!flying || (Boolean(onAir) && composing === undefined)" @click="toggleTalk"
        >
          {{ onAir ? (onAir.who === 'tower' ? ui.talk.busyTower : ui.talk.busyPilot) : ui.talk.button }}
          <span v-if="!onAir" class="text-sm font-normal opacity-80 max-lg:hidden">({{ ui.talk.key }})</span>
        </button>
        <button
          v-if="!exam" type="button" class="btn-hold" :class="fast && 'bg-ink text-white'" :title="format(ui.fast.hint, { rate: engine.FAST_SPEED })"
          :disabled="!canSpeedUp" @pointerdown.left="speedUp" @keydown.space.prevent="speedUp" @keydown.enter.prevent="speedUp" @contextmenu.prevent
        >
          {{ ui.fast.button }}<span class="block text-xs font-normal opacity-80 max-lg:hidden">{{ ui.fast.key }}</span>
        </button>
      </div>

      <div class="flex flex-wrap gap-x-5 border-t border-line px-4 py-1 text-sm sm:px-5">
        <label class="flex min-h-11 items-center gap-2"><input v-model="player.enabled.value" type="checkbox" class="size-4 accent-ink" />{{ ui.sound }}</label>
        <label class="flex min-h-11 items-center gap-2"><input v-model="player.effect.value" type="checkbox" class="size-4 accent-ink" />{{ ui.radioEffect }}</label>
        <label v-if="!exam" class="flex min-h-11 items-center gap-2"><input v-model="showReference" type="checkbox" class="size-4 accent-ink" />{{ ui.showCircuit }}</label>
        <p v-if="player.failed.value" role="status" class="w-full pb-2 text-bad">{{ ui.soundFailed }}</p>
      </div>
    </div>
  </div>
</template>
