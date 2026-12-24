<script setup lang="ts">
import { computed } from 'vue'
import { cardOfStep, type LessonPlace } from '../exercise/lesson'
import type { Route } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import { format, ui } from '../ui'

/** Under a mistake of the report: the card of the lesson about this step. Nothing without such a card. */
const props = defineProps<{ scenario: Scenario; route: Route; step: number }>()
const emit = defineEmits<{ lesson: [place: LessonPlace] }>()
const place = computed(() => cardOfStep(props.scenario, props.route, props.step))
const label = computed(() => place.value && format(ui.lesson.seeCard, { title: place.value.lesson.pauses[place.value.card!]!.title }))
</script>

<template>
  <button v-if="place" type="button" class="link" :title="label" :aria-label="label" @click="emit('lesson', place)">{{ ui.lesson.see }}</button>
</template>
