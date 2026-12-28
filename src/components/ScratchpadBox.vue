<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { opensScratchpad } from '../settings/keys'
import { ui } from '../ui'
import { useScratchpad } from './useScratchpad'
import { useStored } from './useStored'

/** The free notes of the pilot, in a corner of the flight, like the mod of the same name in DCS. `ready`: the flight waits, so they may be written at once. `goesOn`: writing does not stop the flight. */
const props = defineProps<{ ready?: boolean; goesOn?: boolean }>()
const writing = defineModel<boolean>('writing', { required: true })
const text = useScratchpad()
const shown = useStored('scratchpad-shown', ['on', 'off'])
const field = ref<HTMLTextAreaElement>()
const editable = computed(() => writing.value || Boolean(props.ready))
const visible = computed(() => editable.value || (text.value !== '' && shown.value === 'on'))
const MAX_LENGTH = 4000

async function toTheField() {
  await nextTick()
  field.value?.focus({ preventScroll: true })
  field.value?.setSelectionRange(text.value.length, text.value.length)
}
const open = () => (writing.value = true)
function erase() {
  text.value = ''
  void toTheField()
}
// The button next to the pause opens it too.
watch(writing, (now) => {
  if (!now) return field.value?.blur()
  shown.value = 'on'
  // A click in the notes keeps its place.
  if (!field.value || document.activeElement !== field.value) void toTheField()
})
function onKey(event: KeyboardEvent) {
  if (!opensScratchpad(event) || document.querySelector('dialog[open]')) return
  // Some browsers have their own use for it.
  event.preventDefault()
  if (event.repeat) return
  if (writing.value) writing.value = false
  else open()
}
/** What the pilot writes is not a key of the flight. */
function onWriting(event: KeyboardEvent) {
  if (!editable.value || opensScratchpad(event)) return
  event.stopPropagation()
  if (event.key !== 'Escape') return
  event.preventDefault()
  writing.value = false
  field.value?.blur()
}
onMounted(() => {
  window.addEventListener('keydown', onKey)
  // The chart is made again when the runway in use changes: the pilot may be writing it down.
  if (writing.value) void toTheField()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <section :aria-label="ui.scratchpad.title" class="overflow-hidden rounded border bg-white/90 text-sm" :class="[writing ? 'border-magenta' : 'border-line', visible && 'lg:w-64']">
    <div class="flex items-stretch gap-1">
      <button type="button" class="min-h-11 flex-1 px-2 text-left font-bold hover:bg-white lg:min-h-8" :aria-expanded="writing" :title="ui.scratchpad.open" @click="writing ? (writing = false) : open()">
        {{ ui.scratchpad.title }} <span v-if="!editable" class="text-xs font-normal text-ink-soft max-lg:hidden">({{ ui.scratchpad.key }})</span>
      </button>
      <button v-if="editable && text" type="button" class="link px-2" @click="erase">{{ ui.scratchpad.erase }}</button>
      <button v-if="writing" type="button" class="link px-2" @click="writing = false">{{ ui.scratchpad.close }}</button>
      <button v-else-if="visible && !editable" type="button" class="link px-2" @click="shown = 'off'">{{ ui.scratchpad.hide }}</button>
    </div>
    <p v-if="writing && goesOn" role="status" class="px-2 pb-1 text-xs">{{ ui.scratchpad.goesOn }}</p>
    <!-- 16 px on a phone: with less, some of them zoom on the page. -->
    <textarea
      v-if="visible" ref="field" v-model="text" :readonly="!editable" :rows="editable ? 7 : 4" :maxlength="MAX_LENGTH" :aria-label="ui.scratchpad.label" :placeholder="ui.scratchpad.placeholder" spellcheck="false" autocomplete="off"
      class="block w-full resize-none border-t border-line bg-transparent px-2 py-1 font-mono text-base leading-snug [scrollbar-width:thin] lg:text-sm" :class="!editable && 'cursor-pointer'"
      @keydown="onWriting" @focus="ready && (writing = true)" @click="writing || open()"
    ></textarea>
  </section>
</template>
