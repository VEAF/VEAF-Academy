<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import { grouped, type Mark } from '../exercise/history'
import { clock, format, ui } from '../ui'
import { useSize } from './useSize'

/**
 * The messages and the mistakes of a time bar, around its handle, which is in the slot. Above: a red cross for a
 * mistake, a green triangle for what the pilot said. Below: a blue disc for what they heard.
 */
type Placed = Mark & { /** From 0 to 1, along the bar. */ at: number }
const props = defineProps<{ marks: Placed[]; canReview?: boolean }>()
const emit = defineEmits<{ review: [index: number] }>()

const { element, size } = useSize()
/** Marks closer than that share one button: a finger could not choose between them. */
const BUTTON_PX = 24
const kinds = ['error', 'sent', 'received'] as const
const looks = {
  error: { glyph: '×', size: 'text-lg', style: 'text-bad' },
  sent: { glyph: '▲', size: 'text-xs', style: 'text-good' },
  received: { glyph: '●', size: 'text-lg', style: 'text-zone' },
}

const whoOf = (said: NonNullable<Mark['said']>) => said.callsign ?? (said.who === 'tower' ? (said.magic ? ui.magic : ui.tower) : ui.you)
const nameOf = ({ kind, t, said }: Mark) => {
  const who = said && whoOf(said)
  return `${ui.marks[kind]}, ${clock(t)}${said ? `, ${who} : ${said.text}` : ''}`
}
const buttons = computed(() => {
  // Before the bar has its size, everything would be in one group.
  if (!size.width) return []
  const row = (below: boolean) =>
    grouped(props.marks.filter((x) => (x.kind === 'received') === below), BUTTON_PX / size.width).map((marks) => ({
      key: `${below}${marks[0]!.i}/${marks[0]!.t}`,
      below,
      marks,
      at: marks[0]!.at,
      shapes: kinds.flatMap((kind) => {
        const count = marks.filter((x) => x.kind === kind).length
        return count ? [{ kind, count }] : []
      }),
      label: marks.map((x) => nameOf(x) + (props.canReview && x.kind === 'error' ? ` (${format(ui.reviewError, { time: clock(x.t) })})` : '')).join(' ; '),
    }))
  return [...row(false), ...row(true)].sort((a, b) => a.at - b.at)
})
/** The mistakes, along the bar itself. */
const errors = computed(() => props.marks.filter((x) => x.kind === 'error'))

/** What the bubble shows. A touch gives no focus to a button on every device: a click opens it too. */
const open = ref<string>()
const opened = computed(() => buttons.value.find((x) => x.key === open.value))
/** One stop for the Tab key: the arrows go from a mark to the next one. */
const stop = ref<string>()
const stopKey = computed(() => (buttons.value.some((x) => x.key === stop.value) ? stop.value : buttons.value[0]?.key))
const list = useTemplateRef('list')
const show = (key: string) => (open.value = key)
const hide = (key?: string) => {
  if (key === undefined || open.value === key) open.value = undefined
}
function onFocus(key: string) {
  stop.value = key
  show(key)
}
function onKey(event: KeyboardEvent, index: number) {
  if (event.key === 'Escape') return hide()
  const to = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: buttons.value.length - 1 }[event.key]
  if (to === undefined) return
  event.preventDefault()
  list.value?.querySelectorAll('button')[to]?.focus()
}
/** The next mistake of this group, one at each click. */
let reviewed = -1
function onClick({ key, marks }: { key: string; marks: Mark[] }) {
  show(key)
  if (!props.canReview) return
  const wrong = marks.filter((x) => x.kind === 'error')
  const next = wrong.find((x) => x.i > reviewed) ?? wrong[0]
  if (!next) return
  reviewed = next.i
  emit('review', next.i)
}
const elsewhere = ({ target }: Event) => {
  if (!list.value?.contains(target as Node)) hide()
}
onMounted(() => document.addEventListener('pointerdown', elsewhere))
onBeforeUnmount(() => document.removeEventListener('pointerdown', elsewhere))
const percent = (at: number) => `${100 * at}%`
</script>

<template>
  <!-- The marks are around the handle, never on it: it stays easy to drag. -->
  <div class="relative py-6">
    <div class="relative h-6">
      <slot></slot>
      <div class="pointer-events-none absolute inset-x-2 inset-y-0">
        <span v-for="(x, n) in errors" :key="n" class="absolute top-0.5 h-5 w-1 -translate-x-1/2 rounded-sm bg-bad" :style="{ left: percent(x.at) }"></span>
      </div>
    </div>
    <div ref="element" class="pointer-events-none absolute inset-x-2 inset-y-0">
      <div ref="list" role="group" :aria-label="ui.marks.title">
        <button
          v-for="(b, index) in buttons" :key="b.key" type="button" :tabindex="b.key === stopKey ? 0 : -1" :aria-label="b.label"
          class="pointer-events-auto absolute flex h-6 min-w-6 -translate-x-1/2 items-center justify-center text-[11px] leading-none font-bold" :class="b.below ? 'bottom-0' : 'top-0'" :style="{ left: percent(b.at) }"
          @pointerenter="show(b.key)" @pointerleave="$event.pointerType === 'mouse' && hide(b.key)" @focus="onFocus(b.key)" @blur="hide(b.key)" @keydown="onKey($event, index)" @click="onClick(b)"
        >
          <span v-for="x in b.shapes" :key="x.kind" class="flex items-center" :class="looks[x.kind].style"><span :class="looks[x.kind].size">{{ looks[x.kind].glyph }}</span><template v-if="x.count > 1">{{ x.count }}</template></span>
        </button>
      </div>
      <!-- The name of the button says the same: the bubble is for the eyes. -->
      <div v-if="opened" aria-hidden="true" class="absolute inset-x-0 bottom-full z-20 mb-1 rounded-md border border-ink bg-paper px-3 py-1.5 text-sm shadow-lg sm:mx-auto sm:max-w-xl">
        <p v-for="(x, n) in opened.marks" :key="n" class="py-0.5">
          <span class="font-bold" :class="looks[x.kind].style"><span class="inline-block w-4 text-sm">{{ looks[x.kind].glyph }}</span>{{ ui.marks[x.kind] }}</span>
          <span class="mx-2 font-mono text-ink-soft">{{ clock(x.t) }}</span>
          <template v-if="x.said"><strong>{{ whoOf(x.said) }}</strong> {{ x.said.text }}</template>
        </p>
      </div>
    </div>
  </div>
</template>
