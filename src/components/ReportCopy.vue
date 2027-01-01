<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { ui } from '../ui'

/** Copies the report, for a pilot who shows it to an instructor on Discord. */
const props = defineProps<{ text: string }>()
const texts = ui.report.copy
const copied = ref<'yes' | 'refused'>()
const byHand = ref<HTMLTextAreaElement>()
watch(() => props.text, () => (copied.value = undefined))
async function copy() {
  try {
    await navigator.clipboard.writeText(props.text)
    copied.value = 'yes'
  } catch {
    // Refused by the browser: the whole text is there, selected.
    copied.value = 'refused'
    await nextTick()
    byHand.value?.select()
  }
}
</script>

<template>
  <div>
    <button type="button" class="btn-second w-full" @click="copy">{{ texts.button }}</button>
    <p v-if="copied === 'yes'" role="status" class="mt-2 rounded-md bg-good-pale px-3 py-2 text-sm text-good">{{ texts.done }}</p>
    <label v-if="copied === 'refused'" class="mt-2 block">
      <span class="mb-1 block text-sm">{{ texts.byHand }}</span>
      <textarea ref="byHand" class="field block py-2 text-sm" rows="6" readonly :value="text"></textarea>
    </label>
  </div>
</template>
