import { ref } from 'vue'
import { noteError } from '../journal/record'

/**
 * An error in the flight must not leave a still picture without a word: it goes to the console, the flight stops, and
 * `broken` tells the interface to offer another one.
 */
export function useGuard() {
  const broken = ref(false)
  const guard = <A extends unknown[]>(work: (...args: A) => void) => (...args: A): void => {
    if (broken.value) return
    try {
      work(...args)
    } catch (error) {
      console.error(error)
      noteError(error)
      broken.value = true
    }
  }
  return { broken, guard }
}
