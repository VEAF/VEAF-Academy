import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useCircuit } from '../src/components/useCircuit'
import { flyPerfectly } from '../src/exercise/reference'
import { circuitGivesRunway, knowsRunway } from '../src/exercise/route'
import { loadScenario } from '../src/exercise/scenario'

describe('the box of the circuit, in an exercise', () => {
  const box = (wanted = true, exam = false) => {
    const gives = ref(true)
    return { gives, ...useCircuit(ref(wanted), () => gives.value, exam) }
  }
  it('unticks by itself, says why, and comes back with the runway', () => {
    const { gives, shown, hidden } = box()
    expect([shown.value, hidden.value]).toEqual([false, true])
    gives.value = false
    expect([shown.value, hidden.value]).toEqual([true, false])
  })
  it('does what the pilot says when they tick it again', () => {
    const { gives, shown, hidden } = box()
    shown.value = true
    expect([shown.value, hidden.value]).toEqual([true, false])
    gives.value = false
    expect(shown.value).toBe(true)
  })
  it('stays unticked for a pilot who does not want it, without a reason to give', () => {
    const { gives, shown, hidden } = box()
    shown.value = true
    shown.value = false
    expect(hidden.value).toBe(false)
    gives.value = false
    expect(shown.value).toBe(false)
  })
  it('is locked in an exam until the runway is known, then it is up to the pilot', () => {
    const { gives, shown, hidden, locked } = box(false, true)
    expect([shown.value, hidden.value, locked.value]).toEqual([false, true, true])
    shown.value = true
    expect(shown.value).toBe(false)
    gives.value = false
    expect([shown.value, hidden.value, locked.value]).toEqual([true, false, false])
  })
})

describe('the circuit gives the runway in use', () => {
  it('before the take-off only, when the pilot leaves the parking', () => {
    const s = loadScenario('auto-information')
    const seen: boolean[] = []
    flyPerfectly(s, (x) => seen.push(circuitGivesRunway(s, x)))
    expect(seen[0]).toBe(true)
    // It never comes back once the aircraft has flown, not even on the way to the parking.
    expect(seen.lastIndexOf(true)).toBeLessThan(seen.indexOf(false))
    expect(seen.at(-1)).toBe(false)
  })
  it('as long as an arrival has not found it', () => {
    const s = loadScenario('auto-information', undefined, { start: 'arrival', weatherKnown: false, others: [] })
    flyPerfectly(s, (x) => expect(circuitGivesRunway(s, x)).toBe(!knowsRunway(s, x.route)))
  })
})
