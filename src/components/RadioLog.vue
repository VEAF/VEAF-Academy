<script setup lang="ts" generic="T extends Said">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Said } from '../exercise/session'
import { clock, ui } from '../ui'

const props = defineProps<{ lines: readonly T[] }>()
const emit = defineEmits<{ listen: [line: T] }>()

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
  <section class="flex min-h-28 flex-1 basis-28 flex-col border-t border-line max-lg:max-h-64" :aria-label="ui.log.title">
    <h3 class="px-4 pt-2 text-sm font-bold sm:px-5">{{ ui.log.title }}</h3>
    <!-- In the order of the keyboard, so that the arrows scroll it. -->
    <div ref="box" role="log" tabindex="0" :aria-label="ui.log.title" class="min-h-0 flex-1 overflow-y-auto px-4 pb-2 -outline-offset-2 sm:px-5" @scroll="onScroll($event.currentTarget as HTMLElement)">
      <p v-if="!lines.length" class="text-sm text-ink-soft">{{ ui.log.empty }}</p>
      <ol>
        <li v-for="(l, i) in lines" :key="i" class="border-l-4 py-1 pl-2 text-sm" :class="l.refused ? 'border-bad bg-bad-pale' : l.who === 'pilot' ? 'border-magenta' : 'border-line'">
          <span class="flex items-center gap-2">
            <span class="font-mono text-ink-soft">{{ clock(l.t) }}</span>
            <strong>{{ l.callsign ?? (l.who === 'tower' ? ui.tower : ui.you) }}</strong>
            <strong v-if="l.refused" class="text-bad">{{ ui.log.refused }}</strong>
            <button type="button" class="ml-auto min-h-6 underline decoration-line underline-offset-4 hover:decoration-ink" :aria-label="`${ui.listen} : ${l.text}`" @click="emit('listen', l)">{{ ui.listen }}</button>
          </span>
          {{ l.text }}
        </li>
      </ol>
    </div>
  </section>
</template>
