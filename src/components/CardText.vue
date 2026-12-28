<script setup lang="ts">
import { computed } from 'vue'
import type { LessonPause } from '../data/schema'
import type { Scenario } from '../exercise/scenario'
import { cardOf, pieceOfCard, type CardField } from '../review/places'
import { useReview, type Asked } from '../review/useReview'
import ReviewPencil from './ReviewPencil.vue'

/** A text of a card, with the change of an instructor if there is one. Always as text: what they write is never HTML. */
const props = defineProps<{ scenario: Scenario; pause: LessonPause; field: CardField; label: string }>()
const { find } = useReview()
const piece = computed(() => pieceOfCard(props.scenario, props.pause, props.field)!)
const at = computed(() => cardOf(props.pause))
const after = computed(() => find(piece.value, at.value)?.after)
const text = computed(() => piece.value.render(after.value ?? piece.value.raw))
const asks = computed((): Asked => ({ ...at.value, title: props.label, texts: [{ label: props.label, piece: piece.value }] }))
</script>

<template><span :class="after !== undefined && 'bg-magenta-pale'">{{ text }}</span><ReviewPencil :about="label" :asks="asks" /></template>
