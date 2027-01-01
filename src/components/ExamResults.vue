<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { readExams } from '../account/client'
import { readResults, type ExamResult } from '../exam/format'
import { format, ui } from '../ui'
import { whyRefused } from './publishing'

/** The results of the exams: those of the pilot, or those of everybody for an instructor. */
const props = defineProps<{ all: boolean }>()
const emit = defineEmits<{ close: [] }>()
const texts = ui.exams
const heading = ref<HTMLElement>()
const found = shallowRef<ReturnType<typeof readResults>>()
const trouble = ref('')
const wanted = ref('')
/** Without accents nor capitals: « Élan » is found with « elan ». */
const plain = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const list = computed(() => found.value?.results.filter((x) => plain(`${x.pilot} ${x.title}`).includes(plain(wanted.value.trim()))) ?? [])
const date = (x: string) => new Date(x).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
const colours: Record<ExamResult['state'], string> = { passed: 'text-good', failed: 'text-bad', unfinished: 'text-ink-soft' }

async function load() {
  trouble.value = ''
  try {
    found.value = readResults(await readExams(props.all))
  } catch (error) {
    trouble.value = whyRefused(error)
  }
}
onMounted(() => {
  window.scrollTo(0, 0)
  heading.value?.focus({ preventScroll: true })
  void load()
})
</script>

<template>
  <section class="mx-auto mt-3 max-w-3xl rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8">
    <h2 ref="heading" tabindex="-1" class="mb-4 text-2xl font-bold">{{ all ? texts.everybody : texts.mine }}</h2>
    <div v-if="trouble" role="alert" class="mb-4 rounded-md bg-bad-pale px-3 py-2 text-bad">
      {{ trouble }} <button type="button" class="link" @click="load">{{ texts.readAgain }}</button>
    </div>
    <p v-else-if="!found" role="status" class="mb-4">{{ ui.account.sending }}</p>
    <template v-if="found">
      <p v-if="all" class="mb-4 text-sm text-ink-soft">{{ texts.trust }}</p>
      <p v-if="!found.count" class="mb-5">{{ texts.none }}</p>
      <template v-else>
        <label v-if="all" class="mb-4 block"><span class="mb-1 block text-sm">{{ texts.search }}</span><input v-model="wanted" type="search" class="field" /></label>
        <p v-if="found.count > found.results.length" class="mb-3 text-sm">{{ format(texts.onlyLast, { shown: found.results.length, count: found.count }) }}</p>
        <p v-if="!list.length" role="status" class="mb-5">{{ texts.noMatch }}</p>
        <ul v-else class="mb-5 border-t border-line">
          <li v-for="x in list" :key="x.id" class="border-b border-line py-2">
            <p class="flex flex-wrap items-baseline justify-between gap-x-4">
              <strong class="min-w-0 break-words">{{ all ? `${x.pilot}, ${x.title}` : x.title }}</strong>
              <span class="font-bold" :class="colours[x.state]">{{ texts.states[x.state] }}</span>
            </p>
            <p v-if="x.right !== null" class="text-sm">{{ format(texts.mark, { right: x.right, total: x.total ?? 0 }) }} {{ format(texts.toPass, { percent: x.percent }) }} <template v-if="x.stopped">{{ texts.stoppedFails }}</template></p>
            <p class="text-sm text-ink-soft">{{ format(texts.details, { date: date(x.started), version: x.version, number: x.number }) }} {{ texts.talk[x.level] }}</p>
          </li>
        </ul>
      </template>
    </template>
    <button type="button" class="btn-main w-full sm:w-auto" @click="emit('close')">{{ ui.account.administration.back }}</button>
  </section>
</template>
