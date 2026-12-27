<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { tutorial } from '../data'
import type { TutorialStep } from '../data/schema'
import { withKeys } from '../settings/keys'
import { useSettings } from '../settings/useSettings'
import { format, ui } from '../ui'

/** One idea of the tutorial. A new one is a new dialog: a screen reader reads it when it takes the focus. */
const props = defineProps<{ step: TutorialStep; /** What the text needs, by name. */ words: Record<string, string> }>()
const emit = defineEmits<{ next: []; leave: []; lesson: [] }>()
const { keys } = useSettings()
const parts = Object.keys(tutorial.parts)
const place = format(ui.tutorial.place, { n: parts.indexOf(props.step.part) + 1, total: parts.length, part: tutorial.parts[props.step.part]! })

const root = ref<HTMLElement>()
const button = ref<HTMLButtonElement>()
let frame = 0
onMounted(() => {
  // The app moves the focus by itself after some actions: the bubble comes last. Not over a dialog.
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => document.querySelector('dialog[open]') || (button.value ?? root.value)?.focus({ preventScroll: true }))
  })
})
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div
    ref="root" role="dialog" aria-labelledby="tutorial-title" aria-describedby="tutorial-text" tabindex="-1"
    class="rounded-md border-2 border-magenta bg-paper p-4 text-ink shadow-xl outline-offset-0"
  >
    <p class="mb-1 text-xs text-ink-soft">{{ place }}</p>
    <h2 id="tutorial-title" class="mb-1 text-lg leading-tight font-bold">{{ step.title }}</h2>
    <div id="tutorial-text">
      <p v-for="x in step.text" :key="x" class="mb-2 leading-snug">{{ format(x, words) }}</p>
      <p v-if="step.keysHint" class="mb-2 text-sm text-ink-soft max-lg:hidden">{{ withKeys(step.keysHint, keys) }}</p>
    </div>
    <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
      <!-- A key still held from the bubble before must not go through this one. -->
      <button v-if="step.last" ref="button" type="button" class="btn-main px-4" @keydown.enter="$event.repeat && $event.preventDefault()" @click="emit('lesson')">{{ ui.tutorial.lesson }}</button>
      <button v-else-if="!step.until" ref="button" type="button" class="btn-main px-4" @keydown.enter="$event.repeat && $event.preventDefault()" @click="emit('next')">{{ ui.tutorial.next }}</button>
      <button type="button" class="link text-sm" @click="emit('leave')">{{ step.last ? ui.tutorial.home : ui.tutorial.leave }}</button>
    </div>
  </div>
</template>
