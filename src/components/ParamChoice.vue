<script setup lang="ts" generic="T extends string">
/** One choice of the flight. With only one value, it stays there, and `why` says the reason. */
const value = defineModel<T>({ required: true })
defineProps<{ label: string; options: { value: T; text: string }[]; hint?: string; why?: string }>()
</script>

<template>
  <label class="block">
    <span class="mb-1 block font-bold">{{ label }}</span>
    <select v-if="options.length > 1" v-model="value" class="field">
      <option v-for="x in options" :key="x.value" :value="x.value">{{ x.text }}</option>
    </select>
    <select v-else disabled class="field cursor-not-allowed text-ink-soft"><option>{{ options[0]?.text }}</option></select>
    <span v-if="options.length > 1 ? hint : (why ?? hint)" class="mt-1 block text-sm text-ink-soft">{{ options.length > 1 ? hint : (why ?? hint) }}</span>
  </label>
</template>
