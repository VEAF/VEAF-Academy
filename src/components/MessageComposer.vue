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
const pool = computed(() => {
  const { labels, last = [] } = props.offer
  return [...shuffled(labels.filter((x) => !last.includes(x)), props.seed), ...last]
})

const { keys } = useSettings()
const root = ref<HTMLElement>()
/** The sentences to choose from. */
const list = ref<HTMLElement>()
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
  if (window.matchMedia('(min-width: 64rem)').matches) (list.value ?? root.value)?.scrollIntoView({ block: 'nearest' })
  // On a phone, the first one is right below the chart.
  else root.value?.scrollIntoView({ block: 'start' })
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <section ref="root" tabindex="-1" class="outline-none max-lg:scroll-mb-20 max-lg:portrait:scroll-mt-[calc(30dvh+18.5rem)]" :aria-label="ui.talk.button">
    <p class="mb-2 font-bold lg:mb-1" :class="level === 'choose' && 'lg:sr-only'">{{ level === 'choose' ? ui.talk.chooseHint : ui.talk.composeHint }}</p>

    <div v-if="level === 'choose'" ref="list" class="grid gap-2 lg:gap-1">
      <!-- Tighter on a computer: every sentence is in sight, without scrolling. -->
      <button v-for="(p, i) in phrases" :key="p.text" type="button" class="choice flex gap-3 lg:px-3 lg:py-1 lg:text-sm lg:leading-tight" @click="emit('ready', p)">
        <kbd class="digit">{{ i + 1 }}</kbd><span>{{ p.text }}</span>
      </button>
    </div>

    <template v-else>
      <ol :aria-label="ui.talk.empty" aria-live="polite" class="mb-3 flex min-h-14 flex-wrap items-center gap-1.5 rounded-md border-2 border-dashed border-line bg-desk p-2">
        <li v-if="!chosen.length" class="px-1 text-ink-soft">{{ ui.talk.empty }}</li>
        <li v-for="label in chosen" :key="label">
          <button type="button" class="tag border-magenta bg-magenta-pale" :aria-label="format(ui.talk.remove, { label })" @click="remove(label)">
            {{ label }}<span aria-hidden="true" class="ml-1.5 text-magenta">×</span>
          </button>
        </li>
      </ol>
      <div class="mb-3 flex flex-wrap gap-1.5">
        <button
          v-for="(label, i) in pool" :key="label" type="button" class="tag border-ink bg-paper hover:bg-desk disabled:border-line disabled:opacity-40"
          :class="chosen.includes(label) && 'max-lg:hidden'" :disabled="chosen.includes(label)" @click="add(label)"
        >
          <kbd class="digit mr-2">{{ keyName(placeKeys(keys)[i] ?? '') }}</kbd>{{ label }}
        </button>
      </div>
      <!-- « Envoyer » is the big button of the panel, always in sight. -->
      <div class="flex gap-2">
        <button type="button" class="btn-second px-3 disabled:opacity-50" :disabled="!chosen.length" @click="emit('ready', composed())">{{ ui.talk.keep }}</button>
        <button type="button" class="btn-second px-3 disabled:opacity-50" :disabled="!chosen.length" @click="chosen = []">{{ ui.talk.clear }}</button>
      </div>
    </template>
    <p class="mt-2 text-sm text-ink-soft">
      <!-- The space goes with the sentence: between two tags on their own lines, there would be none. -->
      <template v-if="!paused">{{ format(ui.talk.slow, { rate }) + ' ' }}</template>
      <span class="max-lg:hidden">{{ withKeys(level === 'choose' ? ui.talk.keys : ui.talk.keysCompose, keys) }}</span>
    </p>
  </section>
</template>
