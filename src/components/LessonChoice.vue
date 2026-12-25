<script setup lang="ts">
import { exerciseIds } from '../exercise/scenario'
import { lessonScenario, lessonsOf } from '../exercise/lesson'
import { ui } from '../ui'

/** Every lesson, ready to look at: there is nothing else to choose. */
const lesson = defineModel<string>({ required: true })
const choices = exerciseIds.flatMap(lessonsOf).map((x) => ({ id: x.id, title: x.title, summary: lessonScenario(x).interpolate(x.summary) }))
</script>

<template>
  <fieldset class="mb-5">
    <legend class="mb-2 font-bold">{{ ui.lesson.legend }}</legend>
    <label v-for="{ id, title, summary } in choices" :key="id" class="option">
      <input v-model="lesson" type="radio" name="lesson" :value="id" class="mt-1.5 size-4 shrink-0 accent-ink" />
      <span><strong>{{ title }}</strong><span class="block text-sm text-ink-soft">{{ summary }}</span></span>
    </label>
  </fieldset>
</template>
