<script setup lang="ts">
import { onMounted, shallowRef } from 'vue'
import { checkScenario } from '../scenario/draw'
import { LAST_NUMBER, type ScenarioFile } from '../scenario/format'
import { format, ui } from '../ui'
import { lastFlight, saveFile } from './scenarioFiles'
import ScenarioImport from './ScenarioImport.vue'
import type { Choices } from './useChoices'

/** The number of a flight, and the files: to fly the same situation again, or to give it to somebody. */
const props = defineProps<{ choices: Choices }>()
const emit = defineEmits<{ again: [flight: { file: ScenarioFile; number: number }]; prepare: [] }>()
const { number, numberIsWrong, loaded, file, pilot } = props.choices
const texts = ui.scenario

const me = () => ({ aircraft: pilot.aircraft, callsign: pilot.callsign.name })
const last = shallowRef<{ file: ScenarioFile; number: number }>()
onMounted(() => (last.value = lastFlight(me())))
const exportNow = () => saveFile({ ...file.value, ...(number.value.trim() && !numberIsWrong.value && !file.value.number && { number: Number(number.value) }) })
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
          <button v-if="last" type="button" class="link" @click="saveFile({ ...last.file, number: last.number })">{{ texts.exportLast }}</button>
          <button id="prepare-scenario" type="button" class="link" @click="emit('prepare')">{{ texts.prepare }}</button>
          <ScenarioImport :check="(x) => checkScenario(x, me())" @read="loaded = $event" />
        </div>
        <p class="mt-1 text-sm text-ink-soft">{{ texts.filesHint }}</p>
      </div>
    </div>
  </details>
</template>
