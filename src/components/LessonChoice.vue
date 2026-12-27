<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useAccount } from '../account/useAccount'
import { lessonGroups } from '../data/schema'
import { isEmpty, stateOf, type Review, type State } from '../progress/progress'
import { roleOf } from '../progress/role'
import { forgetProgress, useProgress } from '../progress/store'
import { everyLesson, lessonScenario } from '../exercise/lesson'
import { format, ui } from '../ui'

/** Every lesson, ready to look at: there is nothing else to choose. The list goes from the first one to see to the last one. */
const lesson = defineModel<string>({ required: true })
const emit = defineEmits<{ cards: [id: string, at?: number] }>()
/** The aircraft of the pilot. */
const props = defineProps<{ aircraft: string }>()
const { progress, unsent, entryOf } = useProgress()
const { account } = useAccount()
/** The shape tells the states apart without the colour, and the words say them. */
const signs: Record<State, string> = { none: '○', started: '◔', seen: '◑', retry: '↻', passed: '✓' }
const marks: Record<State, string> = { none: 'text-ink-soft', started: 'text-ink-soft', seen: 'text-ink', retry: 'font-bold text-bad', passed: 'font-bold text-good' }

/** The card of a result, if the lesson still has it. */
function cardOf({ lesson, step, message }: Review) {
  const of = everyLesson.find((x) => x.id === lesson)
  if (!of) return undefined
  const same = of.pauses.findIndex((x) => x.step === step && (x.message ?? 1) === message)
  const at = same >= 0 ? same : of.pauses.findIndex((x) => x.step === step)
  return at < 0 ? undefined : { lesson, at, title: lessonScenario(of, { aircraft: props.aircraft }).interpolate(of.pauses[at]!.title), of: of.title }
}
function standing(id: string) {
  const entry = entryOf(progress.value, id, roleOf(id))
  const state = stateOf(entry)
  const errors = entry.last?.errors ?? 0
  const text = state === 'retry' ? format(errors === 1 ? ui.progress.retryOne : ui.progress.retry, { n: errors }) : ui.progress.states[state]
  // Once done without a mistake, it stays known.
  const best = state === 'retry' && entry.best?.errors === 0 ? ui.progress.onceRight : ''
  return { state, text, best, review: state === 'retry' ? entry.last!.review.flatMap((x) => cardOf(x) ?? []) : [] }
}
const choices = computed(() => everyLesson.map((x, i) => ({ id: x.id, n: i + 1, group: x.group, title: x.title, summary: lessonScenario(x, { aircraft: props.aircraft }).interpolate(x.summary), ...standing(x.id) })))

const asks = ref(false)
const resetButton = ref<HTMLButtonElement>()
const cancelButton = ref<HTMLButtonElement>()
const legend = ref<HTMLElement>()
async function ask(now: boolean) {
  asks.value = now
  await nextTick()
  ;(now ? cancelButton : resetButton).value?.focus()
}
async function reset() {
  forgetProgress()
  asks.value = false
  await nextTick()
  // The button is gone with the progress.
  legend.value?.focus()
}
const groups = computed(() => lessonGroups.map((id) => ({ id, choices: choices.value.filter((x) => x.group === id) })))
</script>

<template>
  <fieldset class="mb-5">
    <legend ref="legend" tabindex="-1" class="mb-1 font-bold">{{ ui.lesson.legend }}</legend>
    <p class="mb-3 text-sm text-ink-soft">{{ ui.lesson.listHint }} {{ ui.progress.hint }}</p>
    <p v-if="unsent" role="status" class="mb-3 text-sm">{{ ui.progress.unsent }}</p>
    <div class="grid items-start gap-x-6 xl:grid-cols-2">
      <div v-for="group in groups" :key="group.id" role="group" :aria-labelledby="`lessons-${group.id}`" class="mb-3">
        <h3 :id="`lessons-${group.id}`" class="mb-1 text-sm font-bold text-ink-soft">{{ ui.lesson.groups[group.id] }}</h3>
        <!-- One box, two things to do: a button inside the label would choose the lesson too. -->
        <div v-for="{ id, n, title, summary, state, text, best, review } in group.choices" :key="id" class="mb-2 flex rounded-md border border-line hover:border-ink has-checked:border-ink has-checked:bg-desk">
          <div class="min-w-0 flex-1">
            <label class="flex cursor-pointer items-start gap-3 px-3 pt-2">
              <input v-model="lesson" type="radio" name="lesson" :value="id" :aria-describedby="`progress-${id}`" class="mt-1.5 size-4 shrink-0 accent-ink" />
              <span>
                <strong class="mr-2">{{ n }}. {{ title }}</strong>
                <span v-if="n === 1" class="inline-block rounded-sm border border-magenta px-1 text-xs font-bold text-magenta">{{ ui.lesson.first }}</span>
                <span class="block text-sm text-ink-soft">{{ summary }}</span>
              </span>
            </label>
            <!-- Under the label, not in it: its links must not choose the lesson. -->
            <div class="pr-3 pb-2 pl-10 text-sm">
              <p :id="`progress-${id}`" :class="marks[state]">
                <span aria-hidden="true" class="mr-1 inline-block w-4">{{ signs[state] }}</span>{{ text }}
                <span v-if="best" class="font-normal text-ink-soft">{{ best }}</span>
              </p>
              <p v-if="review.length" class="flex flex-wrap items-center gap-x-3">
                <span>{{ ui.progress.review }}</span>
                <button
                  v-for="card in review" :key="`${card.lesson} ${card.at}`" type="button" class="link min-h-8 text-left" :aria-label="format(ui.progress.reviewCard, { title: card.title, lesson: card.of })"
                  @click="emit('cards', card.lesson, card.at)"
                >
                  {{ card.title }}
                </button>
              </p>
            </div>
          </div>
          <button
            :id="`cards-${id}`" type="button" :aria-label="format(ui.lesson.seeCardsOf, { title })"
            class="w-16 shrink-0 rounded-r-md border-l border-line px-1 text-sm underline decoration-line underline-offset-4 hover:bg-desk hover:decoration-ink" @click="emit('cards', id)"
          >
            {{ ui.lesson.seeCards }}
          </button>
        </div>
      </div>
    </div>
    <template v-if="!isEmpty(progress)">
      <button v-if="!asks" ref="resetButton" type="button" class="link text-sm" @click="ask(true)">{{ ui.progress.reset }}</button>
      <div v-else role="group" :aria-label="ui.progress.reset" class="rounded-md border border-bad p-3">
        <p class="mb-3">{{ account ? ui.progress.resetAskAccount : ui.progress.resetAsk }}</p>
        <div class="flex flex-wrap gap-3">
          <button ref="cancelButton" type="button" class="btn-second" @click="ask(false)">{{ ui.account.cancel }}</button>
          <button type="button" class="btn-second border-bad text-bad" @click="reset">{{ ui.progress.resetYes }}</button>
        </div>
      </div>
    </template>
  </fieldset>
</template>
