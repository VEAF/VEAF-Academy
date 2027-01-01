<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import type { Lesson } from '../data/schema'
import type { Scenario } from '../exercise/scenario'
import { ui } from '../ui'
import { cardsOfLesson, type CardsSeen } from './lessonCards'
import LessonSpread from './LessonSpread.vue'
import SoundTrouble from './SoundTrouble.vue'
import { useVoices } from './useVoices'

/** All the cards of a lesson, straight from the menu. Nobody flies here: the lesson itself begins with its own button. */
const props = defineProps<{ lesson: Lesson; scenario: Scenario; at?: number }>()
const emit = defineEmits<{ start: [] }>()
const player = useVoices(props.scenario)
const heading = ref<HTMLElement>()
const seen = shallowRef<CardsSeen>()
let timer = 0
onMounted(() => {
  heading.value?.focus({ preventScroll: true })
  // On a phone, the cards take a moment to make: the page shows before them.
  requestAnimationFrame(() => (timer = window.setTimeout(() => (seen.value = cardsOfLesson(props.lesson, props.scenario)))))
})
onUnmounted(() => {
  clearTimeout(timer)
  player.stop()
})
</script>

<template>
  <section class="flex flex-col overflow-x-clip rounded-md border border-line bg-paper lg:h-[calc(100dvh-4.5rem)]">
    <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line px-4 py-3">
      <div class="min-w-0">
        <h2 ref="heading" tabindex="-1" class="text-xl font-bold">{{ lesson.title }}</h2>
        <p role="status" class="text-sm text-ink-soft">{{ seen ? ui.lesson.cards : ui.lesson.makingCards }}</p>
      </div>
      <button type="button" class="btn-main max-sm:w-full" @click="emit('start')">{{ ui.lesson.start }}</button>
      <SoundTrouble :why="player.failed.value" class="text-sm" />
    </div>
    <LessonSpread v-if="seen" :scenario="seen.scenario" :cards="seen.cards" :circuit="seen.circuit" :marks="seen.marks" :at="at" here @listen="player.hear($event)" />
  </section>
</template>
