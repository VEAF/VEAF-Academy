<script setup lang="ts">
import { ui } from '../ui'
import type { Plan } from './useChoices'

/** What the pilot comes for. */
const plan = defineModel<Plan>({ required: true })
/** `library`: have the instructors published something? */
defineProps<{ library?: boolean }>()
const hints: Record<Plan, string> = { lesson: ui.modes.lessonHint, own: ui.plans.ownHint, free: ui.plans.freeHint, listen: ui.plans.listenHint, trace: ui.plans.traceHint, library: ui.plans.libraryHint }
</script>

<template>
  <fieldset data-tutorial="mode" class="mb-5">
    <legend class="mb-2 font-bold">{{ ui.plans.legend }}</legend>
    <label v-for="x in (['lesson', ...(library ? ['library' as const] : []), 'own', 'free', 'listen', 'trace'] as const)" :key="x" class="option">
      <input v-model="plan" type="radio" name="plan" :value="x" class="mt-1.5 size-4 shrink-0 accent-ink" />
      <span><strong>{{ ui.plans[x] }}</strong><span class="block text-sm text-ink-soft">{{ hints[x] }}</span></span>
    </label>
  </fieldset>
</template>
