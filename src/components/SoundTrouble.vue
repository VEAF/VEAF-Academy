<script setup lang="ts">
import type { SoundTrouble } from '../audio/trouble'
import { ui } from '../ui'

/** Under the boxes of the sound. A sentence without a voice is not an error: the pilot reads it. */
defineProps<{ why: SoundTrouble | undefined }>()
</script>

<template>
  <p v-if="why" role="status" class="w-full" :class="why === 'broken' ? 'text-bad' : 'text-ink-soft'">{{ why === 'broken' ? ui.soundFailed : ui.noVoiceYet }}</p>
</template>
