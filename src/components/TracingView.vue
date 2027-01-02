<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { bearingFromField } from '../exercise/arrival'
import { closestTo } from '../exercise/compass'
import { checks, checkWay, isWhole, type Verdicts } from '../exercise/tracing'
import type { Moment } from '../feedback'
import { newNumber } from '../scenario/draw'
import { drawTracing, type Tracing, type TracingChoice } from '../scenario/tracing'
import type { Point } from '../sim/geo'
import { format, ui } from '../ui'
import FlightBroken from './FlightBroken.vue'
import TracingChart from './TracingChart.vue'
import { useGuard } from './useGuard'

/** The pilot draws the way of an arrival, then sees what is right in it, and the one of the app. Nothing tells before that they are wrong. */
const props = defineProps<{ choice: TracingChoice; aircraft: string }>()
const texts = ui.tracing

const drawn = shallowRef<Tracing>()
const number = ref(0)
const points = shallowRef<Point[]>([])
/** Nothing: the pilot still draws. */
const verdicts = shallowRef<Verdicts>()
const heading = ref<HTMLElement>()
const { broken, guard } = useGuard()

async function focus() {
  await nextTick()
  heading.value?.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}
let timer = 0
function prepare() {
  clearTimeout(timer)
  broken.value = false
  drawn.value = verdicts.value = undefined
  points.value = []
  number.value = newNumber(Math.random)
  void focus()
  // The page shows before the work.
  requestAnimationFrame(() => (timer = window.setTimeout(guard(() => void (drawn.value = drawTracing(props.choice, props.aircraft, number.value))))))
}
onMounted(prepare)
onUnmounted(() => clearTimeout(timer))

const way = computed(() => (drawn.value ? [drawn.value.start, ...points.value] : []))
const whole = computed(() => drawn.value !== undefined && isWhole(drawn.value.scenario, way.value))
function check() {
  verdicts.value = checkWay(drawn.value!.scenario, drawn.value!.point, way.value)
  void focus()
}
function edit() {
  verdicts.value = undefined
  void focus()
}

const words = computed((): Record<string, string> => {
  if (!drawn.value) return {}
  const { scenario: s, point, start } = drawn.value
  return {
    airfield: s.airfield.name, runway: s.runway, other: s.otherRunway, point: point.said, side: texts.sides[s.circuitSign === 1 ? 'right' : 'left'],
    from: closestTo(bearingFromField(s, start))[0]!.words.from,
  }
})
const results = computed(() => (verdicts.value ? checks.map((x) => {
  const verdict = verdicts.value![x]
  const state = verdict === 'right' || verdict === 'skipped' ? verdict : 'wrong'
  return { title: texts.checks[x], state, text: format(verdict === 'right' ? texts.good[x] : texts.why[verdict], words.value) } as const
}) : []))
const colours = {
  right: { box: 'border-good bg-good-pale', word: 'text-good' },
  wrong: { box: 'border-bad bg-bad-pale', word: 'text-bad' },
  skipped: { box: 'border-line bg-desk', word: 'text-ink-soft' },
}

defineExpose({
  /** For a remark about this page. The number tells which arrival it was. */
  moment: (): Pick<Moment, 'step'> & { airfield: string } => ({
    airfield: drawn.value?.scenario.airfield.name ?? '',
    step: `${ui.feedback.screens[verdicts.value ? 'tracingCorrection' : 'tracing']} ${drawn.value ? `(${drawn.value.scenario.exercise.id}, ${number.value})` : ''}`.trim(),
  }),
})
</script>

<template>
  <section class="mx-auto mt-3 max-w-7xl rounded-md border border-line bg-paper p-4 sm:p-6">
    <h2 ref="heading" tabindex="-1" class="mb-2 text-2xl font-bold">{{ verdicts ? texts.correction : ui.plans.trace }}</h2>
    <p v-if="!drawn && !broken" role="status" class="text-ink-soft">{{ texts.preparing }}</p>
    <div v-if="drawn" class="grid gap-x-6 gap-y-4 beside:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div>
        <template v-if="!verdicts">
          <p class="mb-2 font-bold">{{ format(texts.place, words) }}</p>
          <p v-if="!drawn.told.length" class="mb-3">{{ format(texts.alone, words) }}</p>
          <div v-else class="mb-3">
            <p>{{ texts.told }}</p>
            <p v-for="x in drawn.told" :key="x.text" class="mt-1 border-l-4 border-line pl-3">« {{ x.text }} »</p>
          </div>
          <p class="mb-1">{{ texts.how }}</p>
          <p class="text-sm text-ink-soft">{{ texts.notJudged }}</p>
          <p id="tracing-keys" class="mt-1 text-sm text-ink-soft max-lg:sr-only">{{ texts.keys }}</p>
        </template>
        <template v-else>
          <p class="mb-3 text-lg font-bold">{{ format(texts.score, { n: results.filter((x) => x.state === 'right').length, total: results.length }) }}</p>
          <ul class="space-y-3">
            <li v-for="x in results" :key="x.title" class="border-l-4 px-3 py-2" :class="colours[x.state].box">
              <p><strong>{{ x.title }}</strong> <strong :class="colours[x.state].word">{{ texts[x.state] }}</strong></p>
              <p>{{ x.text }}</p>
            </li>
          </ul>
        </template>
      </div>
      <div class="lg:order-first lg:row-span-2">
        <div class="h-[62dvh] min-h-72 border border-line lg:h-[calc(100dvh-11rem)]"><TracingChart :key="number" v-model="points" :tracing="drawn" :done="verdicts !== undefined" /></div>
        <div v-if="verdicts" class="mt-2 flex flex-wrap gap-x-5 text-sm">
          <span class="flex items-center gap-2"><svg width="30" height="6" aria-hidden="true"><path d="M0 3 H30" class="stroke-magenta" stroke-width="3" /></svg>{{ texts.yours }}</span>
          <span class="flex items-center gap-2"><svg width="30" height="6" aria-hidden="true"><path d="M2 3 H30" class="stroke-good" stroke-width="4" stroke-dasharray="2 7" stroke-linecap="round" /></svg>{{ texts.ours }}. {{ texts.example }}</span>
        </div>
      </div>
      <div class="beside:col-start-1">
        <div v-if="!verdicts" class="flex flex-wrap gap-2">
          <button type="button" class="btn-main disabled:opacity-50 max-sm:w-full" :disabled="!whole" aria-describedby="tracing-whole" @click="check">{{ texts.check }}</button>
          <button type="button" class="btn-second disabled:opacity-50 max-sm:flex-1" :disabled="!points.length" @click="points = points.slice(0, -1)">{{ texts.undo }}</button>
          <button type="button" class="btn-second disabled:opacity-50 max-sm:flex-1" :disabled="!points.length" @click="points = []">{{ texts.clear }}</button>
          <p id="tracing-whole" role="status" class="w-full text-sm text-ink-soft">{{ whole ? '' : texts.unfinished }}</p>
        </div>
        <div v-else class="flex flex-wrap gap-2">
          <button type="button" class="btn-main max-sm:w-full" @click="prepare">{{ texts.another }}</button>
          <button type="button" class="btn-second max-sm:w-full" @click="edit">{{ texts.edit }}</button>
        </div>
      </div>
    </div>
    <FlightBroken :broken="broken" @again="prepare" />
  </section>
</template>
