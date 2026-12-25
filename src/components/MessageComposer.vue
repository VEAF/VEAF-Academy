<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Message } from '../exercise/live'
import { shuffled } from '../exercise/session'
import { keyOf, withKeys } from '../settings/keys'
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
  // `code` too: on a French keyboard, a digit of the top row needs the shift key.
  const digit = Number(/^(?:Digit|Numpad)(\d)$/.exec(event.code)?.[1] ?? NaN)
  // The digit 0 is the tenth one, as on the keyboard.
  const place = digit === 0 ? 9 : digit - 1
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
onMounted(() => {
  window.addEventListener('keydown', onKey)
  root.value?.focus({ preventScroll: true })
  root.value?.scrollIntoView({ block: 'nearest' })
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <section ref="root" tabindex="-1" class="outline-none max-lg:scroll-mb-20 max-lg:portrait:scroll-mt-[calc(30dvh+12rem)]" :aria-label="ui.talk.button">
    <p class="mb-2 font-bold">{{ level === 'choose' ? ui.talk.chooseHint : ui.talk.composeHint }}</p>

    <div v-if="level === 'choose'" class="grid gap-2">
      <button v-for="(p, i) in phrases" :key="p.text" type="button" class="choice flex gap-3" @click="emit('ready', p)">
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
          <kbd v-if="i < 10" class="digit mr-2">{{ (i + 1) % 10 }}</kbd>{{ label }}
        </button>
      </div>
      <!-- On a phone, just above the radio button: no need to scroll to send. -->
      <div class="flex gap-2 bg-paper max-lg:sticky max-lg:bottom-16 max-lg:py-2">
        <button type="button" class="btn-main flex-1 disabled:opacity-50" :disabled="busy || !chosen.length" @click="send">{{ ui.talk.send }}</button>
        <button type="button" class="btn-second px-3 disabled:opacity-50" :disabled="!chosen.length" @click="emit('ready', composed())">{{ ui.talk.keep }}</button>
        <button type="button" class="btn-second px-3" :disabled="!chosen.length" @click="chosen = []">{{ ui.talk.clear }}</button>
      </div>
    </template>
    <p class="mt-2 text-sm text-ink-soft">
      <!-- The space goes with the sentence: between two tags on their own lines, there would be none. -->
      <template v-if="!paused">{{ format(ui.talk.slow, { rate }) + ' ' }}</template>
      <span class="max-lg:hidden">{{ withKeys(level === 'choose' ? ui.talk.keys : ui.talk.keysCompose, keys) }}</span>
    </p>
  </section>
</template>
