<script setup lang="ts">
import type { Wishes } from '../exercise/scenario'
import { ui } from '../ui'

export type Field = 'free' | 'manned' | 'controlled' | 'batumi' | 'ils'
const fields: readonly Field[] = ['free', 'manned', 'controlled', 'batumi', 'ils']
/** Where the flight begins, and on which airfield: together, they give the exercise. */
const start = defineModel<Wishes['start']>('start', { required: true })
const field = defineModel<Field>('field', { required: true })
/** About each airfield. Absent: nothing begins there on the ground. */
defineProps<{ summaries: Record<Field, string | undefined>; /** The flight leaves from the parking. */ departs: boolean; /** The pilot flies its last wingman. */ follows?: boolean }>()
</script>

<template>
  <div data-tutorial="place">
    <fieldset class="mb-5">
      <legend class="mb-2 font-bold">{{ ui.flight.start }}</legend>
      <label v-for="x in (['parking', 'arrival'] as const)" :key="x" class="option">
        <input v-model="start" type="radio" name="start" :value="x" class="mt-1.5 size-4 shrink-0 accent-ink" />
        <span><strong>{{ ui.flight.starts[x] }}</strong><span class="block text-sm text-ink-soft">{{ x === 'parking' && departs ? ui.flight.starts[follows ? 'wingmanHint' : 'departureHint'] : ui.flight.starts[`${x}Hint`] }}</span></span>
      </label>
    </fieldset>
    <fieldset class="mb-5">
      <legend class="mb-2 font-bold">{{ ui.flight.field }}</legend>
      <label v-for="x in fields" :key="x" class="option" :class="!summaries[x] && 'cursor-not-allowed border-dashed bg-desk text-ink-soft hover:border-line'">
        <input v-model="field" type="radio" name="field" :value="x" :disabled="!summaries[x]" class="mt-1.5 size-4 shrink-0 accent-ink" />
        <span><strong>{{ ui.flight.fields[x] }}</strong><span class="block text-sm text-ink-soft">{{ summaries[x] ?? (x === 'ils' ? ui.flight.ilsArrivalOnly : ui.flight.arrivalOnly) }}</span></span>
      </label>
    </fieldset>
  </div>
</template>
