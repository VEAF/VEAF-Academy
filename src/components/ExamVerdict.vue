<script setup lang="ts">
import type { Exam, Mark } from '../exam/format'
import { isPassed } from '../exam/format'
import { format, ui } from '../ui'

/** Passed or failed, above the report. `state`: where the result stands. */
defineProps<{ exam: Exam; mark: Mark; state: 'sending' | 'sent' | 'kept' }>()
const emit = defineEmits<{ send: [] }>()
const texts = ui.exams
</script>

<template>
  <div class="mb-5 rounded-md border-2 p-4" :class="isPassed(mark, exam) ? 'border-good bg-good-pale' : 'border-bad bg-bad-pale'">
    <p class="text-xl font-bold" :class="isPassed(mark, exam) ? 'text-good' : 'text-bad'">{{ isPassed(mark, exam) ? texts.states.passed : texts.states.failed }}</p>
    <p>{{ format(texts.toPass, { percent: exam.percent }) }}</p>
    <p v-if="mark.stopped">{{ texts.stoppedFails }}</p>
    <p role="status" class="mt-2 text-sm">{{ texts.sending[state] }}</p>
    <button v-if="state === 'kept'" type="button" class="link" @click="emit('send')">{{ texts.sendAgain }}</button>
  </div>
</template>
