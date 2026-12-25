<script setup lang="ts" generic="T extends Said">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Said } from '../exercise/session'
import { clock, ui } from '../ui'

const props = defineProps<{
  lines: readonly T[]
  /** Leaves the room to a list of sentences: the last messages only. */
  compact?: boolean
}>()
const emit = defineEmits<{ listen: [line: T] }>()

/** Said before the exercise began: the time would be negative. Afterwards, the others only talk after the first second. */
const isBefore = ({ who, t }: Said) => who === 'other' && t <= 0

const box = ref<HTMLElement>()
/** Whoever scrolls up to read again stays there, whatever is said meanwhile. */
let atEnd = true
const END_PX = 24
const onScroll = ({ scrollHeight, scrollTop, clientHeight }: HTMLElement) => (atEnd = scrollHeight - scrollTop - clientHeight < END_PX)
async function follow() {
  await nextTick()
  if (atEnd && box.value) box.value.scrollTop = box.value.scrollHeight
}
watch(() => props.lines, follow)
// The room changes too, when a list opens above or closes.
let sizes: ResizeObserver | undefined
onMounted(() => {
  sizes = new ResizeObserver(follow)
  sizes.observe(box.value!)
})
onBeforeUnmount(() => sizes?.disconnect())
</script>

<template>
  <section class="flex flex-1 flex-col border-t border-line" :class="compact ? 'min-h-14 basis-14 max-lg:max-h-32' : 'min-h-26 basis-26 max-lg:max-h-64'" :aria-label="ui.log.title">
    <h3 v-if="!compact" class="px-4 pt-2 text-sm font-bold sm:px-5">{{ ui.log.title }}</h3>
    <!-- In the order of the keyboard, so that the arrows scroll it. -->
    <div ref="box" role="log" tabindex="0" :aria-label="ui.log.title" class="min-h-0 flex-1 overflow-y-auto px-4 pb-2 -outline-offset-2 sm:px-5" @scroll="onScroll($event.currentTarget as HTMLElement)">
      <p v-if="!lines.length" class="text-sm text-ink-soft">{{ ui.log.empty }}</p>
      <p v-else-if="isBefore(lines[0]!)" class="text-sm text-ink-soft">{{ ui.log.before }}</p>
      <ol>
        <li v-for="(l, i) in lines" :key="i" class="border-l-4 py-1 pl-2 text-sm" :class="l.refused ? 'border-bad bg-bad-pale' : l.flight ? 'border-dashed border-zone bg-desk' : l.who === 'pilot' ? 'border-magenta' : 'border-line'">
          <span class="flex items-center gap-2">
            <span v-if="!isBefore(l)" class="font-mono text-ink-soft">{{ clock(l.t) }}</span>
            <strong>{{ l.callsign ?? (l.who === 'tower' ? ui.tower : ui.you) }}</strong>
            <span v-if="l.flight" class="rounded-sm border border-zone px-1 text-xs text-zone">{{ ui.log.flight }}</span>
            <strong v-if="l.refused" class="text-bad">{{ ui.log.refused }}</strong>
            <button type="button" class="ml-auto min-h-6 underline decoration-line underline-offset-4 hover:decoration-ink" :aria-label="`${ui.listen} : ${l.text}`" @click="emit('listen', l)">{{ ui.listen }}</button>
          </span>
          {{ l.text }}
        </li>
      </ol>
    </div>
  </section>
</template>
