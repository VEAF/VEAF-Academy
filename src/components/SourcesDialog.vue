<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { sources } from '../data'
import { sourceGroups, type SourceGroup } from '../exercise/sourceList'
import { format, ui } from '../ui'

/** The credits and the documents first. The two long lists have their own page, in the same window: a flight goes on behind. */
type Page = 'credits' | 'toValidate' | 'sourced'
const dialog = ref<HTMLDialogElement>()
const heading = ref<HTMLElement>()
/** Absent: closed, and nothing is in the page. */
const page = ref<Page>()
let groups: SourceGroup[] = []
const titles: Record<Page, string> = { credits: ui.sources, toValidate: ui.toValidate, sourced: ui.sourced }
const lists = [
  { page: 'toValidate', title: ui.toValidate, intro: ui.toValidateIntro, open: ui.toValidateOpen },
  { page: 'sourced', title: ui.sourced, intro: ui.sourcedIntro, open: ui.sourcedOpen },
] as const
const count = (kind: 'toValidate' | 'sourced') => groups.reduce((n, x) => n + x[kind].length, 0)
const shown = computed(() => {
  const kind = page.value
  if (!kind || kind === 'credits') return []
  return groups.filter((x) => x[kind].length).map((x) => ({
    title: x.title,
    list: kind === 'toValidate'
      ? x.toValidate.map(({ about, ref: r }) => ({ about, from: r.toValidate }))
      : x.sourced.map(({ about, ref: r }) => ({ about, from: `${sources[r.source]!.title}, ${r.where}${r.note ? `. ${r.note}` : ''}` })),
  }))
})

async function show(wanted: Page) {
  page.value = wanted
  await nextTick()
  dialog.value?.scrollTo(0, 0)
  heading.value?.focus({ preventScroll: true })
}
function open() {
  if (!groups.length) groups = sourceGroups()
  dialog.value?.showModal()
  void show('credits')
}
defineExpose({ open })
</script>

<template>
  <dialog
    ref="dialog" class="m-auto max-h-[90dvh] w-[min(46rem,calc(100%-1.5rem))] overflow-y-auto rounded-md bg-paper p-5 text-ink backdrop:bg-ink/60 sm:p-7"
    aria-labelledby="sources-title" @close="page = undefined"
  >
    <template v-if="page">
      <div class="mb-4 flex items-start justify-between gap-4">
        <h2 id="sources-title" ref="heading" tabindex="-1" class="text-xl font-bold" :class="page === 'toValidate' && 'text-magenta'">{{ titles[page] }}</h2>
        <button type="button" class="link" @click="dialog?.close()">{{ ui.close }}</button>
      </div>

      <template v-if="page === 'credits'">
        <p class="mb-6 font-bold">{{ ui.disclaimer }}</p>

        <h3 class="mb-2 font-bold">{{ ui.credits }}</h3>
        <ul class="mb-6 list-disc space-y-1 pl-5 text-sm">
          <li v-for="x in ui.creditsList" :key="x.name">
            <a :href="x.url" target="_blank" rel="noopener" class="font-bold underline">{{ x.name }}</a> : {{ x.text }}
          </li>
        </ul>

        <h3 class="mb-1 font-bold">{{ ui.documents }}</h3>
        <p class="mb-2">{{ ui.documentsIntro }}</p>
        <ul class="mb-6 list-disc space-y-1 pl-5 text-sm">
          <li v-for="(doc, id) in sources" :key="id">
            <a v-if="doc.url" :href="doc.url" target="_blank" rel="noopener" class="underline">{{ doc.title }}</a>
            <template v-else>{{ doc.title }}</template>. {{ doc.edition }}.
          </li>
        </ul>

        <section v-for="x in lists" :key="x.page" class="mb-6">
          <h3 class="mb-1 font-bold" :class="x.page === 'toValidate' && 'text-magenta'">{{ x.title }}</h3>
          <p class="mb-2">{{ x.intro }}</p>
          <button type="button" class="btn-second max-sm:w-full" @click="show(x.page)">{{ format(x.open, { n: count(x.page) }) }}</button>
        </section>
      </template>

      <template v-else>
        <p class="mb-2">{{ page === 'toValidate' ? ui.toValidateIntro : ui.sourcedIntro }}</p>
        <button type="button" class="link mb-3" @click="show('credits')">{{ ui.sourcesBack }}</button>
        <details v-for="x in shown" :key="`${page} ${x.title}`" class="mb-1 text-sm">
          <summary class="min-h-11 cursor-pointer py-2 text-base font-bold">{{ format(ui.sourcesCount, { title: x.title, n: x.list.length }) }}</summary>
          <ul class="mb-3 grid gap-2">
            <li v-for="(r, n) in x.list" :key="n" :class="page === 'toValidate' && 'border-l-4 border-magenta pl-3'">
              <strong>{{ r.about }}</strong><br />
              <span :class="page === 'sourced' && 'text-ink-soft'">{{ r.from }}</span>
            </li>
          </ul>
        </details>
      </template>
    </template>
  </dialog>
</template>
