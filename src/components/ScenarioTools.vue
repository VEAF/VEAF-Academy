<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import { kept, saveNow } from '../journal/store'
import { checkScenario } from '../scenario/draw'
import { fileNameOf, isNumber, LAST_NUMBER, LONGEST_FILE, readScenario, readScenarioText, Refused, writeScenario, type ScenarioFile } from '../scenario/format'
import { format, ui } from '../ui'
import type { Choices } from './useChoices'

/** The number of a flight, and the files: to fly the same situation again, or to give it to somebody. */
const props = defineProps<{ choices: Choices }>()
const emit = defineEmits<{ again: [flight: { file: ScenarioFile; number: number }] }>()
const { number, numberIsWrong, loaded, file, pilot } = props.choices
const texts = ui.scenario

const last = shallowRef<{ file: ScenarioFile; number: number }>()
onMounted(() => {
  // The journal is written once in a while: the flight that is just over too.
  saveNow()
  const draw = kept().find((x) => x.draw)?.draw
  try {
    // The app may have changed since.
    if (!draw || !isNumber(draw.number)) return
    const found = { file: readScenario(draw.scenario), number: draw.number }
    checkScenario(found.file, me())
    last.value = found
  } catch {
    // That flight cannot be made any more: it is not offered.
  }
})
const me = () => ({ aircraft: pilot.aircraft, callsign: pilot.callsign.name })

function save(scenario: ScenarioFile) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([writeScenario(scenario)], { type: 'application/json' }))
  link.download = fileNameOf(scenario)
  link.click()
  // The browser may read it a little later.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
const exportNow = () => save({ ...file.value, ...(number.value.trim() && !numberIsWrong.value && !file.value.number && { number: Number(number.value) }) })

const refused = ref('')
const input = ref<HTMLInputElement>()
async function open(event: Event) {
  const from = event.target as HTMLInputElement
  const chosen = from.files?.[0]
  // The same file again, once corrected, is another choice.
  refused.value = ''
  if (!chosen) return
  try {
    // Four bytes at most for a character: nobody reads a huge file to refuse it.
    const text = chosen.size > 4 * LONGEST_FILE ? ' '.repeat(LONGEST_FILE + 1) : await chosen.text()
    const scenario = readScenarioText(text)
    checkScenario(scenario, me())
    loaded.value = scenario
  } catch (error) {
    refused.value = error instanceof Refused ? error.message : texts.failed
  } finally {
    from.value = ''
  }
}
</script>

<template>
  <details class="mb-5 rounded-md border border-line px-3 py-1">
    <summary class="flex min-h-11 cursor-pointer items-center font-bold">{{ texts.more }}</summary>
    <div class="grid gap-4 pb-3">
      <label v-if="!file.number" class="block">
        <span class="mb-1 block font-bold">{{ texts.number }}</span>
        <input v-model="number" type="text" inputmode="numeric" autocomplete="off" maxlength="6" class="field" :aria-invalid="numberIsWrong" />
        <span v-if="numberIsWrong" role="alert" class="mt-1 block text-sm font-bold">{{ format(texts.numberWrong, { last: LAST_NUMBER }) }}</span>
        <span class="mt-1 block text-sm text-ink-soft">{{ texts.numberHint }}</span>
      </label>
      <div v-if="last">
        <button type="button" class="btn-second w-full" @click="emit('again', last)">{{ format(texts.last, { number: last.number }) }}</button>
        <p class="mt-1 text-sm text-ink-soft">{{ texts.lastHint }}</p>
      </div>
      <div>
        <div class="flex flex-wrap gap-x-4">
          <button type="button" class="link" @click="exportNow">{{ texts.export }}</button>
          <button v-if="last" type="button" class="link" @click="save({ ...last.file, number: last.number })">{{ texts.exportLast }}</button>
          <button type="button" class="link" @click="input?.click()">{{ texts.import }}</button>
        </div>
        <input ref="input" type="file" accept=".json,application/json" class="hidden" :aria-label="texts.import" @change="open" />
        <p v-if="refused" role="alert" class="mt-1 rounded-md border-2 border-magenta px-3 py-2 break-words">{{ refused }}</p>
        <p class="mt-1 text-sm text-ink-soft">{{ texts.filesHint }}</p>
      </div>
    </div>
  </details>
</template>
