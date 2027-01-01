<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { Exam } from '../exam/format'
import type { Drawn } from '../scenario/draw'
import { valueName } from '../scenario/describe'
import { format, ui } from '../ui'
import ExamRules from './ExamRules.vue'

/**
 * `exam`: an official one, already begun: no other draw.
 * What was drawn, before the flight begins. Neither the weather nor the other aircraft: the pilot finds them in flight. */
const props = defineProps<{ drawn: Drawn; exam?: Exam }>()
defineEmits<{ fly: []; another: [] }>()
const texts = ui.scenario
const lines = computed(() => {
  const { kind, scenario } = props.drawn
  const names = ['flight', 'airfield', 'controlled', 'aircraft', 'callsign', 'wingmen', ...(kind.wingmen ? (['role'] as const) : []), ...(kind.flight === 'departure' && kind.wingmen === 1 ? (['together'] as const) : [])] as const
  const values = { ...kind, callsign: scenario.callsign.short, together: scenario.together }
  return names.map((name) => ({ name, label: texts.names[name], value: valueName(name, values[name]) }))
})
const hint = computed(() => texts.flightHints[props.drawn.kind.flight === 'departure' && props.drawn.kind.wingmen ? 'wing' : props.drawn.kind.flight])
const heading = ref<HTMLElement>()
onMounted(() => heading.value?.focus({ preventScroll: true }))
</script>

<template>
  <section class="mx-auto mt-3 max-w-xl rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8">
    <h2 ref="heading" tabindex="-1" class="mb-1 text-2xl font-bold">{{ drawn.file.title || texts.ready }}</h2>
    <p class="mb-4 text-sm text-ink-soft">{{ format(texts.numberIs, { number: drawn.number }) }}</p>
    <p v-if="drawn.file.about" class="mb-4 break-words">{{ drawn.file.about }}</p>
    <dl class="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      <template v-for="x in lines" :key="x.name">
        <dt class="text-ink-soft">{{ x.label }}</dt>
        <dd class="font-bold">{{ x.value }}</dd>
      </template>
    </dl>
    <p class="mb-5">{{ hint }}</p>
    <ExamRules v-if="exam" :exam="exam" class="mb-5" />
    <div class="flex flex-wrap gap-2">
      <button type="button" class="btn-main max-sm:w-full" @click="$emit('fly')">{{ exam ? ui.exams.fly : texts.fly }}</button>
      <button v-if="!drawn.file.number && !exam" type="button" class="btn-second max-sm:w-full" @click="$emit('another')">{{ texts.another }}</button>
    </div>
  </section>
</template>
