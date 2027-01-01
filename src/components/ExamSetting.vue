<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { setExam } from '../account/client'
import { examLevels, isPercent, type Exam } from '../exam/format'
import { useLibrary, type Exercise } from '../library/useLibrary'
import { format, ui } from '../ui'
import { whyRefused } from './publishing'

/** The author makes an exam of an exercise that they have published, changes it, or drops it. */
const props = defineProps<{ exercise: Exercise; title: string }>()
const { load } = useLibrary()
const texts = ui.exams
const open = ref(false)
const level = ref<Exam['level']>()
/** Empty at first: the app advises no mark. */
const percent = ref<number | ''>('')
const busy = ref(false)
const trouble = ref('')
const button = ref<HTMLButtonElement>()
function begin() {
  level.value = props.exercise.exam?.level
  percent.value = props.exercise.exam?.percent ?? ''
  trouble.value = ''
  open.value = true
}
async function close() {
  open.value = false
  await nextTick()
  button.value?.focus()
}
async function save(exam?: Exam) {
  busy.value = true
  trouble.value = ''
  try {
    await setExam(props.exercise.id, exam)
    await load()
    await close()
  } catch (error) {
    trouble.value = whyRefused(error)
  } finally {
    busy.value = false
  }
}
const send = () => level.value && isPercent(percent.value) && save({ level: level.value, percent: percent.value })
const about = (action: string) => format(ui.scenario.editor.about, { action, title: props.title })
</script>

<template>
  <p v-if="exercise.exam" class="text-sm"><strong>{{ texts.name }}</strong> {{ format(texts.toPass, { percent: exercise.exam.percent }) }} {{ texts.talk[exercise.exam.level] }}</p>
  <button v-if="!open" ref="button" type="button" class="link" :aria-label="about(exercise.exam ? texts.change : texts.make)" @click="begin">{{ exercise.exam ? texts.change : texts.make }}</button>
  <form v-else class="my-2 grid gap-3 rounded-md border border-line p-3" @submit.prevent="send">
    <p class="text-sm text-ink-soft">{{ texts.makeHint }}</p>
    <label>
      <span class="mb-1 block font-bold">{{ texts.percent }}</span>
      <input v-model.number="percent" type="number" min="1" max="100" step="1" required class="field max-w-32" />
    </label>
    <fieldset>
      <legend class="mb-1 font-bold">{{ texts.level }}</legend>
      <label v-for="x in examLevels" :key="x" class="option">
        <input v-model="level" type="radio" :name="`exam-level-${exercise.id}`" :value="x" required class="mt-1.5 size-4 shrink-0 accent-ink" />
        <span>{{ texts.talk[x] }}</span>
      </label>
    </fieldset>
    <p v-if="trouble" role="alert" class="text-bad">{{ trouble }}</p>
    <div class="flex flex-wrap gap-3">
      <button type="submit" class="btn-second" :disabled="busy">{{ texts.save }}</button>
      <button type="button" class="btn-second" @click="close">{{ ui.library.cancel }}</button>
      <button v-if="exercise.exam" type="button" class="link text-bad" :disabled="busy" @click="save()">{{ texts.drop }}</button>
    </div>
  </form>
</template>
