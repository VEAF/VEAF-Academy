<script setup lang="ts">
import { ui } from '../ui'
import AircraftChoice from './AircraftChoice.vue'
import FlightChoice from './FlightChoice.vue'
import LessonChoice from './LessonChoice.vue'
import ModeChoice from './ModeChoice.vue'
import PlaceChoice from './PlaceChoice.vue'
import type { Choices } from './useChoices'

/** The home page. The slot is above the choices. */
const props = defineProps<{ choices: Choices }>()
const emit = defineEmits<{ start: []; cards: [id: string, at?: number] }>()
const { pilot, mode, goal, level, slips, lessonId, from, field, direction, traffic, points, wingmen, takeoff, scenario, hasWingmen, hasSeat, summaries } = props.choices
</script>

<template>
  <section class="mx-auto mt-3 max-w-xl rounded-md border border-line bg-paper p-5 sm:mt-4 sm:p-8 md:max-w-4xl xl:max-w-7xl">
    <slot></slot>
    <!-- The order of reading is also the one of the keyboard: the mode, alone in the first column, then what it asks for. -->
    <div class="grid gap-x-8 md:grid-cols-2 md:grid-rows-[auto_auto_1fr] xl:grid-cols-3 xl:grid-rows-[auto_1fr]">
      <div class="md:row-span-3 xl:row-span-2">
        <ModeChoice v-model:mode="mode" v-model:goal="goal" v-model:level="level" />
        <AircraftChoice :exercise="scenario.exercise" :pilot="pilot" />
      </div>
      <LessonChoice v-if="mode === 'lesson'" v-model="lessonId" :aircraft="pilot.aircraft" class="md:row-span-3 xl:col-span-2 xl:row-span-2" @cards="(id, at) => emit('cards', id, at)" />
      <template v-else>
        <PlaceChoice v-model:start="from" v-model:field="field" :summaries="summaries" :departs="hasWingmen && wingmen !== '0'" :follows="Boolean(scenario.leads)" />
        <div v-if="scenario.exercise.arrival && (from === 'arrival' || scenario.exercise.traffic || hasWingmen)">
          <FlightChoice
            v-model:from="direction" v-model:traffic="traffic" v-model:points="points" v-model:wingmen="wingmen" v-model:takeoff="takeoff" v-model:slips="slips" v-model:role="pilot.role"
            :live="mode === 'live'" :start="from" :controlled="Boolean(scenario.exercise.controlled)" :has-wingmen="hasWingmen" :has-seat="hasSeat"
            :has-traffic="Boolean(scenario.exercise.traffic || scenario.exercise.landsFirst || scenario.exercise.arrival.value.points?.tower?.wait)"
            :has-points="Boolean(scenario.chart && scenario.exercise.arrival.value.points)"
          />
        </div>
        <div class="mb-5" :class="scenario.exercise.arrival && 'xl:col-span-2'">
          <h2 class="mb-2 font-bold">{{ ui.flight.title }}</h2>
          <p v-for="p in scenario.texts.intro" :key="p" class="mb-3">{{ scenario.interpolate(p) }}</p>
        </div>
      </template>
    </div>
    <!-- Always in sight on a wide window, however many choices there are. -->
    <div class="md:sticky md:-bottom-px md:-mx-8 md:border-t md:border-line md:bg-paper md:px-8 md:py-3">
      <button type="button" data-tutorial="start" class="btn-main w-full sm:w-auto" @click="emit('start')">{{ ui.start }}</button>
    </div>
    <p class="mt-6 text-sm text-ink-soft">{{ ui.disclaimer }}</p>
  </section>
</template>
