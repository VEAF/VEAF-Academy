import { shallowRef, watch, type Ref } from 'vue'
import { writeSettings } from '../settings/settings'
import { replaceSettings, useSettings } from '../settings/useSettings'
import { deleteAccount, logOut, readSession, Refusal, saveSettings, type Account, type Offer } from './client'

/** `undefined` while the service has not answered: the app then shows nothing about accounts. */
const offer = shallowRef<Offer>()
const account = shallowRef<Account>()
/** The settings as the account has them. */
let saved: string | undefined
let timer: ReturnType<typeof setTimeout> | undefined
/** A flight is in progress: its settings must not change under the pilot. */
let isFlying = () => false

const forget = () => {
  account.value = undefined
  saved = undefined
  clearTimeout(timer)
  timer = undefined
}

async function push() {
  clearTimeout(timer)
  timer = undefined
  const text = writeSettings(useSettings())
  if (!account.value || text === saved) return
  const before = saved
  saved = text
  try {
    await saveSettings(JSON.parse(text))
  } catch (error) {
    // They stay in the browser. The next change tries again.
    if (saved === text) saved = before
    if (error instanceof Refusal && error.code === 'logged-out') forget()
  }
}

/** The account has its settings: they replace those of the device. It has none: it takes those of the device. */
function welcome(pilot: Account) {
  forget()
  account.value = pilot
  if (pilot.settings === null) return void push()
  const adopt = () => {
    if (account.value !== pilot) return
    replaceSettings(pilot.settings)
    saved = writeSettings(useSettings())
  }
  if (!isFlying()) return adopt()
  const stop = watch(isFlying, (now) => {
    if (now) return
    stop()
    adopt()
  })
}

/** Asks the service what it offers and who is logged in. Without a service, nothing happens. */
async function connect() {
  try {
    const { account: pilot, ...rest } = await readSession()
    offer.value = rest
    if (pilot) welcome(pilot)
    else forget()
  } catch {
    offer.value = undefined
    forget()
  }
}

async function leave(how: () => Promise<unknown>) {
  await how()
  forget()
  await connect()
}

let started = false
/** Once, at the start of the app. */
export function startAccount(flying: Ref<boolean>): Promise<void> {
  isFlying = () => flying.value
  if (!started) {
    started = true
    watch(useSettings(), () => {
      // `saved` is not known until the settings of the account have replaced those of the device.
      if (!account.value || saved === undefined) return
      clearTimeout(timer)
      timer = setTimeout(push, 800)
    })
    if (typeof window !== 'undefined') window.addEventListener('pagehide', () => timer && void push())
  }
  return connect()
}

export const useAccount = () => ({
  offer, account, welcome, connect,
  logOut: () => leave(async () => {
    // A change of the last second.
    if (timer) await push()
    await logOut()
  }),
  deleteAccount: () => leave(deleteAccount),
})
