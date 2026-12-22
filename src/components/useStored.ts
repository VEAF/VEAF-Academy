import { ref, watch, type Ref } from 'vue'

/** A choice of the pilot, kept from one visit to the next. The first option is the default one. */
export function useStored<const T extends string>(name: string, options: readonly [T, ...T[]]): Ref<T> {
  const key = `veaf-academy.${name}`
  const read = () => {
    try {
      return options.find((x) => x === localStorage.getItem(key))
    } catch {
      return undefined // Storage blocked by the browser: the choice lasts as long as the page.
    }
  }
  const choice = ref(read() ?? options[0]) as Ref<T>
  watch(choice, (value) => {
    try {
      localStorage.setItem(key, value)
    } catch {
      // Same as above.
    }
  })
  return choice
}
