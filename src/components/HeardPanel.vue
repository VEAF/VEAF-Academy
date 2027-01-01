<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Fault } from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import { answerProblems, heardNow, mayAnswer, shuffled, type Said, type Session } from '../exercise/session'
import type { Reply } from '../exercise/slips'
import { ui } from '../ui'
import FaultNote from './FaultNote.vue'
import LastHeard from './LastHeard.vue'
import PickKey from './PickKey.vue'

/** Somebody else has talked: the pilot answers, or lets the flight go on. Nothing here tells which one is right before they choose. */
const props = defineProps<{ scenario: Scenario; session: Session; seed: number }>()
const emit = defineEmits<{ quiet: []; answer: [message?: Reply]; listen: [said: Said] }>()

const answering = ref(false)
const told = computed(() => props.session.heard?.told)
/** In the flight itself: a look at the time bar does not lose them. */
const tried = computed(() => props.session.heard?.tried ?? [])
const wasTried = ({ text }: Reply) => tried.value.some((x) => x.text === text)
const heard = computed(() => heardNow(props.scenario, props.session))
/** With a tower, the pilot has no words for another aircraft. */
const sentences = computed(() => shuffled(mayAnswer(props.scenario, props.session), props.seed))
const faultOf = (kind: Fault['kind'], message?: Reply): Fault => {
  const { flight, heard } = props.session
  return { kind, line: -1, slip: heard?.slip, message, flight, backToT: flight.t }
}
const lastFault = computed(() => {
  const last = tried.value.at(-1)
  if (!last) return told.value && faultOf(told.value)
  const whys = answerProblems(props.scenario, props.session, last) ?? []
  return faultOf('wrong', { ...last, problems: { whys, missing: [], order: false } })
})

function answer() {
  if (sentences.value.length) answering.value = true
  else emit('answer')
}
</script>

<template>
  <section>
    <p class="mb-1 text-sm text-ink-soft">{{ ui.listening.title }}</p>
    <LastHeard v-for="(said, i) in heard" :key="i" :said="said" @listen="emit('listen', said)" />

    <template v-if="told === 'needless'">
      <FaultNote v-if="sentences.length" role="status" :scenario="scenario" :fault="faultOf('needless')" />
      <p v-else role="status" class="border-l-4 border-bad bg-bad-pale px-3 py-2"><strong>{{ ui.faults.needless }}</strong> {{ ui.listening.towerWhy }}</p>
      <button type="button" data-go class="btn-main mt-3 w-full" @click="emit('quiet')">{{ ui.faults.goOn }}<PickKey /></button>
    </template>

    <template v-else-if="answering || told || tried.length">
      <FaultNote v-if="lastFault" role="status" class="mb-3" :scenario="scenario" :fault="lastFault" />
      <p class="mb-3 font-bold">{{ told ? ui.listening.now : ui.listening.which }}</p>
      <div class="grid gap-2">
        <button
          v-for="(x, i) in sentences" :key="x.text" type="button" data-pick class="choice flex" :class="wasTried(x) && 'border-bad! bg-bad-pale! text-ink-soft line-through'"
          :disabled="wasTried(x)" @click="emit('answer', x)"
        >
          <PickKey :n="i + 1" /><span>{{ x.text }}</span>
        </button>
      </div>
      <button v-if="!told && !tried.length" type="button" data-back class="btn-second mt-3 w-full" @click="emit('quiet')">{{ ui.listening.back }}</button>
    </template>

    <template v-else>
      <p class="mb-3 font-bold">{{ ui.listening.question }}</p>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" data-pick class="choice" @click="answer"><PickKey :n="1" />{{ ui.listening.answer }}</button>
        <button type="button" data-pick class="choice" @click="emit('quiet')"><PickKey :n="2" />{{ ui.listening.goOn }}</button>
      </div>
    </template>
  </section>
</template>
