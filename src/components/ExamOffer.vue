<script setup lang="ts">
import { useAccount } from '../account/useAccount'
import type { Exam } from '../exam/format'
import { ui } from '../ui'
import ExamRules from './ExamRules.vue'

/** The exam of an exercise, under what it is. `busy`: the service writes the attempt down. */
defineProps<{ exam: Exam; busy: boolean; trouble: string; cannot: boolean }>()
const emit = defineEmits<{ take: []; account: [] }>()
const { account } = useAccount()
const texts = ui.exams
</script>

<template>
  <section class="my-4 rounded-md border-2 border-ink p-4" aria-labelledby="exam-offer">
    <h3 id="exam-offer" class="mb-2 font-bold">{{ texts.name }}</h3>
    <ExamRules :exam="exam" class="mb-3" />
    <p v-if="trouble" role="alert" class="mb-3 rounded-md bg-bad-pale px-3 py-2 text-bad">{{ trouble }}</p>
    <template v-if="account">
      <p class="mb-3 text-sm text-ink-soft">{{ texts.seenBy }}</p>
      <button type="button" class="btn-second max-sm:w-full" :disabled="busy || cannot" @click="emit('take')">{{ busy ? ui.account.sending : texts.take }}</button>
    </template>
    <template v-else>
      <p class="mb-3">{{ texts.needsAccount }}</p>
      <button type="button" class="btn-second max-sm:w-full" @click="emit('account')">{{ texts.toAccount }}</button>
    </template>
  </section>
</template>
