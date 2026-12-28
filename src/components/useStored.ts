import { ref, watch, type Ref } from 'vue'

/** A choice of the pilot, kept from one visit to the next. The first option is the default one. `before`: the choice as it was saved elsewhere once. */
export function useStored<const T extends string>(name: string, options: readonly [T, ...T[]], before?: () => T | undefined): Ref<T> {
  const key = `veaf-academy.${name}`
  const read = () => {
    try {
      return options.find((x) => x === localStorage.getItem(key))
    } catch {
      return undefined // Storage blocked by the browser: the choice lasts as long as the page.
    }
  }
  const save = (value: T) => {
    try {
      localStorage.setItem(key, value)
    } catch {
      // Same as above.
    }
  }
  const kept = read()
  const old = kept ? undefined : before?.()
  // At once: the other place forgets it the next time it is saved.
  if (old) save(old)
  const choice = ref(kept ?? old ?? options[0]) as Ref<T>
  watch(choice, save)
  return choice
}

/** What was saved under this name, whatever it is: for the choices that have changed since. */
export function savedAs(name: string): string | undefined {
  try {
    return localStorage.getItem(`veaf-academy.${name}`) ?? undefined
  } catch {
    return undefined
  }
}

/** The same, for choices that nobody keeps: they last as long as the page, and never touch those of the pilot. */
export const useUnsaved: typeof useStored = (_name, [first]) => ref(first) as ReturnType<typeof useStored<typeof first>>
