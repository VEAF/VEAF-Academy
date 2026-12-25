<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { weatherMessage } from '../exercise/conditions'
import type { Scenario } from '../exercise/scenario'
import { format, ui } from '../ui'

/**
 * The weather, as the pilot reads it in DCS: the runway in use comes first. Saying it right in each
 * message is part of the exercise. With a tower that gives it, it is there from then on: see `told`.
 */
const props = defineProps<{ scenario: Scenario; onGround: boolean; exam?: boolean; /** The tower has given the weather. */ told: boolean; /** Something else needs the room for now. */ folded?: boolean }>()
const { conditions, airfield, runway, runwayKnown, weatherKnown, points, texts } = props.scenario
/** An exam explains nothing before its end. */
const advice = !props.exam && points && !runwayKnown ? texts.noRunway?.value : undefined
const onAir = format(ui.selfAnnounce, { mhz: airfield.towerMhz.value.toFixed(3) })
const read = conditions && (weatherKnown ? [
  format(ui.welcome, { airfield: airfield.name, runway }), ...weatherMessage(conditions), onAir,
] : [ui.noWeather, ...(advice ? [advice] : []), onAir])
/** In an exam, the pilot has to remember what the tower said. */
const lines = computed(() => read ?? (props.scenario.exercise.qnhHpa && props.told && !props.exam ? ui.towerWeather.map(props.scenario.interpolate) : undefined))
/** After the take-off, the pilot has read it: it folds, and stays within reach. */
const open = ref(true)
watch(() => props.onGround, (now) => now || (open.value = false))
let before = true
watch(() => props.folded, (now) => {
  if (now) before = open.value
  open.value = !now && before
})
</script>

<template>
  <details v-if="lines" class="group border-b border-line" :open="open" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary class="flex min-h-11 cursor-pointer items-center justify-between px-4 text-sm font-bold sm:px-5">
      {{ ui.weather }}
      <svg width="14" height="8" viewBox="0 0 14 8" aria-hidden="true" class="group-open:rotate-180"><path d="M1 1 L7 7 L13 1" class="fill-none stroke-ink" stroke-width="2" /></svg>
    </summary>
    <p class="mx-4 mb-3 rounded bg-ink px-3 py-2 font-mono text-sm text-white sm:mx-5">
      <span v-for="line in lines" :key="line" class="block">{{ line }}</span>
    </p>
  </details>
</template>
