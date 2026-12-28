<script setup lang="ts">
import { computed } from 'vue'
import type { Role, Wishes } from '../exercise/scenario'
import { ui } from '../ui'

/** How the pilot arrives, and who else is there. */
const from = defineModel<Wishes['from']>('from', { required: true })
const traffic = defineModel<Wishes['traffic']>('traffic', { required: true })
const points = defineModel<'off' | 'on'>('points', { required: true })
const wingmen = defineModel<'0' | '1' | '3'>('wingmen', { required: true })
/** How two aircraft take off. */
const takeoff = defineModel<'apart' | 'together'>('takeoff', { required: true })
/** Whom the pilot flies, in a flight. */
const role = defineModel<Role>('role', { default: 'leader' })
/** The others may make mistakes at the radio. */
const slips = defineModel<'on' | 'off'>('slips', { required: true })
/** `live`: in real time. Otherwise step by step, where the flight stops when the others have talked. */
const props = defineProps<{ live: boolean; start: Wishes['start']; hasPoints: boolean; hasWingmen: boolean; /** The last wingman has an exercise here. */ hasSeat?: boolean; /** The exercise has other aircraft. */ hasTraffic: boolean; /** With a controller, who takes the others into account. */ controlled: boolean }>()
/** What the choice changes with a tower. */
const byTower = computed(() => {
  if (!props.controlled || !props.hasTraffic) return undefined
  const { behindTower, byTower: waits } = ui.flight
  return (props.start === 'parking' ? behindTower : waits[wingmen.value === '0' ? 'alone' : 'flight'])[traffic.value]
})
// A choice that means nothing for this flight stays there, with the reason. What the pilot has chosen is kept.
const { why } = ui.flight
const follows = computed(() => props.hasSeat && role.value === 'wingman' && wingmen.value !== '0')
const noSlips = computed(() => {
  if (props.live && props.controlled) return why.slipsTower
  if (!props.live && follows.value) return why.slipsLeader
  return !props.hasTraffic || traffic.value === 'none' ? why.slipsNobody : undefined
})
const slipsHint = computed(() => (props.live ? ui.flight.slipsHint : props.controlled ? ui.flight.stopsTower : ui.flight.stopsHint))
const slipsName = computed(() => (props.live ? ui.flight.slips : ui.flight.stops))
/** With a controller, always by a point of the chart. */
const noPoints = computed(() => (props.controlled ? why.points[props.start] : undefined))
const OFF = 'cursor-not-allowed border-dashed bg-desk text-ink-soft hover:border-line has-checked:border-line'
</script>

<template>
  <div class="mb-5 grid gap-3 sm:grid-cols-2">
    <label v-if="start === 'arrival'">
      <span class="mb-1 block font-bold">{{ ui.flight.from }}</span>
      <select v-model="from" class="field">
        <option v-for="(text, x) in ui.flight.directions" :key="x" :value="x">{{ text }}</option>
      </select>
    </label>
    <label>
      <span class="mb-1 block font-bold">{{ ui.flight.traffic }}</span>
      <select v-if="hasTraffic" v-model="traffic" class="field">
        <option v-for="(text, x) in ui.flight.others" :key="x" :value="x">{{ text }}</option>
      </select>
      <template v-else>
        <select disabled class="field cursor-not-allowed text-ink-soft"><option>{{ ui.flight.others.none }}</option></select>
        <span class="mt-1 block text-sm text-ink-soft">{{ why.traffic }}</span>
      </template>
      <span v-if="byTower" class="mt-1 block text-sm text-ink-soft">{{ byTower }}</span>
    </label>
  </div>
  <label v-if="noSlips" class="option mb-5" :class="OFF">
    <input type="checkbox" disabled class="mt-1.5 size-4 shrink-0 accent-ink" />
    <span><strong>{{ slipsName }}</strong><span class="block text-sm">{{ noSlips }}</span></span>
  </label>
  <label v-else class="option mb-5">
    <input v-model="slips" type="checkbox" true-value="on" false-value="off" class="mt-1.5 size-4 shrink-0 accent-ink" />
    <span><strong>{{ slipsName }}</strong><span class="block text-sm text-ink-soft">{{ slipsHint }}</span></span>
  </label>
  <label v-if="hasWingmen" class="mb-5 block">
    <span class="mb-1 block font-bold">{{ ui.flight.wingmen }}</span>
    <select v-model="wingmen" class="field">
      <option v-for="(text, x) in ui.flight.wing" :key="x" :value="x">{{ text }}</option>
    </select>
    <span v-if="!follows" class="mt-1 block text-sm text-ink-soft">{{ start === 'arrival' ? ui.flight.wingmenHint : ui.flight.departureHint }}</span>
  </label>
  <label v-if="hasWingmen && wingmen !== '0'" class="mb-5 block">
    <span class="mb-1 block font-bold">{{ ui.flight.role }}</span>
    <select v-if="hasSeat" v-model="role" class="field">
      <option v-for="(text, x) in ui.flight.roles" :key="x" :value="x">{{ text }}</option>
    </select>
    <select v-else disabled class="field cursor-not-allowed text-ink-soft"><option>{{ ui.flight.roles.leader }}</option></select>
    <span v-if="follows || !hasSeat" class="mt-1 block text-sm text-ink-soft">{{ hasSeat ? ui.flight.wingmanHint[wingmen] : ui.flight.noRole }}</span>
  </label>
  <label v-if="hasWingmen && start === 'parking' && wingmen === '1'" class="mb-5 block">
    <span class="mb-1 block font-bold">{{ ui.flight.takeoff }}</span>
    <select v-model="takeoff" class="field">
      <option v-for="(text, x) in ui.flight.takeoffs" :key="x" :value="x">{{ text }}</option>
    </select>
  </label>
  <label v-if="noPoints" class="option mb-5" :class="OFF">
    <input type="checkbox" checked disabled class="mt-1.5 size-4 shrink-0 accent-ink" />
    <span><strong>{{ ui.flight.points }}</strong><span class="block text-sm">{{ noPoints }}</span></span>
  </label>
  <label v-else-if="hasPoints" class="option mb-5">
    <input v-model="points" type="checkbox" true-value="on" false-value="off" class="mt-1.5 size-4 shrink-0 accent-ink" />
    <span><strong>{{ ui.flight.points }}</strong><span class="block text-sm text-ink-soft">{{ ui.flight.pointsHint }}</span></span>
  </label>
</template>
