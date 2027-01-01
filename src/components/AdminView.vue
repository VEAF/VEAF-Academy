<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import { addInvite, cancelInvite, deleteUser, passwordLink, readOverview, Refusal, setInstructor, setPlaces, type Overview } from '../account/client'
import { useAccount } from '../account/useAccount'
import { format, ui } from '../ui'

const emit = defineEmits<{ close: [] }>()
const { connect } = useAccount()
const texts = ui.account.administration
const errors: Record<string, string> = ui.account.errors

const heading = ref<HTMLElement>()
const view = shallowRef<Overview>()
const places = ref(0)
const invite = ref({ label: '', days: 7, uses: 1 })
/** The link just made, shown once, under what asked for it. */
const made = ref<{ url: string; name?: string; id?: number }>()
const copied = ref(false)
const asksDelete = ref<number>()
/** Where to say what happened. */
const answer = ref<{ about: 'page' | 'places'; text: string; bad?: boolean }>()
const busy = ref(false)

const date = (x: string) => new Date(x).toLocaleDateString('fr-FR')
const expired = (x: string) => new Date(x).getTime() < Date.now()

async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  answer.value = undefined
  try {
    await action()
    view.value = await readOverview()
  } catch (error) {
    const code = error instanceof Refusal ? error.code : ''
    answer.value = { about: 'page', text: errors[code] ?? errors.other!, bad: true }
    // Says so on the page of the account.
    if (code === 'logged-out' || code === 'other-account') await connect()
  } finally {
    busy.value = false
  }
}
onMounted(async () => {
  window.scrollTo(0, 0)
  heading.value?.focus({ preventScroll: true })
  await run(async () => {})
  places.value = view.value?.places ?? 0
})

const savePlaces = () => run(async () => {
  await setPlaces(places.value)
  answer.value = { about: 'places', text: texts.saved }
})
const show = (link: typeof made.value) => {
  made.value = link
  copied.value = false
}
const createInvite = () => run(async () => {
  const { label, days, uses } = invite.value
  show(await addInvite(label, days, uses))
  invite.value.label = ''
})
const cancel = (id: number) => run(async () => {
  await cancelInvite(id)
  // It may be the one on screen.
  made.value = undefined
})
const createPasswordLink = (id: number, name: string) => run(async () => show({ ...(await passwordLink(id)), id, name }))
const nameInstructor = (id: number, right: boolean) => run(async () => void (await setInstructor(id, right)))
const remove = (id: number) => run(async () => {
  await deleteUser(id)
  asksDelete.value = undefined
})
async function copy() {
  try {
    await navigator.clipboard.writeText(made.value!.url)
    copied.value = true
  } catch {
    // Refused by the browser: the link is on screen, selected when it takes the focus.
  }
}
</script>

<template>
  <section class="mx-auto mt-3 max-w-3xl rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8">
    <h2 ref="heading" tabindex="-1" class="mb-4 text-2xl font-bold">{{ texts.title }}</h2>
    <p v-if="answer?.about === 'page'" role="alert" class="mb-4 rounded-md bg-bad-pale px-3 py-2 text-bad">{{ answer.text }}</p>

    <template v-if="view">
      <form class="mb-8" @submit.prevent="savePlaces">
        <h3 class="font-bold">{{ texts.places }}</h3>
        <p>{{ format(texts.placesTaken, { taken: view.taken, places: view.places }) }}</p>
        <p class="mb-3 text-sm text-ink-soft">{{ texts.placesHint }}</p>
        <div class="flex items-end gap-3">
          <label class="w-40"><span class="mb-1 block text-sm">{{ texts.placesNumber }}</span><input v-model.number="places" type="number" min="0" max="100000" required class="field" /></label>
          <button type="submit" class="btn-second" :disabled="busy">{{ texts.save }}</button>
        </div>
        <p v-if="answer?.about === 'places'" role="status" class="mt-1 text-sm text-good">{{ answer.text }}</p>
      </form>

      <section class="mb-8">
        <h3 class="font-bold">{{ texts.links }}</h3>
        <p class="mb-3 text-sm text-ink-soft">{{ texts.linksHint }}</p>
        <form class="mb-4 grid items-end gap-3 sm:grid-cols-[1fr_9rem_9rem_auto]" @submit.prevent="createInvite">
          <label><span class="mb-1 block text-sm">{{ texts.label }}</span><input v-model="invite.label" maxlength="80" class="field" /></label>
          <label><span class="mb-1 block text-sm">{{ texts.days }}</span><input v-model.number="invite.days" type="number" min="1" max="365" required class="field" /></label>
          <label><span class="mb-1 block text-sm">{{ texts.uses }}</span><input v-model.number="invite.uses" type="number" min="1" max="1000" required class="field" /></label>
          <button type="submit" class="btn-second" :disabled="busy">{{ texts.create }}</button>
        </form>
        <div v-if="made && !made.id" role="status" class="mb-4 rounded-md bg-good-pale p-3">
          <p class="mb-2 font-bold">{{ texts.copyNow }}</p>
          <div class="flex gap-3">
            <input :value="made.url" readonly class="field font-mono text-sm" :aria-label="texts.links" @focus="($event.target as HTMLInputElement).select()" />
            <button type="button" class="btn-second shrink-0" @click="copy">{{ copied ? texts.copied : texts.copy }}</button>
          </div>
        </div>
        <p v-if="!view.invites.length" class="text-sm">{{ texts.noLinks }}</p>
        <ul v-else class="border-t border-line">
          <li v-for="x in view.invites" :key="x.id" class="flex flex-wrap items-center gap-x-4 border-b border-line py-2">
            <span class="min-w-40 flex-1 font-bold break-words">{{ x.label || texts.noLabel }}</span>
            <span class="text-sm">{{ format(texts.used, { uses: x.uses, max: x.maxUses }) }}, {{ format(expired(x.expires) ? texts.expired : texts.until, { date: date(x.expires) }) }}</span>
            <button type="button" class="link text-sm" :disabled="busy" @click="cancel(x.id)">
              {{ expired(x.expires) || x.uses >= x.maxUses ? texts.removeLink : texts.cancelLink }}
            </button>
          </li>
        </ul>
      </section>

      <section class="mb-8">
        <h3 class="mb-2 font-bold">{{ format(texts.accounts, { count: view.users.length }) }}</h3>
        <p class="mb-3 text-sm text-ink-soft">{{ texts.instructorHint }}</p>
        <ul class="border-t border-line">
          <li v-for="x in view.users" :key="x.id" class="border-b border-line py-2">
            <div class="flex flex-wrap items-center gap-x-4">
              <div class="min-w-52 flex-1">
                <span class="font-bold">{{ x.name }}</span>, {{ texts.origins[x.origin] }}<template v-if="x.instructor">, {{ texts.instructor }}</template>
                <p class="text-sm text-ink-soft">{{ format(texts.dates, { created: date(x.created), last: date(x.lastLogin) }) }}</p>
              </div>
              <button v-if="!x.admin" type="button" class="link text-sm" :disabled="busy" @click="nameInstructor(x.id, !x.instructor)">{{ x.instructor ? texts.instructorOff : texts.instructorOn }}</button>
              <button v-if="x.password" type="button" class="link text-sm" :disabled="busy" @click="createPasswordLink(x.id, x.name)">{{ texts.reset }}</button>
              <button v-if="!x.admin" type="button" class="link text-sm text-bad" @click="asksDelete = x.id">{{ texts.delete }}</button>
            </div>
            <div v-if="asksDelete === x.id" class="my-2 rounded-md border border-bad p-3">
              <p class="mb-3">{{ format(texts.deleteAsk, { name: x.name }) }}</p>
              <div class="flex gap-3">
                <button type="button" class="btn-second" @click="asksDelete = undefined">{{ texts.cancel }}</button>
                <button type="button" class="btn-second border-bad text-bad" :disabled="busy" @click="remove(x.id)">{{ texts.yes }}</button>
              </div>
            </div>
            <div v-if="made?.id === x.id" role="status" class="my-2 rounded-md bg-good-pale p-3">
              <p class="mb-2">{{ format(texts.resetHint, { name: x.name }) }} <strong>{{ texts.copyNow }}</strong></p>
              <div class="flex gap-3">
                <input :value="made.url" readonly class="field font-mono text-sm" :aria-label="texts.reset" @focus="($event.target as HTMLInputElement).select()" />
                <button type="button" class="btn-second shrink-0" @click="copy">{{ copied ? texts.copied : texts.copy }}</button>
              </div>
            </div>
          </li>
        </ul>
      </section>
    </template>
    <button type="button" class="btn-main w-full sm:w-auto" @click="emit('close')">{{ texts.back }}</button>
  </section>
</template>
