<script setup lang="ts">
import { computed } from 'vue'
import { useReview, type Asked } from '../review/useReview'
import { format, ui } from '../ui'

/** Beside a text, for an instructor only: opens the window where they write. Filled: something is already written. */
const props = defineProps<{ about: string; asks: Asked }>()
const { on, asked, changeOf } = useReview()
const written = computed(() => props.asks.texts.some(({ piece }) => changeOf(piece.place, piece.raw, props.asks)))
</script>

<template>
  <button
    v-if="on && asks.texts.length" type="button" class="ml-1.5 inline-flex size-6 items-center justify-center rounded border border-magenta align-middle text-sm" :class="written ? 'bg-magenta text-white' : 'bg-paper text-magenta hover:bg-magenta-pale'"
    :aria-label="format(written ? ui.review.editAgain : ui.review.edit, { about })" :title="format(written ? ui.review.editAgain : ui.review.edit, { about })" @click.stop="asked = asks"
  >
    <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 13.5 L3.2 10.4 L10.8 2.8 L13.2 5.2 L5.6 12.8 Z M9 4.6 L11.4 7" /></svg>
  </button>
</template>
