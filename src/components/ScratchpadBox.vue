<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { opensScratchpad } from '../settings/keys'
import { ui } from '../ui'
import { useScratchpad } from './useScratchpad'

/** The free notes of the pilot, in a corner of the flight, like the mod of the same name in DCS. They never stop the flight: to write and read while flying is what the pilot learns here. */
const { text, open, left } = useScratchpad()
const field = ref<HTMLTextAreaElement>()
const MAX_LENGTH = 4000
const isWriting = () => field.value !== undefined && document.activeElement === field.value

async function write(at = text.value.length) {
  open.value = true
  await nextTick()
  field.value?.focus({ preventScroll: true })
  field.value?.setSelectionRange(at, at)
}
function erase() {
  text.value = ''
  void write()
}
// The button next to the pause opens it too.
watch(open, (now) => now && !isWriting() && void write())
function onKey(event: KeyboardEvent) {
  if (!opensScratchpad(event) || document.querySelector('dialog[open]')) return
  // Some browsers have their own use for it.
  event.preventDefault()
  if (event.repeat) return
  // Back to the flight: the notes stay there to be read.
  if (isWriting()) field.value!.blur()
  else void write()
}
/** What the pilot writes is not a key of the flight. */
function onWriting(event: KeyboardEvent) {
  if (opensScratchpad(event)) return
  event.stopPropagation()
  if (event.key !== 'Escape') return
  event.preventDefault()
  field.value?.blur()
}
/** The chart is made again when the runway in use changes: the pilot may be writing it down. */
const REMADE_MS = 500
onMounted(() => {
  window.addEventListener('keydown', onKey)
  if (left.value && performance.now() - left.value.when < REMADE_MS) void write(left.value.at)
  left.value = undefined
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  left.value = isWriting() ? { at: field.value!.selectionStart, when: performance.now() } : undefined
})
</script>

<template>
  <section :aria-label="ui.scratchpad.title" class="overflow-hidden rounded border border-line bg-white/90 text-sm focus-within:border-magenta" :class="open && 'lg:w-64'">
    <div class="flex items-stretch gap-1">
      <!-- `mousedown`: the notes keep the focus. -->
      <button type="button" class="min-h-11 flex-1 px-2 text-left font-bold hover:bg-white lg:min-h-8" :title="ui.scratchpad.write" @mousedown.prevent @click="write()">
        {{ ui.scratchpad.title }} <span v-if="!open" class="text-xs font-normal text-ink-soft max-lg:hidden">({{ ui.scratchpad.key }})</span>
      </button>
      <template v-if="open">
        <button v-if="text" type="button" class="link px-2" @mousedown.prevent @click="erase">{{ ui.scratchpad.erase }}</button>
        <button type="button" class="link px-2" @click="open = false">{{ ui.scratchpad.hide }}</button>
      </template>
    </div>
    <!-- 16 px on a phone: with less, some of them zoom on the page. -->
    <textarea
      v-if="open" ref="field" v-model="text" rows="5" :maxlength="MAX_LENGTH" :aria-label="ui.scratchpad.label" :placeholder="ui.scratchpad.placeholder" spellcheck="false" autocomplete="off"
      class="block w-full resize-none border-t border-line bg-transparent px-2 py-1 font-mono text-base leading-snug [scrollbar-width:thin] lg:text-sm" @keydown="onWriting"
    ></textarea>
  </section>
</template>
