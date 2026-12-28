<script setup lang="ts">
import { computed } from 'vue'
import { kindsLeft, namesThatCount } from '../scenario/draw'
import { describe, drawnNames } from '../scenario/describe'
import type { ScenarioFile } from '../scenario/format'
import { format, ui } from '../ui'

/** What a scenario says, and what it leaves to chance. */
const props = defineProps<{ file: ScenarioFile }>()
const lines = computed(() => describe(props.file))
const drawn = computed(() => drawnNames(props.file, namesThatCount(kindsLeft(props.file))))
</script>

<template>
  <dl class="mb-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
    <template v-for="x in lines" :key="x.name">
      <dt class="text-ink-soft">{{ x.label }}</dt>
      <dd class="min-w-0 break-words">{{ x.value }}</dd>
    </template>
  </dl>
  <p v-if="drawn.length" class="mb-3 text-sm text-ink-soft">{{ format(ui.scenario.drawn, { names: drawn.join(', ') }) }}</p>
  <p v-if="file.number" class="mb-3 text-sm text-ink-soft">{{ format(ui.scenario.fixedNumber, { number: file.number }) }}</p>
</template>
