<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { LessonCard as Card } from '../exercise/lesson'
import type { Transmission } from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import type { Point } from '../sim/geo'
import { clamp } from '../sim/geo'
import { format, ui } from '../ui'
import LessonCard from './LessonCard.vue'
import { wheelCounter } from './wheel'

/** The cards of the lesson, piled up as it goes. Reading one again does not move the flight. */
const props = defineProps<{
  scenario: Scenario
  cards: readonly Card[]
  circuit: Point[]
  marks: readonly Point[][]
  /** The card of the flight now, from 0. */
  now: number
  /** The flight stands still for it. */
  explaining?: boolean
  /** Read beside a flight of the pilot: every card is there, and none has a moment to go to. */
  apart?: boolean
  example?: string
}>()
const emit = defineEmits<{ listen: [said: Transmission]; review: [card: Card] }>()

const top = ref(props.now)
const turned = ref(false)
/** All the cards shown so far, even after a jump back. */
const last = ref(props.apart ? props.cards.length - 1 : props.now)
/** The card that lands on the pile, until it is there. Firefox was seen to leave it leaning halfway: without the class, it is drawn again at its place. */
const landing = ref<number>()

/** A new card shows its front for that long, then its explanation. */
const FRONT_MS = 3500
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

/** The cards move as fast as the pilot goes through them: never slower than the next step. */
const MOVE_MS = { slow: 400, fast: 60 }
const moveMs = ref(MOVE_MS.slow)
let movedAt = -Infinity
const canGo = (by: number) => top.value + by === clamp(top.value + by, 0, last.value)
/** As far as the pile goes. */
function go(by: number) {
  const to = clamp(top.value + by, 0, last.value)
  if (to === top.value) return
  const now = performance.now()
  moveMs.value = clamp((now - movedAt) / Math.abs(by), MOVE_MS.fast, MOVE_MS.slow)
  movedAt = now
  show(to)
}

const cardsOfWheel = wheelCounter()
/** The gesture that ends a long explanation does not change the card at once. */
const TEXT_MS = 250
let textAt = -Infinity
function onWheel(event: WheelEvent) {
  if (!event.deltaY || event.ctrlKey) return
  const text = event.target instanceof Element ? event.target.closest('.scrolls') : null
  const room = text && (event.deltaY > 0 ? text.scrollHeight - text.clientHeight - text.scrollTop : text.scrollTop)
  if (room && room > 1) return void (textAt = event.timeStamp)
  // At both ends too: the page under the pile does not move.
  event.preventDefault()
  if (event.timeStamp - textAt > TEXT_MS) go(cardsOfWheel(event))
}
/** From anywhere on the page, but not from what already uses these keys. */
function onKey(event: KeyboardEvent) {
  const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
  if (!by || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || document.querySelector('dialog[open]')) return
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
  <!-- A card that lands or leans must not give the panel a scrollbar. Upwards, it may go over the edge. -->
  <section :aria-label="ui.lesson.cards" class="flex flex-col overflow-x-clip">
    <div class="pile relative min-h-0 flex-1" :style="{ '--move': `${moveMs}ms` }" @wheel="onWheel">
      <div v-for="{ card, i, depth } in pile" :key="i" class="place" :class="{ landing: landing === i, under: depth > 0 }" :style="{ '--depth': depth, '--side': i % 2 ? 1 : -1, zIndex: UNDER - depth }" :inert="depth > 0" @animationend.self="landing = undefined">
        <LessonCard
          :scenario="scenario" :card="card" :n="i + 1" :circuit="circuit" :marked="marks[i]!" :here="apart || (explaining && now === i)" :example="example" :turned="depth === 0 && turned" class="h-full"
          @update:turned="turn" @listen="emit('listen', $event)" @review="emit('review', card)"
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
  /* The room for the edges of the cards under it, which lean. */
  inset: 2.35rem 0.6rem 0.4rem;
  transform-origin: 50% 100%;
  transform: translateY(calc(var(--depth) * -0.4rem)) rotate(calc(var(--depth) * var(--side) * 0.9deg));
  transition: transform var(--move);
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
