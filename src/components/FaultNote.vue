<script setup lang="ts">
import { computed } from 'vue'
import { lineOf, rightMessages, shownText, type Fault } from '../exercise/live'
import { asUnseen, closestIsBest, lineAt } from '../exercise/direction'
import { isTurningTo } from '../exercise/events'
import { busyWhy } from '../exercise/spacing'
import { mayWait, waitSentence } from '../exercise/waiting'
import { needlessWhy, rightReply, whySlip } from '../exercise/slips'
import type { Scenario } from '../exercise/scenario'
import { withClue } from '../exercise/clue'
import type { Said } from '../exercise/session'
import { format, ui } from '../ui'
import { rightWords } from './titles'

/** Explains a mistake, with the right sentence. In the final report, `answer` also gives what was said. */
const props = defineProps<{ scenario: Scenario; fault: Fault; answer?: boolean; /** What the pilot has heard. Absent: an exam does not say what gave the runway. */ log?: readonly Said[]; /** In a card with every attempt: no box of its own. `n`: 0 when there is only one. */ attempt?: { n: number; last: boolean } }>()

/** Absent for an answer to another aircraft. */
const raw = computed(() => props.fault.id && lineOf(props.scenario, props.fault.id))
const line = computed(() => raw.value && lineAt(props.scenario, props.fault.unseen ? asUnseen(raw.value) : raw.value, props.fault.flight, props.fault.message?.text, props.fault.message?.begun))
/** How to choose, when nothing gives the runway in use. */
const advice = computed(() => (line.value && closestIsBest(line.value) ? props.scenario.texts.noRunway?.value : undefined))
/** A flight does not wait along the runway: it goes around, and says so. */
const around = computed(() => {
  const { kind, id } = props.fault
  const { exercise, texts } = props.scenario
  const next = kind === 'busy' && id ? exercise.steps[id.step]!.givesUp?.next : undefined
  const said = next && texts.steps[next]?.radio?.[0]
  return said && said.who === 'pilot' ? said : undefined
})
/** The pilot could have told the others that they wait. */
const waits = computed(() => {
  const { kind, blocker, message } = props.fault
  if (!blocker || !line.value || !(kind === 'busy' || message?.waits) || !mayWait(props.scenario, line.value)) return undefined
  const { text } = waitSentence(props.scenario, line.value, blocker.where)
  return shownText(props.scenario, line.value, text)
})
const expected = computed(() => {
  const { slip, turn, flight, message } = props.fault
  if (waits.value && message?.waits) return waits.value
  if (around.value) return rightWords(props.scenario, around.value, rightMessages(props.scenario, around.value))
  if (line.value) return rightWords(props.scenario, line.value, rightMessages(props.scenario, line.value, turn), message)
  return slip && rightReply(props.scenario, slip, flight).text
})
const expectedAs = computed(() => {
  const { kind, id } = props.fault
  // The words were right, or may have been: only the moment was wrong.
  if (kind === 'early' || kind === 'over') return ui.faults.expectedThen
  if (around.value) return ui.faults.expectedAround
  const waits = kind === 'busy' && id && props.scenario.exercise.steps[id.step]!.waitsFor
  return waits ? ui.faults.expectedLater : ui.faults.expected
})
const title = computed(() => {
  const { kind, saidLate, question } = props.fault
  if (question) return ui.faults.incomplete
  return kind === 'late' && props.answer && !saidLate ? ui.faults.forgotten : ui.faults[kind]
})
const reasons = computed(() => [...mistakes.value.map((x) => withClue(props.scenario, x, props.log?.filter(({ t }) => t <= props.fault.flight.t))), ...(advice.value ? [advice.value] : [])])
const mistakes = computed(() => {
  const { kind, message, id, slip } = props.fault
  if (kind === 'over') return [ui.faults.overWhy]
  if (kind === 'needless') return [needlessWhy(props.scenario)]
  if (slip) return [format(ui.faults.heard, { text: slip.heard }), ...(message?.problems?.whys ?? []), whySlip(props.scenario, slip)]
  if (!line.value || !id) return []
  const when = props.scenario.interpolate([line.value.when, ...(props.scenario.wingmen && line.value.whenFlight ? [line.value.whenFlight] : [])].join(' '))
  const { once } = line.value
  if (kind === 'early' && props.fault.waits) return [ui.faults.earlyWhy, props.fault.waits]
  if (kind === 'early') return [once && isTurningTo(props.scenario, props.scenario.exercise.steps[id.step]!, props.fault.flight) ? format(ui.faults.turningWhy, { where: once }) : ui.faults.earlyWhy, when]
  const { radio } = props.fault
  if (radio && props.scenario.texts.mission) return [props.scenario.interpolate(props.scenario.texts.mission[radio])]
  if (kind === 'late') return [ui.faults.lateWhy, when]
  if (kind === 'busy') {
    const { blocker } = props.fault
    return blocker ? [busyWhy(props.scenario, props.scenario.exercise.steps[id.step]!, blocker)] : []
  }
  const { whys = [], missing = [], order, misplaced } = message?.problems ?? {}
  const inBlocks = misplaced && format(ui.faults.misplaced, { first: ui.faults.blocks[misplaced.first], then: ui.faults.blocks[misplaced.then] })
  return [
    ...whys,
    ...(missing.length ? [format(ui.faults.missing, { roles: missing.join(', ').toLowerCase() })] : []),
    ...(order ? [inBlocks ?? ui.faults.order] : []),
    ...(props.fault.question ? [format(ui.faults.asked, { text: props.fault.question.text })] : []),
    ...(props.fault.unanswered ? [ui.faults.unanswered] : []),
  ]
})
</script>

<template>
  <div :class="attempt ? !attempt.last && 'mb-2 border-b border-bad/30 pb-2' : 'border-l-4 border-bad bg-bad-pale px-3 py-2'">
    <p class="mb-1 font-bold"><template v-if="attempt?.n">{{ format(ui.report.attempt, { n: attempt.n }) }} </template>{{ title }}</p>
    <p v-if="answer && fault.message" class="mb-1">{{ scenario.interpolate(format(ui.faults.said, { text: fault.message.text })) }}</p>
    <p v-for="reason in reasons" :key="reason">{{ reason }}</p>
    <p v-if="waits && fault.kind === 'busy'" class="mt-1">{{ format(ui.faults.mayWait, { text: waits }) }}</p>
    <!-- Once in the card, after the last attempt. -->
    <p v-if="expected && (!attempt || attempt.last)" class="mt-1 font-bold">{{ scenario.interpolate(format(expectedAs, { text: expected })) }}</p>
    <slot></slot>
  </div>
</template>
