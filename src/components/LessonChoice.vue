<script setup lang="ts">
import { computed } from 'vue'
import { lessonGroups } from '../data/schema'
import { everyLesson, lessonScenario } from '../exercise/lesson'
import { useSettings } from '../settings/useSettings'
import { ui } from '../ui'

/** Every lesson, ready to look at: there is nothing else to choose. The list goes from the first one to see to the last one. */
const lesson = defineModel<string>({ required: true })
const settings = useSettings()
const choices = computed(() => everyLesson.map((x, i) => ({ id: x.id, n: i + 1, group: x.group, title: x.title, summary: lessonScenario(x, { aircraft: settings.aircraft }).interpolate(x.summary) })))
const groups = computed(() => lessonGroups.map((id) => ({ id, choices: choices.value.filter((x) => x.group === id) })))
</script>

<template>
  <fieldset class="mb-5">
    <legend class="mb-1 font-bold">{{ ui.lesson.legend }}</legend>
    <p class="mb-3 text-sm text-ink-soft">{{ ui.lesson.listHint }}</p>
    <div class="grid items-start gap-x-6 xl:grid-cols-2">
      <div v-for="group in groups" :key="group.id" role="group" :aria-labelledby="`lessons-${group.id}`" class="mb-3">
        <h3 :id="`lessons-${group.id}`" class="mb-1 text-sm font-bold text-ink-soft">{{ ui.lesson.groups[group.id] }}</h3>
        <label v-for="{ id, n, title, summary } in group.choices" :key="id" class="option">
          <input v-model="lesson" type="radio" name="lesson" :value="id" class="mt-1.5 size-4 shrink-0 accent-ink" />
          <span>
            <strong>{{ n }}. {{ title }}</strong>
            <span v-if="n === 1" class="ml-2 inline-block rounded-sm border border-magenta px-1 text-xs font-bold text-magenta">{{ ui.lesson.first }}</span>
            <span class="block text-sm text-ink-soft">{{ summary }}</span>
          </span>
        </label>
      </div>
    </div>
  </fieldset>
</template>
