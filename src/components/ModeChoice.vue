<script setup lang="ts">
import { computed } from 'vue'
import { ui } from '../ui'

export interface Choice {
  mode: 'lesson' | 'steps' | 'live'
  goal: 'practice' | 'exam'
  level: 'choose' | 'compose'
}
/** The lessons of this exercise. Without any, this mode is not offered. */
const props = defineProps<{ lessons: { id: string; title: string; summary: string }[] }>()
const modes = computed((): Choice['mode'][] => [...(props.lessons.length ? (['lesson'] as const) : []), 'steps', 'live'])
const lesson = defineModel<string>('lesson')
const mode = defineModel<Choice['mode']>('mode', { required: true })
const goal = defineModel<Choice['goal']>('goal', { required: true })
const level = defineModel<Choice['level']>('level', { required: true })
</script>

<template>
  <fieldset class="mb-5">
    <legend class="mb-2 font-bold">{{ ui.modes.legend }}</legend>
    <label v-for="m in modes" :key="m" class="option">
      <input v-model="mode" type="radio" name="mode" :value="m" class="mt-1.5 size-4 shrink-0 accent-ink" />
      <span><strong>{{ ui.modes[m] }}</strong><span class="block text-sm text-ink-soft">{{ ui.modes[`${m}Hint`] }}</span></span>
    </label>
  </fieldset>
  <fieldset v-if="mode === 'lesson'" class="mb-5">
    <legend class="mb-2 font-bold">{{ ui.lesson.legend }}</legend>
    <label v-for="x in lessons" :key="x.id" class="option">
      <input v-model="lesson" type="radio" name="lesson" :value="x.id" class="mt-1.5 size-4 shrink-0 accent-ink" />
      <span><strong>{{ x.title }}</strong><span class="block text-sm text-ink-soft">{{ x.summary }}</span></span>
    </label>
  </fieldset>
  <template v-if="mode === 'live'">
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
  </template>
</template>
