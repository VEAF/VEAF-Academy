import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { readArrival } from '../src/account/arrival'
import { isSession } from '../src/account/client'
import { defaultSettings } from '../src/settings/settings'

describe('the address', () => {
  it('may bring a link, or the pilot back from Discord', () => {
    expect(readArrival('#invitation=aB3_-x')).toEqual({ kind: 'invite', token: 'aB3_-x' })
    expect(readArrival('#mot-de-passe=aB3')).toEqual({ kind: 'password', token: 'aB3' })
    expect(readArrival('#compte=complet')).toEqual({ kind: 'discord', result: 'complet' })
    for (const x of ['', '#', '#invitation=', '#invitation=<b>', '#compte=x', '#other=a', 'invitation=a']) expect(readArrival(x), x).toBeUndefined()
  })
})

const ninja = { version: 1, ...defaultSettings(), callsign: { name: 'Ninja' }, voices: false }
const pilot = (settings: unknown) => ({ id: 7, name: 'Moi', admin: false, discord: false, settings })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('the account', () => {
  const calls: { method: string; path: string; body: unknown; shown?: string }[] = []
  /** What the service answers to each path. */
  let service: Record<string, () => Response>
  const puts = () => calls.filter((x) => x.method === 'PUT').map((x) => x.body)
  /** Without the exchanges about the progress: see `progress-sync.test.ts`. */
  const settingsCalls = () => calls.filter((x) => x.path !== '/api/account/progress')

  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    calls.length = 0
    service = {}
    vi.stubGlobal('fetch', async (path: string, { method, body, headers }: RequestInit) => {
      calls.push({ method: method!, path, body: body && JSON.parse(body as string), shown: (headers as Record<string, string>)['X-Academy-Account'] })
      const answer = service[path]
      if (!answer) throw new TypeError('Failed to fetch')
      return answer()
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  /** Opens the app. The modules are new each time, as on a new page. */
  async function open(flying = ref(false)) {
    const { startAccount, useAccount } = await import('../src/account/useAccount')
    const { useSettings } = await import('../src/settings/useSettings')
    const settings = useSettings()
    await startAccount(flying)
    await vi.advanceTimersByTimeAsync(0)
    return { ...useAccount(), settings }
  }
  const session = (account: unknown) => () => json({ discord: true, places: true, account })

  it.each<[string, (() => Response) | undefined]>([
    ['there is no network', undefined],
    ['another server gives a page', () => new Response('<!doctype html>')],
    ['another server gives nothing', () => new Response(null, { status: 204 })],
    ['the service is down', () => new Response('Bad gateway', { status: 502 })],
    ['the service is broken', () => json({ code: 'x' }, 500)],
    ['another service answers', () => json({ account: null })],
  ])('is not offered when %s, and the settings work as usual', async (_, answer) => {
    if (answer) service['/api/session'] = answer
    const { offer, account, settings } = await open()
    expect(offer.value).toBeUndefined()
    expect(account.value).toBeUndefined()
    settings.voices = false
    await vi.advanceTimersByTimeAsync(5000)
    expect(calls).toHaveLength(1)
  })
  it('takes the settings of the device the first time', async () => {
    service['/api/session'] = session(pilot(null))
    service['/api/account/settings'] = () => new Response(null, { status: 204 })
    const { settings } = await open()
    expect(puts()).toEqual([{ version: 1, ...settings }])
  })
  it('gives its settings to the device after that, and gets the changes', async () => {
    service['/api/session'] = session(pilot(ninja))
    service['/api/account/settings'] = () => new Response(null, { status: 204 })
    const { settings } = await open()
    expect(settings).toMatchObject({ callsign: { name: 'Ninja' }, voices: false })
    await vi.advanceTimersByTimeAsync(5000)
    expect(puts()).toEqual([])
    settings.beep = false
    settings.keys.talk = 'n'
    settings.role = 'wingman'
    await vi.advanceTimersByTimeAsync(5000)
    expect(puts()).toEqual([{ ...ninja, role: 'wingman', beep: false, keys: { ...ninja.keys, talk: 'n' } }])
  })
  it('replaces a choice that no longer exists, keeps the others, and saves what is right at the next change', async () => {
    const old = { ...ninja, callsign: { name: 'Gone', number: 2 }, aircraft: 'gone', chart: 'gone', keys: { ...ninja.keys, talk: 'n', gone: 'x' }, slips: true, gone: { break: 'alone' } }
    service['/api/session'] = session(pilot(old))
    service['/api/account/settings'] = () => new Response(null, { status: 204 })
    const { settings, account } = await open()
    const right = { ...defaultSettings(), keys: { ...ninja.keys, talk: 'n' }, voices: false }
    expect(account.value?.name).toBe('Moi')
    expect(settings).toEqual(right)
    settings.beep = false
    await vi.advanceTimersByTimeAsync(5000)
    expect(puts()).toEqual([{ version: 1, ...right, beep: false }])
  })
  it.each([[[]], ['text'], [3], [{}], [{ keys: 'x', callsign: null, voices: 'yes', aircraft: 'toString' }]])('starts with the default settings when the account holds %j', async (strange) => {
    service['/api/session'] = session(pilot(strange))
    const { settings } = await open()
    expect(settings).toEqual(defaultSettings())
  })
  it('leaves the flight in progress alone', async () => {
    service['/api/session'] = session(pilot(ninja))
    const flying = ref(true)
    const { settings } = await open(flying)
    expect(settings.callsign.name).toBe('Archer')
    settings.beep = false
    await vi.advanceTimersByTimeAsync(5000)
    expect(puts()).toEqual([])
    flying.value = false
    await nextTick()
    expect(settings).toMatchObject({ callsign: { name: 'Ninja' }, beep: true })
  })
  it('tries again at the next change when the service fails, and forgets a pilot who is logged out', async () => {
    service['/api/session'] = session(pilot(ninja))
    service['/api/account/settings'] = () => json({}, 500)
    const { settings, account, unsaved } = await open()
    expect(unsaved.value).toBe(false)
    settings.beep = false
    await vi.advanceTimersByTimeAsync(5000)
    expect(unsaved.value).toBe(true)
    settings.radioEffect = false
    await vi.advanceTimersByTimeAsync(5000)
    expect(puts()).toHaveLength(2)
    expect(account.value?.name).toBe('Moi')
    service['/api/account/settings'] = () => json({ code: 'logged-out' }, 401)
    settings.beep = true
    await vi.advanceTimersByTimeAsync(5000)
    expect(account.value).toBeUndefined()
  })
  it('tries again at the next change when the very first save fails', async () => {
    service['/api/session'] = session(pilot(null))
    service['/api/account/settings'] = () => json({}, 502)
    const { settings, unsaved } = await open()
    expect(unsaved.value).toBe(true)
    service['/api/account/settings'] = () => new Response(null, { status: 204 })
    settings.beep = false
    await vi.advanceTimersByTimeAsync(5000)
    expect(unsaved.value).toBe(false)
    expect(puts()).toHaveLength(2)
    expect(puts()[1]).toMatchObject({ beep: false })
  })
  it('sends one save after the other, so that the last one wins', async () => {
    service['/api/session'] = session(pilot(ninja))
    let answerFirst = () => {}
    const { settings } = await open()
    vi.stubGlobal('fetch', async (path: string, { method, body }: RequestInit) => {
      calls.push({ method: method!, path, body: JSON.parse(body as string) })
      if (puts().length === 1) await new Promise<void>((done) => (answerFirst = done))
      return new Response(null, { status: 204 })
    })
    settings.beep = false
    await vi.advanceTimersByTimeAsync(1000)
    settings.beep = true
    settings.radioEffect = false
    await vi.advanceTimersByTimeAsync(1000)
    expect(puts()).toHaveLength(1)
    answerFirst()
    await vi.advanceTimersByTimeAsync(0)
    expect(puts()).toHaveLength(2)
    expect(puts()[1]).toMatchObject({ beep: true, radioEffect: false })
  })
  it('sends the last change before the pilot logs out, and leaves the settings on the device', async () => {
    service['/api/session'] = session(pilot(ninja))
    service['/api/account/settings'] = service['/api/logout'] = () => new Response(null, { status: 204 })
    const { settings, account, logOut } = await open()
    settings.beep = false
    await nextTick()
    service['/api/session'] = session(null)
    await logOut()
    expect(settingsCalls().map((x) => x.path)).toEqual(['/api/session', '/api/account/settings', '/api/logout', '/api/session'])
    expect(account.value).toBeUndefined()
    expect(settings).toMatchObject({ callsign: { name: 'Ninja' }, beep: false })
  })
  it('says which account it shows, and shows the other one when another tab has changed it', async () => {
    service['/api/session'] = session(pilot(ninja))
    const { settings, account, deleteAccount } = await open()
    const other = { ...pilot({ ...ninja, callsign: { name: 'Bengal' } }), id: 8, name: 'Autre' }
    service['/api/session'] = session(other)
    service['/api/account/settings'] = service['/api/account'] = () => json({ code: 'other-account' }, 409)
    settings.beep = false
    await vi.advanceTimersByTimeAsync(5000)
    expect(settingsCalls().slice(1).map((x) => [x.path, x.shown])).toEqual([['/api/account/settings', '7'], ['/api/session', '7']])
    expect(account.value?.name).toBe('Autre')
    expect(settings).toMatchObject({ callsign: { name: 'Bengal' }, beep: true })
    service['/api/session'] = session(pilot(ninja))
    await expect(deleteAccount()).rejects.toMatchObject({ code: 'other-account' })
    expect(settingsCalls().at(-2)).toMatchObject({ method: 'DELETE', path: '/api/account', shown: '8' })
    expect(account.value?.name).toBe('Moi')
  })
  it('is recognised by the shape of the answer', () => {
    expect(isSession({ discord: false, places: true, account: null })).toBe(true)
    for (const x of [null, 'x', [], {}, { discord: true, places: true }, { discord: true, places: true, account: {} }]) expect(isSession(x)).toBe(false)
  })
})
