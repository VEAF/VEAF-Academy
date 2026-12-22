<script setup lang="ts">
import { computed, ref } from 'vue'
import { sources } from '../data'
import { allRefs } from '../exercise/refs'
import type { Scenario } from '../exercise/scenario'
import { ui } from '../ui'

const props = defineProps<{ scenario: Scenario }>()
const dialog = ref<HTMLDialogElement>()
defineExpose({ open: () => dialog.value?.showModal() })

const refs = computed(() => allRefs(props.scenario))
const toValidate = computed(() => refs.value.flatMap(({ about, ref: r }) => ('toValidate' in r ? [{ about, why: r.toValidate }] : [])))
const sourced = computed(() => refs.value.flatMap(({ about, ref: r }) => ('source' in r ? [{ about, ...r }] : [])))
const used = computed(() => Object.entries(sources).filter(([id]) => sourced.value.some((r) => r.source === id)))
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
    <ul class="mb-6 grid gap-2 text-sm">
      <li v-for="r in toValidate" :key="r.about" class="border-l-4 border-magenta pl-3">
        <strong>{{ r.about }}</strong><br />{{ r.why }}
      </li>
    </ul>

    <h3 class="mb-2 font-bold">{{ ui.documents }}</h3>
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

    <details class="text-sm">
      <summary class="min-h-11 cursor-pointer text-base font-bold">{{ ui.sourced }}</summary>
      <ul class="grid gap-2">
        <li v-for="r in sourced" :key="r.about + r.where">
          {{ r.about }}<br />
          <span class="text-ink-soft">{{ sources[r.source]?.title }}, {{ r.where }}<template v-if="r.note">. {{ r.note }}</template></span>
        </li>
      </ul>
    </details>
  </dialog>
</template>
