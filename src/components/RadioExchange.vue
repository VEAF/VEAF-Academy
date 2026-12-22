<script setup lang="ts">
import type { SpokenLine } from '../audio/lines'
import { ui } from '../ui'

defineProps<{ lines: SpokenLine[] }>()
const emit = defineEmits<{ listen: [line: SpokenLine] }>()
</script>

<template>
  <ul class="mb-4 grid gap-2">
    <li
      v-for="(l, i) in lines" :key="i" class="rounded-md px-3 py-2"
      :class="l.who === 'tower' ? 'mr-6 bg-desk' : 'ml-6 bg-magenta-pale'"
    >
      <span class="flex items-center justify-between text-sm font-bold">
        {{ l.who === 'tower' ? ui.tower : ui.you }}
        <button type="button" class="link font-normal" :aria-label="`${ui.listen} : ${l.text}`" @click="emit('listen', l)">
          {{ ui.listen }}
        </button>
      </span>
      {{ l.text }}
    </li>
  </ul>
</template>
