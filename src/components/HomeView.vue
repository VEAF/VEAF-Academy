<script setup lang="ts">
import { airfields } from '../data'
import type { ScenarioFile } from '../scenario/format'
import { listeningFields } from '../scenario/listening'
import { tracingFields } from '../scenario/tracing'
import { format, ui } from '../ui'
import AidChoice from './AidChoice.vue'
import AircraftChoice from './AircraftChoice.vue'
import LibraryChoice from './LibraryChoice.vue'
import LessonChoice from './LessonChoice.vue'
import ParamChoice from './ParamChoice.vue'
import PlanChoice from './PlanChoice.vue'
import ScenarioSummary from './ScenarioSummary.vue'
import ScenarioTools from './ScenarioTools.vue'
import SituationChoice from './SituationChoice.vue'
import type { Choices } from './useChoices'

/** The home page. The slot is above the choices. */
const props = defineProps<{ choices: Choices; examBusy?: boolean; examTrouble?: string }>()
const emit = defineEmits<{ start: []; exam: []; account: []; again: [flight: { file: ScenarioFile; number: number }]; cards: [id: string, at?: number]; prepare: [file?: ScenarioFile] }>()
const { pilot, plan, aid, level, lessonId, role, example, loaded, isToDraw, canStart, library, heardField, heardControl, tracedField, tracedControl } = props.choices
const atRandom = { value: 'any' as const, text: ui.scenario.random }
const named = (fields: string[]) => [...fields.map((value) => ({ value, text: airfields[value]!.name })), atRandom]
const heardFields = named(listeningFields)
const tracedFields = named(tracingFields)
const heardControls = [...(['no', 'yes'] as const).map((value) => ({ value, text: ui.scenario.control[value] })), atRandom]
const seats = [...(['leader', 'wingman'] as const).map((value) => ({ value, text: ui.flight.roles[value] })), atRandom]
</script>

<template>
  <section class="mx-auto mt-3 max-w-xl rounded-md border border-line bg-paper p-5 sm:mt-4 sm:p-8 md:max-w-4xl xl:max-w-7xl">
    <slot></slot>
    <!-- The order of reading is also the one of the keyboard: what the pilot comes for, alone in the first column, then what it asks for. -->
    <div class="grid gap-x-8 md:grid-cols-2 xl:grid-cols-3">
      <div>
        <PlanChoice v-model="plan" :library="library.length > 0" />
        <AircraftChoice v-if="plan !== 'listen'" :exercise="example.exercise" :pilot="pilot" />
        <AidChoice v-if="plan === 'own' || plan === 'free' || plan === 'library'" v-model:aid="aid" v-model:level="level" />
      </div>
      <LessonChoice v-if="plan === 'lesson'" v-model="lessonId" :aircraft="pilot.aircraft" class="xl:col-span-2" @cards="(id, at) => emit('cards', id, at)" />
      <div v-else-if="plan === 'listen'" class="mb-5">
        <h2 class="mb-2 font-bold">{{ ui.listenOnly.which }}</h2>
        <ParamChoice v-model="heardField" class="mb-4" :label="ui.scenario.names.airfield" :options="heardFields" />
        <ParamChoice v-model="heardControl" class="mb-4" :label="ui.scenario.names.controlled" :options="heardControls" />
        <p>{{ ui.listenOnly.about }}</p>
      </div>
      <div v-else-if="plan === 'trace'" class="mb-5">
        <h2 class="mb-2 font-bold">{{ ui.tracing.which }}</h2>
        <ParamChoice v-model="tracedField" class="mb-4" :label="ui.scenario.names.airfield" :options="tracedFields" />
        <ParamChoice v-model="tracedControl" class="mb-4" :label="ui.scenario.names.controlled" :options="heardControls" />
        <p>{{ ui.tracing.about }}</p>
      </div>
      <div v-else-if="plan === 'library'" class="xl:col-span-2 xl:grid xl:grid-cols-2 xl:gap-x-8">
        <LibraryChoice :choices="choices" :exam-busy="examBusy" :exam-trouble="examTrouble" @exam="emit('exam')" @account="emit('account')" @prepare="emit('prepare')" />
      </div>
      <div v-else class="xl:col-span-2 xl:grid xl:grid-cols-[3fr_2fr] xl:gap-x-8">
        <div v-if="loaded" class="mb-5">
          <p class="text-sm text-ink-soft">{{ ui.scenario.loaded }}</p>
          <h2 class="mb-2 text-lg font-bold break-words">{{ loaded.title || ui.scenario.untitled }}</h2>
          <p v-if="loaded.about" class="mb-3 break-words">{{ loaded.about }}</p>
          <ScenarioSummary :file="loaded" />
          <div class="flex flex-wrap gap-x-4">
            <button id="edit-scenario" type="button" class="link" @click="emit('prepare', loaded)">{{ ui.scenario.edit }}</button>
            <button type="button" class="link" @click="loaded = undefined">{{ ui.scenario.close }}</button>
          </div>
        </div>
        <SituationChoice v-else-if="plan === 'own'" :choices="choices" />
        <div v-else class="mb-5">
          <h2 class="mb-2 font-bold">{{ ui.scenario.freeTitle }}</h2>
          <p class="mb-4">{{ ui.scenario.freeText }}</p>
          <ParamChoice v-model="role" :label="ui.flight.role" :options="seats" />
        </div>
        <div>
          <div v-if="plan === 'own' && !loaded" class="mb-5">
            <h2 class="mb-2 font-bold">{{ ui.flight.title }}</h2>
            <p v-if="isToDraw" class="mb-3">{{ ui.scenario.toDraw }}</p>
            <template v-else>
              <p v-for="p in example.texts.intro" :key="p" class="mb-3">{{ example.interpolate(p) }}</p>
              <p v-if="example.airfield.stationHint" class="mb-3">{{ format(ui.stationHint, { station: example.airfield.station, hint: example.airfield.stationHint.value }) }}</p>
            </template>
          </div>
          <ScenarioTools :choices="choices" @again="emit('again', $event)" @prepare="emit('prepare')" />
        </div>
      </div>
    </div>
    <!-- Always in sight, however many choices there are. -->
    <div class="sticky -bottom-px -mx-5 border-t border-line bg-paper px-5 py-3 sm:-mx-8 sm:px-8">
      <button type="button" data-tutorial="start" class="btn-main w-full disabled:opacity-50 sm:w-auto" :disabled="!canStart" @click="emit('start')">{{ ui.start }}</button>
    </div>
    <p class="mt-6 text-sm text-ink-soft">{{ ui.disclaimer }}</p>
  </section>
</template>
