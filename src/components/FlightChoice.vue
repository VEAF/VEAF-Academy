<script setup lang="ts">
import type { Wishes } from '../exercise/scenario'
import { ui } from '../ui'

/** Where the flight begins, and who else is there. */
const start = defineModel<Wishes['start']>('start', { required: true })
const from = defineModel<Wishes['from']>('from', { required: true })
const traffic = defineModel<Wishes['traffic']>('traffic', { required: true })
</script>

<template>
  <fieldset class="mb-5">
    <legend class="mb-2 font-bold">{{ ui.flight.start }}</legend>
    <label v-for="x in (['parking', 'arrival'] as const)" :key="x" class="option">
      <input v-model="start" type="radio" name="start" :value="x" class="mt-1.5 size-4 shrink-0 accent-ink" />
      <span><strong>{{ ui.flight.starts[x] }}</strong><span class="block text-sm text-ink-soft">{{ ui.flight.starts[`${x}Hint`] }}</span></span>
    </label>
  </fieldset>
  <div class="mb-5 grid gap-3 sm:grid-cols-2">
    <label v-if="start === 'arrival'">
      <span class="mb-1 block font-bold">{{ ui.flight.from }}</span>
      <select v-model="from" class="min-h-11 w-full rounded-md border border-ink bg-paper px-2">
        <option v-for="(text, x) in ui.flight.directions" :key="x" :value="x">{{ text }}</option>
      </select>
    </label>
    <label>
      <span class="mb-1 block font-bold">{{ ui.flight.traffic }}</span>
      <select v-model="traffic" class="min-h-11 w-full rounded-md border border-ink bg-paper px-2">
        <option v-for="(text, x) in ui.flight.others" :key="x" :value="x">{{ text }}</option>
      </select>
    </label>
  </div>
</template>
