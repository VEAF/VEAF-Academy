<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { LessonCard } from '../exercise/lesson'
import type { Transmission } from '../exercise/live'
import type { Scenario } from '../exercise/scenario'
import type { Point } from '../sim/geo'
import { cardFields, cardOf, shownBriefing, shownMessage } from '../review/places'
import { useReview, type Asked } from '../review/useReview'
import { format, ui } from '../ui'
import CardText from './CardText.vue'
import HoldingPointPicture from './HoldingPointPicture.vue'
import LessonPicture from './LessonPicture.vue'
import ReviewPencil from './ReviewPencil.vue'
import WindsockPicture from './WindsockPicture.vue'

/** A card of a lesson: its picture and one sentence on the front, the explanation on the back. */
const props = defineProps<{
  scenario: Scenario
  card: LessonCard
  /** From 1. */
  n: number
  circuit: Point[]
  marked: Point[]
  /** Nothing to go to: the flight stands at the moment of this card, or there is no flight of the lesson here. */
  here?: boolean
  /** The card does not show the flight of the pilot: which one it shows. */
  example?: string
}>()
const turned = defineModel<boolean>('turned', { required: true })
const emit = defineEmits<{ listen: [said: Transmission]; review: [] }>()
const { interpolate } = props.scenario
const { on, find } = useReview()
/** The messages of the card, with the changes of an instructor. */
const exchange = computed(() => props.card.exchange.map((said) => {
  if (!on.value) return { said, text: said.text, changed: false, asks: undefined }
  const { scenario, card } = props
  const at = cardOf(card.pause)
  const { text, changed, pieces } = shownBriefing(scenario, card, at, find) ?? shownMessage(scenario, card.route, said, at, find)
  const asks: Asked = { ...at, title: ui.review.message, texts: pieces.map((piece) => ({ label: piece.render(piece.raw), piece })), spoken: true }
  return { said, text, changed, asks }
}))
const labels = Object.fromEntries(cardFields.map((x) => [x, ui.review.fields[x]])) as Record<(typeof cardFields)[number], string>
/** Anywhere on the card. Not when the pilot has just selected a few words. */
const turn = () => window.getSelection()?.isCollapsed === false || (turned.value = !turned.value)
const root = ref<HTMLElement>()
/** The side with the focus goes away, by hand or on its own: the focus goes to the button of the other side. */
watch(turned, async () => {
  if (!root.value?.contains(document.activeElement)) return
  await nextTick()
  root.value.querySelector<HTMLElement>('.side:not([inert]) .turner')?.focus({ preventScroll: true })
})
</script>

<template>
  <article ref="root" class="card" :aria-label="format(ui.lesson.card, { n, title: card.pause.title })" @click="turn">
    <div class="sheet" :class="{ turned }">
      <!-- The hidden side can be neither read nor reached. -->
      <section v-for="side in (['front', 'back'] as const)" :key="side" class="side" :class="[side, { away: (side === 'back') !== turned }]" :inert="(side === 'back') !== turned">
        <header class="flex items-baseline gap-2 px-3 pt-2">
          <span class="font-mono text-sm text-magenta" aria-hidden="true">{{ n }}</span>
          <h3 class="font-bold" :class="side === 'front' ? 'text-2xl leading-tight' : 'text-lg leading-tight'"><CardText :scenario="scenario" :pause="card.pause" field="title" :label="labels.title" /></h3>
        </header>
        <p v-if="example" class="px-3 text-sm text-ink-soft">{{ example }}</p>
        <template v-if="side === 'front'">
          <div class="mt-2 min-h-16 flex-1 overflow-hidden border-y border-line bg-land">
            <HoldingPointPicture v-if="card.pause.drawing === 'holdingPoint'" :runways="interpolate('{runways}')" />
            <WindsockPicture v-else-if="card.pause.drawing === 'windsock'" />
            <LessonPicture v-else :scenario="scenario" :session="card.session" :circuit="circuit" :marked="marked" :close="card.pause.close" :entries="card.pause.mark === 'point'" :other="card.pause.mark === 'other'" />
          </div>
          <p class="px-3 pt-2"><CardText :scenario="scenario" :pause="card.pause" field="gist" :label="labels.gist" /></p>
        </template>
        <dl v-else class="scrolls grid min-h-0 flex-1 content-start gap-1 overflow-y-auto px-3 pt-1 text-[0.9375rem] leading-[1.3] [scrollbar-width:thin]" tabindex="0">
          <div>
            <dt class="text-sm font-bold text-magenta">{{ ui.lesson.doing }}</dt>
            <dd><CardText :scenario="scenario" :pause="card.pause" field="doing" :label="labels.doing" /></dd>
          </div>
          <div v-if="card.exchange.length">
            <dt class="text-sm font-bold text-magenta">{{ card.said?.flight ? ui.lesson.sayingToFlight : ui.lesson.saying }}</dt>
            <dd v-for="{ said, text, changed, asks } in exchange" :key="said.line">
              <template v-if="card.exchange.length > 1">{{ said.who === 'tower' ? ui.tower : said.who === 'other' ? said.callsign : ui.you }} : </template>
              <component :is="said.who === 'pilot' ? 'strong' : 'span'" :class="changed && 'bg-magenta-pale'">« {{ text }} »</component>
              <span v-if="changed" class="ml-2 text-sm text-ink-soft">{{ ui.review.noVoice }}</span>
              <button v-else type="button" class="ml-2 min-h-6 text-sm underline decoration-line underline-offset-4 hover:decoration-ink" :aria-label="`${ui.listen} : ${said.text}`" @click.stop="emit('listen', said)">{{ ui.listen }}</button>
              <ReviewPencil v-if="asks" :about="ui.review.message" :asks="asks" />
            </dd>
          </div>
          <div v-if="card.pause.landmark">
            <dt class="text-sm font-bold text-magenta">{{ ui.lesson.landmark }}</dt>
            <dd><CardText :scenario="scenario" :pause="card.pause" field="landmark" :label="labels.landmark" /></dd>
          </div>
          <div>
            <dt class="text-sm font-bold text-magenta">{{ ui.lesson.why }}</dt>
            <dd><CardText :scenario="scenario" :pause="card.pause" field="why" :label="labels.why" /></dd>
          </div>
          <div v-if="card.pause.builds">
            <dt class="text-sm font-bold text-magenta">{{ ui.lesson.builds }}</dt>
            <dd class="mt-1 grid grid-cols-2 gap-2">
              <div v-for="(build, b) in card.pause.builds" :key="build.name" class="border-l-4 border-line pl-2">
                <p class="font-bold"><CardText :scenario="scenario" :pause="card.pause" :field="`builds.${b}.name`" :label="ui.review.fields.builds" /></p>
                <ol class="list-decimal pl-5"><li v-for="(part, p) in build.parts" :key="part"><CardText :scenario="scenario" :pause="card.pause" :field="`builds.${b}.parts.${p}`" :label="ui.review.fields.builds" /></li></ol>
                <p class="mt-1">« <CardText :scenario="scenario" :pause="card.pause" :field="`builds.${b}.example`" :label="ui.review.fields.builds" /> »</p>
              </div>
            </dd>
          </div>
          <div v-if="card.pause.note">
            <dt class="text-sm font-bold text-magenta">{{ ui.lesson.note }}</dt>
            <dd><CardText :scenario="scenario" :pause="card.pause" field="note" :label="labels.note" /></dd>
          </div>
        </dl>
        <footer class="flex flex-wrap justify-between gap-x-3 px-3 text-sm">
          <button type="button" class="turner link" @click.stop="turned = !turned">{{ side === 'front' ? ui.lesson.toBack : ui.lesson.toFront }}</button>
          <button v-if="!here" type="button" class="link" @click.stop="emit('review')">{{ ui.lesson.review }}</button>
        </footer>
      </section>
    </div>
  </article>
</template>

<style scoped>
.card { position: relative; perspective: 1200px; cursor: pointer; }
.sheet, .side { position: absolute; inset: 0; }
.sheet { transform-style: preserve-3d; transition: transform 0.6s cubic-bezier(0.4, 0.1, 0.2, 1); }
.turned { transform: rotateY(180deg); }
.side {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--color-ink-soft);
  border-radius: 0.6rem;
  background: var(--color-paper);
  box-shadow: 0 3px 8px rgb(23 50 77 / 0.22);
  backface-visibility: hidden;
}
.back { transform: rotateY(180deg); }
@media (prefers-reduced-motion: reduce) {
  .sheet, .turned, .back { transform: none; transition: none; }
  .away { visibility: hidden; }
}
</style>
