<script setup lang="ts">
import { useSettings } from '../settings/useSettings'
import { ui } from '../ui'

/** `beep`: where it can be heard, in place of the voice of another aircraft in a fast flight, or before a message on the frequency of the flight. */
defineProps<{ beep?: boolean }>()
const settings = useSettings()
</script>

<template>
  <label class="flex min-h-11 items-center gap-2"><input v-model="settings.voices" type="checkbox" class="size-4 accent-ink" />{{ ui.voices }}</label>
  <label class="flex min-h-11 items-center gap-2" :class="!settings.voices && 'text-ink-soft'"><input v-model="settings.radioEffect" type="checkbox" :disabled="!settings.voices" class="size-4 accent-ink" />{{ ui.radioEffect }}</label>
  <label v-if="beep" class="flex min-h-11 items-center gap-2"><input v-model="settings.beep" type="checkbox" class="size-4 accent-ink" />{{ ui.beep }}</label>
</template>
