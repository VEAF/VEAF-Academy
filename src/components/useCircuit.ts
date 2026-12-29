import { computed, ref, type Ref } from 'vue'
import { ui } from '../ui'

/**
 * The box of the circuit, in an exercise. `wanted`: the choice of the pilot, kept from one flight to the next. `gives`:
 * the circuit would tell the runway in use at the moment shown. Then the box unticks by itself, and says why. The pilot
 * may tick it again, but not in an exam. `neutral`: the chart has a circuit that tells nothing, and the box has nothing to
 * hide. It only says why the legs have no names. `controlled`: a tower gives the runway.
 */
export function useCircuit(wanted: Ref<boolean>, givesRunway: () => boolean, { exam = false, neutral = false, controlled = true } = {}) {
  const gives = () => givesRunway() && !neutral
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
  const note = computed(() => (hidden.value ? (controlled ? ui.circuitHidden : ui.circuitHiddenAlone) : neutral && wanted.value && givesRunway() ? ui.circuitNeutral : undefined))
  const locked = computed(() => exam && gives())
  return { shown, note, locked }
}
