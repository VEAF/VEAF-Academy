import { computed, ref, type Ref } from 'vue'

/**
 * The box of the circuit, in an exercise. `wanted`: the choice of the pilot, kept from one flight to the next. `gives`:
 * the circuit would tell the runway in use at the moment shown. Then the box unticks by itself, and says why. The pilot
 * may tick it again, but not in an exam.
 */
export function useCircuit(wanted: Ref<boolean>, gives: () => boolean, exam = false) {
  /** Ticked again by a pilot who knows what it gives. */
  const insisted = ref(false)
  const shown = computed({
    get: () => wanted.value && (insisted.value || !gives()),
    set: (now) => {
      wanted.value = now
      insisted.value = now && !exam && gives()
    },
  })
  const hidden = computed(() => gives() && !shown.value && (exam || wanted.value))
  const locked = computed(() => exam && gives())
  return { shown, hidden, locked }
}
