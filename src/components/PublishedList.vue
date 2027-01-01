<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { withdrawExercise } from '../account/client'
import { useAccount } from '../account/useAccount'
import { useLibrary, type Exercise } from '../library/useLibrary'
import { format, ui } from '../ui'
import ExamSetting from './ExamSetting.vue'
import LinkButton from './LinkButton.vue'
import { whyRefused } from './publishing'

/** What the instructor has published. The administrator sees everything, to withdraw it if needed. */
const emit = defineEmits<{ edit: [exercise: Exercise] }>()
const { account } = useAccount()
const { exercises, load } = useLibrary()
const texts = ui.library
const list = computed(() => exercises.value.filter((x) => x.mine || account.value?.admin))
const titleOf = (x: Exercise) => x.file?.title || ui.scenario.untitled
const about = (action: string, x: Exercise) => format(ui.scenario.editor.about, { action, title: titleOf(x) })

const heading = ref<HTMLElement>()
const asks = ref<number>()
const busy = ref(false)
const said = ref('')
async function withdraw(x: Exercise) {
  busy.value = true
  try {
    await withdrawExercise(x.id)
    said.value = format(texts.withdrawn, { title: titleOf(x) })
  } catch (error) {
    said.value = whyRefused(error)
  }
  await load()
  busy.value = false
  asks.value = undefined
  // Its own button is gone.
  await nextTick()
  heading.value?.focus()
}
</script>

<template>
  <section class="mt-8">
    <h3 ref="heading" tabindex="-1" class="mb-1 font-bold">{{ texts.published }}</h3>
    <p class="mb-3 text-sm text-ink-soft">{{ texts.publishedHint }}</p>
    <p role="status" class="break-words" :class="said && 'mb-3'">{{ said }}</p>
    <p v-if="!list.length">{{ texts.nonePublished }}</p>
    <ul v-else class="border-t border-line">
      <li v-for="x in list" :key="x.id" class="border-b border-line py-3">
        <h4 class="font-bold break-words">{{ titleOf(x) }}</h4>
        <p v-if="!x.mine" class="text-sm text-ink-soft">{{ x.author === null ? texts.noAuthor : format(texts.by, { author: x.author }) }}</p>
        <p v-if="x.refused" class="text-sm break-words">{{ texts.notNow }} {{ x.refused }}</p>
        <div class="flex flex-wrap gap-x-4">
          <button v-if="x.mine && x.file" type="button" class="link" :aria-label="about(ui.scenario.editor.open, x)" @click="emit('edit', x)">{{ ui.scenario.editor.open }}</button>
          <LinkButton :id="x.id" :title="titleOf(x)" />
          <button v-if="asks !== x.id" type="button" class="link" :aria-label="about(texts.withdraw, x)" @click="asks = x.id">{{ texts.withdraw }}</button>
        </div>
        <ExamSetting v-if="x.mine && x.file" :exercise="x" :title="titleOf(x)" />
        <div v-if="asks === x.id" class="my-2 rounded-md border border-bad p-3">
          <p class="mb-3">{{ texts.withdrawAsk }}</p>
          <div class="flex gap-3">
            <button type="button" class="btn-second" @click="asks = undefined">{{ texts.cancel }}</button>
            <button type="button" class="btn-second border-bad text-bad" :disabled="busy" @click="withdraw(x)">{{ texts.withdraw }}</button>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>
