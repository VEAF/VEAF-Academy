import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import FlightChoice from '../src/components/FlightChoice.vue'
import { useStored } from '../src/components/useStored'
import { readSettings, savedSlips, writeSettings } from '../src/settings/settings'
import { ui } from '../src/ui'

const home = (props: { live?: boolean; traffic?: string; hasTraffic?: boolean }) =>
  renderToString(createSSRApp(FlightChoice, { from: 'any', traffic: 'any', points: 'off', wingmen: '0', takeoff: 'apart', slips: 'on', live: true, start: 'parking', hasPoints: true, hasWingmen: true, hasTraffic: true, manned: 'off', mayBeManned: false, ...props }))

it('offers the mistakes of the others only where they change something', async () => {
  expect(await home({})).toContain(ui.flight.slips)
  expect(await home({ traffic: 'some' })).toContain(ui.flight.slips)
  expect(await home({ traffic: 'none' })).not.toContain(ui.flight.slips)
  expect(await home({ live: false })).not.toContain(ui.flight.slips)
  // With a tower, the pilot is alone.
  expect(await home({ hasTraffic: false })).not.toContain(ui.flight.slips)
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
