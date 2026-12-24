<script setup lang="ts">
import { ref } from 'vue'
import { exerciseTexts, sources } from '../data'
import { lessonRefs } from '../exercise/lesson'
import { allRefs } from '../exercise/refs'
import { exerciseIds, loadScenario } from '../exercise/scenario'
import { ui } from '../ui'

const dialog = ref<HTMLDialogElement>()
defineExpose({ open: () => dialog.value?.showModal() })

/** Never the weather of the flight in progress: the sentences are those of the first runway. */
const parts = exerciseIds.map((id) => {
  const refs = [...allRefs(loadScenario(id)), ...lessonRefs(id)]
  return {
    id,
    title: exerciseTexts[id]!.title,
    toValidate: refs.flatMap(({ about, ref: r }) => ('toValidate' in r ? [{ about, why: r.toValidate }] : [])),
    sourced: refs.flatMap(({ about, ref: r }) => ('source' in r ? [{ about, ...r }] : [])),
  }
})
const used = Object.entries(sources).filter(([id]) => parts.some((x) => x.sourced.some((r) => r.source === id)))
</script>

<template>
  <dialog
    ref="dialog" class="m-auto max-h-[90dvh] w-[min(46rem,calc(100%-1.5rem))] overflow-y-auto rounded-md bg-paper p-5 text-ink backdrop:bg-ink/60 sm:p-7"
    aria-labelledby="sources-title"
  >
    <div class="mb-4 flex items-start justify-between gap-4">
      <h2 id="sources-title" class="text-xl font-bold">{{ ui.sources }}</h2>
      <button type="button" class="link" @click="dialog?.close()">{{ ui.close }}</button>
    </div>
    <p class="mb-6 font-bold">{{ ui.disclaimer }}</p>

    <h3 class="mb-1 font-bold text-magenta">{{ ui.toValidate }}</h3>
    <p class="mb-2">{{ ui.toValidateIntro }}</p>
    <details v-for="(x, i) in parts" :key="x.id" class="mb-3 text-sm" :open="!i">
      <summary class="min-h-11 cursor-pointer py-2 text-base font-bold">{{ x.title }}</summary>
      <ul class="grid gap-2">
        <li v-for="(r, n) in x.toValidate" :key="n" class="border-l-4 border-magenta pl-3">
          <strong>{{ r.about }}</strong><br />{{ r.why }}
        </li>
      </ul>
    </details>

    <h3 class="mb-2 mt-6 font-bold">{{ ui.documents }}</h3>
    <ul class="mb-6 list-disc pl-5 text-sm">
      <li v-for="[id, doc] in used" :key="id">
        <a v-if="doc.url" :href="doc.url" target="_blank" rel="noopener" class="underline">{{ doc.title }}</a>
        <template v-else>{{ doc.title }}</template>. {{ doc.edition }}.
      </li>
    </ul>

    <h3 class="mb-2 font-bold">{{ ui.credits }}</h3>
    <ul class="mb-6 list-disc pl-5 text-sm">
      <li v-for="line in ui.creditsLines" :key="line">{{ line }}</li>
    </ul>

    <h3 class="mb-1 font-bold">{{ ui.sourced }}</h3>
    <details v-for="x in parts" :key="x.id" class="text-sm">
      <summary class="min-h-11 cursor-pointer py-2 text-base font-bold">{{ x.title }}</summary>
      <ul class="mb-3 grid gap-2">
        <li v-for="(r, n) in x.sourced" :key="n">
          {{ r.about }}<br />
          <span class="text-ink-soft">{{ sources[r.source]?.title }}, {{ r.where }}<template v-if="r.note">. {{ r.note }}</template></span>
        </li>
      </ul>
    </details>
  </dialog>
</template>
