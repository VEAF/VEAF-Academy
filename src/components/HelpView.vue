<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { lessons, tutorial } from '../data'
import { actions, keyName, withKeys } from '../settings/keys'
import { useSettings } from '../settings/useSettings'
import { format, ui } from '../ui'
import { aids } from './useChoices'

/** How to use the app, to read. The names of the buttons and the keys come from where they are used. */
const emit = defineEmits<{ close: []; tutorial: []; lessons: []; settings: []; lexicon: []; review: [] }>()
const { keys } = useSettings()
const texts = ui.help
const names = { lesson: lessons[tutorial.lesson]!.title, yours: ui.lesson.yours, voices: ui.voices, listen: ui.listen, incomplete: ui.faults.incomplete, feedback: ui.feedback.title, more: ui.scenario.more, exportLast: ui.scenario.exportLast, import: ui.scenario.import, prepare: ui.scenario.prepare, keep: ui.scenario.editor.keep, library: ui.plans.library, publish: ui.library.publish, copyLink: ui.library.copyLink, take: ui.exams.take }
const modes = [
  { name: ui.plans.lesson, text: ui.modes.lessonHint },
  { name: ui.plans.own, text: ui.plans.ownHint },
  { name: ui.plans.free, text: ui.plans.freeHint },
  { name: ui.plans.listen, text: ui.plans.listenHint },
  { name: ui.plans.trace, text: ui.plans.traceHint },
]
const levels = aids.map((x) => ({ name: ui.aid.names[x], text: ui.aid.hints[x] }))
const heading = ref<HTMLElement>()
onMounted(() => {
  window.scrollTo(0, 0)
  heading.value?.focus({ preventScroll: true })
})
</script>

<template>
  <section class="mx-auto mt-3 max-w-2xl rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8">
    <h2 ref="heading" tabindex="-1" class="mb-5 text-2xl font-bold">{{ texts.title }}</h2>

    <section class="mb-7">
      <h3 class="mb-2 font-bold">{{ texts.begin }}</h3>
      <ol class="mb-4 list-decimal space-y-1 pl-6">
        <li v-for="x in texts.beginSteps" :key="x">{{ format(x, names) }}</li>
      </ol>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn-main max-sm:w-full" @click="emit('tutorial')">{{ ui.tutorial.follow }}</button>
        <button type="button" class="btn-second max-sm:w-full" @click="emit('lessons')">{{ texts.lessons }}</button>
      </div>
    </section>

    <section class="mb-7">
      <h3 class="mb-2 font-bold">{{ texts.modes }}</h3>
      <dl class="space-y-2">
        <div v-for="x in modes" :key="x.name"><dt class="font-bold">{{ x.name }}</dt><dd>{{ x.text }}</dd></div>
      </dl>
    </section>

    <section class="mb-7">
      <h3 class="mb-1 font-bold">{{ ui.aid.legend }}</h3>
      <p class="mb-2">{{ texts.levels }}</p>
      <dl class="space-y-2">
        <div v-for="x in levels" :key="x.name"><dt class="font-bold">{{ x.name }}</dt><dd>{{ x.text }}</dd></div>
      </dl>
    </section>

    <section class="mb-7">
      <h3 class="mb-1 font-bold">{{ texts.keys }}</h3>
      <p class="mb-3 text-sm text-ink-soft">{{ withKeys(texts.keysHint, keys) }}</p>
      <dl class="border-t border-line">
        <div v-for="x in actions" :key="x" class="flex items-center gap-3 border-b border-line py-1.5">
          <dt class="flex-1">{{ ui.settings.actions[x] }}</dt>
          <dd><kbd class="rounded border border-ink px-2 py-0.5 font-mono text-sm">{{ keyName(keys[x]) }}</kbd></dd>
        </div>
        <div class="flex items-center gap-3 border-b border-line py-1.5">
          <dt class="flex-1">{{ texts.digits }}</dt>
          <dd><kbd class="rounded border border-ink px-2 py-0.5 font-mono text-sm">{{ texts.digitsKeys }}</kbd></dd>
        </div>
        <div class="flex items-center gap-3 border-b border-line py-1.5">
          <dt class="flex-1">{{ ui.scratchpad.write }}</dt>
          <dd><kbd class="rounded border border-ink px-2 py-0.5 font-mono text-sm">{{ ui.scratchpad.key }}</kbd></dd>
        </div>
      </dl>
      <button type="button" class="link mt-1 text-sm" @click="emit('settings')">{{ texts.changeKeys }}</button>
    </section>

    <section class="mb-7">
      <h3 class="mb-3 font-bold">{{ texts.questions }}</h3>
      <section v-for="x in texts.list" :key="x.ask" class="mb-4">
        <h4 class="mb-1 font-bold">{{ x.ask }}</h4>
        <p v-for="line in x.answer" :key="line" class="mb-1">{{ format(line, names) }}</p>
      </section>
    </section>

    <section class="mb-7">
      <h3 class="mb-1 font-bold">{{ ui.lexicon.title }}</h3>
      <p class="mb-2">{{ ui.lexicon.help }}</p>
      <button type="button" class="btn-second max-sm:w-full" @click="emit('lexicon')">{{ ui.lexicon.open }}</button>
    </section>

    <section class="mb-7">
      <h3 class="mb-1 font-bold">{{ ui.review.offer }}</h3>
      <p class="mb-2">{{ ui.review.offerText }}</p>
      <button type="button" class="btn-second max-sm:w-full" @click="emit('review')">{{ ui.review.offerButton }}</button>
    </section>

    <button type="button" class="btn-second w-full sm:w-auto" @click="emit('close')">{{ texts.back }}</button>
  </section>
</template>
