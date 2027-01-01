<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef } from 'vue'
import { circuitCorners } from '../exercise/reference'
import { isFlying, placeNames, rightOnes, runwayNumbers, silenceBefore, type Place } from '../exercise/listening'
import { silentS } from '../exercise/live'
import { startOrders } from '../exercise/orders'
import { startState } from '../exercise/scenario'
import type { Said } from '../exercise/session'
import type { Moment } from '../feedback'
import { newNumber } from '../scenario/draw'
import { listeningDraws, type Listening, type ListeningChoice } from '../scenario/listening'
import { format, ui } from '../ui'
import CircuitChart from './CircuitChart.vue'
import FlightBroken from './FlightBroken.vue'
import { withLabels } from './otherLabels'
import RadioLog from './RadioLog.vue'
import ScratchpadBox from './ScratchpadBox.vue'
import SoundBoxes from './SoundBoxes.vue'
import SoundTrouble from './SoundTrouble.vue'
import { useGuard } from './useGuard'
import { useVoices } from './useVoices'

/**
 * The pilot hears a frequency, then says what happens there. Nothing on the page helps before the correction: neither the chart nor the words,
 * but for who has no sound.
 */
const props = defineProps<{ choice: ListeningChoice; asking: boolean }>()
const texts = ui.listenOnly
/** More than anybody can hear in a part. */
const MOST_FLYING = 6

type Phase = 'preparing' | 'ready' | 'hearing' | 'heard' | 'places' | 'correction'
const phase = ref<Phase>('preparing')
const drawn = shallowRef<Listening & { player: ReturnType<typeof useVoices> }>()
const number = ref(0)
const heading = ref<HTMLElement>()
const answers = reactive<{ runway?: string; flying?: number; places: Record<string, Place | undefined> }>({ places: {} })
const { broken, guard } = useGuard()

const show = async (next: Phase) => {
  phase.value = next
  await nextTick()
  heading.value?.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}

// --- The draw ---
let timer = 0
function prepare() {
  quiet()
  clearTimeout(timer)
  broken.value = false
  drawn.value = undefined
  Object.assign(answers, { runway: undefined, flying: undefined, places: {} })
  number.value = newNumber(Math.random)
  const draws = listeningDraws(props.choice, number.value)
  const look = guard(() => {
    const next = draws.next()
    if (!next.done) return void (timer = window.setTimeout(look))
    drawn.value = { ...next.value, player: useVoices(next.value.scenario) }
    void show('ready')
  })
  void show('preparing')
  // The page shows before the work.
  requestAnimationFrame(() => (timer = window.setTimeout(look)))
}
onMounted(prepare)
onUnmounted(() => {
  clearTimeout(timer)
  quiet()
})

// --- The sound ---
/** Changes each time the pilot starts or stops: what was going on gives up. */
let turn = 0
const wait = (s: number) => new Promise<void>((resolve) => setTimeout(resolve, 1000 * s))
const at = ref(0)
const talking = ref(false)
/** What the pilot reads, when there is no voice. */
const unheard = shallowRef<Said>()
function quiet() {
  turn++
  talking.value = false
  unheard.value = undefined
  drawn.value?.player.stop()
}
async function hear() {
  quiet()
  const mine = turn
  const { excerpt: { heard }, player } = drawn.value!
  at.value = 0
  await show('hearing')
  for (const [i, said] of heard.entries()) {
    await wait(silenceBefore(heard, i))
    // A window is open above the page.
    while (mine === turn && props.asking) await wait(0.5)
    if (mine !== turn) return
    at.value = i + 1
    talking.value = true
    const done = await player.hear(said, true)
    if (mine !== turn) return
    if (!done) {
      unheard.value = said
      await wait(silentS(said))
      if (mine !== turn) return
      unheard.value = undefined
    }
    talking.value = false
  }
  void show('heard')
}
function stop() {
  quiet()
  void show('ready')
}

// --- The answers ---
const excerpt = computed(() => drawn.value?.excerpt)
const toPlaces = () => {
  quiet()
  void show('places')
}
const check = () => {
  quiet()
  void show('correction')
}
const right = computed(() => excerpt.value && rightOnes(excerpt.value, answers))
const score = computed(() => {
  const all = right.value ? [right.value.runway, right.value.flying, ...right.value.places] : []
  return { n: all.filter(Boolean).length, total: all.length }
})
const results = computed(() => {
  if (!excerpt.value || !right.value) return []
  const { runway, runwayBy, flying, places } = excerpt.value
  return [
    { title: texts.runway, ok: right.value.runway, yours: format(texts.runwayIs, { runway: answers.runway! }), answer: format(texts.runwayIs, { runway }), by: runwayBy },
    { title: texts.flying, ok: right.value.flying, yours: String(answers.flying), answer: String(flying), more: format(texts.flyingNames, { names: places.filter((x) => isFlying(x.place)).map((x) => x.callsign).join(', ') }) },
    ...places.map((x, i) => ({ title: x.callsign, ok: right.value!.places[i]!, yours: texts.places[answers.places[x.callsign]!], answer: texts.places[x.place], by: x.by })),
  ]
})
/** From the first message. */
const lines = computed(() => excerpt.value?.heard.map((x) => ({ ...x, t: x.t - excerpt.value!.heard[0]!.t })) ?? [])
const chart = computed(() => {
  if (!drawn.value) return
  const { scenario, excerpt: { endT, others } } = drawn.value
  return { scenario, flight: { ...startState(scenario), t: endT }, orders: startOrders(scenario), circuit: circuitCorners(scenario), others: withLabels(scenario, others) }
})
const place = computed(() => drawn.value && format(texts.frequency[drawn.value.scenario.exercise.controlled ? 'yes' : 'no'], { airfield: drawn.value.scenario.airfield.name }))
const titles: Record<Phase, string> = { preparing: ui.plans.listen, ready: ui.plans.listen, hearing: ui.plans.listen, heard: ui.feedback.screens.listeningQuestions, places: ui.feedback.screens.listeningQuestions, correction: texts.correction }

defineExpose({
  /** For a remark about this page. The number tells which frequency it was. */
  moment: (): Pick<Moment, 'step'> & { airfield: string } => ({
    airfield: drawn.value?.scenario.airfield.name ?? '',
    step: `${phase.value === 'correction' ? ui.feedback.screens.listeningCorrection : phase.value === 'heard' || phase.value === 'places' ? ui.feedback.screens.listeningQuestions : ui.feedback.screens.listening} ${drawn.value ? `(${drawn.value.scenario.exercise.id}, ${number.value})` : ''}`.trim(),
  }),
})
</script>

<template>
  <section class="mx-auto mt-3 rounded-md border border-line bg-paper p-5 sm:mt-6 sm:p-8" :class="phase === 'correction' ? 'max-w-6xl' : 'max-w-xl'">
    <h2 ref="heading" tabindex="-1" class="text-2xl font-bold">{{ titles[phase] }}</h2>
    <p class="mb-4 text-ink-soft" role="status">{{ place ?? texts.preparing }}</p>

    <template v-if="drawn && excerpt">
      <template v-if="phase === 'ready'">
        <p class="mb-3">{{ texts.intro }}</p>
        <p class="mb-5">{{ texts.questionsAre }}</p>
        <button type="button" class="btn-main max-sm:w-full" @click="hear">{{ texts.start }}</button>
      </template>

      <template v-else-if="phase === 'hearing'">
        <p class="font-mono text-ink-soft">{{ format(texts.message, { n: at, total: excerpt.heard.length }) }}</p>
        <div class="my-3 h-2 overflow-hidden rounded-full bg-desk" aria-hidden="true"><div class="h-full bg-ink" :style="{ width: `${(100 * at) / excerpt.heard.length}%` }"></div></div>
        <p class="mb-5 flex items-center gap-2 font-bold"><span class="size-3 rounded-full" :class="talking ? 'bg-magenta' : 'bg-line'" aria-hidden="true"></span>{{ talking ? texts.talking : texts.silence }}</p>
        <div v-if="unheard" role="status" class="mb-5 border-l-4 border-line pl-3">
          <p class="text-sm text-ink-soft">{{ texts.unheard }}</p>
          <p><strong>{{ unheard.callsign ?? ui.tower }}</strong> {{ unheard.text }}</p>
        </div>
        <button type="button" class="btn-second max-sm:w-full" @click="stop">{{ texts.stop }}</button>
      </template>

      <form v-else-if="phase === 'heard'" @submit.prevent="toPlaces">
        <fieldset class="mb-5">
          <legend class="mb-2 font-bold">{{ texts.runway }}</legend>
          <div class="flex flex-wrap gap-2">
            <label v-for="x in runwayNumbers(drawn.scenario)" :key="x" class="option"><input v-model="answers.runway" type="radio" name="runway" :value="x" required class="mt-1 size-4 accent-ink" />{{ x }}</label>
          </div>
        </fieldset>
        <fieldset class="mb-5" aria-describedby="flying-hint">
          <legend class="mb-1 font-bold">{{ texts.flying }}</legend>
          <p id="flying-hint" class="mb-2 text-sm text-ink-soft">{{ texts.flyingHint }}</p>
          <div class="flex flex-wrap gap-2">
            <label v-for="(_, n) in MOST_FLYING + 1" :key="n" class="option"><input v-model="answers.flying" type="radio" name="flying" :value="n" required class="mt-1 size-4 accent-ink" />{{ n }}</label>
          </div>
        </fieldset>
        <div class="flex flex-wrap gap-2">
          <button type="submit" class="btn-main max-sm:w-full">{{ texts.next }}</button>
          <button type="button" class="btn-second max-sm:w-full" @click="hear">{{ texts.restart }}</button>
        </div>
      </form>

      <form v-else-if="phase === 'places'" @submit.prevent="check">
        <h3 class="font-bold">{{ texts.where }}</h3>
        <p class="mb-3 text-sm text-ink-soft">{{ texts.whereHint }}</p>
        <label v-for="x in excerpt.places" :key="x.callsign" class="mb-3 block">
          <span class="mb-1 block font-bold">{{ x.callsign }}</span>
          <select v-model="answers.places[x.callsign]" required class="field">
            <option :value="undefined" disabled>{{ texts.choose }}</option>
            <option v-for="name in placeNames" :key="name" :value="name">{{ texts.places[name] }}</option>
          </select>
        </label>
        <button type="submit" class="btn-main mt-2 max-sm:w-full">{{ texts.check }}</button>
      </form>

      <div v-else-if="phase === 'correction' && chart" class="grid gap-x-8 gap-y-6 lg:grid-cols-2">
        <div>
          <p class="mb-3 text-lg font-bold">{{ format(texts.score, score) }}</p>
          <ul class="mb-5 space-y-3">
            <li v-for="x in results" :key="x.title" class="border-l-4 px-3 py-2" :class="x.ok ? 'border-good bg-good-pale' : 'border-bad bg-bad-pale'">
              <p><strong>{{ x.title }}</strong> <strong :class="x.ok ? 'text-good' : 'text-bad'">{{ x.ok ? texts.right : texts.wrong }}</strong></p>
              <p v-if="!x.ok">{{ format(texts.yours, { answer: x.yours }) }}</p>
              <p>{{ format(texts.answer, { answer: x.answer }) }} {{ x.more }}</p>
              <p v-if="x.by" class="text-sm">
                {{ texts.proof }} « {{ x.by.text }} »
                <button type="button" class="ml-1 min-h-6 underline underline-offset-4" :aria-label="`${ui.listen} : ${x.by.text}`" @click="drawn.player.hear(x.by)">{{ ui.listen }}</button>
              </p>
            </li>
          </ul>
          <button type="button" class="btn-main max-sm:w-full" @click="prepare">{{ texts.another }}</button>
        </div>
        <div class="min-w-0">
          <h3 class="font-bold">{{ texts.chart }}</h3>
          <p class="mb-2 text-sm text-ink-soft">{{ texts.chartHint }}</p>
          <div class="mb-4 h-96 border border-line">
            <CircuitChart
              :scenario="chart.scenario" :flight="chart.flight" :orders="chart.orders" :trail="[]" :circuit="chart.circuit" show-circuit weather :others="chart.others" windsock approach wide nobody
              :owed="() => 0"
            />
          </div>
          <div class="flex h-80 flex-col border border-line"><RadioLog :lines="lines" @listen="drawn.player.hear($event)" /></div>
        </div>
      </div>

      <div v-if="phase !== 'correction'" class="mt-5"><ScratchpadBox /></div>
      <div class="mt-4 flex flex-wrap items-center gap-x-5 text-sm"><SoundBoxes /><SoundTrouble :why="drawn.player.failed.value" /></div>
    </template>
    <FlightBroken :broken="broken" @again="prepare" />
  </section>
</template>
