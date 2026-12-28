<script setup lang="ts">
import { ui } from '../ui'
import { aids, type Aid } from './useChoices'

/** How much the app helps during the flight. The situation is the same at each level. */
const aid = defineModel<Aid>('aid', { required: true })
/** How the pilot talks in a mock exam. The other levels say it by themselves. */
const level = defineModel<'choose' | 'compose'>('level', { required: true })
</script>

<template>
  <fieldset data-tutorial="goals" class="mb-5">
    <legend class="mb-2 font-bold">{{ ui.aid.legend }}</legend>
    <label v-for="x in aids" :key="x" class="option">
      <input v-model="aid" type="radio" name="aid" :value="x" class="mt-1.5 size-4 shrink-0 accent-ink" />
      <span><strong>{{ ui.aid.names[x] }}</strong><span class="block text-sm text-ink-soft">{{ ui.aid.hints[x] }}</span></span>
    </label>
  </fieldset>
  <fieldset v-if="aid === 'exam'" class="mb-5">
    <legend class="mb-2 font-bold">{{ ui.levels.legend }}</legend>
    <label v-for="x in (['choose', 'compose'] as const)" :key="x" class="option">
      <input v-model="level" type="radio" name="level" :value="x" class="mt-1.5 size-4 shrink-0 accent-ink" />
      <span>{{ ui.levels[x] }}</span>
    </label>
  </fieldset>
</template>
