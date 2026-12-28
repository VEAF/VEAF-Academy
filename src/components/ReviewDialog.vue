<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { lessons } from '../data'
import { keyOf, LARGEST_FILE, readReview, reviewOf, type Change } from '../review/format'
import { inList, standingOf } from '../review/places'
import { compare, useReview } from '../review/useReview'
import { format, ui } from '../ui'

/** The review of an instructor: how to do it, their changes, and the file that carries them. */
defineProps<{ /** Nothing flies: the app may go to a card. */ free: boolean }>()
const emit = defineEmits<{ see: [lesson: string, at: number] }>()
const texts = ui.review
const { on, changes, unsaved, listOpen, put, remove, clear } = useReview()
const dialog = ref<HTMLDialogElement>()
const heading = ref<HTMLElement>()
const answer = ref<{ text: string; bad?: boolean }>()
const asksClear = ref(false)
/** Read from a file, and waiting for the instructor: these would take the place of theirs. */
const waiting = shallowRef<ReturnType<typeof compare>>()
const incoming = ref('')

watch(listOpen, async (open) => {
  if (!open) return dialog.value?.close()
  answer.value = waiting.value = undefined
  asksClear.value = false
  await nextTick()
  dialog.value?.showModal()
}, { immediate: true, flush: 'post' })

const labels: Record<string, string> = texts.fields
const labelOf = (x: Change) => (x.kind === 'message' ? texts.message : (labels[x.field] ?? texts.fields.builds))
const rows = computed(() => (listOpen.value ? changes.value : []).map((x) => {
  const lesson = Object.hasOwn(lessons, x.lesson) ? lessons[x.lesson] : undefined
  const pause = lesson?.pauses[x.card - 1]
  const standing = standingOf(x)
  return {
    key: keyOf(x), change: x, standing, label: labelOf(x), hasCard: Boolean(pause),
    where: lesson && pause ? format(texts.where, { lesson: lesson.title, n: x.card, title: pause.title }) : x.lesson,
    // What is outdated may ask for a value that no longer exists.
    before: standing === 'outdated' ? x.before : inList(x, x.before),
    after: x.after === undefined ? undefined : standing === 'outdated' ? x.after : inList(x, x.after),
  }
}))

function download() {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(reviewOf(__COMMIT__, changes.value), undefined, 2)], { type: 'application/json' }))
  link.download = `relecture-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  // The browser may read it a little later.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  answer.value = { text: texts.downloaded }
}

let skipped = 0
async function open(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  answer.value = waiting.value = undefined
  const read = file.size > LARGEST_FILE * 3 ? ({ error: 'tooLarge' } as const) : readReview(await file.text().catch(() => ''))
  // The same file may be opened again.
  input.value = ''
  if ('error' in read) return void (answer.value = { text: texts.unreadable[read.error], bad: true })
  incoming.value = read.review.app
  skipped = read.skipped
  const found = compare(read.review.changes)
  if (found.clashing.length) waiting.value = found
  else take(found, false)
}
function take({ fresh, clashing, same }: ReturnType<typeof compare>, replaces: boolean) {
  const taken = [...fresh, ...(replaces ? clashing : [])]
  waiting.value = undefined
  put(taken)
  on.value = true
  answer.value = {
    text: [
      format(texts.imported, { n: taken.length, version: incoming.value }),
      ...(same.length ? [format(texts.importedSame, { n: same.length })] : []),
      ...(skipped ? [format(texts.importedSkipped, { n: skipped })] : []),
    ].join(' '),
    bad: skipped > 0,
  }
}
async function removeOne(change: Change) {
  remove(change)
  await nextTick()
  heading.value?.focus()
}
async function clearAll() {
  clear()
  asksClear.value = false
  answer.value = { text: texts.cleared }
  await nextTick()
  heading.value?.focus()
}
function see(x: Change) {
  on.value = true
  listOpen.value = false
  emit('see', x.lesson, x.card - 1)
}
</script>

<template>
  <dialog ref="dialog" class="m-auto max-h-[92dvh] w-[min(46rem,calc(100%-1.5rem))] overflow-y-auto rounded-md bg-paper p-5 text-ink backdrop:bg-ink/60 sm:p-7" aria-labelledby="review-title" @close="listOpen = false">
    <div class="mb-3 flex items-start justify-between gap-4">
      <h2 id="review-title" class="text-xl font-bold">{{ texts.title }}</h2>
      <button type="button" class="link" @click="listOpen = false">{{ ui.close }}</button>
    </div>
    <p class="mb-3">{{ texts.intro }}</p>
    <div class="mb-5 flex flex-wrap items-center gap-3">
      <button type="button" :class="on ? 'btn-second' : 'btn-main'" @click="on = !on">{{ on ? texts.stop : texts.start }}</button>
      <p role="status" class="text-sm">{{ on ? texts.isOn : texts.isOff }}</p>
    </div>
    <details class="mb-5 rounded-md bg-desk px-3 py-1" :open="!changes.length">
      <summary class="min-h-11 cursor-pointer py-2 font-bold">{{ texts.how }}</summary>
      <ol class="mb-2 list-decimal space-y-1 pl-6"><li v-for="x in texts.howSteps" :key="x">{{ format(x, { cards: ui.lesson.seeCards, download: texts.download }) }}</li></ol>
      <ul class="mb-2 list-disc space-y-1 pl-6 text-sm"><li v-for="x in texts.good" :key="x">{{ x }}</li></ul>
    </details>

    <h3 ref="heading" tabindex="-1" class="mb-2 font-bold">{{ format(texts.list, { n: changes.length }) }}</h3>
    <p v-if="!changes.length" class="mb-3 text-sm text-ink-soft">{{ texts.none }}</p>
    <p v-if="unsaved" role="alert" class="mb-3 text-sm text-bad">{{ texts.unsaved }}</p>
    <ul class="mb-4 grid gap-3">
      <li v-for="x in rows" :key="x.key" class="border-l-4 pl-3 text-sm" :class="x.standing === 'current' ? 'border-magenta' : 'border-line'">
        <p><strong>{{ x.label }}</strong> · {{ x.where }}</p>
        <p v-if="x.standing !== 'current'" class="font-bold">{{ texts.standing[x.standing] }}</p>
        <p><span class="text-ink-soft">{{ x.after === undefined ? texts.text : texts.before }}</span> {{ x.before }}</p>
        <p v-if="x.after !== undefined"><span class="text-ink-soft">{{ texts.after }}</span> <span class="bg-magenta-pale">{{ x.after }}</span></p>
        <p v-if="x.change.comment" class="whitespace-pre-line"><span class="text-ink-soft">{{ texts.commentLabel }}</span> {{ x.change.comment }}</p>
        <p class="flex gap-4">
          <button v-if="free && x.hasCard" type="button" class="link" :aria-label="`${texts.see} : ${x.where}`" @click="see(x.change)">{{ texts.see }}</button>
          <button type="button" class="link" :aria-label="`${texts.remove} : ${x.label}, ${x.where}`" @click="removeOne(x.change)">{{ texts.remove }}</button>
        </p>
      </li>
    </ul>

    <div v-if="waiting" role="alert" class="mb-4 rounded-md border border-magenta p-3">
      <p class="mb-3">{{ format(texts.clash, { n: waiting.clashing.length }) }}</p>
      <div class="flex flex-wrap gap-3">
        <button type="button" class="btn-second" @click="take(waiting, false)">{{ texts.keepMine }}</button>
        <button type="button" class="btn-second" @click="take(waiting, true)">{{ texts.takeTheirs }}</button>
      </div>
    </div>
    <p v-if="answer" role="status" class="mb-4 rounded-md px-3 py-2" :class="answer.bad ? 'bg-bad-pale text-bad' : 'bg-good-pale text-good'">{{ answer.text }}</p>

    <div class="flex flex-wrap items-center gap-3">
      <button v-if="changes.length" type="button" class="btn-main" @click="download">{{ texts.download }}</button>
      <label class="btn-second cursor-pointer focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-magenta">{{ texts.open }}<input type="file" accept=".json,application/json" class="sr-only" @change="open" /></label>
      <button v-if="changes.length && !asksClear" type="button" class="link text-sm" @click="asksClear = true">{{ texts.clear }}</button>
    </div>
    <div v-if="asksClear" role="group" :aria-label="texts.clear" class="mt-3 rounded-md border border-bad p-3">
      <p class="mb-3">{{ texts.clearAsk }}</p>
      <div class="flex flex-wrap gap-3">
        <button type="button" class="btn-second" @click="asksClear = false">{{ texts.cancel }}</button>
        <button type="button" class="btn-second border-bad text-bad" @click="clearAll">{{ texts.clearYes }}</button>
      </div>
    </div>
    <p v-if="changes.length" class="mt-3 text-sm">{{ texts.send }}</p>
  </dialog>
</template>
