<script setup lang="ts">
import { computed, nextTick, ref, shallowRef } from 'vue'
import { soundOf, type Sound } from '../audio/lines'
import type { LessonPlace } from '../exercise/lesson'
import type { Transmission } from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import { ui } from '../ui'
import LessonCard from './LessonCard.vue'
import { cardsBeside } from './lessonCards'

/** One card of a lesson, over the exercise: the pilot closes it, and is back at their mistake. */
const props = defineProps<{
  /** The flight of the pilot. */
  scenario: Scenario
  /** They know the runway in use. */
  knows: boolean
  /** The flight is over: they may go to the lesson itself. */
  over: boolean
}>()
const emit = defineEmits<{ play: [sound: Sound]; lesson: [place: LessonPlace]; close: [] }>()
const dialog = ref<HTMLDialogElement>()
const place = shallowRef<LessonPlace>()
const turned = ref(false)
const seen = computed(() => {
  if (place.value?.card === undefined) return undefined
  const { cards, marks, ...rest } = cardsBeside(props.scenario, place.value.lesson, props.knows)
  return { ...rest, n: place.value.card + 1, card: cards[place.value.card]!, marked: marks[place.value.card]! }
})
async function open(wanted: LessonPlace) {
  place.value = wanted
  turned.value = false
  await nextTick()
  dialog.value?.showModal()
}
defineExpose({ open })
function closed() {
  place.value = undefined
  emit('close')
}
function whole() {
  const wanted = place.value
  // The focus goes back to the link first: the pilot finds it again after the lesson.
  dialog.value?.close()
  if (wanted) emit('lesson', wanted)
}
const listen = (said: Transmission) => seen.value && emit('play', soundOf(seen.value.scenario, said))
</script>

<template>
  <dialog
    ref="dialog" class="m-auto w-[min(25rem,calc(100%-1.5rem))] overflow-hidden rounded-md bg-paper p-4 text-ink backdrop:bg-ink/60"
    :aria-label="place?.lesson.title" @close="closed"
  >
    <template v-if="seen && place">
      <div class="mb-2 flex items-start justify-between gap-4">
        <p class="pt-2.5 text-sm text-ink-soft">{{ place.lesson.title }}</p>
        <button type="button" class="link" @click="dialog?.close()">{{ ui.close }}</button>
      </div>
      <LessonCard
        v-model:turned="turned" :scenario="seen.scenario" :card="seen.card" :n="seen.n" :circuit="seen.circuit" :marked="seen.marked" :example="seen.example" here
        class="h-[min(28rem,calc(100dvh-9rem))]" @listen="listen"
      />
      <button v-if="over" type="button" class="btn-second mt-4 w-full" @click="whole">{{ ui.lesson.seeWhole }}</button>
    </template>
  </dialog>
</template>
