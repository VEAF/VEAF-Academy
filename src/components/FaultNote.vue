<script setup lang="ts">
import { computed } from 'vue'
import { lineOf, rightMessages, type Fault } from '../exercise/live'
import { lineAt } from '../exercise/direction'
import type { Scenario } from '../exercise/scenario'
import { format, ui } from '../ui'

/** Explains a mistake. In the final report, `answer` also gives what was said and the right sentence. */
const props = defineProps<{ scenario: Scenario; fault: Fault; answer?: boolean }>()

const line = computed(() => lineAt(props.scenario, lineOf(props.scenario, props.fault.id), props.fault.flight))
const expected = computed(() => rightMessages(props.scenario, line.value, props.fault.turn).map((x) => x.text).join(` » ${ui.or} « `))
const title = computed(() => {
  const { kind, saidLate } = props.fault
  return kind === 'late' && props.answer && !saidLate ? ui.faults.forgotten : ui.faults[kind]
})
const reasons = computed(() => {
  const { kind, message } = props.fault
  const when = props.scenario.interpolate(line.value.when)
  if (kind === 'early') return [ui.faults.earlyWhy, when]
  if (kind === 'late') return [ui.faults.lateWhy, when]
  if (kind === 'over') return [ui.faults.overWhy]
  if (kind === 'busy') {
    const { exercise, texts, interpolate } = props.scenario
    return [interpolate(texts.steps[exercise.steps[props.fault.id.step]!.id]!.busy ?? '')]
  }
  const { whys = [], missing = [], order } = message?.problems ?? {}
  return [
    ...whys,
    ...(missing.length ? [format(ui.faults.missing, { roles: missing.join(', ').toLowerCase() })] : []),
    ...(order ? [ui.faults.order] : []),
  ]
})
</script>

<template>
  <div class="border-l-4 border-bad bg-bad-pale px-3 py-2">
    <p class="mb-1 font-bold">{{ title }}</p>
    <p v-if="answer && fault.message" class="mb-1">{{ scenario.interpolate(format(ui.faults.said, { text: fault.message.text })) }}</p>
    <p v-for="reason in reasons" :key="reason">{{ reason }}</p>
    <p v-if="answer" class="mt-1 font-bold">{{ scenario.interpolate(format(ui.faults.expected, { text: expected })) }}</p>
    <slot></slot>
  </div>
</template>
