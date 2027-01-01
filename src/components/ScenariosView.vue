<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useAccount } from '../account/useAccount'
import { isSame, useLibrary, type Exercise } from '../library/useLibrary'
import { checkScenario } from '../scenario/draw'
import { LONGEST_TITLE, newScenario, type ScenarioFile } from '../scenario/format'
import { forgetScenario, keepScenario, keptScenarios, markExported, MOST_KEPT, type KeptScenario } from '../scenario/store'
import { format, ui } from '../ui'
import ScenarioEditor from './ScenarioEditor.vue'
import PublishedList from './PublishedList.vue'
import { whyRefused, type Publishing } from './publishing'
import { editedAs, lastFlight, saveFile } from './scenarioFiles'
import ScenarioImport from './ScenarioImport.vue'
import type { Choices } from './useChoices'

/** The scenarios of the pilot, and the one they work on. `edit`: a scenario from the home page, to work on at once. */
const props = defineProps<{ choices: Choices; edit?: ScenarioFile }>()
const emit = defineEmits<{ try: [flight: { file: ScenarioFile; number?: number }] }>()
const texts = ui.scenario.editor
const { file: chosen, loaded, pilot } = props.choices
const me = () => ({ aircraft: pilot.aircraft, callsign: pilot.callsign.name })

const all = shallowRef<KeptScenario[]>([])
const last = shallowRef<ReturnType<typeof lastFlight>>()
/** The page stays there during a trial: the last flight changes too. */
function read() {
  all.value = keptScenarios()
  last.value = lastFlight(me())
}
read()
// Changed in another tab.
onMounted(() => window.addEventListener('storage', read))
onBeforeUnmount(() => window.removeEventListener('storage', read))
const isFull = computed(() => all.value.length >= MOST_KEPT)
const heading = ref<HTMLElement>()
const titleOf = ({ title }: Partial<Pick<ScenarioFile, 'title'>> = {}) => title || ui.scenario.untitled
const about = (action: string, title: string) => format(texts.about, { action, title })

const edited = shallowRef<{ id: string; file: ScenarioFile; published?: number }>()
const trouble = ref('')
const whyNot = () => (all.value.filter((x) => !x.waits).length >= MOST_KEPT ? format(texts.full, { most: MOST_KEPT }) : texts.notKept)
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
function keep(id: string, scenario: ScenarioFile, exported?: true, published?: number) {
  const isKept = keepScenario({ id, scenario, exported, published })
  all.value = keptScenarios()
  return isKept ? '' : whyNot()
}
/** `exported`: it comes from a file, that says the same thing. */
function begin(file: ScenarioFile, exported?: true, published?: number) {
  said.value = undefined
  publishTrouble.value = ''
  edited.value = { id: newId(), file, published }
  trouble.value = keep(edited.value.id, file, exported, published)
  window.scrollTo(0, 0)
}
function open(id: string) {
  // As it is now: another tab may have changed it.
  read()
  const { file, waits, published } = all.value.find((x) => x.id === id) ?? {}
  if (!file) return
  said.value = undefined
  trouble.value = waits ? whyNot() : ''
  publishTrouble.value = ''
  edited.value = { id, file, published }
  window.scrollTo(0, 0)
}
function change(file: ScenarioFile) {
  const { id, published } = edited.value!
  edited.value = { id, file, published }
  publishTrouble.value = ''
  trouble.value = keep(id, file, undefined, published)
  // The home page flies it as it is now. A draft that nobody can fly stays here.
  if (id === ofHome && canFly(file)) giveHome(id, file)
}
/** The scenario of the home page, when it is worked on here. */
let ofHome: string | undefined
function giveHome(id: string, file: ScenarioFile) {
  loaded.value = file
  editedAs.set(file, id)
}
function exportOne({ id, file }: { id: string; file: ScenarioFile }) {
  saveFile(file)
  markExported(id, file)
  all.value = keptScenarios()
}
const canFly = (file: ScenarioFile) => {
  try {
    checkScenario(file, me())
    return true
  } catch {
    return false
  }
}

// --- To everybody, for an instructor ---
const { account } = useAccount()
const { exercises, publish, load } = useLibrary()
const publishTrouble = ref('')
const publishBusy = ref(false)
const publishing = computed<Publishing | undefined>(() => {
  if (!account.value?.instructor || !edited.value) return undefined
  // It may have been withdrawn, or be the one of another account of this browser.
  const now = exercises.value.find((x) => x.id === edited.value!.published && x.mine)
  return { id: now?.id, same: now?.file !== undefined && isSame(now.file, edited.value.file), busy: publishBusy.value, trouble: publishTrouble.value }
})
async function publishNow() {
  const { id, file } = edited.value!
  if (!file.title?.trim()) return void (publishTrouble.value = ui.library.needsTitle)
  publishBusy.value = true
  publishTrouble.value = ''
  try {
    const published = await publish(file, publishing.value?.id)
    // The author may have gone on meanwhile, here or to another scenario.
    const now = keptScenarios().find((x) => x.id === id)
    if (now) keepScenario({ ...now, published })
    if (edited.value?.id === id) edited.value = { ...edited.value, published }
    all.value = keptScenarios()
  } catch (error) {
    publishTrouble.value = whyRefused(error)
    await load()
  } finally {
    publishBusy.value = false
  }
}
/** The draft that it comes from, with the changes that are not published yet. Without one, a new draft. */
function editPublished({ id, file }: Exercise) {
  read()
  const draft = all.value.find((x) => x.published === id && x.file)
  if (draft) open(draft.id)
  else if (file) begin(file, undefined, id)
}

/** What has just been done in the list. */
const said = shallowRef<{ text: string; undo?: KeptScenario }>()
const undoButton = ref<HTMLButtonElement>()
function duplicate(file: ScenarioFile) {
  const title = format(texts.copyOf, { title: titleOf(file).slice(0, LONGEST_TITLE - texts.copyOf.length) })
  said.value = { text: keep(newId(), { ...file, title }) || format(texts.copied, { title }) }
}
async function remove(x: KeptScenario) {
  said.value = forgetScenario(x.id) ? { text: format(texts.deleted, { title: titleOf(x.file) }), undo: x } : { text: texts.notDeleted }
  read()
  // Its own button is gone.
  await nextTick()
  undoButton.value?.focus()
}
async function undo(x: KeptScenario) {
  said.value = keepScenario(x) ? undefined : { text: texts.notKept }
  read()
  await nextTick()
  heading.value?.focus()
}

/** Back to the list. Says whether there was one to go back to. */
function toList() {
  const from = edited.value?.id
  if (!from) return false
  edited.value = undefined
  read()
  window.scrollTo(0, 0)
  void nextTick(() => (document.getElementById(`scenario-${from}`) ?? heading.value)?.focus())
  return true
}
defineExpose({ toList })
onMounted(() => {
  const known = props.edit && editedAs.get(props.edit)
  if (known) open(known)
  // It is not there any more, or it never was.
  if (props.edit && !edited.value) {
    begin(props.edit, true)
    giveHome(edited.value!.id, props.edit)
  }
  ofHome = props.edit && edited.value?.id
  if (!props.edit) heading.value?.focus({ preventScroll: true })
})
</script>

<template>
  <section class="mx-auto mt-3 rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8" :class="edited ? 'max-w-6xl' : 'max-w-3xl'">
    <ScenarioEditor v-if="edited" :key="edited.id" :model-value="edited.file" :choices="choices" :trouble="trouble" :publishing="publishing" @publish="publishNow" @update:model-value="change" @try="emit('try', $event)" @export="exportOne(edited)" @list="toList" />
    <template v-else>
      <h2 ref="heading" tabindex="-1" class="mb-2 text-2xl font-bold">{{ texts.title }}</h2>
      <p class="mb-3">{{ texts.intro }}</p>
      <p class="mb-5 rounded-md border-2 border-magenta bg-magenta-pale px-3 py-2">{{ texts.warning }}</p>
      <h3 class="mb-1 font-bold">{{ texts.start }}</h3>
      <p v-if="isFull" class="mb-5">{{ format(texts.full, { most: MOST_KEPT }) }}</p>
      <div v-else class="mb-5 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" class="btn-main max-sm:w-full" @click="begin(newScenario({}))">{{ texts.blank }}</button>
        <button type="button" class="link" @click="begin(chosen)">{{ loaded ? texts.fromLoaded : texts.fromChoices }}</button>
        <button v-if="last" type="button" class="link" @click="begin({ ...last.file, number: last.number })">{{ texts.fromLast }}</button>
        <ScenarioImport @read="begin($event, true)" />
      </div>
      <div role="status">
        <p v-if="said" class="mb-3 flex flex-wrap items-center gap-x-4 rounded-md border border-line bg-desk px-3 py-1 break-words">
          {{ said.text }}
          <button v-if="said.undo" ref="undoButton" type="button" class="link" @click="undo(said.undo)">{{ texts.undo }}</button>
        </p>
      </div>
      <p v-if="!all.length">{{ texts.none }}</p>
      <ul v-else class="border-t border-line">
        <li v-for="x in all" :key="x.id" class="border-b border-line py-3">
          <h3 class="font-bold break-words">{{ titleOf(x.file) }}</h3>
          <template v-if="x.file">
            <p v-if="x.file.about" class="text-sm break-words">{{ x.file.about }}</p>
            <p class="text-sm text-ink-soft">{{ x.exported ? texts.exported : texts.notExported }}</p>
            <p v-if="x.waits" class="text-sm font-bold">{{ texts.notKept }}</p>
          </template>
          <p v-else class="text-sm break-words">{{ texts.unreadable }} {{ x.refused }}</p>
          <div class="flex flex-wrap gap-x-4">
            <template v-if="x.file">
              <button :id="`scenario-${x.id}`" type="button" class="link" :aria-label="about(texts.open, titleOf(x.file))" @click="open(x.id)">{{ texts.open }}</button>
              <button v-if="!isFull" type="button" class="link" :aria-label="about(texts.duplicate, titleOf(x.file))" @click="duplicate(x.file)">{{ texts.duplicate }}</button>
              <button v-if="canFly(x.file)" type="button" class="link" :aria-label="about(texts.export, titleOf(x.file))" @click="exportOne(x)">{{ texts.export }}</button>
            </template>
            <button type="button" class="link" :aria-label="about(texts.delete, titleOf(x.file))" @click="remove(x)">{{ texts.delete }}</button>
          </div>
        </li>
      </ul>
      <PublishedList v-if="account?.instructor" @edit="editPublished" />
    </template>
  </section>
</template>
