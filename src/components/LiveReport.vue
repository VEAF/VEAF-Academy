<script setup lang="ts">
import { computed } from 'vue'
import { lineOf, results, rightMessages, type Fault, type LiveSession, type Result } from '../exercise/live'
import type { LessonPlace } from '../exercise/lesson'
import { unplaced } from '../exercise/direction'
import { replyResults, rightReply } from '../exercise/slips'
import { scenarioOfStep } from '../exercise/route'
import type { Scenario } from '../exercise/scenario'
import { format, ui } from '../ui'
import FaultCard from './FaultCard.vue'
import LessonLink from './LessonLink.vue'
import { rightWords, titleOf } from './titles'

const props = defineProps<{ scenario: Scenario; session: LiveSession; canRetry: boolean }>()
const emit = defineEmits<{ retry: [fault: Fault]; card: [place: LessonPlace] }>()

const s = props.scenario
const all = computed(() => results(s, props.session))
/** The runway may have changed during the flight. */
const during = ({ id }: Result) => scenarioOfStep(s, props.session.route, id.step, id.lap)
/** The answers to the mistakes of the others count like messages. */
const replies = computed(() => replyResults(props.session, props.session.faults))
/** What the app said in place of the pilot does not count. */
const total = computed(() => [...all.value, ...replies.value].filter((x) => x.outcome !== 'skipped').length)
const right = computed(() => [...all.value, ...replies.value].filter((x) => x.outcome === 'right').length)
/** What the pilot said, or could have said. */
function words(result: Result): string {
  const { id, line } = result
  const said = props.session.log.find((x) => x.line === line && x.who === 'pilot' && x.passed)?.text
  const then = during(result)
  return said ?? rightWords(then, lineOf(then, id), rightMessages(then, unplaced(lineOf(then, id))))
}
/** Never due, so it does not count: the pilot told the others that they waited. */
const waited = ({ line }: Result) => props.session.log.filter((x) => x.waitsFor && x.line === line)
</script>

<template>
  <p data-tutorial="score" class="mb-3 text-lg font-bold">{{ format(ui.report.score, { n: right, total }) }}</p>
  <ol class="mb-5 grid gap-4">
    <li v-for="r in all" :key="`${r.id.step} ${r.id.lap} ${r.id.nth}`">
      <p class="flex items-baseline justify-between gap-3 border-b border-line pb-1">
        <strong>{{ titleOf(s, r.id.step, r.id.lap) }}</strong>
        <span v-if="r.outcome !== 'faulty'" class="text-sm" :class="r.outcome === 'right' ? 'font-bold text-good' : 'text-ink-soft'">{{ ui.report[r.outcome] }}</span>
      </p>
      <p v-if="r.outcome !== 'faulty'" class="mt-1 text-sm">
        « {{ words(r) }} »
        <span v-if="r.outcome === 'unsaid'" class="block text-ink-soft">{{ ui.report.unsaidWhy }}</span>
      </p>
      <p v-for="x in waited(r)" :key="x.t" class="mt-1 text-sm text-good">{{ format(ui.report.waited, { text: x.text }) }}</p>
      <FaultCard v-if="r.faults.length" :scenario="during(r)" :faults="r.faults" :log="canRetry ? session.log : undefined">
        <!-- Nowhere to go back to, for a part of the flight that the pilot did again otherwise. -->
        <button v-if="canRetry && r.line !== undefined" type="button" class="link" @click="emit('retry', r.faults.at(-1)!)">{{ ui.faults.retry }}</button>
        <LessonLink :scenario="s" :route="session.route" :step="r.id.step" :nth="r.id.nth" @open="emit('card', $event)" />
      </FaultCard>
    </li>
  </ol>
  <template v-if="replies.length">
    <h3 class="mb-3 font-bold">{{ ui.report.replies }}</h3>
    <ol class="mb-5 grid gap-4">
      <li v-for="(r, i) in replies" :key="i">
        <p class="flex items-baseline justify-between gap-3 border-b border-line pb-1">
          <strong>{{ r.slip ? format(ui.report.reply, { callsign: r.slip.callsign }) : ui.report.needless }}</strong>
          <span v-if="r.outcome !== 'faulty'" class="text-sm" :class="r.outcome === 'right' ? 'font-bold text-good' : 'text-ink-soft'">{{ ui.report[r.outcome] }}</span>
        </p>
        <p v-if="r.outcome !== 'faulty' && r.slip" class="mt-1 text-sm">« {{ r.slip.heard }} » → « {{ rightReply(s, r.slip).text }} »</p>
        <p v-if="r.outcome !== 'faulty' && r.slip?.advice" class="mt-1 text-sm text-ink-soft">{{ r.slip.advice }}</p>
        <FaultCard v-if="r.faults.length" :scenario="s" :faults="r.faults" :log="canRetry ? session.log : undefined">
          <button v-if="canRetry" type="button" class="link" @click="emit('retry', r.faults.at(-1)!)">{{ ui.faults.retry }}</button>
        </FaultCard>
      </li>
    </ol>
  </template>
</template>
