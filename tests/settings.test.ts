import { describe, expect, it } from 'vitest'
import { levelOf } from '../src/audio/parts'
import { actions, defaultKeys, keyName, ownerOf, usableKey, withKeys, placeKeys, placeOf } from '../src/settings/keys'
import { defaultSettings, readSettings, writeSettings } from '../src/settings/settings'
import { ui } from '../src/ui'

describe('saved settings', () => {
  const mine = {
    ...defaultSettings(),
    callsign: { name: 'Ninja' }, aircraft: 'f16c', role: 'wingman' as const, voices: false, beep: true, radioEffect: false, volume: 40,
    keys: { ...defaultKeys, talk: 'n', undo: 'delete' },
  }

  it('are read back as they were', () => {
    expect(readSettings(writeSettings(mine))).toEqual(mine)
    expect(JSON.parse(writeSettings(mine))).toMatchObject({ version: 1 })
  })
  it('start with Archer, and the usual keys', () => {
    expect(defaultSettings()).toMatchObject({ callsign: { name: 'Archer' }, aircraft: 'a10c', role: 'leader', voices: true, beep: true, radioEffect: true })
    expect(defaultSettings().keys).toMatchObject({ talk: 'r', send: 'enter', fast5: 'a', fast10: 'z', fast20: 'e', keep10: 'f' })
  })
  it.each([null, undefined, '', '{', 'null', '3', '"text"', '[]', '{"callsign":null,"keys":7,"aircraft":[1]}'])('are the default ones when %j is saved', (text) => {
    expect(readSettings(text)).toEqual(defaultSettings())
  })
  it('lose only what cannot be read, or is no longer offered', () => {
    const change = (values: object) => readSettings(JSON.stringify({ ...mine, ...values }))
    // Two of them were offered once.
    for (const name of ['Enfield', 'Pinder', 'Gordon']) expect(change({ callsign: { name } })).toEqual({ ...mine, callsign: { name: 'Archer' } })
    // A flight of helicopters: it was offered to the pilots of aeroplanes once.
    expect(change({ callsign: { name: 'Blade' } }).callsign).toEqual({ name: 'Archer' })
    for (const number of [0, 10, 1.5, '2', null]) expect(change({ callsign: { name: 'Ninja', number } }).callsign).toEqual({ name: 'Ninja' })
    for (const aircraft of ['f5', 'constructor', 7, { 'auto-information': 'f16c' }]) expect(change({ aircraft })).toEqual({ ...mine, aircraft: 'a10c' })
    for (const role of ['3', 'constructor', 1, undefined]) expect(change({ role })).toEqual({ ...mine, role: 'leader' })
    expect(change({ voices: 'yes', later: true })).toEqual({ ...mine, voices: true })
    expect(change({ keys: { ...mine.keys, talk: 'f5', send: '7' } }).keys).toEqual({ ...mine.keys, talk: 'r', send: 'enter' })
  })
  it('keep a volume that the pilot can hear, and begin with the whole of it', () => {
    expect(readSettings('{}').volume).toBe(100)
    for (const volume of [0, -20, 110, '50', null]) expect(readSettings(JSON.stringify({ volume })).volume).toBe(100)
    expect(levelOf(100)).toBe(1)
    expect(levelOf(50)).toBeLessThan(0.5)
  })
  it('keep the choice of the only box that was there once, for the voices and the beep', () => {
    for (const sound of [true, false]) expect(readSettings(JSON.stringify({ sound }))).toMatchObject({ voices: sound, beep: sound })
  })
  it('keep the keys of the pilot when a new action comes with a key that they already use', () => {
    const before = Object.fromEntries(Object.entries({ ...defaultKeys, talk: 't' }).filter(([action]) => action !== 'other'))
    expect(readSettings(JSON.stringify({ keys: before })).keys).toEqual({ ...before, other: 'y' })
  })
  it('never give one key to two actions', () => {
    // `talk` cannot be read, and its default key is taken.
    expect(readSettings(JSON.stringify({ keys: { talk: 1, send: 'r' } })).keys).toEqual(defaultKeys)
  })
})

describe('keys', () => {
  const press = (key: string, code = '', held: object = {}) =>
    usableKey({ key, code, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...held })

  it('are what they write: the same letter on any keyboard, capital or not', () => {
    expect(press('a', 'KeyQ')).toBe('a')
    expect(press('A', 'KeyQ', { shiftKey: true })).toBe('a')
    expect(press('ù', 'Quote')).toBe('ù')
    expect(press('Enter', 'Enter')).toBe('enter')
  })
  it('leave the digits to the labels, also on a French keyboard, where they need the shift key', () => {
    for (const [key, code] of [['1', 'Digit1'], ['&', 'Digit1'], ['é', 'Digit2'], ['7', 'Numpad7'], ['Home', 'Numpad7']] as const) expect(press(key, code), key).toBeUndefined()
  })
  it('leave the others to the system, to the browser and to the page', () => {
    for (const key of ['Tab', ' ', 'F5', 'ArrowLeft', 'Shift', 'Dead', 'Unidentified', 'PageDown', 'constructor']) expect(press(key), key).toBeUndefined()
    for (const held of ['ctrlKey', 'altKey', 'metaKey']) expect(press('s', 'KeyS', { [held]: true }), held).toBeUndefined()
    expect(press('.', 'Comma', { shiftKey: true })).toBeUndefined()
  })
  it('know who has them', () => {
    expect(ownerOf(defaultKeys, 'a', 'talk')).toBe('fast5')
    expect(ownerOf(defaultKeys, 'r', 'talk')).toBeUndefined()
  })
  it('place every label, also the eleventh, with a letter that is not used', () => {
    expect(placeKeys(defaultKeys).slice(8, 11)).toEqual(['9', '0', 'b'])
    expect(placeKeys({ ...defaultKeys, talk: 'b' })[10]).toBe('n')
    // Whatever the pilot chose, there are eleven at least.
    expect(placeKeys({ ...defaultKeys, talk: 'b', other: 'n', fast5: 'v', fast10: 'c', pause: 'x', close: 'w', undo: 'q', send: 's' }).length).toBeGreaterThanOrEqual(11)
    expect(placeOf({ key: 'à', code: 'Digit0' }, defaultKeys)).toBe(9)
    expect(placeOf({ key: 'b', code: 'KeyB' }, defaultKeys)).toBe(10)
    expect(placeOf({ key: 'r', code: 'KeyR' }, defaultKeys)).toBe(-1)
  })
  it('are named in the texts', () => {
    expect(keyName('escape')).toBe('Échap')
    const keys = { ...defaultKeys, talk: 't', other: 'v', send: 's', close: 'x', undo: 'delete', fast5: 'q', fast10: 'w', fast20: 'c', keep10: 'n', pause: 'g' }
    const texts = [ui.talk.key, ui.talk.sendKey, ui.talk.keys, ui.talk.keysCompose, ui.talk.toKey, ...Object.values(ui.fast.keys), ui.fast.keepKey].map((x) => withKeys(x, keys))
    expect(texts.join(' ')).not.toMatch(/\{|Entrée|Échap|Retour arrière/)
    expect(texts[0]).toBe('touche T')
    expect(Object.keys(ui.settings.actions)).toEqual(actions)
  })
})
