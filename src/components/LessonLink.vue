<script setup lang="ts">
import { computed } from 'vue'
import { cardOfSlip, cardOfStep, type LessonPlace } from '../exercise/lesson'
import type { Route } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import type { Slip } from '../exercise/slips'
import { format, ui } from '../ui'

/** In a mistake: the card of the lesson about this step. Nothing without such a card. */
const props = defineProps<{ scenario: Scenario; route: Route; step?: number; /** Instead of a step: the mistake of another aircraft. */ slip?: Slip['kind']; /** The line of this step it is about. Absent: the first message. */ nth?: number }>()
const emit = defineEmits<{ open: [place: LessonPlace] }>()
const place = computed(() => (props.slip ? cardOfSlip(props.scenario, props.slip) : props.step === undefined ? undefined : cardOfStep(props.scenario, props.route, props.step, props.nth)))
const label = computed(() => place.value && format(ui.lesson.seeCardOf, { title: place.value.lesson.pauses[place.value.card!]!.title }))
</script>

<template>
  <button v-if="place" type="button" class="link" :title="label" :aria-label="label" @click="emit('open', place)">{{ ui.lesson.seeCard }}</button>
</template>
