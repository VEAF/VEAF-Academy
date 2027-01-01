import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import { keyOf, placeOf } from '../settings/keys'
import { useSettings } from '../settings/useSettings'

/**
 * The keys of the step by step mode, the same as in real time. A digit presses the choice with this number: the buttons
 * with `data-pick`, in their order. The key that sends a message presses the button to go on, `data-go`. The one that
 * closes presses `data-back`. What is on screen decides: no other list can disagree with it.
 */
export function useStepKeys(panel: Ref<HTMLElement | undefined>) {
  const { keys } = useSettings()
  function onKey(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey || event.repeat || document.querySelector('dialog[open]')) return
    const key = keyOf(event)
    // On a button, Enter already presses it.
    if (key === 'enter' && event.target instanceof HTMLElement && event.target.closest('button, a, summary, input')) return
    const button = (what: string) => panel.value?.querySelectorAll<HTMLButtonElement>(`[data-${what}]`) ?? []
    const pressed = key === keys.send ? button('go')[0] : key === keys.close ? button('back')[0] : button('pick')[placeOf(event, keys)]
    if (!pressed) return
    event.preventDefault()
    pressed.click()
  }
  onMounted(() => window.addEventListener('keydown', onKey))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
}
