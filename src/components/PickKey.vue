<script setup lang="ts">
import { computed } from 'vue'
import { keyName, placeKeys } from '../settings/keys'
import { useSettings } from '../settings/useSettings'

/** The key of a choice, or the one to go on without `n`. Only on a computer. See `useStepKeys`. */
const props = defineProps<{ /** From 1. */ n?: number }>()
const { keys } = useSettings()
const name = computed(() => keyName(props.n === undefined ? keys.send : (placeKeys(keys)[props.n - 1] ?? '')))
</script>

<template>
  <kbd v-if="n !== undefined" class="digit mr-3">{{ name }}</kbd>
  <kbd v-else class="ml-2 font-sans text-sm font-normal opacity-80 max-lg:hidden">({{ name }})</kbd>
</template>
