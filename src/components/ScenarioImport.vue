<script setup lang="ts">
import { ref } from 'vue'
import { LONGEST_FILE, readScenarioText, Refused, type ScenarioFile } from '../scenario/format'
import { ui } from '../ui'

/** Opens the file of a scenario. Nothing in it is trusted. `check`: may refuse it too, by throwing. */
const props = defineProps<{ check?: (file: ScenarioFile) => void }>()
const emit = defineEmits<{ read: [file: ScenarioFile] }>()
const refused = ref('')
const input = ref<HTMLInputElement>()
async function open(event: Event) {
  const from = event.target as HTMLInputElement
  const chosen = from.files?.[0]
  refused.value = ''
  if (!chosen) return
  try {
    // Four bytes at most for a character: nobody reads a huge file to refuse it.
    const text = chosen.size > 4 * LONGEST_FILE ? ' '.repeat(LONGEST_FILE + 1) : await chosen.text()
    const scenario = readScenarioText(text)
    props.check?.(scenario)
    emit('read', scenario)
  } catch (error) {
    refused.value = error instanceof Refused ? error.message : ui.scenario.failed
  } finally {
    // The same file again, once corrected, is another choice.
    from.value = ''
  }
}
</script>

<template>
  <button type="button" class="link" @click="input?.click()">{{ ui.scenario.import }}</button>
  <input ref="input" type="file" accept=".json,application/json" class="hidden" :aria-label="ui.scenario.import" @change="open" />
  <p v-if="refused" role="alert" class="mt-1 basis-full rounded-md border-2 border-magenta px-3 py-2 break-words">{{ refused }}</p>
</template>
