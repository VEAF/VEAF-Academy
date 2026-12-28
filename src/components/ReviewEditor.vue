<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { fromWritten, LONGEST_COMMENT, LONGEST_TEXT, toWrite, unknownIn, type Words } from '../review/format'
import { useReview, type Asked } from '../review/useReview'
import { format, ui } from '../ui'

/** Where an instructor writes: the texts of one place, and a comment. Nothing changes before they keep it. */
const texts = ui.review
const { asked, unsaved, changeOf, write } = useReview()
const dialog = ref<HTMLDialogElement>()
/** What the window is about: it stays while the window closes. */
const now = shallowRef<Asked>()
const written = ref<string[]>([])
const comment = ref('')
const conditions: Record<string, string> = texts.conditions
const wordsOf = (value: Words['value']): Words => ({ value, condition: (name) => conditions[name] ?? name })

const changesOf = (x: Asked) => x.texts.map(({ piece }) => changeOf(piece.place, piece.raw, x))
watch(asked, async (x) => {
  if (!x) return dialog.value?.close()
  now.value = x
  const before = changesOf(x)
  written.value = x.texts.map(({ piece }, i) => toWrite(before[i]?.before === piece.raw ? (before[i].after ?? piece.raw) : piece.raw, wordsOf(piece.value)))
  comment.value = before.find((y) => y?.comment)?.comment ?? ''
  await nextTick()
  if (!dialog.value?.open) dialog.value?.showModal()
})
function close() {
  dialog.value?.close()
}

const fields = computed(() => (now.value?.texts ?? []).map(({ label, piece }, i) => {
  const words = wordsOf(piece.value)
  const after = fromWritten(piece.raw, written.value[i] ?? '', words)
  const unknown = unknownIn(piece.raw, after)
  return { label, piece, after, original: toWrite(piece.raw, words), problem: !after ? texts.empty : unknown ? format(texts.unknown, { word: unknown }) : after.length > LONGEST_TEXT ? texts.tooLong : undefined, changed: after !== piece.raw }
}))
const hasValues = computed(() => fields.value.some((x) => /[{[]/.test(x.piece.raw)))
/** The app says « on » where the text has « je ». */
const saysWe = computed(() => fields.value.some((x) => x.piece.place.kind === 'message' && /\bj[e']/i.test(x.piece.raw) && !/\bj[e']/i.test(x.piece.render(x.piece.raw))))
const ready = computed(() => fields.value.every((x) => !x.problem))
function keep() {
  if (!now.value || !ready.value) return
  write(now.value, fields.value.map((x) => x.after), comment.value)
  close()
}
</script>

<template>
  <!-- The keys of the app are for the flight: they stay in the window. -->
  <dialog ref="dialog" class="m-auto max-h-[92dvh] w-[min(38rem,calc(100%-1.5rem))] overflow-y-auto rounded-md bg-paper p-5 text-ink backdrop:bg-ink/60" aria-labelledby="review-editor-title" @close="asked = undefined" @keydown.stop>
    <form v-if="now" class="grid gap-3" @submit.prevent="keep">
      <h2 id="review-editor-title" class="text-xl font-bold">{{ now.title }}</h2>
      <p v-if="now.spoken" class="text-sm">{{ texts.spokenHint }}</p>
      <p v-if="hasValues" class="rounded-md bg-desk px-3 py-2 text-sm">{{ texts.valuesHint }}</p>
      <p v-if="saysWe" class="text-sm">{{ texts.weHint }}</p>
      <div v-for="(x, i) in fields" :key="i">
        <label>
          <span class="mb-1 block font-bold">{{ x.label }}</span>
          <textarea v-model="written[i]" class="field block py-2" :rows="x.original.length > 60 ? 4 : 1" spellcheck="true" :maxlength="LONGEST_TEXT" :aria-invalid="Boolean(x.problem)" :aria-describedby="`review-see-${i}`"></textarea>
        </label>
        <div :id="`review-see-${i}`">
          <p v-if="x.problem" class="mt-1 text-sm text-bad">{{ x.problem }}</p>
          <template v-else-if="x.changed">
            <p class="mt-1 text-sm">{{ texts.preview }} <span class="bg-magenta-pale">{{ x.piece.render(x.after) }}</span></p>
            <button type="button" class="link text-sm" @click="written[i] = x.original">{{ texts.original }}</button>
          </template>
        </div>
      </div>
      <label>
        <span class="mb-1 block font-bold">{{ texts.comment }}</span>
        <textarea v-model="comment" class="field block py-2" rows="2" spellcheck="true" :maxlength="LONGEST_COMMENT"></textarea>
      </label>
      <p v-if="unsaved" role="alert" class="text-sm text-bad">{{ texts.unsaved }}</p>
      <div class="flex flex-wrap gap-3">
        <button type="submit" class="btn-main flex-1" :disabled="!ready" :class="!ready && 'cursor-default opacity-50'">{{ texts.keep }}</button>
        <button type="button" class="btn-second flex-1" @click="close">{{ texts.cancel }}</button>
      </div>
    </form>
  </dialog>
</template>
