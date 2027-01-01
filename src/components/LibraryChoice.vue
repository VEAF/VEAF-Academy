<script setup lang="ts">
import { computed } from 'vue'
import { useAccount } from '../account/useAccount'
import type { Exercise } from '../library/useLibrary'
import { describe } from '../scenario/describe'
import type { Name } from '../scenario/format'
import { format, ui } from '../ui'
import ExamOffer from './ExamOffer.vue'
import LinkButton from './LinkButton.vue'
import ScenarioSummary from './ScenarioSummary.vue'
import type { Choices } from './useChoices'

/** The exercises that the instructors have published. */
const props = defineProps<{ choices: Choices; examBusy?: boolean; examTrouble?: string }>()
const emit = defineEmits<{ prepare: []; exam: []; account: [] }>()
const { library, pickedId, picked, whyNot } = props.choices
const { account } = useAccount()
const texts = ui.library
const mainNames: Name[] = ['flight', 'airfield', 'aircraft']

const titleOf = (x: Exercise) => x.file?.title || ui.scenario.untitled
const authorOf = (x: Exercise) => (x.author === null ? texts.noAuthor : format(texts.by, { author: x.author }))
const list = computed(() => library.value.map((x) => ({
  id: x.id,
  title: titleOf(x),
  author: authorOf(x),
  what: x.file ? describe(x.file).filter((line) => mainNames.includes(line.name)).map((line) => line.value).join(' · ') : '',
  whyNot: whyNot(x),
  isExam: x.exam !== undefined,
})))
</script>

<template>
  <fieldset class="mb-5 min-w-0">
    <legend class="mb-2 font-bold">{{ texts.which }}</legend>
    <label v-for="x in list" :key="x.id" class="option">
      <input v-model="pickedId" type="radio" name="exercise" :value="x.id" :disabled="Boolean(x.whyNot)" class="mt-1.5 size-4 shrink-0 accent-ink" />
      <span class="min-w-0 break-words" :class="x.whyNot && 'text-ink-soft'">
        <strong>{{ x.title }}</strong>
        <span v-if="x.what" class="block text-sm">{{ x.what }}</span>
        <span class="block text-sm text-ink-soft">{{ x.author }}</span>
        <span v-if="x.isExam" class="block text-sm font-bold">{{ ui.exams.has }}</span>
        <span v-if="x.whyNot" class="block text-sm">{{ texts.notNow }} {{ x.whyNot }}</span>
      </span>
    </label>
  </fieldset>
  <div class="mb-5 min-w-0">
    <template v-if="picked?.file">
      <h2 class="mb-2 text-lg font-bold break-words">{{ titleOf(picked) }}</h2>
      <p v-if="picked.file.about" class="mb-3 break-words">{{ picked.file.about }}</p>
      <ScenarioSummary :file="picked.file" />
      <ExamOffer v-if="picked.exam" :exam="picked.exam" :busy="examBusy ?? false" :trouble="examTrouble ?? ''" :cannot="Boolean(whyNot(picked))" @take="emit('exam')" @account="emit('account')" />
      <p v-else-if="examTrouble" role="alert" class="my-3 rounded-md bg-bad-pale px-3 py-2 text-bad">{{ examTrouble }}</p>
      <div class="flex flex-wrap gap-x-4"><LinkButton :id="picked.id" :title="titleOf(picked)" /></div>
    </template>
    <p v-else>{{ examTrouble || texts.choose }}</p>
    <button v-if="account?.instructor" id="prepare-scenario" type="button" class="link" @click="emit('prepare')">{{ ui.scenario.prepare }}</button>
  </div>
</template>
