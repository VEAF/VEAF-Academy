<script setup lang="ts">
import { computed } from 'vue'
import { leaveOffered, takeOffered, useProgress } from '../progress/store'
import { format, ui } from '../ui'

/** After a login: the progress made without an account is added to it only if the pilot says so. */
const props = defineProps<{ name: string }>()
const { offered } = useProgress()
const count = computed(() => Object.keys(offered.value?.lessons ?? {}).length)
const question = computed(() => format(count.value === 1 ? ui.progress.offerOne : ui.progress.offer, { n: count.value, name: props.name }))
</script>

<template>
  <div v-if="count" role="group" aria-labelledby="progress-offer" class="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border-2 border-magenta bg-magenta-pale px-4 py-3">
    <p class="min-w-60 flex-1"><strong id="progress-offer">{{ question }}</strong> {{ ui.progress.offerHint }}</p>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
      <button type="button" class="btn-main" @click="takeOffered">{{ ui.progress.take }}</button>
      <button type="button" class="link" @click="leaveOffered">{{ ui.progress.leave }}</button>
    </div>
  </div>
</template>
