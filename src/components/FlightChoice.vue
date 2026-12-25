<script setup lang="ts">
import type { Wishes } from '../exercise/scenario'
import { ui } from '../ui'

/** How the pilot arrives, and who else is there. */
const from = defineModel<Wishes['from']>('from', { required: true })
const traffic = defineModel<Wishes['traffic']>('traffic', { required: true })
const points = defineModel<'off' | 'on'>('points', { required: true })
const wingmen = defineModel<'0' | '1' | '3'>('wingmen', { required: true })
const manned = defineModel<'off' | 'on'>('manned', { required: true })
/** How two aircraft take off. */
const takeoff = defineModel<'apart' | 'together'>('takeoff', { required: true })
/** The others may make mistakes at the radio. */
const slips = defineModel<'on' | 'off'>('slips', { required: true })
/** `live`: in real time, the only mode where the others make mistakes. */
defineProps<{ live: boolean; start: Wishes['start']; hasPoints: boolean; hasWingmen: boolean; hasTraffic: boolean; /** This airfield is not always controlled: a controller may be on duty. */ mayBeManned: boolean }>()
</script>

<template>
  <label v-if="mayBeManned" class="option mb-5">
    <input v-model="manned" type="checkbox" true-value="on" false-value="off" class="mt-1.5 size-4 shrink-0 accent-ink" />
    <span><strong>{{ ui.flight.manned }}</strong><span class="block text-sm text-ink-soft">{{ ui.flight.mannedHint }}</span></span>
  </label>
  <div class="mb-5 grid gap-3 sm:grid-cols-2">
    <label v-if="start === 'arrival'">
      <span class="mb-1 block font-bold">{{ ui.flight.from }}</span>
      <select v-model="from" class="field">
        <option v-for="(text, x) in ui.flight.directions" :key="x" :value="x">{{ text }}</option>
      </select>
    </label>
    <label v-if="hasTraffic">
      <span class="mb-1 block font-bold">{{ ui.flight.traffic }}</span>
      <select v-model="traffic" class="field">
        <option v-for="(text, x) in ui.flight.others" :key="x" :value="x">{{ text }}</option>
      </select>
    </label>
  </div>
  <label v-if="hasTraffic && live && traffic !== 'none'" class="option mb-5">
    <input v-model="slips" type="checkbox" true-value="on" false-value="off" class="mt-1.5 size-4 shrink-0 accent-ink" />
    <span><strong>{{ ui.flight.slips }}</strong><span class="block text-sm text-ink-soft">{{ ui.flight.slipsHint }}</span></span>
  </label>
  <label v-if="hasWingmen" class="mb-5 block">
    <span class="mb-1 block font-bold">{{ ui.flight.wingmen }}</span>
    <select v-model="wingmen" class="field">
      <option v-for="(text, x) in ui.flight.wing" :key="x" :value="x">{{ text }}</option>
    </select>
    <span class="mt-1 block text-sm text-ink-soft">{{ start === 'arrival' ? ui.flight.wingmenHint : ui.flight.departureHint }}</span>
  </label>
  <label v-if="hasWingmen && start === 'parking' && wingmen === '1'" class="mb-5 block">
    <span class="mb-1 block font-bold">{{ ui.flight.takeoff }}</span>
    <select v-model="takeoff" class="field">
      <option v-for="(text, x) in ui.flight.takeoffs" :key="x" :value="x">{{ text }}</option>
    </select>
  </label>
  <label v-if="hasPoints" class="option mb-5">
    <input v-model="points" type="checkbox" true-value="on" false-value="off" class="mt-1.5 size-4 shrink-0 accent-ink" />
    <span><strong>{{ ui.flight.points }}</strong><span class="block text-sm text-ink-soft">{{ ui.flight.pointsHint }}</span></span>
  </label>
</template>
