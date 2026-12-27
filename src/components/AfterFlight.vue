<script setup lang="ts">
import { ui } from '../ui'

/** The end of a flight. Out of the zone, the pilot may also fly back to the airfield. `hasLesson`: a lesson shows such a flight. */
defineProps<{ canComeBack: boolean; hasLesson: boolean; exam?: boolean }>()
const emit = defineEmits<{ again: []; home: []; back: []; lesson: [] }>()
</script>

<template>
  <template v-if="canComeBack">
    <p class="mb-3">{{ ui.left.text }}</p>
    <div class="grid gap-2">
      <button type="button" class="btn-main" @click="emit('back')">{{ ui.left.back }}</button>
      <button type="button" class="btn-second" @click="emit('home')">{{ ui.left.end }}</button>
    </div>
  </template>
  <button v-else type="button" class="btn-main w-full" @click="emit('again')">{{ exam ? ui.examAgain : ui.again }}</button>
  <button v-if="hasLesson" type="button" class="btn-second mt-2 w-full" @click="emit('lesson')">{{ ui.lesson.see }}</button>
</template>
