<script setup lang="ts">
import { nextTick } from 'vue'
import { radioNames, type RadioName } from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import { format, ui } from '../ui'

/** The two radios, with the preset of each one, and what the pilot has written on their card. It never tells when to change, nor to what. */
const props = defineProps<{ scenario: Scenario; presets: Record<RadioName, number>; locked?: (radio: RadioName) => boolean; /** Only what they are on: the pilot picks their words. */ brief?: boolean; open?: boolean }>()
const emit = defineEmits<{ change: [radio: RadioName, preset: number] }>()
const texts = ui.talk.presets
const numbers = Array.from({ length: 20 }, (_, i) => i + 1)
const { uhf, vhf, station, level, zone } = props.scenario.exercise.handover!.value
const { letter } = texts
const lines = [
  `${letter.vhf} ${vhf.field} : ${props.scenario.airfield.name}`,
  `${letter.uhf} ${uhf.magic} : ${station}`,
  `${letter.uhf} ${uhf.flight}, ${letter.vhf} ${vhf.flight} : ${texts.flight}`,
  // On the way back, the mission is over.
  ...(props.scenario.mission ? [] : [format(texts.mission, { level, zone })]),
]
async function choose(radio: RadioName, event: Event) {
  const list = event.target as HTMLSelectElement
  emit('change', radio, Number(list.value))
  // In an exam, it may be locked without a word: it shows again what it is on.
  await nextTick()
  list.value = String(props.presets[radio])
}
</script>

<template>
  <section :aria-label="texts.title" class="text-sm" :class="brief ? 'mb-1' : 'mb-2 rounded-md border border-ink px-2 py-1.5'">
    <div v-if="!brief" class="grid grid-cols-2 gap-3">
      <label v-for="x in radioNames" :key="x" class="flex items-center gap-2">
        <strong>{{ ui.talk.radios[x] }}</strong>
        <select
          class="min-h-11 flex-1 rounded-md bg-ink px-2 font-mono text-lg font-bold text-white disabled:opacity-60 lg:min-h-9" :value="presets[x]" :disabled="locked?.(x)"
          :aria-label="format(texts.preset, { radio: ui.talk.radios[x] })" @change="choose(x, $event)"
        >
          <option v-for="n in numbers" :key="n" :value="n">{{ n }}</option>
        </select>
      </label>
    </div>
    <details :open="open && !brief">
      <summary class="cursor-pointer" :class="!brief && 'py-1'"><template v-if="brief">{{ radioNames.map((x) => `${ui.talk.radios[x]} ${presets[x]}`).join(' · ') }} · </template>{{ texts.card }}</summary>
      <ul><li v-for="x in lines" :key="x">{{ x }}</li></ul>
    </details>
  </section>
</template>
