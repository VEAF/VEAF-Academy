<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Message } from '../exercise/live'
import { shuffled } from '../exercise/session'
import { keyName, keyOf, placeKeys, placeOf, withKeys } from '../settings/keys'
import { useSettings } from '../settings/useSettings'
import { format, ui } from '../ui'

/** What the pilot can say: an announcement, or an answer to another aircraft. */
export interface Offer {
  sentences: Message[]
  labels: string[]
  /** Labels for the end of the list: always right, so nothing to look for. */
  last?: string[]
  compose: (parts: string[]) => Message
}
const props = defineProps<{
  offer: Offer
  level: 'choose' | 'compose'
  seed: number
  /** Somebody is talking: the message can be prepared, not sent. */
  busy: boolean
  /** Speed of time meanwhile. */
  rate: number
  /** The time is stopped: nothing to say about its speed. */
  paused?: boolean
}>()
/** `ready`: the sentence is kept, and time goes on. Nothing is said before `send`. */
const emit = defineEmits<{ ready: [message: Message]; send: [message: Message]; close: [] }>()
/** The labels already placed. Kept outside: the pilot may come back to them. */
const chosen = defineModel<string[]>('chosen', { required: true })

const phrases = computed(() => shuffled(props.offer.sentences, props.seed))
/** Nine sentences of two lines need all the room of a low screen. */
const many = computed(() => phrases.value.length > 7)
const pool = computed(() => {
  const { labels, last = [] } = props.offer
  return [...shuffled(labels.filter((x) => !last.includes(x)), props.seed), ...last]
})

const { keys } = useSettings()
const root = ref<HTMLElement>()
/** The sentences to choose from. */
const list = ref<HTMLElement>()
/** Below them: in sight too. */
const closing = ref<HTMLElement>()
const rate = computed(() => String(props.rate).replace('.', ','))

const add = (label: string) => (chosen.value = [...chosen.value, label])
const remove = (label: string) => (chosen.value = chosen.value.filter((x) => x !== label))
const toggle = (label: string) => (chosen.value.includes(label) ? remove(label) : add(label))
const composed = () => props.offer.compose(chosen.value)
function send() {
  if (chosen.value.length && !props.busy) emit('send', composed())
}

function onKey(event: KeyboardEvent) {
  if (event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]')) return
  const key = keyOf(event)
  // On a button, Enter already presses it.
  if (key === 'enter' && event.target instanceof HTMLButtonElement) return
  if (key === keys.close) {
    event.preventDefault()
    return emit('close')
  }
  const place = placeOf(event, keys)
  if (props.level === 'choose') {
    const phrase = phrases.value[place]
    if (phrase) emit('ready', phrase)
    return
  }
  const label = pool.value[place]
  if (label) toggle(label)
  else if (key === keys.undo) chosen.value = chosen.value.slice(0, -1)
  else if (key === keys.send) send()
  else return
  event.preventDefault()
}
onMounted(async () => {
  window.addEventListener('keydown', onKey)
  root.value?.focus({ preventScroll: true })
  // On a computer, the sentences matter more than the hint below them, and than what is above them when they are too long.
  // The rest of the panel makes room first: it would scroll too far.
  await nextTick()
  if (window.matchMedia('(min-width: 64rem)').matches) for (const x of [list.value ?? root.value, closing.value]) x?.scrollIntoView({ block: 'nearest' })
  // On a phone, the first one is right below the chart.
  else root.value?.scrollIntoView({ block: 'start' })
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <section ref="root" tabindex="-1" class="outline-none max-lg:scroll-mb-20 max-lg:portrait:scroll-mt-[calc(var(--display,0px)+0.75rem)]" :aria-label="ui.talk.button">
    <div class="mb-2 flex items-center justify-between gap-3 lg:mb-1" :class="level === 'choose' && 'lg:sr-only'">
      <p class="font-bold">{{ level === 'choose' ? ui.talk.chooseHint : ui.talk.composeHint }}</p>
      <!-- On a phone, the end of the sentences is far below. -->
      <button v-if="level === 'choose'" type="button" class="btn-second px-3 lg:hidden" @click="emit('close')">{{ ui.close }}</button>
    </div>

    <div v-if="level === 'choose'" ref="list" data-tutorial="sentences" class="grid gap-2" :class="many ? 'lg:gap-0.5' : 'lg:gap-1'">
      <!-- Tighter on a computer: every sentence is in sight, without scrolling. -->
      <button v-for="(p, i) in phrases" :key="p.text" type="button" class="choice flex gap-3 lg:px-3 lg:text-sm lg:leading-tight" :class="many ? 'lg:py-0.5' : 'lg:py-1'" @click="emit('ready', p)">
        <kbd class="digit">{{ i + 1 }}</kbd><span>{{ p.text }}</span>
      </button>
    </div>

    <template v-else>
      <div data-tutorial="labels">
        <ol :aria-label="ui.talk.empty" aria-live="polite" class="mb-3 flex min-h-14 flex-wrap lg:mb-2 lg:min-h-12 items-center gap-1.5 rounded-md border-2 border-dashed border-line bg-desk p-2">
          <li v-if="!chosen.length" class="px-1 text-ink-soft">{{ ui.talk.empty }}</li>
          <li v-for="label in chosen" :key="label">
            <button type="button" class="tag lg:min-h-9 lg:py-1 lg:text-sm border-magenta bg-magenta-pale" :aria-label="format(ui.talk.remove, { label })" @click="remove(label)">
              {{ label }}<span aria-hidden="true" class="ml-1.5 text-magenta">×</span>
            </button>
          </li>
        </ol>
        <div class="mb-3 flex flex-wrap gap-1.5 lg:mb-1">
          <button
            v-for="(label, i) in pool" :key="label" type="button" class="tag lg:min-h-9 lg:py-1 lg:text-sm border-ink bg-paper hover:bg-desk disabled:border-line disabled:opacity-40"
            :class="chosen.includes(label) && 'max-lg:hidden'" :disabled="chosen.includes(label)" @click="add(label)"
          >
            <kbd class="digit mr-2">{{ keyName(placeKeys(keys)[i] ?? '') }}</kbd>{{ label }}
          </button>
        </div>
      </div>
      <!-- All together, right below the labels, and always in sight. On a phone, only « Envoyer » and its neighbour stay, above the bar of the panel. -->
      <div class="buttons max-lg:contents lg:sticky lg:-bottom-2 lg:flex lg:flex-wrap lg:gap-1.5 lg:bg-paper lg:pt-1 lg:pb-2">
        <div class="flex gap-2 bg-paper max-lg:sticky max-lg:bottom-9 max-lg:py-2 lg:contents">
          <!-- It keeps the focus while somebody talks. -->
          <button type="button" data-tutorial="send-composed" class="btn-talk flex-1" :aria-disabled="busy || !chosen.length" @click="send">{{ ui.talk.send }}</button>
          <button type="button" class="btn-second disabled:opacity-50" :disabled="!chosen.length" @click="emit('ready', composed())">{{ ui.talk.keep }}</button>
        </div>
        <div class="flex gap-2 lg:contents">
          <button type="button" class="btn-second flex-1 disabled:opacity-50 lg:flex-none" :disabled="!chosen.length" @click="chosen = []">{{ ui.talk.clear }}</button>
          <button type="button" class="btn-second flex-1 lg:flex-none" @click="emit('close')">{{ ui.close }}</button>
        </div>
      </div>
    </template>
    <div class="mt-2 flex items-start justify-between gap-3 lg:mt-1">
      <p class="text-sm text-ink-soft">
        <!-- The space goes with the sentence: between two tags on their own lines, there would be none. -->
        <template v-if="!paused">{{ format(ui.talk.slow, { rate }) + ' ' }}</template>
        <span class="max-lg:hidden">{{ withKeys(level === 'choose' ? ui.talk.keys : ui.talk.keysCompose, keys) }}</span>
      </p>
      <button v-if="level === 'choose'" ref="closing" type="button" class="btn-second shrink-0 max-lg:hidden px-3 lg:min-h-9 lg:py-1" @click="emit('close')">{{ ui.close }}</button>
    </div>
  </section>
</template>

<style scoped>
/* Four buttons on one line, in the narrow panel of a computer. */
.buttons button {
  padding-inline: 0.5rem;
  white-space: nowrap;
}
@media (min-width: 64rem) {
  .buttons button {
    min-height: 2.5rem;
    padding-block: 0.375rem;
    font-size: 0.875rem;
  }
}
</style>
