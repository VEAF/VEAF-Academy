<script setup lang="ts">
import { ref } from 'vue'
import ExerciseView from './components/ExerciseView.vue'
import SourcesDialog from './components/SourcesDialog.vue'
import { loadScenario } from './exercise/scenario'
import { ui } from './ui'

const scenario = loadScenario('tour-de-piste')
const started = ref(false)
const sourcesDialog = ref<InstanceType<typeof SourcesDialog>>()
</script>

<template>
  <header class="flex h-14 items-center justify-between px-3 sm:px-4">
    <h1 class="font-bold">VEAF-Academy</h1>
    <button type="button" class="link text-sm" @click="sourcesDialog?.open()">{{ ui.sources }}</button>
  </header>
  <main class="px-3 pb-3 sm:px-4 sm:pb-4">
    <ExerciseView v-if="started" :scenario="scenario" />
    <section v-else class="mx-auto mt-6 max-w-xl rounded-md border border-line bg-paper p-5 sm:mt-14 sm:p-8">
      <h2 class="mb-4 text-3xl font-bold">{{ scenario.texts.title }}</h2>
      <p v-for="p in scenario.texts.intro" :key="p" class="mb-3">{{ scenario.interpolate(p) }}</p>
      <button type="button" class="btn-main mt-3 w-full sm:w-auto" @click="started = true">{{ ui.start }}</button>
      <p class="mt-6 text-sm text-ink-soft">{{ ui.disclaimer }}</p>
    </section>
  </main>
  <SourcesDialog ref="sourcesDialog" :scenario="scenario" />
</template>
