<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { soundOf } from '../audio/lines'
import { usePlayer } from '../audio/player'
import type { Lesson } from '../data/schema'
import { marksOf, momentAt, places } from '../exercise/history'
import * as engine from '../exercise/lesson'
import { FAST_SPEEDS, timeRate, type FastSpeed, type Transmission } from '../exercise/live'
import { circuitCorners } from '../exercise/reference'
import type { Scenario } from '../exercise/scenario'
import { keyOf, withKeys } from '../settings/keys'
import { useSettings } from '../settings/useSettings'
import { STEP_S } from '../sim/flight'
import { format, ui } from '../ui'
import FlightDisplay from './FlightDisplay.vue'
import RadioLog from './RadioLog.vue'
import TimeBar from './TimeBar.vue'
import { useChart } from './useChart'
import WeatherMessage from './WeatherMessage.vue'

/** A lesson: the app flies and talks, and explains what it does. The pilot looks, or somebody tells the lesson to a room. */
const props = defineProps<{ lesson: Lesson; scenario: Scenario }>()
const emit = defineEmits<{ again: []; yours: [] }>()
const showReference = defineModel<boolean>('showReference', { required: true })
const { lesson, scenario: s } = props
const circuit = circuitCorners(s)
const chart = useChart(s, () => session.value.route)
const player = usePlayer()
const { keys } = useSettings()
const heading = ref<HTMLElement>()
const panel = ref<HTMLElement>()

/** The whole flight, known from the beginning: any moment of it can be flown again. */
const film = engine.lessonFilm(lesson, s)
const where = places(film)
const marks = marksOf(film, () => false)
const parts = lesson.pauses.map(({ title }) => ({ title, lap: 1 }))

const session = shallowRef(film[0]!.session)
const present = computed(() => engine.placeInFilm(film, session.value))

// --- The clock ---------------------------------------------------------------------------------
const paused = ref(false)
const speed = ref<1 | FastSpeed>(1)
const flying = computed(() => session.value.phase === 'flying')
const moves = computed(() => flying.value && !session.value.explaining && !paused.value)
let frame = 0
let last = 0
let owed = 0
/** For the aircraft to move between two steps. */
const sinceStep = () => owed
function onFrame(now: number) {
  if (moves.value) {
    let next = session.value
    // At most a quarter of a second: a tab left in the background must not jump ahead.
    owed += Math.min((now - last) / 1000, 0.25) * timeRate({ fast: speed.value === 1 ? undefined : speed.value, talking: Boolean(next.onAir) })
    while (owed >= STEP_S) {
      owed -= STEP_S
      const before = next
      next = engine.flyLesson(lesson, s, next)
      // Somebody begins to talk, or an explanation: what is left of a fast image must not go by under it.
      if (next.phase !== 'flying' || next.explaining || (next.onAir && !before.onAir)) {
        owed = 0
        break
      }
    }
    session.value = next
  }
  last = now
  frame = requestAnimationFrame(onFrame)
}
onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(onFrame)
  window.addEventListener('keydown', onKey)
  heading.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  hearing++
  player.stop()
})

// --- What is heard -----------------------------------------------------------------------------
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
let hearing = 0
/** Changes when the lesson jumps to another moment: what was on air there is heard again. */
const jumps = ref(0)
// After a pause, the sentence is heard again from its beginning.
watch([() => (paused.value ? undefined : session.value.onAir), jumps], async ([said]) => {
  const mine = ++hearing
  if (!said) return player.stop()
  const began = performance.now()
  const heard = await player.autoPlay([soundOf(s, said)])
  // Not heard: leave the time to read it.
  if (!heard) await wait(Math.max(1500 + 60 * said.text.length - (performance.now() - began), 0))
  await wait(400)
  if (mine === hearing) session.value = engine.flyLesson(lesson, s, session.value, true)
})
/** Again, on demand: never over a sentence of the flight. */
function listen(said: Transmission) {
  if (!moves.value || !session.value.onAir) void player.play([soundOf(s, said)])
}

// --- Going on, or elsewhere --------------------------------------------------------------------
const pause = computed(() => engine.pauseOf(lesson, session.value))
const words = computed(() => engine.wordsAt(lesson, s, session.value))
const marked = computed(() => (session.value.explaining ? engine.markedAt(s, circuit, pause.value, session.value) : undefined))
function goOn() {
  player.stop()
  paused.value = false
  if (session.value.explaining) session.value = engine.goOn(session.value)
}
const stopped = computed(() => session.value.explaining || paused.value)
/** Any moment of the flight, past or to come. It waits there: the pilot goes on when they want. */
function look(place: number) {
  owed = 0
  session.value = film[momentAt(where, place)]!.session
  paused.value = flying.value && !session.value.explaining
  jumps.value++
}
function onKey(event: KeyboardEvent) {
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat || document.querySelector('dialog[open]')) return
  if (keyOf(event) !== keys.pause || !flying.value) return
  event.preventDefault()
  if (stopped.value) goOn()
  else paused.value = true
}

const title = computed(() => (flying.value ? pause.value.title : ui.lesson.over))
// Whoever uses the keyboard or a screen reader follows the lesson: the new explanation. On the time bar, they stay there.
watch(() => `${session.value.reached}/${session.value.explaining}/${flying.value}`, async () => {
  await nextTick()
  // From one explanation to another by the time bar: each is read from its beginning.
  if (panel.value) panel.value.scrollTop = 0
  if (document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'range') return
  if (session.value.explaining || !flying.value) heading.value?.focus({ preventScroll: true })
})
</script>

<template>
  <div class="flex flex-col gap-3 lg:grid lg:h-[calc(100dvh-4.5rem)] lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[minmax(0,1fr)]">
    <FlightDisplay
      :scenario="s" :flight="session.flight" :trail="session.trail" :route="session.route" :detours="session.detours" :wing="session.wing" :circuit="circuit" :marked="marked"
      :approach="chart.shown.value" :show-circuit="showReference" :owed="sinceStep"
    >
      <TimeBar :film="film" :steps="parts" :present="present" :marks="marks" @look="look" />
    </FlightDisplay>

    <div class="flex min-h-0 flex-col rounded-md border border-line bg-paper">
      <!-- Read at the first pause. Then it folds, even in flight: the explanations need the room. -->
      <WeatherMessage :scenario="s" :on-ground="session.reached <= 1" />

      <div ref="panel" class="min-h-0 px-4 py-3 sm:px-5 lg:overflow-y-auto">
        <p v-if="flying" class="text-sm text-ink-soft">{{ lesson.title }} · {{ format(ui.lesson.count, { n: Math.max(session.reached, 1), total: lesson.pauses.length }) }}</p>
        <h2 ref="heading" tabindex="-1" class="mb-2 text-xl font-bold max-lg:portrait:scroll-mt-[calc(30dvh+15rem)]">{{ title }}</h2>

        <template v-if="!flying">
          <p class="mb-3">{{ ui.lesson.overHint }}</p>
          <div class="grid gap-2">
            <button type="button" class="btn-main" @click="emit('yours')">{{ ui.lesson.yours }}</button>
            <button type="button" class="btn-second" @click="emit('again')">{{ ui.lesson.again }}</button>
          </div>
        </template>
        <dl v-else-if="session.explaining" class="grid gap-2">
          <div>
            <dt class="text-sm font-bold text-magenta">{{ ui.lesson.doing }}</dt>
            <dd>{{ s.interpolate(pause.doing) }}</dd>
          </div>
          <div v-if="words">
            <dt class="text-sm font-bold text-magenta">{{ ui.lesson.saying }}</dt>
            <dd class="font-bold">« {{ words }} »</dd>
          </div>
          <div>
            <dt class="text-sm font-bold text-magenta">{{ ui.lesson.why }}</dt>
            <dd>{{ s.interpolate(pause.why) }}</dd>
          </div>
        </dl>
        <p v-else role="status" class="text-ink-soft">{{ paused ? `${ui.pause.on} ${ui.lesson.pauseHint}` : ui.lesson.flying }}</p>
      </div>

      <RadioLog compact :lines="session.log" @listen="listen" />

      <div v-if="flying" class="z-10 flex flex-wrap items-center gap-2 border-t border-line bg-paper px-4 py-2 max-lg:sticky max-lg:bottom-0 sm:px-5">
        <!-- One button for both: it keeps the focus. -->
        <button type="button" class="min-h-12 flex-1" :class="stopped ? 'btn-talk' : 'btn-second text-lg'" @click="stopped ? goOn() : (paused = true)">
          {{ stopped ? ui.lesson.goOn : ui.pause.pause }} <span class="text-sm font-normal opacity-80 max-lg:hidden">({{ withKeys(ui.pause.key, keys) }})</span>
        </button>
        <div role="group" :aria-label="ui.lesson.speed" class="flex rounded-md border border-ink p-0.5">
          <button v-for="x in [1, ...FAST_SPEEDS] as const" :key="x" type="button" :aria-pressed="speed === x" class="min-h-11 min-w-11 rounded font-bold" :class="speed === x && 'bg-ink text-white'" @click="speed = x">
            {{ format(ui.lesson.rate, { rate: x }) }}
          </button>
        </div>
      </div>

      <div class="flex flex-wrap gap-x-5 border-t border-line px-4 py-1 text-sm sm:px-5">
        <label class="flex min-h-11 items-center gap-2"><input v-model="player.enabled.value" type="checkbox" class="size-4 accent-ink" />{{ ui.sound }}</label>
        <label class="flex min-h-11 items-center gap-2"><input v-model="player.effect.value" type="checkbox" class="size-4 accent-ink" />{{ ui.radioEffect }}</label>
        <label class="flex min-h-11 items-center gap-2"><input v-model="showReference" type="checkbox" class="size-4 accent-ink" />{{ ui.showCircuit }}</label>
        <label v-if="s.chart" class="flex min-h-11 items-center gap-2"><input v-model="chart.shown.value" type="checkbox" class="size-4 accent-ink" />{{ ui.vac.show }}</label>
        <p v-if="player.failed.value" role="status" class="w-full pb-2 text-bad">{{ ui.soundFailed }}</p>
      </div>
    </div>
  </div>
</template>
