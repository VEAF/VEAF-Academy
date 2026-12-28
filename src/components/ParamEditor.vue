<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { runwaysToAsk } from '../scenario/draw'
import { describeParam, describeSpans, valueName } from '../scenario/describe'
import { fixed, isRandom, isWhole, limitsOf, RANDOM, valuesOf, type Name, type Param, type Values } from '../scenario/format'
import { format, ui } from '../ui'

/** One choice of a scenario: a value, or how it is drawn. `possible`: the weather that the other choices leave. `idle`: it changes nothing in this flight. */
const props = defineProps<{ name: Name; idle?: boolean; possible?: number[] }>()
type Any = Param<Values[Name]>
const param = defineModel<Any | undefined>({ default: undefined })
const texts = ui.scenario.editor
const id = useId()
const label = ui.scenario.names[props.name]
/** Without them, the scenario takes those of the pilot. */
const ofPilot = props.name === 'aircraft' || props.name === 'callsign'
const limits = limitsOf(props.name)

const among = computed(() => (typeof param.value === 'object' && 'among' in param.value ? (param.value.among as unknown[]) : undefined))
/** Everything to choose from. A file may name a runway that no flight has: it stays in sight, to be corrected. */
const values = computed(() => {
  const all = props.name === 'runway' ? runwaysToAsk : (valuesOf(props.name) ?? [])
  return [...new Set([...all, ...(among.value ?? []), ...(limits || fixed(param.value) === undefined ? [] : [fixed(param.value)])])]
})
const how = computed(() => {
  if (param.value === undefined && ofPilot) return 'own'
  if (isRandom(param.value)) return 'random'
  if (typeof param.value !== 'object') return limits ? 'fixed' : `=${String(param.value)}`
  return 'among' in param.value ? 'among' : 'between'
})
const options = computed(() => [
  ...(ofPilot ? [{ value: 'own', text: texts.own }] : []),
  { value: 'random', text: ui.scenario.random },
  ...(limits
    ? [{ value: 'fixed', text: texts.fixed }, { value: 'between', text: texts.interval }]
    : values.value.map((x) => ({ value: `=${String(x)}`, text: valueName(props.name, x) }))),
  // Of two values, both of them is « at random ».
  ...((!limits && values.value.length > 2) || among.value ? [{ value: 'among', text: texts.amongSome }] : []),
])
const smallest = () => props.possible?.[0] ?? limits![0]
const largest = () => props.possible?.at(-1) ?? limits![1]
function choose(x: string) {
  const next: unknown =
    x === 'own' ? undefined
    : x === 'random' ? RANDOM
    : x === 'fixed' ? (props.possible?.[Math.floor(props.possible.length / 2)] ?? limits![0])
    : x === 'between' ? { between: [smallest(), largest()] }
    // From the value that was there: the author adds the others.
    : x === 'among' ? { among: [fixed(param.value) ?? values.value[0]] }
    : values.value.find((value) => `=${String(value)}` === x)
  param.value = next as Any
}

const wrong = ref('')
function tick(event: Event, value: unknown) {
  const box = event.target as HTMLInputElement
  const next = values.value.filter((x) => (x === value ? box.checked : among.value!.includes(x)))
  wrong.value = next.length ? '' : texts.keepOne
  if (next.length) param.value = { among: next } as Any
  else box.checked = true
}

/** As they are typed: the scenario only takes them once they are right. */
const typed = ref<string[]>([])
watch(param, (x) => {
  typed.value = typeof x === 'number' ? [String(x)] : typeof x === 'object' && 'between' in x ? (x.between as number[]).map(String) : []
  wrong.value = ''
}, { immediate: true })
function type(i: number, event: Event) {
  typed.value[i] = (event.target as HTMLInputElement).value
  const numbers = typed.value.map((x) => (x.trim() ? Number(x) : NaN))
  const [min, max] = limits!
  if (!numbers.every((x) => isWhole(x) && x >= min && x <= max)) wrong.value = format(texts.wrong, { min, max })
  else if (numbers.length > 1 && numbers[0]! > numbers[1]!) wrong.value = texts.wrongOrder
  else {
    wrong.value = ''
    param.value = (numbers.length > 1 ? { between: numbers } : numbers[0]) as Any
  }
}
const hint = computed(() => {
  if (props.idle) return texts.idle
  return props.possible?.length ? format(texts.possible, { values: describeSpans(props.name as 'windKt', props.possible) }) : undefined
})
</script>

<template>
  <div>
    <label :for="id" class="mb-1 block font-bold">{{ label }}</label>
    <select :id="id" :value="how" class="field" :aria-describedby="hint && `${id}-hint`" @change="choose(($event.target as HTMLSelectElement).value)">
      <option v-for="x in options" :key="x.value" :value="x.value">{{ x.text }}</option>
    </select>
    <p v-if="among && limits" class="mt-1 text-sm break-words">{{ describeParam(name, param) }}</p>
    <fieldset v-else-if="among" class="mt-2 grid gap-x-3 rounded-md border border-line px-3 py-1 sm:grid-cols-2">
      <legend class="sr-only">{{ format(texts.listOf, { label }) }}</legend>
      <label v-for="x in values" :key="String(x)" class="flex min-h-11 cursor-pointer items-center gap-2">
        <input type="checkbox" class="size-4 shrink-0 accent-ink" :checked="among.includes(x)" @change="tick($event, x)" />
        <span>{{ valueName(name, x) }}</span>
      </label>
    </fieldset>
    <div v-else-if="limits && typed.length" class="mt-2 flex gap-3" role="group" :aria-label="label">
      <label v-for="(x, i) in typed" :key="i" class="min-w-0 flex-1">
        <span class="block text-sm">{{ typed.length > 1 ? (i ? texts.max : texts.min) : texts.value }}</span>
        <input
          type="number" step="1" :min="limits[0]" :max="limits[1]" class="field" :value="x" :aria-invalid="Boolean(wrong)" :aria-describedby="wrong ? `${id}-wrong` : hint && `${id}-hint`"
          @change="type(i, $event)"
        />
      </label>
    </div>
    <p v-if="wrong" :id="`${id}-wrong`" role="alert" class="mt-1 text-sm font-bold">{{ wrong }}</p>
    <p v-if="hint" :id="`${id}-hint`" class="mt-1 text-sm text-ink-soft">{{ hint }}</p>
  </div>
</template>
