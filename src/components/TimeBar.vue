<script setup lang="ts">
import { computed } from 'vue'
import { decisionOf, momentAt, places, type Moment } from '../exercise/history'
import { shownStep } from '../exercise/session'
import { format, ui } from '../ui'

const props = defineProps<{ film: Moment[]; titles: string[]; shown?: number }>()
/** The moment to look at. Nothing: the present. */
const emit = defineEmits<{ look: [index: number | undefined] }>()

const where = computed(() => places(props.film))
const present = computed(() => where.value.at(-1) ?? 0)
const place = computed(() => (props.shown === undefined ? present.value : (where.value[props.shown] ?? 0)))
const current = computed(() => {
  const moment = props.film[props.shown ?? props.film.length - 1]
  return moment ? shownStep(moment.session) : 0
})
const decisions = computed(() => props.titles.map((_, i) => decisionOf(props.film, i)))
const errors = computed(() => where.value.filter((_, i) => props.film[i]!.error))
const percent = (value: number) => `${(100 * value) / props.titles.length}%`

function slide(event: Event) {
  const input = event.target as HTMLInputElement
  const wanted = Number(input.value)
  // The film stops at the present: the handle goes no further.
  if (wanted >= present.value) {
    input.value = String(present.value)
    emit('look', undefined)
  } else emit('look', momentAt(where.value, wanted))
}
</script>

<template>
  <div role="group" :aria-label="ui.timeBar" class="border-t border-line bg-paper px-1 pb-1">
    <!-- The middle of the handle, 1 rem wide, travels between two points half a rem away from the edges. -->
    <div class="flex px-2">
      <button
        v-for="(title, i) in titles" :key="title" type="button" :disabled="decisions[i] === undefined"
        class="min-h-7 min-w-0 flex-1 truncate border-l border-line px-1 text-left text-xs enabled:hover:bg-desk disabled:cursor-default disabled:text-ink-soft/60"
        :class="{ 'font-bold text-magenta': i === current }"
        :title="title" :aria-label="format(ui.goToStep, { n: i + 1, title })" @click="emit('look', decisions[i])"
      >
        <span class="lg:hidden">{{ i + 1 }}</span><span class="max-lg:hidden">{{ title }}</span>
      </button>
    </div>
    <div class="relative h-6">
      <div class="pointer-events-none absolute inset-x-2 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line">
        <div class="h-full rounded-full bg-ink-soft" :style="{ width: percent(present) }"></div>
        <span v-for="x in errors" :key="x" class="absolute -top-1 h-3.5 w-1 -translate-x-1/2 rounded-sm bg-bad" :style="{ left: percent(x) }"></span>
      </div>
      <input
        type="range" min="0" :max="titles.length" step="0.01" :value="place" class="time-handle"
        :aria-label="ui.timeBar" :aria-valuetext="titles[current]" @input="slide"
      />
    </div>
  </div>
</template>
