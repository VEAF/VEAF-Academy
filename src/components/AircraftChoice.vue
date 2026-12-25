<script setup lang="ts">
import { computed } from 'vue'
import { aircraft } from '../data'
import type { Exercise } from '../data/schema'
import { aircraftFor, planeNames } from '../exercise/scenario'
import { useSettings } from '../settings/useSettings'
import { ui } from '../ui'

/** The aircraft that the pilot flies and their callsign, in all the exercises. The browser keeps both, with the settings. */
const props = defineProps<{ exercise: Exercise }>()
const settings = useSettings()
const plane = computed({ get: () => aircraftFor(props.exercise, settings.aircraft), set: (x) => (settings.aircraft = x) })
</script>

<template>
  <div class="mb-5 grid gap-x-4 gap-y-5 sm:grid-cols-2">
    <label>
      <span class="mb-1 block font-bold">{{ ui.flight.aircraft }}</span>
      <select v-model="plane" class="field">
        <option v-for="x in exercise.aircraft" :key="x" :value="x">{{ aircraft[x]!.name }}</option>
      </select>
      <span class="mt-1 block text-sm text-ink-soft">{{ ui.flight.aircraftHint }}</span>
    </label>
    <label>
      <span class="mb-1 block font-bold">{{ ui.flight.callsign }}</span>
      <select v-model="settings.callsign.name" class="field">
        <option v-for="x in planeNames" :key="x.short">{{ x.short }}</option>
      </select>
      <span class="mt-1 block text-sm text-ink-soft">{{ ui.flight.callsignHint }}</span>
    </label>
  </div>
</template>
