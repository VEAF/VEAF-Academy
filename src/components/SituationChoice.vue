<script setup lang="ts">
import { computed } from 'vue'
import { airfields } from '../data'
import { directions } from '../exercise/arrival'
import { kindsLeft, namesThatCount, valuesFor, type kindNames } from '../scenario/draw'
import { fixed, isRandom, type Name } from '../scenario/format'
import { format, ui } from '../ui'
import ParamChoice from './ParamChoice.vue'
import type { Choices } from './useChoices'

/** The situation, choice by choice. Each one only offers what exists with the ones before it. */
const props = defineProps<{ choices: Choices }>()
const { flight, airfield, control, wingmen, role, direction, mission, radio, handover, traffic, slips, points, takeoff, own, flies } = props.choices
const { scenario: texts, flight: words } = ui

type Option<T> = { value: T; text: string }
/** What each choice shows and keeps: the value in use, whatever the pilot had chosen for another flight. */
const shown = <T extends string>(name: Name, choice: { value: T }, wordOf: (x: never) => string) =>
  computed<T>({
    get: () => {
      const now = fixed(own.value[name] as never)
      return (now === undefined ? 'any' : wordOf(now)) as T
    },
    set: (x) => (choice.value = x),
  })
const optionsOf = <T extends string>(name: (typeof kindNames)[number], list: Record<string, string>, wordOf: (x: never) => string = String) =>
  computed(() => {
    const values = valuesFor(own.value, name).map((x): Option<T> => ({ value: wordOf(x as never) as T, text: list[wordOf(x as never)]! }))
    return values.length > 1 ? [...values, { value: 'any' as T, text: texts.random }] : values
  })
const yesNo = (x: boolean) => (x ? 'yes' : 'no')

const fieldNames = Object.fromEntries(Object.values(airfields).map((x) => [x.id, x.name]))

const theFlight = shown('flight', flight, String)
/** An approach by the ILS or the TACAN: the pilot is alone, and never by the reporting points. */
const byInstruments = computed(() => theFlight.value === 'ils' || theFlight.value === 'tacan')
const flights = optionsOf<typeof flight.value>('flight', texts.flights)
const theField = shown('airfield', airfield, String)
const fields = optionsOf<string>('airfield', fieldNames)
const theControl = shown('controlled', control, yesNo)
const someControls = optionsOf<typeof control.value>('controlled', texts.control, yesNo)
/** In the same order everywhere, whichever exercise comes first at this airfield. */
const controls = computed(() => (['no', 'yes', 'any'] as const).flatMap((x) => someControls.value.filter((o) => o.value === x)))
const theWing = shown('wingmen', wingmen, String)
const wings = optionsOf<typeof wingmen.value>('wingmen', words.wing)
const theRole = shown('role', role, String)
const seats = optionsOf<typeof role.value>('role', words.roles)

const kinds = computed(() => kindsLeft(own.value))
const counts = computed(() => namesThatCount(kinds.value))
const listOf = <T extends string>(list: Record<T, string>) => (Object.entries(list) as [T, string][]).map(([value, text]) => ({ value, text }))

/** Drawn, but the other choices leave one value only: the pilot reads which one. */
const always = (name: (typeof kindNames)[number], list: Record<string, string>, wordOf: (x: never) => string = String) => {
  const left = new Set(kinds.value.map((x) => list[wordOf(x[name] as never)]!))
  return isRandom(own.value[name]) && left.size === 1 ? format(texts.always, { value: [...left][0]! }) : undefined
}

const flightHint = computed(() => (theFlight.value === 'any' ? always('flight', texts.flights) : theFlight.value === 'departure' && theWing.value !== '0' ? texts.flightHints.wing : texts.flightHints[theFlight.value]))
const wingHint = computed(() => {
  if (theWing.value === 'any') return always('wingmen', words.wing)
  if (theWing.value === '0' || theFlight.value === 'any' || theRole.value !== 'leader') return undefined
  return theFlight.value === 'arrival' ? words.wingmenHint : words.departureHint
})
const roleHint = computed(() => (theRole.value === 'wingman' && (theWing.value === '1' || theWing.value === '3') ? words.wingmanHint[theWing.value] : undefined))
/** What the choice changes with a controller. */
const othersHint = computed(() => {
  if (theControl.value !== 'yes' || theFlight.value === 'any' || byInstruments.value) return undefined
  return (theFlight.value === 'arrival' ? words.byTower[theWing.value === '0' ? 'alone' : 'flight'] : words.behindTower)[traffic.value]
})
const steps = computed(() => flies.value === 'steps')
/** The mistakes mean nothing in this flight: the reason. What the pilot has chosen is kept. */
const noSlips = computed(() => {
  if (traffic.value === 'none' || !counts.value.includes('others')) return words.why.slipsNobody
  return steps.value && theRole.value === 'wingman' && theWing.value !== '0' ? words.why.slipsLeader : undefined
})
/** With a controller, the pilot has nothing to answer. */
const byTower = computed(() => kinds.value.every((x) => x.mistakes !== 'pilot'))
const slipsHint = computed(() => (steps.value ? (byTower.value ? words.stopsTower : words.stopsHint) : byTower.value ? words.slipsByTower : words.slipsHint))
/** Back from a mission, the pilot only comes from where no mountain is in the way. */
const ways = computed(() => (mission.value === 'on' && counts.value.includes('mission') ? directions.filter((x) => kinds.value.some((kind) => kind.mission.includes(x))) : directions))
const theDirection = shown('from', direction, String)
const from = computed(() => listOf(words.directions).filter(({ value }) => value === 'any' || ways.value.includes(value)))
const fromHint = computed(() => {
  if (ways.value.length === directions.length) return undefined
  const names = ways.value.map((x) => words.directions[x]).join(' ou ')
  return format(words.missionFrom, { ways: names.charAt(0).toUpperCase() + names.slice(1).replace(/ou D/, 'ou d') })
})
const missionHint = computed(() => (mission.value === 'off' ? undefined : words.missionHint[theControl.value]))
/** An arrival has two radios only when it comes back from a mission. */
const hasHandover = computed(() => kinds.value.some((x) => x.handover && (x.flight === 'departure' || mission.value !== 'off')))
const handoverHint = computed(() => words.handoverHint[theFlight.value === 'arrival' ? 'arrival' : 'departure'])
/** Step by step, the flight stops and the radio is always right. The last wingman follows their leader. */
const noRadio = computed(() => (steps.value ? words.why.radioSteps : handover.value === 'on' && hasHandover.value ? words.why.radioHandover : counts.value.includes('radio') ? undefined : words.why.radioWingman))
const noPoints = computed(() => {
  if (kinds.value.some((x) => x.points) || byInstruments.value) return undefined
  return words.why.points[kinds.value.some((x) => !x.controlled) ? 'mountains' : theFlight.value === 'arrival' ? 'arrival' : 'parking']
})
</script>

<template>
  <div class="mb-5 grid gap-x-4 gap-y-5 sm:grid-cols-2">
    <div data-tutorial="place" class="grid content-start gap-5">
      <ParamChoice v-model="theFlight" :label="texts.names.flight" :options="flights" :hint="flightHint" />
      <ParamChoice v-model="theField" :label="texts.names.airfield" :options="fields" :hint="always('airfield', fieldNames)" :why="texts.only" />
      <ParamChoice v-model="theControl" :label="texts.names.controlled" :options="controls" :hint="always('controlled', texts.control, yesNo)" :why="texts.only" />
    </div>
    <div class="grid content-start gap-5">
      <ParamChoice v-model="theWing" :label="words.wingmen" :options="wings" :hint="wingHint" :why="texts.only" />
      <ParamChoice v-if="counts.includes('role')" v-model="theRole" :label="words.role" :options="seats" :hint="roleHint" :why="words.noRole" />
      <ParamChoice v-if="counts.includes('together')" v-model="takeoff" :label="words.takeoff" :options="[...listOf(words.takeoffs), { value: 'any', text: texts.random }]" />
      <ParamChoice v-if="counts.includes('mission')" v-model="mission" :label="words.mission" :options="[{ value: 'off', text: texts.no }, { value: 'on', text: texts.yes }, { value: 'any', text: texts.random }]" :hint="missionHint" />
      <template v-if="hasHandover">
        <ParamChoice v-if="steps" :model-value="'off'" :label="words.handover" :options="[{ value: 'off', text: texts.no }]" :why="words.why.handoverSteps" />
        <ParamChoice v-else v-model="handover" :label="words.handover" :options="[{ value: 'off', text: texts.no }, { value: 'on', text: texts.yes }, { value: 'any', text: texts.random }]" :hint="handoverHint" />
      </template>
      <ParamChoice v-if="counts.includes('from')" v-model="theDirection" :label="words.from" :options="from" :hint="fromHint" />
    </div>
    <ParamChoice v-if="counts.includes('others')" v-model="traffic" :label="words.traffic" :options="listOf(words.others)" :hint="othersHint" />
    <ParamChoice v-else :model-value="'none'" :label="words.traffic" :options="[{ value: 'none', text: words.others.none }]" />
    <ParamChoice v-if="noSlips" :model-value="'off'" :label="steps ? words.stops : words.slips" :options="[{ value: 'off', text: texts.no }]" :why="noSlips" />
    <ParamChoice v-else v-model="slips" :label="steps ? words.stops : words.slips" :options="[{ value: 'on', text: texts.yes }, { value: 'off', text: texts.no }, { value: 'any', text: texts.random }]" :hint="slipsHint" />
    <ParamChoice v-if="counts.includes('points')" v-model="points" :label="words.points" :options="[{ value: 'off', text: texts.no }, { value: 'on', text: texts.yes }, { value: 'any', text: texts.random }]" :hint="words.pointsHint" />
    <ParamChoice v-else-if="noPoints" :model-value="'on'" :label="words.points" :options="[{ value: 'on', text: texts.yes }]" :why="noPoints" />
    <ParamChoice v-if="noRadio" :model-value="'off'" :label="words.radio" :options="[{ value: 'off', text: texts.no }]" :why="noRadio" />
    <ParamChoice v-else v-model="radio" :label="words.radio" :options="[{ value: 'off', text: texts.no }, { value: 'on', text: texts.yes }, { value: 'any', text: texts.random }]" :hint="words.radioHint" />
  </div>
</template>
