<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { LessonCard as Card } from '../exercise/lesson'
import type { Scenario } from '../exercise/scenario'
import type { Point } from '../sim/geo'
import { clamp } from '../sim/geo'
import { format, ui } from '../ui'
import LessonCard from './LessonCard.vue'

/** The cards of the lesson, piled up as it goes. Reading one again does not move the flight. */
const props = defineProps<{
  scenario: Scenario
  cards: readonly Card[]
  circuit: Point[]
  marks: readonly Point[][]
  /** The card of the flight now, from 0. */
  now: number
  /** The flight stands still for it. */
  explaining: boolean
}>()
const emit = defineEmits<{ listen: [card: Card]; review: [card: Card] }>()

const top = ref(props.now)
const turned = ref(false)
/** All the cards shown so far, even after a jump back. */
const last = ref(props.now)
/** The card that lands on the pile. */
const landing = ref<number>()

/** A new card shows its front for that long, then its explanation. */
const FRONT_MS = 1500
let turning: number | undefined
const stopTurning = () => clearTimeout(turning)
function show(i: number) {
  stopTurning()
  landing.value = undefined
  turned.value = false
  top.value = i
}
watch(() => [props.now, props.explaining] as const, ([now, explaining], before) => {
  last.value = Math.max(last.value, now)
  const moved = now !== before?.[0]
  if (!moved && !(explaining && !before[1])) return
  show(now)
  if (!explaining) return
  landing.value = now
  turning = window.setTimeout(() => (turned.value = true), FRONT_MS)
}, { immediate: true })
/** By hand: the card does not turn again on its own. */
function turn(side: boolean) {
  stopTurning()
  turned.value = side
}

const canGo = (by: number) => top.value + by === clamp(top.value + by, 0, last.value)
const go = (by: number) => void (canGo(by) && show(top.value + by))

/** A wheel gives many small moves for one gesture: one card at a time. */
const WHEEL_MS = 250
let wheelAt = 0
function onWheel(event: WheelEvent) {
  const by = Math.sign(event.deltaY)
  if (!by || event.ctrlKey) return
  const text = event.target instanceof Element ? event.target.closest('.scrolls') : null
  // A long explanation scrolls first. The gesture that ends it does not change the card.
  const room = text && (by > 0 ? text.scrollHeight - text.clientHeight - text.scrollTop : text.scrollTop)
  if (room && room > 1) return void (wheelAt = event.timeStamp)
  if (!canGo(by)) return
  event.preventDefault()
  const quiet = event.timeStamp - wheelAt > WHEEL_MS
  wheelAt = event.timeStamp
  if (quiet) go(by)
}
/** From anywhere on the page, but not from what already uses these keys. */
function onKey(event: KeyboardEvent) {
  const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
  if (!by || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || document.querySelector('dialog[open]')) return
  if (event.target instanceof Element && event.target.closest('input, select, textarea')) return
  event.preventDefault()
  go(by)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  stopTurning()
  window.removeEventListener('keydown', onKey)
})

/** The top of the pile, and the edges of what is under it. */
const UNDER = 3
const pile = computed(() => props.cards.map((card, i) => ({ card, i, depth: top.value - i })).filter((x) => x.depth >= 0 && x.depth <= UNDER))
</script>

<template>
  <section :aria-label="ui.lesson.cards" class="flex flex-col">
    <div class="pile relative min-h-0 flex-1" @wheel="onWheel">
      <div v-for="{ card, i, depth } in pile" :key="i" class="place" :class="{ landing: landing === i, under: depth > 0 }" :style="{ '--depth': depth, '--side': i % 2 ? 1 : -1, zIndex: UNDER - depth }" :inert="depth > 0">
        <LessonCard
          :scenario="scenario" :card="card" :n="i + 1" :circuit="circuit" :marked="marks[i]!" :here="explaining && now === i" :turned="depth === 0 && turned" class="h-full"
          @update:turned="turn" @listen="emit('listen', card)" @review="emit('review', card)"
        />
      </div>
    </div>
    <div class="flex items-center justify-center gap-4">
      <button type="button" class="step" :aria-label="ui.lesson.before" :title="ui.lesson.before" :disabled="!canGo(-1)" @click="go(-1)">◀</button>
      <span class="font-mono text-sm" aria-live="polite">{{ format(ui.lesson.place, { n: top + 1, total: cards.length }) }}</span>
      <button type="button" class="step" :aria-label="ui.lesson.after" :title="ui.lesson.after" :disabled="!canGo(1)" @click="go(1)">▶</button>
    </div>
  </section>
</template>

<style scoped>
.place {
  position: absolute;
  inset: 1.4rem 0.6rem 0.4rem;
  transform-origin: 50% 100%;
  transform: translateY(calc(var(--depth) * -0.4rem)) rotate(calc(var(--depth) * var(--side) * 0.9deg));
  transition: transform 0.4s;
}
.under { filter: brightness(calc(1 - var(--depth) * 0.04)); }
.landing { animation: land 0.45s ease-out; }
@keyframes land {
  from { opacity: 0; transform: translateY(-3rem) rotate(5deg) scale(1.08); }
}
.step { min-width: 2.75rem; min-height: 2.75rem; }
.step:disabled { cursor: default; opacity: 0.3; }
@media (prefers-reduced-motion: reduce) {
  .place { transform: translateY(calc(var(--depth) * -0.4rem)); transition: none; }
  .landing { animation: none; }
}
</style>
