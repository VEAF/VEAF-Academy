<script setup lang="ts">
import type { Fault } from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import type { Said } from '../exercise/session'
import FaultNote from './FaultNote.vue'

/** In the report: one expected message, with every attempt at it. */
defineProps<{ scenario: Scenario; faults: readonly Fault[]; log?: readonly Said[] }>()
</script>

<template>
  <div class="mt-2 border-l-4 border-bad bg-bad-pale px-3 py-2 text-sm">
    <FaultNote
      v-for="(f, i) in faults" :key="i" :scenario="scenario" :fault="f" :log="log" answer
      :attempt="{ n: faults.length > 1 ? i + 1 : 0, last: i === faults.length - 1 }"
    />
    <div class="flex flex-wrap gap-x-4"><slot></slot></div>
  </div>
</template>
