<script setup lang="ts">
import { ref } from 'vue'
import { ui } from '../ui'

/** Asks before a flight is lost. `exam`: the time goes on meanwhile, as an exam has no pause. `official`: the attempt is already written down. */
defineProps<{ exam: boolean; official?: boolean }>()
/** While it is open. */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ leave: [] }>()
const dialog = ref<HTMLDialogElement>()
defineExpose({
  ask() {
    if (dialog.value?.open) return
    dialog.value?.showModal()
    open.value = true
  },
})
function leave() {
  dialog.value?.close()
  emit('leave')
}
</script>

<template>
  <dialog ref="dialog" class="m-auto w-[min(25rem,calc(100%-1.5rem))] rounded-md bg-paper p-5 text-ink backdrop:bg-ink/60" aria-labelledby="leave-title" @close="open = false">
    <h2 id="leave-title" class="mb-2 text-xl font-bold">{{ ui.leave.title }}</h2>
    <p class="mb-4">{{ official ? ui.leave.official : ui.leave.text }} <template v-if="exam">{{ ui.leave.exam }}</template></p>
    <div class="grid gap-2">
      <button type="button" class="btn-main" autofocus @click="dialog?.close()">{{ ui.leave.stay }}</button>
      <button type="button" class="btn-second" @click="leave">{{ ui.leave.leave }}</button>
    </div>
  </dialog>
</template>
