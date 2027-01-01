<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { lineText, soundOf } from '../audio/lines'
import type { usePlayer } from '../audio/player'
import type { PilotLine } from '../data/schema'
import { asSeen, lineAt, offeredAt, pointRemark } from '../exercise/direction'
import { judged, rightMessages, shownSentences, shownText, type Message } from '../exercise/live'
import { usualIntent } from '../exercise/route'
import { answersToChoose, answerTo, type Question } from '../exercise/questions'
import { othersOf, type Scenario } from '../exercise/scenario'
import { waitsForNobody } from '../exercise/waiting'
import { withClue } from '../exercise/clue'
import { shuffled, type Said } from '../exercise/session'
import { turnNow, turnProblem, type Detour } from '../exercise/traffic'
import type { FlightState } from '../sim/flight'
import { format, ui } from '../ui'
import PickKey from './PickKey.vue'
import { announcedText, rightWords } from './titles'

const props = defineProps<{
  scenario: Scenario
  line: PilotLine
  /** Where the aircraft is now: the place in the circuit depends on it. */
  flight: FlightState
  detours: readonly Detour[]
  /** What the pilot has heard. */
  log: readonly Said[]
  /** What the pilot has already announced. */
  intent?: string
  seed: number
  mode: 'say' | 'choose'
  /** What somebody has asked, after a message that lacked something. */
  question?: Question
  /** Does somebody ask for what this message lacks? Then the flight has already gone there. */
  ask: (message: Message) => boolean
  player: ReturnType<typeof usePlayer>
}>()
const emit = defineEmits<{ missed: [text?: string]; passed: [heard: boolean, intent?: string | null, text?: string, remark?: string]; 'update:mode': [mode: 'say' | 'choose'] }>()

const revealed = ref(false)
/** `why`: absent when somebody asked for what was missing. */
const tried = ref<{ text: string; why?: string; expected: string }[]>([])
/** A sentence that is not wrong, but useless: why. */
const advice = ref<{ text: string; why: string }>()
watch(
  () => [props.line, props.mode],
  () => {
    revealed.value = false
    tried.value = []
    advice.value = undefined
  },
)

/** Where the aircraft was when the pilot was asked: the words stay the same while they read them. */
const asked = computed((before?: { line: PilotLine; flight: FlightState }) => (before?.line === props.line ? before : { line: props.line, flight: props.flight }))
const seen = computed(() => asSeen(props.scenario, asked.value.line, asked.value.flight, props.detours))
const here = computed(() => lineAt(props.scenario, seen.value, asked.value.flight))
/** The place to give now, behind another aircraft. */
const turn = computed(() => turnNow(props.scenario, props.line, props.flight, props.detours))
/** Several, when the pilot decides here what comes next. */
const rights = computed(() => rightMessages(props.scenario, here.value, turn.value))
const phrases = computed(() => shuffled((props.question && answersToChoose(props.scenario, here.value, props.question, rights.value)) ?? shownSentences(props.scenario, offeredAt(props.scenario, seen.value, asked.value.flight, 0, turnNow(props.scenario, props.line, asked.value.flight, props.detours))), props.seed))
const lastWrong = computed(() => tried.value.at(-1))
const wasTried = ({ text }: Message) => tried.value.some((x) => x.text === text)

const soundOfLine = (intent?: string | null) => soundOf(props.scenario, lineText(props.scenario, here.value, intent, turn.value))
const listen = (intent?: string | null) => props.player.play([soundOfLine(intent)])
const intentText = (intent?: string | null) => announcedText(props.scenario, props.line, intent)

/** The words of a part of the message. Other words that are just as right are there too. */
const wordsFor = (e: PilotLine['elements'][number]): string =>
  ('text' in e ? [e.text, ...othersOf(e).flatMap((x) => (x.why ? [] : [x.text]))] : e.choices.map((x) => [x.text, ...(x.then ? [x.then.text] : [])].join(', '))).map(props.scenario.interpolate).join(` ${ui.or} `)
/** What the list tells about a part of the message: it may be left out. */
function remarks(e: PilotLine['elements'][number]): string {
  const optional = ('spare' in e && e.spare) || ('anywhere' in e && e.anywhere) || ('optional' in e && e.optional)
  return optional ? ` (${ui.optional})` : ''
}
/** The parts of the situation, when there are several: any order is right. */
const free = computed(() => here.value.elements.filter((x) => x.block === 'situation').map((x) => x.role.toLowerCase()))

function reveal() {
  revealed.value = true
  props.player.autoPlay([soundOfLine(usualIntent(props.line, props.intent))])
}
function sayAgain() {
  revealed.value = false
  props.player.stop()
  emit('missed')
}
/** `remark`: a better choice, after one that is right. */
const pass = (heard: boolean, intent?: string | null, text?: string) => emit('passed', heard, intent, text, pointRemark(props.scenario, props.line, asked.value.flight, intent) ?? waitsForNobody(props.scenario, props.line, text, props.detours, props.flight))
function choose(message: Message) {
  const answer = props.question && answerTo(props.scenario, props.line, props.question, props, { ...message, begun: asked.value.flight })
  if (answer) return pass(false, answer.intent, answer.text)
  const { text, intent, turn, problems, aside, advice: useless = '' } = judged(props.scenario, props.line, props.flight, message)
  if (aside) return void (advice.value = { text, why: useless })
  advice.value = undefined
  // Its own mistake first, then the place: the others have moved since the list appeared.
  const misplaced = turnProblem(props.scenario, props.line, props.flight, turn, props.detours, asked.value.flight)
  const expected = rightWords(props.scenario, here.value, rights.value, { text, intent })
  if (problems && !misplaced && props.ask(message)) return void (tried.value = [...tried.value, { text, expected }])
  // A short answer is made of labels: it says itself what it lacks.
  const lacks = problems?.missing.length ? format(ui.faults.missing, { roles: problems.missing.join(', ').toLowerCase() }) : undefined
  const why = withClue(props.scenario, problems?.whys[0], props.log) ?? lacks ?? misplaced
  if (!why) return pass(false, intent, text)
  tried.value = [...tried.value, { text, why, expected }]
  emit('missed', text)
}
</script>

<template>
  <section>
    <p v-if="line.flight" class="mb-2 inline-block rounded-sm border border-zone px-1 text-sm font-bold text-zone">{{ ui.talk.onFlight }}</p>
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
        <button type="button" data-go class="btn-main w-full" @click="reveal">{{ ui.reveal }}<PickKey /></button>
      </template>
      <div v-else aria-live="polite">
        <template v-for="(r, i) in rights" :key="r.text">
          <p v-if="i" class="mb-1">{{ ui.or }}</p>
          <p class="border-l-4 border-magenta bg-magenta-pale px-3 py-2 text-lg">{{ shownText(scenario, here, r.text) }}</p>
          <button type="button" class="link mb-1 text-sm" @click="listen(r.intent)">{{ ui.listen }}</button>
        </template>
        <p v-if="scenario.airfield.stationHint" class="mb-3 text-sm">{{ format(ui.stationHint, { station: scenario.airfield.station, hint: scenario.airfield.stationHint.value }) }}</p>
        <p class="mb-1 font-bold">{{ ui.checkList }}</p>
        <ul class="mb-4 text-sm">
          <li v-for="e in here.elements" :key="e.role" class="flex flex-wrap gap-x-2 border-b border-line py-1.5">
            <span class="text-ink-soft">{{ e.role }} :</span><span>{{ wordsFor(e) }}{{ remarks(e) }}</span>
          </li>
          <li v-if="turn" class="flex flex-wrap gap-x-2 border-b border-line py-1.5"><span class="text-ink-soft">{{ scenario.texts.turn!.role }} :</span><span>{{ turn }}</span></li>
        </ul>
        <p v-if="free.length > 1" class="mb-4 text-sm">{{ format(ui.anyOrder, { roles: free.join(', ') }) }}</p>
        <p v-if="here.orders" class="mb-4 text-sm">{{ ui.orders }} <template v-for="(x, i) in here.orders" :key="x">{{ i ? ' ; ' : '' }}« {{ scenario.interpolate(x) }} »</template>.</p>
        <div class="grid gap-2">
          <button v-for="(r, i) in rights" :key="r.text" type="button" data-pick class="btn-main" @click="pass(true, r.intent, r.text)">
            <PickKey :n="i + 1" />{{ rights.length > 1 && intentText(r.intent) ? format(ui.sayGoodIntent, { intent: intentText(r.intent)! }) : ui.sayGood }}
          </button>
          <button type="button" data-pick class="btn-second" @click="sayAgain"><PickKey :n="rights.length + 1" />{{ ui.sayMissed }}</button>
        </div>
      </div>
    </template>

    <template v-else>
      <p class="mb-3 font-bold">{{ ui.chooseHint }}</p>
      <div class="grid gap-2">
        <button
          v-for="(p, i) in phrases" :key="p.text" type="button" data-pick class="choice flex"
          :class="wasTried(p) && 'border-bad! bg-bad-pale! text-ink-soft line-through'"
          :disabled="wasTried(p) || advice?.text === p.text" @click="choose(p)"
        >
          <PickKey :n="i + 1" /><span>{{ p.text }}</span>
        </button>
      </div>
      <p v-if="advice" role="status" class="mt-3 border-l-4 border-good bg-good-pale px-3 py-2">{{ advice.why }}</p>
      <p v-else-if="lastWrong?.why" role="status" class="mt-3 border-l-4 border-bad bg-bad-pale px-3 py-2">
        <strong>{{ ui.notThatOne }}</strong> {{ lastWrong.why }}
        <span class="mt-1 block font-bold">{{ format(ui.faults.expected, { text: lastWrong.expected }) }}</span>
        <slot></slot>
      </p>
    </template>
  </section>
</template>
