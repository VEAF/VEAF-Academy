<script setup lang="ts">
import { ui } from '../ui'

/** The box of the circuit, and what the app has to say about it. */
const shown = defineModel<boolean>({ required: true })
defineProps<{ note?: string; locked?: boolean; /** An approach by the ILS or the TACAN has a line, and no circuit. */ axis?: boolean }>()
</script>

<template>
  <label class="flex min-h-11 items-center gap-2" :class="locked && 'text-ink-soft'"><input v-model="shown" type="checkbox" :disabled="locked" :aria-describedby="note ? 'circuit-note' : undefined" class="size-4 accent-ink" />{{ axis ? ui.showAxis : ui.showCircuit }}</label>
  <!-- Under all the boxes. -->
  <p v-if="note" id="circuit-note" role="status" class="order-last w-full pb-2 text-ink-soft">{{ note }}</p>
</template>
