<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { spokenLine } from '../audio/lines'
import type { usePlayer } from '../audio/player'
import type { PilotLine } from '../data/schema'
import { sentence, type Scenario } from '../exercise/scenario'
import { shuffled } from '../exercise/session'
import { ui } from '../ui'

const props = defineProps<{
  scenario: Scenario
  line: PilotLine
  seed: number
  mode: 'say' | 'choose'
  player: ReturnType<typeof usePlayer>
}>()
const emit = defineEmits<{ missed: []; passed: [heard: boolean]; 'update:mode': [mode: 'say' | 'choose'] }>()

const revealed = ref(false)
const tried = ref<string[]>([])
watch(
  () => [props.line, props.mode],
  () => {
    revealed.value = false
    tried.value = []
  },
)

const right = computed(() => props.scenario.interpolate(sentence(props.line)))
const phrases = computed(() =>
  shuffled(
    [{ text: right.value, why: '' }, ...props.line.wrong.map((w) => ({ text: props.scenario.interpolate(w.text), why: props.scenario.interpolate(w.why) }))],
    props.seed,
  ),
)
const lastWrong = computed(() => phrases.value.find((p) => p.text === tried.value.at(-1)))

const listen = () => props.player.play([spokenLine(props.scenario, props.line)])

function reveal() {
  revealed.value = true
  props.player.autoPlay([spokenLine(props.scenario, props.line)])
}
function sayAgain() {
  revealed.value = false
  props.player.stop()
  emit('missed')
}
function choose(phrase: { text: string; why: string }) {
  if (!phrase.why) return emit('passed', false)
  tried.value = [...tried.value, phrase.text]
  emit('missed')
}
</script>

<template>
  <section>
    <p class="mb-3">{{ scenario.interpolate(line.cue) }}</p>
    <div role="group" :aria-label="ui.mode" class="mb-4 grid grid-cols-2 rounded-md border border-ink p-0.5">
      <button
        v-for="m in (['say', 'choose'] as const)" :key="m" type="button" :aria-pressed="mode === m"
        class="min-h-10 rounded text-sm font-bold" :class="mode === m ? 'bg-ink text-white' : 'text-ink'"
        @click="emit('update:mode', m)"
      >
        {{ m === 'say' ? ui.modeSay : ui.modeChoose }}
      </button>
    </div>

    <template v-if="mode === 'say'">
      <template v-if="!revealed">
        <p class="mb-3 font-bold">{{ ui.sayHint }}</p>
        <button type="button" class="btn-main w-full" @click="reveal">{{ ui.reveal }}</button>
      </template>
      <div v-else aria-live="polite">
        <p class="mb-2 border-l-4 border-magenta bg-magenta-pale px-3 py-2 text-lg">{{ right }}</p>
        <button type="button" class="link mb-2 text-sm" @click="listen">{{ ui.listen }}</button>
        <p class="mb-1 font-bold">{{ ui.checkList }}</p>
        <ul class="mb-4 text-sm">
          <li v-for="e in line.elements" :key="e.role" class="flex flex-wrap gap-x-2 border-b border-line py-1.5">
            <span class="text-ink-soft">{{ e.role }} :</span><span>{{ scenario.interpolate(e.text) }}</span>
          </li>
        </ul>
        <div class="grid gap-2">
          <button type="button" class="btn-main" @click="emit('passed', true)">{{ ui.sayGood }}</button>
          <button type="button" class="btn-second" @click="sayAgain">{{ ui.sayMissed }}</button>
        </div>
      </div>
    </template>

    <template v-else>
      <p class="mb-3 font-bold">{{ ui.chooseHint }}</p>
      <div class="grid gap-2">
        <button
          v-for="p in phrases" :key="p.text" type="button" class="choice"
          :class="tried.includes(p.text) && 'border-bad! bg-bad-pale! text-ink-soft line-through'"
          :disabled="tried.includes(p.text)" @click="choose(p)"
        >
          {{ p.text }}
        </button>
      </div>
      <p v-if="lastWrong" role="status" class="mt-3 border-l-4 border-bad bg-bad-pale px-3 py-2">
        <strong>{{ ui.notThatOne }}</strong> {{ lastWrong.why }}
      </p>
    </template>
  </section>
</template>
