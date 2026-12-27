<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import type { LessonCard as Card } from '../exercise/lesson'
import type { Transmission } from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import type { Point } from '../sim/geo'
import { ui } from '../ui'
import LessonCard from './LessonCard.vue'

/** All the cards of a lesson side by side: at its end, or from the menu. `here`: there is no flight to go back to. `at`: the card to read, from 0. */
const props = defineProps<{ scenario: Scenario; cards: readonly Card[]; circuit: Point[]; marks: readonly Point[][]; example?: string; here?: boolean; at?: number }>()
const emit = defineEmits<{ listen: [said: Transmission]; review: [card: Card] }>()
const turned = reactive(new Set<number>())
const turn = (i: number, side: boolean) => (side ? turned.add(i) : turned.delete(i))
const list = ref<HTMLElement>()
// The card asked for, seen from its back: the explanation is what the pilot comes to read.
onMounted(() => {
  if (props.at === undefined) return
  turned.add(props.at)
  const card = list.value?.children[props.at]
  card?.scrollIntoView({ block: 'center' })
  card?.querySelector<HTMLElement>('.side:not([inert]) .turner')?.focus({ preventScroll: true })
})
</script>

<template>
  <ol ref="list" :aria-label="ui.lesson.cards" class="grid grid-cols-[repeat(auto-fill,minmax(min(17rem,100%),1fr))] gap-3 p-3 lg:min-h-0 lg:flex-1 lg:overflow-x-hidden lg:overflow-y-auto">
    <li v-for="(card, i) in cards" :key="i" class="dealt h-80" :class="i === at && 'rounded-md ring-4 ring-magenta'" :style="{ '--i': i }">
      <LessonCard
        :scenario="scenario" :card="card" :n="i + 1" :circuit="circuit" :marked="marks[i]!" :turned="turned.has(i)" :example="example" :here="here" class="h-full"
        @update:turned="turn(i, $event)" @listen="emit('listen', $event)" @review="emit('review', card)"
      />
    </li>
  </ol>
</template>

<style scoped>
.dealt { animation: deal 0.4s ease-out backwards; animation-delay: calc(var(--i) * 40ms); }
@keyframes deal {
  from { opacity: 0; transform: translate(4rem, 2rem) rotate(8deg); }
}
@media (prefers-reduced-motion: reduce) {
  .dealt { animation: none; }
}
</style>
