<script setup lang="ts">
import { computed } from 'vue'
import { places, type Moment } from '../exercise/history'
import { shownStep } from '../exercise/session'
import { format, ui } from '../ui'

const props = defineProps<{
  /** The whole film, up to the end of the exercise. */
  film: Moment[]
  titles: string[]
  /** Index of the present in the film. */
  present: number
  /** Index of the moment being looked at, past or to come. Nothing: the present. */
  shown?: number
}>()
/** The place to look at, on the bar. */
const emit = defineEmits<{ look: [place: number] }>()

const stepOf = (index: number) => {
  const moment = props.film[index]
  return moment ? shownStep(moment.session) : 0
}
const where = computed(() => places(props.film))
const place = computed(() => where.value[props.shown ?? props.present] ?? 0)
const reached = computed(() => stepOf(props.present))
const current = computed(() => stepOf(props.shown ?? props.present))
const errors = computed(() => where.value.filter((_, i) => props.film[i]!.error))
/** With the arrow keys, one moment at a time: the range alone would move by less than that, and stay put. */
function onKey(event: KeyboardEvent) {
  const move = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
  const next = move && where.value[(props.shown ?? props.present) + move]
  if (move) event.preventDefault()
  if (next !== undefined) emit('look', next)
}
const percent = (value: number) => `${(100 * value) / props.titles.length}%`
</script>

<template>
  <div role="group" :aria-label="ui.timeBar" class="border-t border-line bg-paper px-1 pb-1">
    <!-- The middle of the handle, 1 rem wide, travels between two points half a rem away from the edges. -->
    <div class="flex px-2">
      <button
        v-for="(title, i) in titles" :key="title" type="button"
        class="min-h-7 min-w-0 flex-1 truncate border-l border-line px-1 text-left text-xs hover:bg-desk"
        :class="i === current ? 'font-bold text-magenta' : i > reached ? 'text-ink-soft' : ''"
        :title="title" :aria-label="format(ui.goToStep, { n: i + 1, title })" @click="emit('look', i)"
      >
        <span class="lg:hidden">{{ i + 1 }}</span><span class="max-lg:hidden">{{ title }}</span>
      </button>
    </div>
    <div class="relative h-6">
      <div class="pointer-events-none absolute inset-x-2 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line">
        <div class="h-full rounded-full bg-ink-soft" :style="{ width: percent(where[present] ?? 0) }"></div>
        <span v-for="x in errors" :key="x" class="absolute -top-1 h-3.5 w-1 -translate-x-1/2 rounded-sm bg-bad" :style="{ left: percent(x) }"></span>
      </div>
      <input
        type="range" min="0" :max="titles.length" step="0.01" :value="place" class="time-handle"
        :aria-label="ui.timeBar" :aria-valuetext="titles[current]" @keydown="onKey" @input="emit('look', Number(($event.target as HTMLInputElement).value))"
      />
    </div>
  </div>
</template>
