<script setup lang="ts">
import { knobs, mhzShown, shownBy, turned, type Knob } from '../stations'
import { format, ui } from '../ui'

/** The radio that the pilot sets: four knobs, and the frequencies to choose from. It never tells which one to take. */
const props = defineProps<{ khz: number; /** Every frequency that the pilot knows, always the same ones. */ known: readonly string[]; locked?: boolean }>()
const emit = defineEmits<{ tune: [khz: number] }>()
const texts = ui.talk.radio
const turn = (knob: Knob, by: 1 | -1) => props.locked || emit('tune', turned(props.khz, knob, by))
</script>

<template>
  <section :aria-label="texts.title" class="mb-2 rounded-md border border-ink px-2 py-1.5">
    <div class="flex items-center gap-2">
      <p class="min-w-0 flex-1 text-sm">{{ ui.talk.tuned }}</p>
      <span role="status" class="sr-only">{{ mhzShown(khz) }} MHz</span>
      <div class="flex items-center rounded bg-ink px-1 font-mono text-xl font-bold text-white" :class="locked && 'opacity-60'">
        <template v-for="knob in knobs" :key="knob">
          <div class="grid justify-items-center">
            <button type="button" class="knob" :aria-disabled="locked" :aria-label="format(texts.up, { knob: texts.knobs[knob] })" @click="turn(knob, 1)">▲</button>
            <span aria-hidden="true" class="leading-none">{{ shownBy(khz, knob) }}</span>
            <button type="button" class="knob" :aria-disabled="locked" :aria-label="format(texts.down, { knob: texts.knobs[knob] })" @click="turn(knob, -1)">▼</button>
          </div>
          <span v-if="knob === 'units'" aria-hidden="true">,</span>
        </template>
      </div>
    </div>
    <details class="text-sm">
      <summary class="cursor-pointer py-1">{{ texts.known }}</summary>
      <ul class="font-mono"><li v-for="x in known" :key="x">{{ x }}</li></ul>
    </details>
  </section>
</template>

<style scoped>
.knob { min-width: 2.75rem; min-height: 2rem; font-size: 0.75rem; line-height: 1; touch-action: manipulation; }
.knob[aria-disabled='true'] { cursor: not-allowed; }
</style>
