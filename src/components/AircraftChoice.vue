<script setup lang="ts">
import { computed } from 'vue'
import { aircraft } from '../data'
import type { Exercise } from '../data/schema'
import { aircraftFor } from '../exercise/scenario'
import { useSettings } from '../settings/useSettings'
import { ui } from '../ui'

/** The aircraft that the pilot flies, in all the exercises. It is one of the settings: the browser keeps it. */
const props = defineProps<{ exercise: Exercise }>()
const settings = useSettings()
const plane = computed({ get: () => aircraftFor(props.exercise, settings.aircraft), set: (x) => (settings.aircraft = x) })
</script>

<template>
  <label class="mb-5 block">
    <span class="mb-1 block font-bold">{{ ui.flight.aircraft }}</span>
    <select v-model="plane" class="field">
      <option v-for="x in exercise.aircraft" :key="x" :value="x">{{ aircraft[x]!.name }}</option>
    </select>
    <span class="mt-1 block text-sm text-ink-soft">{{ ui.flight.aircraftHint }}</span>
  </label>
</template>
