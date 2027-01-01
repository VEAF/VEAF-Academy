<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { Arrival } from '../account/arrival'
import { changePassword, discordUrl, logIn, Refusal, signUp } from '../account/client'
import { useAccount } from '../account/useAccount'
import { format, ui } from '../ui'
import ExamResults from './ExamResults.vue'
import AdminView from './AdminView.vue'

const props = defineProps<{ arrival?: Arrival }>()
const emit = defineEmits<{ close: [] }>()
const { account, offer, pending, unsaved, welcome, logOut, deleteAccount } = useAccount()
const texts = ui.account

const heading = ref<HTMLElement>()
async function toTop() {
  await nextTick()
  window.scrollTo(0, 0)
  heading.value?.focus({ preventScroll: true })
}
onMounted(toTop)

const administration = ref(false)
/** The results of the exams: whose? */
const results = ref<'mine' | 'all'>()
/** The link has served: the page goes on as usual. */
const served = ref(false)
watch(() => props.arrival, () => (served.value = false))
const link = computed(() => (served.value || props.arrival?.kind === 'discord' ? undefined : props.arrival))
const creates = ref(false)
const form = computed(() => (link.value?.kind === 'password' ? 'password' : link.value?.kind === 'invite' || creates.value ? 'signUp' : 'logIn'))

const name = ref('')
const password = ref('')
const busy = ref(false)
const asksDelete = ref(false)
/** Another account comes on screen: nothing asked for the one before goes on. */
watch(() => account.value?.id, () => {
  asksDelete.value = administration.value = false
  results.value = undefined
})
const answer = ref<{ text: string; bad: boolean } | undefined>(
  props.arrival?.kind === 'discord' && props.arrival.result !== 'ok' ? { text: texts.discordResults[props.arrival.result], bad: true } : undefined,
)
const errors: Record<string, string> = texts.errors

/** One thing at a time, and what went wrong in words. */
async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  answer.value = undefined
  try {
    await action()
  } catch (error) {
    answer.value = { text: errors[error instanceof Refusal ? error.code : ''] ?? errors.other!, bad: true }
  } finally {
    busy.value = false
  }
}
const send = () => run(async () => {
  const token = link.value?.token
  const how = {
    logIn: () => logIn(name.value, password.value),
    signUp: () => signUp(name.value, password.value, token),
    password: () => changePassword(token!, password.value),
  }
  welcome(await how[form.value]())
  password.value = ''
  served.value = true
  await toTop()
})
const goOut = () => run(async () => {
  await logOut()
  await toTop()
})
const remove = () => run(async () => {
  await deleteAccount()
  asksDelete.value = false
  creates.value = false
  answer.value = { text: texts.deleted, bad: false }
  await toTop()
})
function show(create: boolean) {
  creates.value = create
  answer.value = undefined
}
</script>

<template>
  <AdminView v-if="administration && account?.admin" @close="(administration = false), toTop()" />
  <ExamResults v-else-if="results && account" :key="results" :all="results === 'all'" @close="(results = undefined), toTop()" />
  <section v-else class="mx-auto mt-3 max-w-xl rounded-md border border-line bg-paper p-5 sm:mt-8 sm:p-8">
    <h2 ref="heading" tabindex="-1" class="mb-1 text-2xl font-bold">{{ texts.title }}</h2>
    <p v-if="answer" role="status" class="my-3 rounded-md px-3 py-2" :class="answer.bad ? 'bg-bad-pale text-bad' : 'bg-good-pale text-good'">{{ answer.text }}</p>

    <p v-if="!offer" class="mb-6">{{ pending ? texts.sending : texts.unavailable }}</p>

    <template v-else-if="account && !link">
      <p class="mb-1">{{ format(texts.hello, { name: account.name }) }}</p>
      <p class="mb-6 text-sm text-ink-soft">{{ unsaved ? ui.settings.notInAccount : texts.kept }}</p>
      <div class="mb-6 flex flex-wrap gap-3">
        <button type="button" class="btn-second" @click="results = 'mine'">{{ ui.exams.mine }}</button>
        <button v-if="account.instructor" type="button" class="btn-second" @click="results = 'all'">{{ ui.exams.everybody }}</button>
        <button v-if="account.admin" type="button" class="btn-second" @click="administration = true">{{ texts.admin }}</button>
        <button type="button" class="btn-second" :disabled="busy" @click="goOut">{{ texts.logOut }}</button>
      </div>
      <div v-if="!account.admin" class="mb-6">
        <button v-if="!asksDelete" type="button" class="link text-sm" @click="asksDelete = true">{{ texts.delete }}</button>
        <div v-else role="group" :aria-label="texts.delete" class="rounded-md border border-bad p-3">
          <p class="mb-3">{{ texts.deleteAsk }}</p>
          <div class="flex flex-wrap gap-3">
            <button type="button" class="btn-second" @click="asksDelete = false">{{ texts.cancel }}</button>
            <button type="button" class="btn-second border-bad text-bad" :disabled="busy" @click="remove">{{ texts.deleteYes }}</button>
          </div>
        </div>
      </div>
    </template>

    <template v-else>
      <p class="mb-5 text-sm text-ink-soft">{{ texts.optional }}</p>
      <div v-if="!link" class="mb-5 flex gap-3">
        <button v-for="x in [false, true]" :key="String(x)" type="button" class="btn-second flex-1" :class="creates === x && 'bg-desk'" :aria-pressed="creates === x" @click="show(x)">
          {{ x ? texts.signUp : texts.logIn }}
        </button>
      </div>
      <p v-if="form === 'signUp' && !link && !offer.places" class="mb-5">{{ texts.full }}</p>
      <form v-else class="mb-5 grid gap-4" @submit.prevent="send">
        <p v-if="link?.kind === 'invite'">{{ texts.invited }}</p>
        <label v-if="form !== 'password'">
          <span class="mb-1 block font-bold">{{ texts.name }}</span>
          <input v-model="name" class="field" required maxlength="32" :minlength="form === 'signUp' ? 3 : undefined" autocomplete="username" autocapitalize="none" spellcheck="false" />
          <span v-if="form === 'signUp'" class="mt-1 block text-sm text-ink-soft">{{ texts.nameHint }}</span>
        </label>
        <label>
          <span class="mb-1 block font-bold">{{ form === 'password' ? texts.newPassword : texts.password }}</span>
          <input
            v-model="password" type="password" class="field" required maxlength="200" :minlength="form === 'logIn' ? undefined : 10"
            :autocomplete="form === 'logIn' ? 'current-password' : 'new-password'"
          />
          <span v-if="form !== 'logIn'" class="mt-1 block text-sm text-ink-soft">{{ form === 'password' ? texts.newPasswordHint : texts.passwordHint }}</span>
        </label>
        <button type="submit" class="btn-main" :disabled="busy">{{ busy ? texts.sending : form === 'password' ? texts.changePassword : texts[form] }}</button>
      </form>
      <div v-if="offer.discord && !link" class="mb-6">
        <p class="mb-3 text-center text-sm text-ink-soft">{{ texts.or }}</p>
        <a :href="discordUrl" class="btn-second block text-center">{{ texts.withDiscord }}</a>
        <p class="mt-1 text-sm text-ink-soft">{{ texts.discordHint }}</p>
      </div>
    </template>

    <details v-if="offer" class="mb-6 text-sm">
      <summary class="min-h-11 cursor-pointer py-2 text-base font-bold">{{ texts.privacy }}</summary>
      <ul class="grid list-disc gap-1 pl-5">
        <li v-for="line in texts.privacyLines" :key="line">{{ line }}</li>
      </ul>
    </details>

    <button type="button" class="btn-main w-full sm:w-auto" @click="emit('close')">{{ texts.back }}</button>
  </section>
</template>
