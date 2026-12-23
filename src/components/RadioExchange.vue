<script setup lang="ts" generic="T extends { who: 'pilot' | 'tower' | 'other'; text: string; callsign?: string }">
import { ui } from '../ui'

defineProps<{ lines: T[] }>()
const emit = defineEmits<{ listen: [line: T] }>()
</script>

<template>
  <ul class="mb-4 grid gap-2">
    <li
      v-for="(l, i) in lines" :key="i" class="rounded-md px-3 py-2"
      :class="l.who === 'pilot' ? 'ml-6 bg-magenta-pale' : 'mr-6 bg-desk'"
    >
      <span class="flex items-center justify-between text-sm font-bold">
        {{ l.who === 'pilot' ? ui.you : l.callsign ?? ui.tower }}
        <button type="button" class="link font-normal" :aria-label="`${ui.listen} : ${l.text}`" @click="emit('listen', l)">
          {{ ui.listen }}
        </button>
      </span>
      {{ l.text }}
    </li>
  </ul>
</template>
