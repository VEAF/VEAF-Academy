<script setup lang="ts">
import type { Exam } from '../exam/format'
import { format, ui } from '../ui'

/** What the pilot must know before an exam. */
defineProps<{ exam: Exam }>()
</script>

<template>
  <ul class="grid list-disc gap-1 pl-5">
    <li class="font-bold">{{ format(ui.exams.toPass, { percent: exam.percent }) }}</li>
    <li>{{ ui.exams.levels[exam.level] }}</li>
    <li v-for="x in ui.exams.rules" :key="x">{{ x }}</li>
  </ul>
</template>
