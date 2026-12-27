import { onBeforeUnmount, onMounted, watch } from 'vue'

const MARK = 'away'
interface Browser {
  state: unknown
  pushState: (state: unknown, unused: string) => void
  replaceState: (state: unknown, unused: string) => void
  back: () => void
}

/**
 * The « back » button of the browser, inside the app. Away from the home page there is one more entry in the history, so
 * « back » comes here instead of leaving the app. `goBack` does what it wants with it, and may stay where it is.
 * `readLink`: takes the link that the address may hold out of it, and says whether there was one.
 */
export function backGuard(browser: Browser, away: () => boolean, goBack: () => void, readLink: () => boolean = () => false) {
  // After a reload, the entry is still there.
  let guarded = browser.state === MARK
  const guard = () => {
    if (guarded || !away()) return
    browser.pushState(MARK, '')
    guarded = true
  }
  /** A link opened while the app runs adds an entry by itself, and the browser tells it like « back ». */
  function onLink() {
    if (!readLink()) return false
    browser.replaceState(MARK, '')
    return (guarded = true)
  }
  function onPop() {
    if (onLink()) return
    guarded = browser.state === MARK
    // The « forward » button.
    if (guarded) return
    // The pilot came home by a button of the app: the entry was left over, and « back » means to leave.
    if (!away()) return browser.back()
    goBack()
    guard()
  }
  return { guard, onPop, onLink }
}

export function useBack(away: () => boolean, goBack: () => void, readLink: () => boolean) {
  let back: ReturnType<typeof backGuard> | undefined
  onMounted(() => {
    // The app opens with it: the page has its entry already.
    readLink()
    back = backGuard(window.history, away, goBack, readLink)
    window.addEventListener('popstate', back.onPop)
    window.addEventListener('hashchange', back.onLink)
    watch(away, back.guard, { immediate: true })
  })
  onBeforeUnmount(() => {
    if (!back) return
    window.removeEventListener('popstate', back.onPop)
    window.removeEventListener('hashchange', back.onLink)
  })
}
