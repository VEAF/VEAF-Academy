<script setup lang="ts">
import { computed } from 'vue'
import { lineOf, rightMessages, type Fault } from '../exercise/live'
import { lineAt } from '../exercise/direction'
import { busyWhy } from '../exercise/spacing'
import { needlessWhy, rightReply, whySlip } from '../exercise/slips'
import type { Scenario } from '../exercise/scenario'
import { format, ui } from '../ui'

/** Explains a mistake. In the final report, `answer` also gives what was said and the right sentence. */
const props = defineProps<{ scenario: Scenario; fault: Fault; answer?: boolean }>()

/** Absent for an answer to another aircraft. */
const line = computed(() => props.fault.id && lineAt(props.scenario, lineOf(props.scenario, props.fault.id), props.fault.flight))
const expected = computed(() => {
  const { slip, turn, flight } = props.fault
  if (line.value) return rightMessages(props.scenario, line.value, turn).map((x) => x.text).join(` » ${ui.or} « `)
  return slip && rightReply(props.scenario, slip, flight).text
})
const title = computed(() => {
  const { kind, saidLate } = props.fault
  return kind === 'late' && props.answer && !saidLate ? ui.faults.forgotten : ui.faults[kind]
})
const reasons = computed(() => {
  const { kind, message, id, slip } = props.fault
  if (kind === 'over') return [ui.faults.overWhy]
  if (kind === 'needless') return [needlessWhy(props.scenario)]
  if (slip) return [format(ui.faults.heard, { text: slip.heard }), ...(message?.problems?.whys ?? []), whySlip(props.scenario, slip)]
  if (!line.value || !id) return []
  const when = props.scenario.interpolate(line.value.when)
  if (kind === 'early') return [ui.faults.earlyWhy, when]
  if (kind === 'late') return [ui.faults.lateWhy, when]
  if (kind === 'busy') {
    const { blocker } = props.fault
    return blocker ? [busyWhy(props.scenario, props.scenario.exercise.steps[id.step]!, blocker)] : []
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
    <p v-if="expected && (answer || fault.kind === 'silent')" class="mt-1 font-bold">{{ scenario.interpolate(format(ui.faults.expected, { text: expected })) }}</p>
    <slot></slot>
  </div>
</template>
