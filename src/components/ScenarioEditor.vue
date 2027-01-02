<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { checkScenario, drawScenario, kindsLeft, namesThatCount, newNumber, weatherLeft, type WeatherName } from '../scenario/draw'
import { describeDrawn } from '../scenario/describe'
import { isRandom, LONGEST_ABOUT, LONGEST_TITLE, plain, Refused, type Name, type ScenarioFile } from '../scenario/format'
import { format, ui } from '../ui'
import AidChoice from './AidChoice.vue'
import LinkButton from './LinkButton.vue'
import ParamEditor from './ParamEditor.vue'
import type { Publishing } from './publishing'
import type { Choices } from './useChoices'

/** One scenario, choice by choice, with some of the flights that it gives. Whoever holds it keeps each change. */
const props = defineProps<{ choices: Choices; /** Why the browser has not taken the last change. */ trouble?: string; /** For an instructor: what « publish » does now. */ publishing?: Publishing }>()
const file = defineModel<ScenarioFile>({ required: true })
const emit = defineEmits<{ try: [flight: { file: ScenarioFile; number?: number }]; export: []; publish: []; list: [] }>()
const { pilot, aid, level } = props.choices
const texts = ui.scenario.editor
const groups: { title: string; names: Name[] }[] = [
  { title: texts.groups.pilot, names: ['aircraft', 'callsign'] },
  { title: texts.groups.flight, names: ['flight', 'airfield', 'controlled', 'wingmen', 'role', 'together', 'from', 'mission', 'points', 'radio', 'handover'] },
  { title: texts.groups.others, names: ['others', 'mistakes'] },
  { title: texts.groups.weather, names: ['runway', 'windFromDeg', 'windKt', 'temperatureC', 'qnhHpa'] },
]
const heading = ref<HTMLElement>()
onMounted(() => heading.value?.focus({ preventScroll: true }))

const me = computed(() => ({ aircraft: pilot.aircraft, callsign: pilot.callsign.name }))
const refused = computed(() => {
  try {
    checkScenario(file.value, me.value)
    return ''
  } catch (error) {
    if (error instanceof Refused) return error.message
    throw error
  }
})
/** When the choices do not go together, each of them may be the one to correct. */
const counts = computed(() => (refused.value ? undefined : namesThatCount(kindsLeft({ ...file.value, aircraft: file.value.aircraft ?? pilot.aircraft }))))
const isIdle = (name: Name) => counts.value !== undefined && !counts.value.includes(name) && isRandom(file.value[name])
const isWeather = (name: Name): name is WeatherName => ['windFromDeg', 'windKt', 'temperatureC', 'qnhHpa'].includes(name)
const possible = computed(() => Object.fromEntries(groups[3]!.names.filter(isWeather).map((x) => [x, weatherLeft(file.value, x, me.value)])))

const change = (changes: Partial<ScenarioFile>) => (file.value = { ...file.value, ...changes })
function write(name: 'title' | 'about', event: Event) {
  const field = event.target as HTMLInputElement | HTMLTextAreaElement
  // Once written, as the file will be read. Not before: a space at the end is the beginning of the next word.
  if (event.type === 'change') field.value = plain(field.value)
  change({ [name]: field.value || undefined })
}

/** One flight for everybody, or a new one each time. The button that said so is gone: the other one takes its place. */
const freeButton = ref<HTMLButtonElement>()
const moreButton = ref<HTMLButtonElement>()
async function fix(number?: number) {
  change({ number })
  await nextTick()
  const next = number ? freeButton.value : moreButton.value
  next?.focus()
}

const newNumbers = () => Array.from({ length: 5 }, () => newNumber(Math.random))
const numbers = ref(newNumbers())
/** What the flights depend on. The title and the words of the author change none of them. */
const asked = computed(() => JSON.stringify([{ ...file.value, title: undefined, about: undefined }, me.value, numbers.value]))
const describeFlight = (number: number, alone: boolean) => describeDrawn(drawScenario(file.value, number, me.value, { steps: false, alone }))
/** Who else is there comes after: those who come and go take a while to draw, and the page must not wait. */
const examples = computed(() =>
  refused.value ? [] : (file.value.number ? [file.value.number] : numbers.value).map((number) => {
    const { title, lines: [pilotLine, weatherLine] } = describeFlight(number, true)
    return { number, title, lines: [pilotLine, weatherLine] }
  }))
const others = ref<Record<number, string>>({})
let timer: ReturnType<typeof setTimeout> | undefined
/** One at a time, once the author has stopped typing. */
function drawOthers() {
  clearTimeout(timer)
  others.value = {}
  const next = ([number, ...rest]: number[], waitMs: number) => {
    if (number === undefined) return
    timer = setTimeout(() => {
      others.value[number] = describeFlight(number, false).lines[2]!
      next(rest, 0)
    }, waitMs)
  }
  next(examples.value.map((x) => x.number), 300)
}
onMounted(() => watch(asked, drawOthers, { immediate: true }))
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <button type="button" class="link" @click="emit('list')">{{ texts.back }}</button>
  <h2 ref="heading" tabindex="-1" class="mb-1 text-2xl font-bold">{{ texts.heading }}</h2>
  <p v-if="!trouble" class="mb-5 text-sm text-ink-soft">{{ texts.saved }} {{ texts.warning }}</p>
  <p v-else role="alert" class="mb-5 rounded-md border-2 border-magenta px-3 py-2 font-bold">{{ trouble }}</p>
  <div class="grid gap-x-8 lg:grid-cols-[3fr_2fr]">
    <div>
      <label class="mb-4 block">
        <span class="mb-1 block font-bold">{{ texts.name }}</span>
        <input type="text" class="field" autocomplete="off" :maxlength="LONGEST_TITLE" :value="file.title" @input="write('title', $event)" @change="write('title', $event)" />
      </label>
      <label class="mb-6 block">
        <span class="mb-1 block font-bold">{{ texts.work }}</span>
        <textarea rows="3" class="field py-2" :maxlength="LONGEST_ABOUT" :value="file.about" @input="write('about', $event)" @change="write('about', $event)"></textarea>
        <span class="mt-1 block text-sm text-ink-soft">{{ format(texts.workHint, { most: LONGEST_ABOUT }) }}</span>
      </label>
      <section v-for="group in groups" :key="group.title" class="mb-6">
        <h3 class="mb-3 border-b border-line pb-1 text-lg font-bold">{{ group.title }}</h3>
        <div class="grid items-start gap-x-4 gap-y-5 sm:grid-cols-2">
          <ParamEditor
            v-for="name in group.names" :key="name" :name="name" :idle="isIdle(name)" :possible="isWeather(name) ? possible[name] : undefined"
            :model-value="file[name]" @update:model-value="change({ [name]: $event })"
          />
        </div>
      </section>
    </div>
    <div>
      <section class="mb-6">
        <h3 class="mb-1 text-lg font-bold">{{ texts.examples }}</h3>
        <p class="mb-3 text-sm text-ink-soft">{{ refused ? texts.exampleNone : file.number ? texts.exampleFixed : texts.examplesHint }}</p>
        <ul class="grid gap-3">
          <li v-for="x in examples" :key="x.number" class="rounded-md border border-line px-3 py-2">
            <h4 class="font-bold">{{ x.title }}</h4>
            <p class="text-sm text-ink-soft">{{ format(ui.scenario.numberIs, { number: x.number }) }}</p>
            <p v-for="line in x.lines" :key="line" class="text-sm">{{ line }}</p>
            <p class="text-sm">{{ others[x.number] ?? '…' }}</p>
            <div class="flex flex-wrap gap-x-4">
              <button type="button" class="link" :aria-label="format(texts.tryAbout, { number: x.number })" @click="emit('try', { file, number: x.number })">{{ texts.try }}</button>
              <button v-if="!file.number" type="button" class="link" :aria-label="format(texts.keepAbout, { number: x.number })" @click="fix(x.number)">{{ texts.keep }}</button>
            </div>
          </li>
        </ul>
        <button v-if="file.number" ref="freeButton" type="button" class="btn-second mt-3 w-full" @click="fix()">{{ texts.free }}</button>
        <button v-else-if="!refused" ref="moreButton" type="button" class="btn-second mt-3 w-full" @click="numbers = newNumbers()">{{ texts.more }}</button>
      </section>
      <AidChoice v-model:aid="aid" v-model:level="level" />
    </div>
  </div>
  <!-- Always in sight: the author reads at once that two choices do not go together. -->
  <div class="sticky -bottom-px -mx-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line bg-paper px-5 py-3 sm:-mx-8 sm:px-8">
    <p role="status" class="min-w-0 flex-1 basis-60 text-sm break-words" :class="refused && 'font-bold text-magenta'">{{ refused || texts.possibleNow }}</p>
    <div class="flex flex-wrap gap-2">
      <button type="button" class="btn-main disabled:opacity-50" :disabled="Boolean(refused)" @click="emit('try', { file })">{{ texts.try }}</button>
      <button type="button" class="btn-second disabled:opacity-50" :disabled="Boolean(refused)" @click="emit('export')">{{ texts.export }}</button>
      <button v-if="publishing" type="button" class="btn-second disabled:opacity-50" :disabled="Boolean(refused) || publishing.busy || publishing.same" @click="emit('publish')">{{ publishing.id === undefined ? ui.library.publish : ui.library.publishAgain }}</button>
    </div>
    <div v-if="publishing" class="flex basis-full flex-wrap items-center gap-x-4 text-sm">
      <p role="status" class="break-words" :class="publishing.trouble && 'font-bold text-magenta'">{{ publishing.trouble || (publishing.id === undefined ? ui.library.notPublished : publishing.same ? ui.library.isPublished : ui.library.changedSince) }}</p>
      <LinkButton v-if="publishing.id !== undefined" :id="publishing.id" :title="file.title || ui.scenario.untitled" />
    </div>
  </div>
</template>
