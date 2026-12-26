import { onBeforeUnmount, onMounted, watch } from 'vue'

const MARK = 'away'
interface Browser {
  state: unknown
  pushState: (state: unknown, unused: string) => void
  back: () => void
}

/**
 * The « back » button of the browser, inside the app. Away from the home page there is one more entry in the history, so
 * « back » comes here instead of leaving the app. `goBack` does what it wants with it, and may stay where it is.
 */
export function backGuard(browser: Browser, away: () => boolean, goBack: () => void) {
  // After a reload, the entry is still there.
  let guarded = browser.state === MARK
  const guard = () => {
    if (guarded || !away()) return
    browser.pushState(MARK, '')
    guarded = true
  }
  function onPop() {
    guarded = browser.state === MARK
    // The « forward » button.
    if (guarded) return
    // The pilot came home by a button of the app: the entry was left over, and « back » means to leave.
    if (!away()) return browser.back()
    goBack()
    guard()
  }
  return { guard, onPop }
}

export function useBack(away: () => boolean, goBack: () => void) {
  let onPop: (() => void) | undefined
  onMounted(() => {
    const back = backGuard(window.history, away, goBack)
    onPop = back.onPop
    window.addEventListener('popstate', onPop)
    watch(away, back.guard, { immediate: true })
  })
  onBeforeUnmount(() => onPop && window.removeEventListener('popstate', onPop))
}
