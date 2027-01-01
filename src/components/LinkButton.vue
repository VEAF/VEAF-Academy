<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { linkOf } from '../library/link'
import { format, ui } from '../ui'

/** Copies the link of an exercise, or shows it when the browser refuses. */
const props = defineProps<{ id: number; title: string }>()
const texts = ui.library
const copied = ref(false)
const shown = ref('')
const field = ref<HTMLInputElement>()
watch(() => props.id, () => {
  copied.value = false
  shown.value = ''
})
async function copy() {
  const link = linkOf(props.id)
  try {
    await navigator.clipboard.writeText(link)
    copied.value = true
  } catch {
    shown.value = link
    await nextTick()
    field.value?.focus()
  }
}
</script>

<template>
  <button type="button" class="link" :aria-label="format(ui.scenario.editor.about, { action: texts.copyLink, title })" @click="copy">{{ texts.copyLink }}</button>
  <span role="status" class="self-center text-sm text-good">{{ copied ? texts.linkCopied : '' }}</span>
  <input v-if="shown" ref="field" :value="shown" readonly class="field basis-full font-mono text-sm" :aria-label="texts.link" @focus="field?.select()" />
</template>
