import { reactive, watch } from 'vue'
import { readSettings, savedSlips, writeSettings, type Settings } from './settings'

/** The only place that knows where the settings are kept in the browser. `src/account` copies them to the account of the pilot, if any. */
const KEY = 'veaf-academy.settings'

function load(): Settings {
  try {
    return readSettings(localStorage.getItem(KEY))
  } catch {
    return readSettings(null) // Storage blocked by the browser: the settings last as long as the page.
  }
}

/** What the pilot had chosen when the mistakes of the others were a setting. */
export function slipsBefore(): 'on' | 'off' | undefined {
  try {
    return savedSlips(localStorage.getItem(KEY))
  } catch {
    return undefined
  }
}

let settings: Settings | undefined

/** The settings of the pilot: one object for the whole app. A change is saved at once. */
export function useSettings(): Settings {
  if (settings) return settings
  const mine = (settings = reactive(load()))
  watch(mine, (now) => {
    try {
      localStorage.setItem(KEY, writeSettings(now))
    } catch {
      // Same as above.
    }
  })
  return mine
}

/** The settings of the account take the place of those of the device. */
export function replaceSettings(saved: unknown): void {
  Object.assign(useSettings(), readSettings(JSON.stringify(saved)))
}
