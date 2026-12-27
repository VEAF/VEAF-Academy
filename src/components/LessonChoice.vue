<script setup lang="ts">
import { computed } from 'vue'
import { lessonGroups } from '../data/schema'
import { everyLesson, lessonScenario } from '../exercise/lesson'
import { useSettings } from '../settings/useSettings'
import { format, ui } from '../ui'

/** Every lesson, ready to look at: there is nothing else to choose. The list goes from the first one to see to the last one. */
const lesson = defineModel<string>({ required: true })
const emit = defineEmits<{ cards: [id: string] }>()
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
        <!-- One box, two things to do: a button inside the label would choose the lesson too. -->
        <div v-for="{ id, n, title, summary } in group.choices" :key="id" class="mb-2 flex rounded-md border border-line hover:border-ink has-checked:border-ink has-checked:bg-desk">
          <label class="flex min-w-0 flex-1 cursor-pointer items-start gap-3 px-3 py-2">
            <input v-model="lesson" type="radio" name="lesson" :value="id" class="mt-1.5 size-4 shrink-0 accent-ink" />
            <span>
              <strong class="mr-2">{{ n }}. {{ title }}</strong>
              <span v-if="n === 1" class="inline-block rounded-sm border border-magenta px-1 text-xs font-bold text-magenta">{{ ui.lesson.first }}</span>
              <span class="block text-sm text-ink-soft">{{ summary }}</span>
            </span>
          </label>
          <button
            :id="`cards-${id}`" type="button" :aria-label="format(ui.lesson.seeCardsOf, { title })"
            class="w-16 shrink-0 rounded-r-md border-l border-line px-1 text-sm underline decoration-line underline-offset-4 hover:bg-desk hover:decoration-ink" @click="emit('cards', id)"
          >
            {{ ui.lesson.seeCards }}
          </button>
        </div>
      </div>
    </div>
  </fieldset>
</template>
