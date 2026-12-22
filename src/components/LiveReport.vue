<script setup lang="ts">
import { computed } from 'vue'
import { pilotLine, results, rightMessage, type Fault, type LiveSession } from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import { format, ui } from '../ui'
import FaultNote from './FaultNote.vue'

const props = defineProps<{ scenario: Scenario; session: LiveSession; canRetry: boolean }>()
const emit = defineEmits<{ retry: [fault: Fault] }>()

const s = props.scenario
const all = computed(() => results(s, props.session))
/** What the app said in place of the pilot does not count. */
const total = computed(() => all.value.filter((x) => x.outcome !== 'skipped').length)
const right = computed(() => all.value.filter((x) => x.outcome === 'right').length)
const titleOf = (stepIndex: number) => s.texts.steps[s.exercise.steps[stepIndex]!.id]!.title
</script>

<template>
  <p class="mb-3 text-lg font-bold">{{ format(ui.report.score, { n: right, total }) }}</p>
  <ol class="mb-5 grid gap-4">
    <li v-for="r in all" :key="r.line">
      <p class="flex items-baseline justify-between gap-3 border-b border-line pb-1">
        <strong>{{ titleOf(r.stepIndex) }}</strong>
        <span v-if="r.outcome !== 'faulty'" class="text-sm" :class="r.outcome === 'right' ? 'font-bold text-good' : 'text-ink-soft'">{{ ui.report[r.outcome] }}</span>
      </p>
      <p v-if="r.outcome !== 'faulty'" class="mt-1 text-sm">
        « {{ rightMessage(s, pilotLine(s, r.line)).text }} »
        <span v-if="r.outcome === 'unsaid'" class="block text-ink-soft">{{ ui.report.unsaidWhy }}</span>
      </p>
      <FaultNote v-for="(f, i) in r.faults" :key="i" :scenario="s" :fault="f" answer class="mt-2 text-sm">
        <button v-if="canRetry && i === r.faults.length - 1" type="button" class="link" @click="emit('retry', f)">{{ ui.faults.retry }}</button>
      </FaultNote>
    </li>
  </ol>
</template>
