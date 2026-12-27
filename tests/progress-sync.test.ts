import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { emptyProgress, entryOf, record, stateOf, type Progress } from '../src/progress/progress'

const ok = { errors: 0, review: [], complete: true }
const bad = { errors: 2, review: [], complete: true }
const archer = { id: 1, name: 'Archer' }
const ninja = { id: 2, name: 'Ninja' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

/** The service, with the accounts and the one that the cookie is for. */
function service() {
  const accounts = new Map<number, { revision: number; progress: Progress | null }>()
  const state = { accounts, cookie: 1, down: false, puts: 0, before: undefined as (() => void) | undefined }
  vi.stubGlobal('fetch', async (path: string, { method, body, headers }: RequestInit) => {
    if (state.down) throw new TypeError('Failed to fetch')
    if (path !== '/api/account/progress') return json({ code: 'not-found' }, 404)
    const shown = Number((headers as Record<string, string>)['X-Academy-Account'])
    if (shown !== state.cookie) return json({ code: 'other-account' }, 409)
    const account = accounts.get(shown) ?? { revision: 0, progress: null }
    accounts.set(shown, account)
    if (method === 'GET') return json(account)
    state.puts++
    state.before?.()
    const sent = JSON.parse(body as string) as { revision: number; progress: Progress }
    if (sent.revision !== account.revision) return json({ code: 'stale' }, 409)
    Object.assign(account, { revision: account.revision + 1, progress: sent.progress })
    return json({ revision: account.revision })
  })
  return state
}

/** A browser: its storage stays from one page to the next. */
function browser() {
  const saved = new Map<string, string>()
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  }
  return {
    saved,
    /** A new page: new modules, the same storage. */
    async open() {
      vi.resetModules()
      vi.stubGlobal('localStorage', storage)
      return import('../src/progress/store')
    },
  }
}

const state = (p: Progress, id: string) => stateOf(entryOf(p, id))
const theirs = (lesson: string, at: number, errors = 0) =>
  record(emptyProgress(), lesson, () => ({ last: { at, errors, review: [] }, best: { at, errors, review: [] } }), at)

let server: ReturnType<typeof service>
beforeEach(() => {
  server = service()
})
afterEach(() => vi.unstubAllGlobals())

describe('without an account', () => {
  it('stays in the browser, from one page to the next, and asks nothing to the service', async () => {
    const pc = browser()
    const first = await pc.open()
    first.lessonStarted('depart')
    first.lessonSeen('tour-de-piste-a10')
    first.lessonFlown('arrivee-points', bad)
    const again = await pc.open()
    const { progress } = again.useProgress()
    expect([state(progress.value, 'depart'), state(progress.value, 'tour-de-piste-a10'), state(progress.value, 'arrivee-points')]).toEqual(['started', 'seen', 'retry'])
    expect(server.puts).toBe(0)
  })
  it('keeps a lesson of the last wingman under their own role', async () => {
    const page = await browser().open()
    page.lessonSeen('ailier-depart')
    page.lessonFlown('ailier-break', bad)
    page.lessonSeen('depart')
    const { lessons } = page.useProgress().progress.value
    expect(Object.entries(lessons).map(([id, roles]) => [id, Object.keys(roles)])).toEqual([['ailier-break', ['wingman']], ['ailier-depart', ['wingman']], ['depart', ['lead']]])
  })
  it('says nothing of a flight that was not all done, unless it had mistakes', async () => {
    const page = await browser().open()
    page.lessonFlown('depart', { ...ok, complete: false })
    expect(state(page.useProgress().progress.value, 'depart')).toBe('none')
    page.lessonFlown('depart', { ...bad, complete: false })
    expect(state(page.useProgress().progress.value, 'depart')).toBe('retry')
  })
  it('lasts as long as the page when the browser blocks its storage', async () => {
    vi.resetModules()
    const blocked = () => {
      throw new Error('blocked')
    }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked })
    const page = await import('../src/progress/store')
    page.lessonSeen('depart')
    expect(state(page.useProgress().progress.value, 'depart')).toBe('seen')
  })
})

describe('with an account', () => {
  it('shows what the account has, on a new device', async () => {
    server.accounts.set(1, { revision: 4, progress: theirs('depart', 10) })
    const page = await browser().open()
    await page.setProgressOwner(archer)
    expect(state(page.useProgress().progress.value, 'depart')).toBe('passed')
    expect(server.puts).toBe(0)
  })
  it('sends what is done, and keeps the results of another device', async () => {
    const pc = browser()
    const phone = browser()
    const onPc = await pc.open()
    await onPc.setProgressOwner(archer)
    onPc.lessonFlown('depart', ok)
    await onPc.syncProgress()
    const onPhone = await phone.open()
    await onPhone.setProgressOwner(archer)
    onPhone.lessonFlown('arrivee-points', bad)
    onPhone.lessonFlown('depart', bad)
    await onPhone.syncProgress()
    const account = server.accounts.get(1)!.progress!
    expect(state(account, 'arrivee-points')).toBe('retry')
    expect(entryOf(account, 'depart')).toMatchObject({ last: { errors: 2 }, best: { errors: 0 } })
    // The first device had not seen it: it takes it at its next exchange.
    await onPc.syncProgress()
    expect(state(onPc.useProgress().progress.value, 'arrivee-points')).toBe('retry')
  })
  it('reads again when another device saved in between', async () => {
    const page = await browser().open()
    await page.setProgressOwner(archer)
    server.before = () => {
      server.before = undefined
      server.accounts.set(1, { revision: 7, progress: theirs('arrivee-points', 5) })
    }
    page.lessonFlown('depart', ok)
    await page.syncProgress()
    const account = server.accounts.get(1)!.progress!
    expect([state(account, 'depart'), state(account, 'arrivee-points')]).toEqual(['passed', 'passed'])
  })
  it('keeps what is done while the network is cut, and sends it later, even after the page is closed', async () => {
    const pc = browser()
    const page = await pc.open()
    await page.setProgressOwner(archer)
    server.down = true
    page.lessonFlown('depart', ok)
    await page.syncProgress()
    expect(page.useProgress().unsent.value).toBe(true)
    expect(state(page.useProgress().progress.value, 'depart')).toBe('passed')
    server.down = false
    const next = await pc.open()
    await next.setProgressOwner(archer)
    expect(state(server.accounts.get(1)!.progress!, 'depart')).toBe('passed')
    expect(next.useProgress().unsent.value).toBe(false)
  })
  it('keeps it in the browser too when the service is older or gone', async () => {
    const page = await browser().open()
    vi.stubGlobal('fetch', async () => json({ detail: 'Not Found' }, 404))
    await page.setProgressOwner(archer)
    page.lessonSeen('depart')
    await page.syncProgress()
    expect(state(page.useProgress().progress.value, 'depart')).toBe('seen')
    expect(page.useProgress().unsent.value).toBe(true)
  })
  it('does not write over what a later version of the app saved', async () => {
    const newer = { version: 9, lessons: {} } as unknown as Progress
    server.accounts.set(1, { revision: 1, progress: newer })
    const page = await browser().open()
    await page.setProgressOwner(archer)
    page.lessonSeen('depart')
    await page.syncProgress()
    expect(server.puts).toBe(0)
    expect(server.accounts.get(1)!.progress).toEqual(newer)
  })
  it('starts again on the account too, and on the other devices', async () => {
    const [pc, phone] = [browser(), browser()]
    const onPhone = await phone.open()
    await onPhone.setProgressOwner(archer)
    onPhone.lessonFlown('depart', ok)
    await onPhone.syncProgress()
    const onPc = await pc.open()
    await onPc.setProgressOwner(archer)
    onPc.forgetProgress()
    await onPc.syncProgress()
    expect(server.accounts.get(1)!.progress!.lessons).toEqual({})
    const later = await phone.open()
    await later.setProgressOwner(archer)
    expect(later.useProgress().progress.value.lessons).toEqual({})
  })
})

describe('on a shared computer', () => {
  it('adds what was done without an account only when the pilot says so', async () => {
    const pc = browser()
    const page = await pc.open()
    page.lessonFlown('depart', ok)
    server.accounts.set(1, { revision: 1, progress: theirs('arrivee-points', 10) })
    await page.setProgressOwner(archer)
    const { progress, offered } = page.useProgress()
    expect(state(progress.value, 'depart')).toBe('none')
    expect(server.puts).toBe(0)
    expect(offered.value && state(offered.value, 'depart')).toBe('passed')
    page.takeOffered()
    await page.syncProgress()
    expect(offered.value).toBeUndefined()
    expect([state(progress.value, 'depart'), state(progress.value, 'arrivee-points')]).toEqual(['passed', 'passed'])
    expect(state(server.accounts.get(1)!.progress!, 'depart')).toBe('passed')
    // It is theirs now: nothing is left for the next one.
    await page.setProgressOwner(undefined)
    expect(page.useProgress().progress.value.lessons).toEqual({})
  })
  it('does not erase the account with a « start again » made without it', async () => {
    const page = await browser().open()
    server.accounts.set(1, { revision: 1, progress: theirs('arrivee-points', 10) })
    page.lessonSeen('depart')
    page.forgetProgress()
    await new Promise((done) => setTimeout(done, 2))
    page.lessonSeen('tour-de-piste-a10')
    await page.setProgressOwner(archer)
    page.takeOffered()
    await page.syncProgress()
    expect(Object.keys(server.accounts.get(1)!.progress!.lessons)).toEqual(['arrivee-points', 'tour-de-piste-a10'])
  })
  it('keeps a « start again » that the account has not received, after the logout', async () => {
    const pc = browser()
    const page = await pc.open()
    server.accounts.set(1, { revision: 1, progress: theirs('depart', 10) })
    await page.setProgressOwner(archer)
    server.down = true
    page.forgetProgress()
    await page.syncProgress()
    page.dropProgressOf(archer)
    server.down = false
    await page.setProgressOwner(undefined)
    await page.setProgressOwner(archer)
    expect(server.accounts.get(1)!.progress!.lessons).toEqual({})
  })
  it('leaves it apart when the pilot says no, and asks again only after something new', async () => {
    const pc = browser()
    const page = await pc.open()
    page.lessonSeen('depart')
    await page.setProgressOwner(archer)
    page.leaveOffered()
    expect(page.useProgress().offered.value).toBeUndefined()
    const next = await pc.open()
    await next.setProgressOwner(archer)
    expect(next.useProgress().offered.value).toBeUndefined()
    await next.setProgressOwner(undefined)
    expect(state(next.useProgress().progress.value, 'depart')).toBe('seen')
    await new Promise((done) => setTimeout(done, 2))
    next.lessonSeen('arrivee-points')
    await next.setProgressOwner(archer)
    expect(next.useProgress().offered.value).toBeDefined()
    expect(server.puts).toBe(0)
  })
  it('never gives the progress of one account to another', async () => {
    const pc = browser()
    const page = await pc.open()
    await page.setProgressOwner(archer)
    server.down = true
    page.lessonFlown('depart', ok)
    await page.syncProgress()
    // Gone without the account having received it: the copy stays, under the name of its pilot.
    page.dropProgressOf(archer)
    await page.setProgressOwner(undefined)
    expect(page.useProgress().progress.value.lessons).toEqual({})
    server.down = false
    server.cookie = 2
    await page.setProgressOwner(ninja)
    expect(page.useProgress().progress.value.lessons).toEqual({})
    expect(page.useProgress().offered.value).toBeUndefined()
    page.lessonSeen('arrivee-points')
    await page.syncProgress()
    expect(Object.keys(server.accounts.get(2)!.progress!.lessons)).toEqual(['arrivee-points'])
    // Its pilot comes back: it reaches their account.
    server.cookie = 1
    await page.setProgressOwner(archer)
    expect(state(server.accounts.get(1)!.progress!, 'depart')).toBe('passed')
  })
  it('removes the copy of an account that has everything, at the logout', async () => {
    const pc = browser()
    const page = await pc.open()
    await page.setProgressOwner(archer)
    page.lessonSeen('depart')
    await page.syncProgress()
    expect(pc.saved.has(page.accountKey(archer))).toBe(true)
    page.dropProgressOf(archer)
    expect(pc.saved.has(page.accountKey(archer))).toBe(false)
  })
  it('sends nothing to the account of another tab', async () => {
    const page = await browser().open()
    await page.setProgressOwner(archer)
    // Another tab has logged in to another account: the cookie is shared.
    server.cookie = 2
    page.lessonSeen('depart')
    await page.syncProgress()
    expect(server.accounts.get(2)).toBeUndefined()
    expect(server.puts).toBe(0)
  })
  it('asks who is logged in when the service refuses this account', async () => {
    const page = await browser().open()
    let asked = 0
    page.whenRefused(() => asked++)
    await page.setProgressOwner(archer)
    server.cookie = 2
    page.lessonSeen('depart')
    await page.syncProgress()
    expect(asked).toBeGreaterThan(0)
  })
  it('gives a flight to the pilot who began it, not to the one another tab has brought', async () => {
    const page = await browser().open()
    await page.setProgressOwner(archer)
    const began = page.progressKey()
    server.cookie = 2
    await page.setProgressOwner(ninja)
    page.lessonFlown('depart', ok, began)
    await page.syncProgress()
    expect(server.accounts.get(2)!.progress).toBeNull()
    expect(page.useProgress().progress.value.lessons).toEqual({})
  })
  it('keeps the progress made without an account when the browser cannot take it under the account', async () => {
    const pc = browser()
    const page = await pc.open()
    page.lessonSeen('depart')
    await page.setProgressOwner(archer)
    pc.saved.set(page.accountKey(archer), JSON.stringify({ data: { version: 9 } }))
    page.takeOffered()
    expect(pc.saved.has(page.ANONYMOUS_KEY)).toBe(true)
  })
  it('removes all of a deleted account, and keeps what was done without one', async () => {
    const pc = browser()
    const page = await pc.open()
    page.lessonSeen('arrivee-points')
    await page.setProgressOwner(archer)
    server.down = true
    page.lessonSeen('depart')
    page.leaveOffered()
    page.dropProgressOf(archer, true)
    expect(pc.saved.has(page.accountKey(archer))).toBe(false)
    expect(pc.saved.get(page.APART_KEY)).toBe('{}')
    expect(pc.saved.has(page.ANONYMOUS_KEY)).toBe(true)
  })
})

describe('the account and the progress', () => {
  it('knows whose it is only once the service has answered, and leaves nothing after the logout', async () => {
    const pc = browser()
    const account = { id: 1, name: 'Archer', admin: false, discord: false, settings: null }
    let logged: typeof account | null = account
    const progress = server
    const inner = globalThis.fetch
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      if (path === '/api/session') return json({ discord: false, places: true, account: logged })
      if (path === '/api/logout') return (logged = null), new Response(null, { status: 204 })
      if (path === '/api/account/settings') return new Response(null, { status: 204 })
      return inner(path, init)
    })
    const store = await pc.open()
    const { startAccount, useAccount } = await import('../src/account/useAccount')
    await startAccount(ref(false))
    await vi.waitFor(() => expect(store.useProgress().unsent.value).toBe(false))
    store.lessonSeen('depart')
    await useAccount().logOut()
    await vi.waitFor(() => expect(store.useProgress().progress.value.lessons).toEqual({}))
    expect(state(progress.accounts.get(1)!.progress!, 'depart')).toBe('seen')
    expect(pc.saved.has(store.accountKey(account))).toBe(false)
  })
})

