<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { lessons, tutorial } from '../data'
import { isDone, rightNow, tutorialScenario, type Seen } from '../exercise/tutorial'
import type { Moment } from '../feedback'
import { actions, keyOf, placeOf } from '../settings/keys'
import { useSettings } from '../settings/useSettings'
import HomeView from './HomeView.vue'
import LiveView from './LiveView.vue'
import TutorialBubble from './TutorialBubble.vue'
import { closeAllBut, EDGE, GAP, placeBubble, targetIn } from './tutorialPlace'
import { useChoices, type Pilot } from './useChoices'
import { useUnsaved } from './useStored'

/**
 * How to use the app, on its real screens. Only what the bubble shows can be used, so the pilot is always where the next
 * bubble expects them. Their choices stay here: nothing is saved. `asking`: the app asks something over the tutorial.
 */
const props = defineProps<{ pilot: Pilot; asking: boolean }>()
const emit = defineEmits<{ leave: []; lesson: [] }>()

const choices = useChoices(reactive({ callsign: { ...props.pilot.callsign }, aircraft: props.pilot.aircraft, role: 'leader' as const }), useUnsaved)
// Nobody else in this flight: the page says so too.
choices.traffic.value = 'none'
const scenario = shallowRef<ReturnType<typeof tutorialScenario>>()
const start = () => (scenario.value = tutorialScenario({ callsign: { ...choices.pilot.callsign }, aircraft: choices.pilot.aircraft }))

const flight = ref<InstanceType<typeof LiveView>>()
const showReference = ref(true)
const at = ref(0)
const step = computed(() => tutorial.steps[at.value]!)
/** The last one that a step has asked for. */
const level = computed(() => tutorial.steps.slice(0, at.value + 1).findLast((x) => x.level)?.level ?? 'choose')
/** The flight waits for the pilot. Not in the middle of a sentence. */
const holds = computed(() => !step.value.runs && !flight.value?.isTalking())
const broken = computed(() => Boolean(flight.value?.isBroken()))
const seen = (): Seen => ({ screen: scenario.value ? 'flight' : 'home', mode: choices.mode.value, plan: choices.plan.value, ...flight.value?.seen() })

const right = () => (scenario.value && flight.value ? rightNow(scenario.value, flight.value.session()) : undefined)
/** What this bubble says of the flight, as it was when the bubble came. */
const words = shallowRef<Record<string, string>>({})
function next() {
  const wanted = tutorial.steps[at.value + 1]
  if (!wanted) return
  at.value++
  if (wanted.skipTo) flight.value?.skipTo(wanted.skipTo)
  const now = right()
  words.value = { lesson: lessons[tutorial.lesson]!.title, ...(now && { right: now.text, labels: now.labels.map((x) => `« ${x} »`).join(', ') }) }
}
defineExpose({
  /** For a remark of the pilot. */
  moment: (): Partial<Moment> & { step: string } => ({ ...flight.value?.moment(), step: step.value.title }),
  scenario: () => scenario.value ?? choices.scenario.value,
})

// --- The bubble, and what it shows ----------------------------------------------------------------
const page = ref<HTMLElement>()
const box = ref<HTMLElement>()
const inside = ref<HTMLElement>()
const ring = ref<{ left: string; top: string; width: string; height: string }>()
const place = ref<{ left: string; top: string; maxHeight: string }>()
const closed = new Set<Element>()

const target = () => (page.value && step.value.target ? targetIn(page.value, step.value.target) : undefined)
/** The one with the right words, in the list of the sentences. */
const rightButton = (list: Element) => [...list.querySelectorAll('button')].find((x) => x.textContent?.includes(words.value.right ?? ''))
function usable(shown: Element | undefined): Element[] {
  if (!shown || step.value.locked) return []
  const button = step.value.only && rightButton(shown)
  const also = (step.value.also ?? []).flatMap((x) => targetIn(page.value!, x) ?? [])
  // Somebody may have to turn the sound off at once.
  return [button ?? shown, ...also, ...page.value!.querySelectorAll('[data-tutorial="sounds"]')]
}
const px = (x: number) => `${Math.round(x)}px`
function follow() {
  if (!page.value || !box.value || !inside.value) return
  const shown = target()
  closeAllBut(page.value, usable(shown), closed)
  const rect = shown?.getBoundingClientRect()
  const room = { width: document.documentElement.clientWidth, height: window.innerHeight }
  const { left, top, maxHeight } = placeBubble(rect, { width: box.value.offsetWidth, height: inside.value.offsetHeight }, room)
  ring.value = rect && { left: px(rect.left - 5), top: px(rect.top - 5), width: px(rect.width + 10), height: px(rect.height + 10) }
  place.value = { left: px(left), top: px(top), maxHeight: px(maxHeight) }
}
/** On a phone, the bubble goes above what it shows. Elsewhere, there is room beside it. */
async function bringInSight() {
  await nextTick()
  // The app scrolls too, when a list opens.
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const shown = target()
  if (!shown || !inside.value) return
  if (window.innerWidth >= 768) return shown.scrollIntoView({ block: shown.offsetHeight < window.innerHeight ? 'center' : 'start' })
  shown.scrollIntoView({ block: 'nearest' })
  window.scrollBy(0, shown.getBoundingClientRect().top - inside.value.offsetHeight - GAP - 2 * EDGE)
}
watch(at, bringInSight)

let frame = 0
function onFrame() {
  frame = requestAnimationFrame(onFrame)
  if (broken.value) {
    // The app says it, and offers the way out.
    if (page.value) closeAllBut(page.value, [...page.value.children], closed)
    return
  }
  if (isDone(step.value, seen())) next()
  follow()
}

// --- The keys -------------------------------------------------------------------------------------
const { keys } = useSettings()
/** In flight, only the keys that this bubble speaks of. Those of any page, such as Tab or the arrows, always work. */
function onKey(event: KeyboardEvent) {
  if (!scenario.value || broken.value || event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]')) return
  const key = keyOf(event)
  const onButton = event.target instanceof HTMLElement && event.target.closest('button, a, summary, input')
  if (onButton && ['enter', ' '].includes(key)) return
  const action = actions.find((x) => keys[x] === key)
  if (action && step.value.keys?.some((x) => x === action)) return
  const n = placeOf(event, keys)
  if (n >= 0 && step.value.places) return
  if (n >= 0 && step.value.only) {
    const shown = target()
    const button = shown && rightButton(shown)
    if (button?.querySelector('kbd')?.textContent === String(n + 1)) button.click()
  }
  if (action || n >= 0) event.stopPropagation()
}
onMounted(() => {
  window.scrollTo(0, 0)
  window.addEventListener('keydown', onKey, true)
  onFrame()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey, true)
})
</script>

<template>
  <div v-if="!broken">
    <div v-if="ring" aria-hidden="true" class="ring" :style="ring"></div>
    <!-- Before the page: from the bubble, the Tab key goes to what it shows. -->
    <div ref="box" class="fixed z-50 w-[min(22rem,calc(100%-1rem))] overflow-y-auto rounded-md" :class="!place && 'invisible'" :style="place">
      <div ref="inside"><TutorialBubble :key="step.id" :step="step" :words="words" @next="next" @leave="emit('leave')" @lesson="emit('lesson')" /></div>
    </div>
  </div>
  <div ref="page" class="tutorial">
    <LiveView
      v-if="scenario" ref="flight" v-model:show-reference="showReference" tutorial :scenario="scenario" :exam="false" :level="level" :asking="asking || holds"
      @again="emit('leave')" @home="emit('leave')"
    />
    <HomeView v-else :choices="choices" @start="start" />
  </div>
</template>

<style scoped>
/* The rest of the page is still there to read, a little darker. */
.ring {
  position: fixed;
  z-index: 40;
  pointer-events: none;
  border: 3px solid var(--color-magenta);
  border-radius: 0.5rem;
  box-shadow: 0 0 0 200vmax rgb(23 50 77 / 0.35);
}
/* The sentences that the bubble does not speak of. */
.tutorial :deep([data-tutorial='sentences'] [inert]) {
  opacity: 0.5;
}
</style>
