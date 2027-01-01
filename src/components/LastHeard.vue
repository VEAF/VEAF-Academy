<script setup lang="ts">
import type { Said } from '../exercise/session'
import { ui } from '../ui'

/** The last message heard, above what the pilot can say. In an exam it can only be heard again. */
defineProps<{ said: Said; exam?: boolean }>()
const emit = defineEmits<{ listen: [] }>()
</script>

<template>
  <div class="mb-3 flex items-start gap-3 rounded-md border border-line bg-desk px-3 py-1.5 text-sm">
    <p class="flex-1 self-center">
      <template v-if="exam">{{ ui.talk.lastHeard }}</template>
      <template v-else><strong>{{ said.callsign ?? (said.magic ? ui.magic : ui.tower) }} :</strong> {{ said.text }}</template>
    </p>
    <button type="button" class="min-h-9 shrink-0 underline decoration-line underline-offset-4 hover:decoration-ink" @click="emit('listen')">{{ ui.listen }}</button>
  </div>
</template>
