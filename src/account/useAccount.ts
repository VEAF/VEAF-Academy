import { ref, shallowRef, watch, type Ref } from 'vue'
import { dropProgressOf, setProgressOwner, syncProgress, whenRefused } from '../progress/store'
import { writeSettings } from '../settings/settings'
import { replaceSettings, useSettings } from '../settings/useSettings'
import { deleteAccount, logOut, readSession, Refusal, saveSettings, setShown, type Account, type Offer } from './client'

/** `undefined` until the service has answered: the app then shows nothing about accounts. */
const offer = shallowRef<Offer>()
const account = shallowRef<Account>()
/** The first answer has not come yet. */
const pending = ref(true)
/** The settings as the account has them. `undefined`: it has none, or not known. */
let saved: string | undefined
/** The settings of the account wait for the end of the flight: those of the device must not replace them. */
let adopting = false
/** The last change is not in the account: the service did not take it. */
const unsaved = ref(false)
/** One save after the other: an older one must not arrive last. */
let saves: Promise<void> = Promise.resolve()
let timer: ReturnType<typeof setTimeout> | undefined
/** A flight is in progress: its settings must not change under the pilot. */
let isFlying = () => false

const forget = () => {
  account.value = undefined
  setShown()
  saved = undefined
  adopting = false
  unsaved.value = false
  clearTimeout(timer)
  timer = undefined
}

function push(): Promise<void> {
  clearTimeout(timer)
  timer = undefined
  return (saves = saves.then(save))
}

async function save() {
  const text = writeSettings(useSettings())
  if (!account.value || adopting) return
  if (text === saved) return void (unsaved.value = false)
  const before = saved
  saved = text
  try {
    await saveSettings(JSON.parse(text))
    unsaved.value = false
  } catch (error) {
    // They stay in the browser. The next change tries again.
    if (saved === text) saved = before
    unsaved.value = true
    if (error instanceof Refusal && error.code === 'logged-out') forget()
    await followOtherTab(error)
  }
}

/** The account has its settings: they replace those of the device. It has none: it takes those of the device. */
function welcome(pilot: Account) {
  forget()
  account.value = pilot
  setShown(pilot.id)
  if (pilot.settings === null) return void push()
  const adopt = () => {
    if (account.value !== pilot) return
    adopting = false
    replaceSettings(pilot.settings)
    saved = writeSettings(useSettings())
  }
  if (!isFlying()) return adopt()
  adopting = true
  const stop = watch(isFlying, (now) => {
    if (now) return
    stop()
    adopt()
  })
}

/** Another tab has logged in to another account: shows this one, as after opening the page again. */
async function followOtherTab(error: unknown) {
  if (error instanceof Refusal && error.code === 'other-account') await connect()
}

/** Says to the other tabs who is logged in: they share the cookie. Written only when it changes, so they do not answer back for ever. */
const SESSION_KEY = 'veaf-academy.session'
function tellOtherTabs() {
  try {
    const now = account.value ? String(account.value.id) : ''
    if (localStorage.getItem(SESSION_KEY) !== now) localStorage.setItem(SESSION_KEY, now)
  } catch {
    // Storage blocked by the browser: the service still refuses what is for another account.
  }
}

/** Asks the service what it offers and who is logged in. Without a service, nothing happens. */
async function connect() {
  try {
    const { account: pilot, ...rest } = await readSession()
    offer.value = rest
    if (pilot) welcome(pilot)
    else forget()
    tellOtherTabs()
  } catch {
    offer.value = undefined
    forget()
  } finally {
    pending.value = false
  }
}

async function leave(how: () => Promise<unknown>) {
  try {
    await how()
  } catch (error) {
    await followOtherTab(error)
    throw error
  }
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
      if (!account.value || adopting) return
      clearTimeout(timer)
      timer = setTimeout(push, 800)
    })
    whenRefused(() => void connect())
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => timer && void push())
      // Another tab has logged in or out: this one must not go on under the former name.
      window.addEventListener('storage', (event) => event.key === SESSION_KEY && void connect())
    }
    // Once the service has answered: until then, nobody knows whose progress it is.
    watch(() => !pending.value && (account.value ? `${account.value.id} ${account.value.name}` : ''), (now) => {
      if (now !== false) void setProgressOwner(account.value)
    })
  }
  return connect()
}

export const useAccount = () => ({
  offer, account, pending, unsaved, connect,
  /** After a login on this page. */
  welcome: (pilot: Account) => {
    welcome(pilot)
    tellOtherTabs()
  },
  logOut: async () => {
    const pilot = account.value
    await leave(async () => {
      // A change of the last second.
      if (timer) await push()
      await syncProgress()
      await logOut()
    })
    // The next one at this computer must not find it. What the account did not get stays, under its name.
    if (pilot) dropProgressOf(pilot)
  },
  deleteAccount: async () => {
    const pilot = account.value
    await leave(deleteAccount)
    if (pilot) dropProgressOf(pilot, true)
  },
})
