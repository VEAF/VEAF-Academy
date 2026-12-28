import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp, nextTick, reactive } from 'vue'
import { renderToString } from 'vue/server-renderer'
import AircraftChoice from '../src/components/AircraftChoice.vue'
import FlightChoice from '../src/components/FlightChoice.vue'
import PlaceChoice from '../src/components/PlaceChoice.vue'
import { useChoices } from '../src/components/useChoices'
import { useStored } from '../src/components/useStored'
import { exercises } from '../src/data'
import { exerciseFor, loadScenario } from '../src/exercise/scenario'
import { readSettings, savedSlips, writeSettings } from '../src/settings/settings'
import { ui } from '../src/ui'

const home = (props: { live?: boolean; traffic?: string; hasTraffic?: boolean; hasPoints?: boolean; controlled?: boolean; start?: string; wingmen?: string; hasSeat?: boolean; role?: string }) =>
  renderToString(createSSRApp(FlightChoice, { from: 'any', traffic: 'any', points: 'off', wingmen: '0', takeoff: 'apart', slips: 'on', live: true, start: 'parking', hasPoints: true, hasWingmen: true, hasTraffic: true, controlled: false, ...props })).then((x) => x.replaceAll('&#39;', "'"))

it('offers the mistakes of the others only where they change something', async () => {
  expect(await home({})).toContain(ui.flight.slipsHint)
  expect(await home({ traffic: 'some' })).toContain(ui.flight.slipsHint)
  // With a tower, the others only make the pilot wait.
  for (const [props, why] of [[{ traffic: 'none' }, 'slipsNobody'], [{ controlled: true }, 'slipsTower']] as const) {
    const page = await home(props)
    expect(page).not.toContain(ui.flight.slipsHint)
    // Still there, with the reason.
    expect(page).toContain(ui.flight.slips)
    expect(page).toContain(ui.flight.why[why])
  }
})

it('offers to listen to the others step by step, with a tower too', async () => {
  expect(await home({ live: false })).toContain(ui.flight.stopsHint)
  expect(await home({ live: false, controlled: true })).toContain(ui.flight.stopsTower)
  for (const [props, why] of [[{ traffic: 'none' }, 'slipsNobody'], [{ controlled: true, hasTraffic: false }, 'slipsNobody'], [{ hasSeat: true, role: 'wingman', wingmen: '1' }, 'slipsLeader']] as const) {
    const page = await home({ live: false, ...props })
    expect(page).toContain(ui.flight.stops)
    expect(page).toContain(ui.flight.why[why])
  }
})

it('asks who else is there with a controller too, and says what it changes', async () => {
  const text = (props: Parameters<typeof home>[0]) => home({ controlled: true, start: 'arrival', ...props })
  for (const traffic of ['any', 'some', 'none'] as const) {
    for (const wingmen of ['0', '1', '3']) {
      const page = await text({ traffic, wingmen })
      expect(page).toContain(ui.flight.traffic)
      expect(page).toContain(ui.flight.byTower[wingmen === '0' ? 'alone' : 'flight'][traffic])
    }
  }
  for (const traffic of ['any', 'some', 'none'] as const) expect(await text({ traffic, start: 'parking' })).toContain(ui.flight.behindTower[traffic])
  const page = await home({})
  for (const x of [ui.flight.byTower.alone.any, ui.flight.behindTower.any]) expect(page).not.toContain(x)
})

it('keeps the choices that mean nothing with the tower, off, with the reason', async () => {
  for (const start of ['arrival', 'parking'] as const) {
    const page = await home({ start, controlled: true })
    expect(page).toMatch(/<input type="checkbox" checked disabled/)
    expect(page).toContain(ui.flight.why.points[start])
    expect(page).not.toContain(ui.flight.pointsHint)
  }
  const page = await home({})
  expect(page).toContain(ui.flight.pointsHint)
  expect(page).not.toContain('disabled')
})

it('has five choices of flight, and two of them only for an arrival', async () => {
  const page = (await renderToString(createSSRApp(PlaceChoice, { start: 'parking', field: 'free', departs: false, summaries: { free: 'a', manned: undefined, controlled: 'c', batumi: 'd', ils: undefined } }))).replaceAll('&#39;', "'")
  for (const x of Object.values(ui.flight.fields)) expect(page).toContain(x)
  expect(page).toContain(ui.flight.arrivalOnly)
  expect(page).toContain(ui.flight.ilsArrivalOnly)
  expect(page.match(/disabled/g)).toHaveLength(2)
  expect([exerciseFor('parking', false, true), exerciseFor('arrival', false, true)]).toEqual([undefined, 'tour-kobuleti'])
  // The exercise has the name of the choice.
  const titles = (['auto-information', 'tour-kobuleti', 'tour-de-piste', 'tour-batumi', 'approche-ils'] as const).map((id) => loadScenario(id).texts.title)
  expect(titles).toEqual(Object.values(ui.flight.fields))
})

it('says that nobody else flies at Batumi yet', async () => {
  const page = await home({ controlled: true, hasTraffic: false })
  expect(page).toContain(ui.flight.why.traffic)
  for (const x of [ui.flight.others.some, ui.flight.behindTower.any]) expect(page).not.toContain(x)
})

afterEach(() => vi.unstubAllGlobals())

it('takes the old setting of the pilot, and loses nothing else', async () => {
  const old = JSON.stringify({ version: 1, callsign: { name: 'Nickel' }, slips: false, voices: false })
  expect([savedSlips(old), savedSlips('{"slips":true}'), savedSlips('{}'), savedSlips('{'), savedSlips(null)]).toEqual(['off', 'on', undefined, undefined, undefined])
  expect(readSettings(old)).toMatchObject({ callsign: { name: 'Nickel' }, voices: false })
  expect(writeSettings(readSettings(old))).not.toContain('slips')

  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (x: string) => saved.get(x) ?? null, setItem: (x: string, value: string) => void saved.set(x, value) })
  expect(useStored('slips', ['on', 'off']).value).toBe('on')
  expect(saved.size).toBe(0)
  const slips = useStored('slips', ['on', 'off'], () => savedSlips(old))
  expect(slips.value).toBe('off')
  // Kept at once: the settings forget it the next time they are saved.
  expect(useStored('slips', ['on', 'off']).value).toBe('off')
  slips.value = 'on'
  await nextTick()
  expect(useStored('slips', ['on', 'off'], () => savedSlips(old)).value).toBe('on')
})

it('asks for the place of the pilot in a flight only, and says why there is no choice', async () => {
  expect(await home({ hasSeat: true })).not.toContain(ui.flight.role)
  for (const wingmen of ['1', '3'] as const) {
    const leader = await home({ wingmen, hasSeat: true, role: 'leader' })
    for (const x of [ui.flight.role, ...Object.values(ui.flight.roles)]) expect(leader).toContain(x)
    expect(leader).not.toContain(ui.flight.wingmanHint[wingmen])
    expect(await home({ wingmen, hasSeat: true, role: 'wingman' })).toContain(ui.flight.wingmanHint[wingmen])
    expect(await home({ wingmen, hasSeat: false, role: 'wingman' })).toContain(ui.flight.noRole)
  }
})

it('gives the exercise of the last wingman, wherever there is one, and keeps the choice elsewhere', async () => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (x: string) => saved.get(x) ?? null, setItem: (x: string, value: string) => void saved.set(x, value) })
  const pilot = reactive({ callsign: { name: 'Archer' }, aircraft: 'a10c', role: 'wingman' as 'leader' | 'wingman' })
  const { from, field, wingmen, scenario, hasSeat } = useChoices(pilot)
  const now = async () => {
    await nextTick()
    return [scenario.value.exercise.id, scenario.value.callsign.short, scenario.value.wingmen, hasSeat.value]
  }
  from.value = 'arrival'
  field.value = 'free'
  expect(await now()).toEqual(['auto-information', 'Archer', 0, false])
  wingmen.value = '1'
  expect(await now()).toEqual(['auto-information-ailier', 'Archer', 1, true])
  field.value = 'controlled'
  wingmen.value = '3'
  expect(await now()).toEqual(['tour-de-piste-ailier', 'Archer', 3, true])
  field.value = 'manned'
  expect(await now()).toEqual(['tour-kobuleti', 'Archer', 3, false])
  field.value = 'controlled'
  pilot.role = 'leader'
  expect(await now()).toEqual(['tour-de-piste', 'Archer', 3, true])
})

it('offers the same aircraft for every exercise, the A-10C first', async () => {
  for (const exercise of Object.values(exercises)) {
    const page = await renderToString(createSSRApp(AircraftChoice, { exercise, pilot: readSettings(null) }))
    expect([...page.matchAll(/<option value[^>]*>([^<]*)</g)].map((x) => x[1])).toEqual(['A-10C', 'F-16C', 'F/A-18C', 'F-14', 'F-15E', 'M-2000C'])
    expect(page).toMatch(/<option value="a10c" selected/)
  }
})
