<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { ui } from '../ui'

/** The app made a mistake, and the flight cannot go on. `broken`: see `useGuard`. */
const props = defineProps<{ broken: boolean }>()
const emit = defineEmits<{ again: [] }>()
const button = ref<HTMLButtonElement>()
watch(() => props.broken, async () => {
  await nextTick()
  button.value?.focus()
})
</script>

<template>
  <div v-if="broken" role="alert" class="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-md border border-line bg-paper p-5 shadow-lg">
    <h2 class="mb-2 font-bold">{{ ui.broken.title }}</h2>
    <p class="mb-4">{{ ui.broken.text }}</p>
    <button ref="button" type="button" class="btn-main w-full" @click="emit('again')">{{ ui.broken.again }}</button>
  </div>
</template>
