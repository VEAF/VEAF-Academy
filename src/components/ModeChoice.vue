<script setup lang="ts">
import { ui } from '../ui'

export interface Choice {
  mode: 'lesson' | 'steps' | 'live'
  goal: 'practice' | 'exam'
  level: 'choose' | 'compose'
}
const mode = defineModel<Choice['mode']>('mode', { required: true })
const goal = defineModel<Choice['goal']>('goal', { required: true })
const level = defineModel<Choice['level']>('level', { required: true })
</script>

<template>
  <fieldset data-tutorial="mode" class="mb-5">
    <legend class="mb-2 font-bold">{{ ui.modes.legend }}</legend>
    <label v-for="m in (['lesson', 'steps', 'live'] as const)" :key="m" class="option">
      <input v-model="mode" type="radio" name="mode" :value="m" class="mt-1.5 size-4 shrink-0 accent-ink" />
      <span><strong>{{ ui.modes[m] }}</strong><span class="block text-sm text-ink-soft">{{ ui.modes[`${m}Hint`] }}</span></span>
    </label>
  </fieldset>
  <div v-if="mode === 'live'" data-tutorial="goals">
    <fieldset class="mb-5">
      <legend class="mb-2 font-bold">{{ ui.goals.legend }}</legend>
      <label v-for="g in (['practice', 'exam'] as const)" :key="g" class="option">
        <input v-model="goal" type="radio" name="goal" :value="g" class="mt-1.5 size-4 shrink-0 accent-ink" />
        <span><strong>{{ ui.goals[g] }}</strong><span class="block text-sm text-ink-soft">{{ ui.goals[`${g}Hint`] }}</span></span>
      </label>
    </fieldset>
    <fieldset class="mb-5">
      <legend class="mb-2 font-bold">{{ ui.levels.legend }}</legend>
      <label v-for="l in (['choose', 'compose'] as const)" :key="l" class="option">
        <input v-model="level" type="radio" name="level" :value="l" class="mt-1.5 size-4 shrink-0 accent-ink" />
        <span>{{ ui.levels[l] }}</span>
      </label>
    </fieldset>
  </div>
</template>
