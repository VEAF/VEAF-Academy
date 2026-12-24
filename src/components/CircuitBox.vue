<script setup lang="ts">
import { ui } from '../ui'

/** The box of the circuit, and why it is not ticked when the app decided it. */
const shown = defineModel<boolean>({ required: true })
defineProps<{ hidden?: boolean; locked?: boolean }>()
</script>

<template>
  <label class="flex min-h-11 items-center gap-2" :class="locked && 'text-ink-soft'"><input v-model="shown" type="checkbox" :disabled="locked" :aria-describedby="hidden ? 'circuit-hidden' : undefined" class="size-4 accent-ink" />{{ ui.showCircuit }}</label>
  <!-- Under all the boxes. -->
  <p v-if="hidden" id="circuit-hidden" role="status" class="order-last w-full pb-2 text-ink-soft">{{ ui.circuitHidden }}</p>
</template>
