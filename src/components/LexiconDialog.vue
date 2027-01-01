<script setup lang="ts">
import { computed, ref } from 'vue'
import { lexicon, sources } from '../data'
import { format, ui } from '../ui'
import { findInLexicon } from './lexicon'

/** The words that a beginner may not know, each with its source. */
const texts = ui.lexicon
/** While it is open, the flight waits. */
const isOpen = defineModel<boolean>('open', { required: true })
const dialog = ref<HTMLDialogElement>()
const search = ref('')
const found = computed(() => findInLexicon(lexicon, search.value))

/** Says whether there was something to close. The browser may tell it late: the flight does not wait for that. */
function close(): boolean {
  if (!dialog.value?.open) return false
  dialog.value.close()
  isOpen.value = false
  return true
}
defineExpose({
  open() {
    if (dialog.value?.open) return
    search.value = ''
    dialog.value?.showModal()
    isOpen.value = true
  },
  close,
})
</script>

<template>
  <dialog
    ref="dialog" class="m-auto h-[90dvh] w-[min(46rem,calc(100%-1.5rem))] overflow-y-auto rounded-md bg-paper p-5 text-ink backdrop:bg-ink/60 sm:p-7"
    aria-labelledby="lexicon-title" @close="isOpen = false"
  >
    <div class="mb-2 flex items-start justify-between gap-4">
      <h2 id="lexicon-title" class="text-xl font-bold">{{ texts.title }}</h2>
      <button type="button" class="link" @click="close">{{ ui.close }}</button>
    </div>
    <p class="mb-4">{{ texts.intro }}</p>
    <label class="mb-6 block">
      <span class="mb-1 block font-bold">{{ texts.search }}</span>
      <input v-model="search" type="search" autocomplete="off" class="min-h-11 w-full rounded-md border border-ink bg-paper px-3">
    </label>
    <p v-if="!found.length" role="status">{{ format(texts.none, { feedback: ui.feedback.title }) }}</p>

    <section v-for="group in found" :key="group.id" class="mb-6">
      <h3 class="mb-2 font-bold text-magenta">{{ texts.groups[group.id] }}</h3>
      <dl class="grid gap-3">
        <div v-for="x in group.entries" :key="x.term">
          <dt><strong>{{ x.term }}</strong><span v-if="x.stands" class="text-sm text-ink-soft" lang="en"> {{ x.stands }}</span></dt>
          <dd>{{ x.meaning }}</dd>
          <dd class="text-sm text-ink-soft">
            <template v-if="'toValidate' in x.ref"><strong class="text-magenta">{{ ui.toValidate }}.</strong> {{ x.ref.toValidate }}</template>
            <template v-else>
              <a v-if="sources[x.ref.source]?.url" :href="sources[x.ref.source]!.url" target="_blank" rel="noopener" class="underline">{{ sources[x.ref.source]!.title }}</a>
              <template v-else>{{ sources[x.ref.source]?.title }}</template>, {{ x.ref.where }}.<template v-if="x.ref.note"> {{ x.ref.note }}</template>
            </template>
          </dd>
        </div>
      </dl>
    </section>
  </dialog>
</template>
