<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { lineText, soundOf } from '../audio/lines'
import type { usePlayer } from '../audio/player'
import type { PilotLine } from '../data/schema'
import { rightMessages } from '../exercise/live'
import { choicesOf, usualIntent } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import { shuffled } from '../exercise/session'
import { format, ui } from '../ui'

const props = defineProps<{
  scenario: Scenario
  line: PilotLine
  /** What the pilot has already announced. */
  intent?: string
  seed: number
  mode: 'say' | 'choose'
  player: ReturnType<typeof usePlayer>
}>()
const emit = defineEmits<{ missed: []; passed: [heard: boolean, intent?: string | null]; 'update:mode': [mode: 'say' | 'choose'] }>()

const revealed = ref(false)
const tried = ref<string[]>([])
watch(
  () => [props.line, props.mode],
  () => {
    revealed.value = false
    tried.value = []
  },
)

/** Several, when the pilot decides here what comes next. */
const rights = computed(() => rightMessages(props.scenario, props.line))
interface Phrase {
  text: string
  intent?: string | null
  /** Why it is wrong. Nothing: it is right. */
  why?: string
}
const phrases = computed(() =>
  shuffled<Phrase>(
    [...rights.value, ...props.line.wrong.map((w) => ({ text: props.scenario.interpolate(w.text), why: props.scenario.interpolate(w.why) }))],
    props.seed,
  ),
)
const lastWrong = computed(() => phrases.value.find((p) => p.text === tried.value.at(-1)))

const soundOfLine = (intent?: string | null) => soundOf(props.scenario, lineText(props.scenario, props.line, intent))
const listen = (intent?: string | null) => props.player.play([soundOfLine(intent)])
const intentText = (intent?: string | null) => choicesOf(props.line).find((x) => x.intent === intent)?.text

function reveal() {
  revealed.value = true
  props.player.autoPlay([soundOfLine(usualIntent(props.line, props.intent))])
}
function sayAgain() {
  revealed.value = false
  props.player.stop()
  emit('missed')
}
function choose(phrase: Phrase) {
  if (!phrase.why) return emit('passed', false, phrase.intent)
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
        <template v-for="(r, i) in rights" :key="r.text">
          <p v-if="i" class="mb-1">{{ ui.or }}</p>
          <p class="border-l-4 border-magenta bg-magenta-pale px-3 py-2 text-lg">{{ r.text }}</p>
          <button type="button" class="link mb-1 text-sm" @click="listen(r.intent)">{{ ui.listen }}</button>
        </template>
        <p class="mb-1 font-bold">{{ ui.checkList }}</p>
        <ul class="mb-4 text-sm">
          <li v-for="e in line.elements" :key="e.role" class="flex flex-wrap gap-x-2 border-b border-line py-1.5">
            <span class="text-ink-soft">{{ e.role }} :</span><span>{{ ('text' in e ? [e] : e.choices).map((x) => scenario.interpolate(x.text)).join(` ${ui.or} `) }}{{ 'optional' in e && e.optional ? ` (${ui.optional})` : '' }}</span>
          </li>
        </ul>
        <div class="grid gap-2">
          <button v-for="r in rights" :key="r.text" type="button" class="btn-main" @click="emit('passed', true, r.intent)">
            {{ rights.length > 1 && intentText(r.intent) ? format(ui.sayGoodIntent, { intent: intentText(r.intent)! }) : ui.sayGood }}
          </button>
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
