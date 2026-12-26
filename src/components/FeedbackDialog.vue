<script setup lang="ts">
import { computed, nextTick, ref, shallowRef } from 'vue'
import { Refusal, sendFeedback } from '../account/client'
import { useAccount } from '../account/useAccount'
import { asText, bodyOf, linesOf, LONGEST_NAME, LONGEST_TEXT, type Context, type Kind } from '../feedback'
import { ui } from '../ui'

/** An idea or a problem, for those who make the app. What is written stays until it is sent, even with the window closed. */
const texts = ui.feedback
/** While it is open: the flight waits. */
const isOpen = defineModel<boolean>('open', { required: true })
const dialog = ref<HTMLDialogElement>()
const { account, offer } = useAccount()
const context = shallowRef<Context>()
const kind = ref<Kind>('idea')
const text = ref('')
/** The name of the account, until the pilot writes another one. */
const written = ref<string>()
const name = computed({ get: () => written.value ?? account.value?.name ?? '', set: (x) => (written.value = x) })
const state = ref<'writing' | 'sending' | 'sent' | 'failed' | 'tooMany'>('writing')
/** Without the service, the pilot copies their remark, and nothing is wrong. */
const canSend = computed(() => offer.value?.feedback === true)
const offersCopy = computed(() => !canSend.value || state.value === 'failed' || state.value === 'tooMany')
const ready = computed(() => text.value.trim() !== '' && state.value !== 'sending')

/** Says whether there was something to close. The browser may tell it late: the flight does not wait for that. */
function close(): boolean {
  if (!dialog.value?.open) return false
  dialog.value.close()
  isOpen.value = false
  return true
}
defineExpose({
  open(now: Context) {
    if (dialog.value?.open) return
    context.value = now
    if (state.value !== 'sending') state.value = 'writing'
    copied.value = undefined
    dialog.value?.showModal()
    isOpen.value = true
  },
  close,
})

const remark = () => ({ kind: kind.value, text: text.value, name: name.value, context: context.value! })
const closing = ref<HTMLButtonElement>()
async function send() {
  if (!ready.value || !canSend.value) return
  state.value = 'sending'
  copied.value = undefined
  try {
    await sendFeedback(bodyOf(remark()))
    state.value = 'sent'
    text.value = ''
    await nextTick()
    closing.value?.focus()
  } catch (error) {
    state.value = error instanceof Refusal && error.code === 'too-many' ? 'tooMany' : 'failed'
  }
}

const copied = ref<'yes' | 'refused'>()
const byHand = ref<HTMLTextAreaElement>()
async function copy() {
  if (!ready.value) return
  try {
    await navigator.clipboard.writeText(asText(remark()))
    copied.value = 'yes'
  } catch {
    // Refused by the browser: the whole text is there, selected.
    copied.value = 'refused'
    await nextTick()
    byHand.value?.select()
  }
}
</script>

<template>
  <dialog ref="dialog" class="m-auto max-h-[92dvh] w-[min(34rem,calc(100%-1.5rem))] overflow-y-auto rounded-md bg-paper p-5 text-ink backdrop:bg-ink/60" aria-labelledby="feedback-title" @close="isOpen = false">
    <h2 id="feedback-title" class="mb-3 text-xl font-bold">{{ texts.title }}</h2>
    <template v-if="state === 'sent'">
      <p role="status" class="mb-4 rounded-md bg-good-pale px-3 py-2 text-good">{{ texts.sent }}</p>
      <button ref="closing" type="button" class="btn-main w-full" @click="close">{{ ui.close }}</button>
    </template>
    <form v-else-if="context" class="grid gap-3" @submit.prevent="canSend ? send() : copy()" @input="copied = undefined">
      <fieldset class="grid grid-cols-2 gap-3" :disabled="state === 'sending'">
        <legend class="mb-1 font-bold">{{ texts.kind }}</legend>
        <label v-for="(label, k) in texts.kinds" :key="k" class="option mb-0 items-center">
          <input v-model="kind" type="radio" name="feedback-kind" :value="k" class="size-4 shrink-0 accent-ink" />{{ label }}
        </label>
      </fieldset>
      <label>
        <span class="mb-1 block font-bold">{{ texts.text }}</span>
        <textarea v-model="text" class="field block min-h-28 py-2" rows="4" required autofocus :maxlength="LONGEST_TEXT" :readonly="state === 'sending'"></textarea>
      </label>
      <label>
        <span class="mb-1 block font-bold">{{ texts.nameOptional }}</span>
        <input v-model="name" class="field" :maxlength="LONGEST_NAME" autocomplete="off" spellcheck="false" :readonly="state === 'sending'" />
      </label>
      <div class="rounded-md bg-desk px-3 py-2 text-sm">
        <p class="mb-1 font-bold">{{ texts.added }}</p>
        <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
          <template v-for="x in linesOf(context)" :key="x.key">
            <dt class="text-ink-soft">{{ x.label }}</dt>
            <dd>{{ x.value }}</dd>
          </template>
        </dl>
      </div>
      <p v-if="state === 'failed' || state === 'tooMany'" role="alert" class="rounded-md bg-bad-pale px-3 py-2 text-bad">{{ texts[state] }}</p>
      <p v-else-if="!canSend" class="text-sm">{{ texts.copyHint }}</p>
      <p v-if="copied === 'yes'" role="status" class="rounded-md bg-good-pale px-3 py-2 text-good">{{ texts.copied }}</p>
      <label v-if="copied === 'refused'">
        <span class="mb-1 block">{{ texts.copyByHand }}</span>
        <textarea ref="byHand" class="field block py-2 text-sm" rows="4" readonly :value="asText(remark())"></textarea>
      </label>
      <div class="flex flex-wrap gap-3">
        <button v-if="canSend" type="submit" class="btn-main flex-1" :disabled="state === 'sending'">{{ state === 'sending' ? texts.sending : texts.send }}</button>
        <button v-if="offersCopy" :type="canSend ? 'button' : 'submit'" class="flex-1" :class="canSend ? 'btn-second' : 'btn-main'" @click="canSend && copy()">{{ texts.copy }}</button>
        <button type="button" class="btn-second flex-1" @click="close">{{ ui.close }}</button>
      </div>
    </form>
  </dialog>
</template>
