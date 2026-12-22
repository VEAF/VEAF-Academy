<script setup lang="ts">
import { ref } from 'vue'
import ExerciseView from './components/ExerciseView.vue'
import LiveView from './components/LiveView.vue'
import ModeChoice from './components/ModeChoice.vue'
import SourcesDialog from './components/SourcesDialog.vue'
import { useStored } from './components/useStored'
import { loadScenario } from './exercise/scenario'
import { ui } from './ui'

const scenario = loadScenario('tour-de-piste')
const started = ref(false)
const mode = useStored('mode', ['steps', 'live'])
const goal = useStored('goal', ['practice', 'exam'])
const level = useStored('level', ['choose', 'compose'])
const sourcesDialog = ref<InstanceType<typeof SourcesDialog>>()
</script>

<template>
  <header class="flex h-14 items-center justify-between px-3 sm:px-4">
    <h1 class="font-bold">VEAF-Academy</h1>
    <div class="flex gap-4 text-sm">
      <button v-if="started" type="button" class="link" @click="started = false"><span class="max-sm:hidden">{{ ui.changeMode }}</span><span class="sm:hidden">{{ ui.changeModeShort }}</span></button>
      <button type="button" class="link" @click="sourcesDialog?.open()"><span class="max-sm:hidden">{{ ui.sources }}</span><span class="sm:hidden">{{ ui.sourcesShort }}</span></button>
    </div>
  </header>
  <main class="px-3 pb-3 sm:px-4 sm:pb-4">
    <ExerciseView v-if="started && mode === 'steps'" :scenario="scenario" />
    <LiveView v-else-if="started" :scenario="scenario" :exam="goal === 'exam'" :level="level" />
    <section v-else class="mx-auto mt-3 max-w-xl rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8">
      <h2 class="mb-4 text-3xl font-bold">{{ scenario.texts.title }}</h2>
      <p v-for="p in scenario.texts.intro" :key="p" class="mb-3">{{ scenario.interpolate(p) }}</p>
      <ModeChoice v-model:mode="mode" v-model:goal="goal" v-model:level="level" />
      <button type="button" class="btn-main w-full sm:w-auto" @click="started = true">{{ ui.start }}</button>
      <p class="mt-6 text-sm text-ink-soft">{{ ui.disclaimer }}</p>
    </section>
  </main>
  <SourcesDialog ref="sourcesDialog" :scenario="scenario" />
</template>
