import { describe, expect, it } from 'vitest'
import { everyKind } from '../src/scenario/draw'
import { describe as inWords, drawnNames } from '../src/scenario/describe'
import { fileNameOf, FORMAT, freeTraining, LONGEST_FILE, names, newScenario, readScenario, readScenarioText, Refused, VERSION, writeScenario, type ScenarioFile } from '../src/scenario/format'
import { ui } from '../src/ui'

const head = { format: FORMAT, version: VERSION }
const why = (work: () => unknown) => {
  try {
    work()
  } catch (error) {
    expect(error).toBeInstanceOf(Refused)
    return (error as Error).message.replaceAll('\u00a0', ' ')
  }
}
const whole: ScenarioFile = newScenario(
  { flight: { among: ['arrival', 'circuit'] }, airfield: 'kobuleti', controlled: false, wingmen: 0, others: 'some', mistakes: { random: true }, windKt: { between: [5, 12] }, qnhHpa: 1013 },
  { title: 'Arrivée du soir', about: 'Pour travailler les appels.', number: 42 },
)

describe('the file of a scenario', () => {
  it('comes back as it was written', () => {
    expect(readScenarioText(writeScenario(whole))).toEqual(whole)
    expect(readScenarioText(`\uFEFF${writeScenario(whole)}`)).toEqual(whole)
    expect(readScenarioText(writeScenario(freeTraining({ aircraft: 'f14' })))).toEqual(freeTraining({ aircraft: 'f14' }))
  })
  it('is refused when it is something else', () => {
    expect(why(() => readScenarioText('{'))).toContain('JSON lisible')
    for (const x of [null, 3, 'a', [], {}, { ...head, format: 'other' }, { format: FORMAT }, { ...head, version: '1' }, { ...head, version: 0 }]) expect(why(() => readScenario(x))).toContain("n'est pas un scénario")
    expect(why(() => readScenario({ ...head, version: VERSION + 1 }))).toContain('version plus récente')
    expect(why(() => readScenarioText(' '.repeat(LONGEST_FILE + 1)))).toContain('trop gros')
  })
  it('is refused for a choice or a value that the app does not know', () => {
    expect(why(() => readScenario({ ...head, wingman: 2 }))).toBe('Ce scénario contient un choix inconnu : « wingman ».')
    for (const [name, x] of [['wingmen', 2], ['wingmen', '1'], ['controlled', 'yes'], ['airfield', 'constructor'], ['aircraft', '__proto__'], ['windKt', 7.5], ['windKt', -1], ['qnhHpa', 1e9], ['windKt', null], ['flight', { among: ['circuit', 'loop'] }], ['windKt', { between: [5, 99] }]] as const) {
      expect(why(() => readScenario({ ...head, [name]: x })), `${name} ${JSON.stringify(x)}`).toContain("n'accepte pas la valeur")
    }
    for (const [name, x] of [['flight', {}], ['flight', { random: false }], ['flight', { among: [] }], ['flight', { between: [1, 2] }], ['windKt', { between: [9, 5] }], ['windKt', { between: [5] }], ['windKt', { random: true, among: [5] }], ['windKt', { among: Array(51).fill(5) }]] as const) {
      expect(why(() => readScenario({ ...head, [name]: x })), `${name} ${JSON.stringify(x)}`).toContain('est mal écrit')
    }
    for (const x of [0, 1.5, '3', 1_000_000]) expect(why(() => readScenario({ ...head, number: x }))).toContain('numéro de vol')
  })
  it('brings nothing else into the app', () => {
    const own = readScenarioText('{"format":"veaf-academy-scenario","version":1,"title":"<b>a</b>\\u202e\\u0000b"}')
    expect(own.title).toBe('<b>a</b>  b')
    expect(why(() => readScenarioText('{"format":"veaf-academy-scenario","version":1,"__proto__":{"wingmen":1}}'))).toContain('choix inconnu')
    for (const x of ['title', 'about']) for (const value of [3, 'a'.repeat(601)]) expect(why(() => readScenario({ ...head, [x]: value }))).toContain('doit être un texte')
    // Nor a whole page into the message.
    expect(why(() => readScenario({ ...head, ['x'.repeat(5000)]: 1 }))!.length).toBeLessThan(120)
  })
  it('has a name that any computer takes', () => {
    expect(fileNameOf({ title: 'Arrivée : « le soir » / ../..', number: 42 })).toBe('scenario-arrivee-le-soir-42.json')
    expect(fileNameOf({})).toBe('scenario.json')
  })
})

it('is told in French, choice by choice', () => {
  expect(inWords(whole).map((x) => `${x.label} : ${x.value}`)).toEqual([
    'Vol : au hasard parmi Arrivée, Tour de piste', 'Terrain : Kobuleti', 'Contrôleur : Non', 'Patrouille : Je vole seul', "Autres avions : Il y a quelqu'un", 'Force du vent : au hasard, de 5 kt à 12 kt', 'QNH : 1013 hPa',
  ])
  expect(drawnNames(whole, names)).not.toContain(ui.scenario.names.aircraft)
  expect(drawnNames(whole, names)).toContain(ui.scenario.names.from)
  // Every choice has its words.
  expect(Object.keys(ui.scenario.names)).toEqual(names)
  for (const x of everyKind) for (const line of inWords(newScenario({ aircraft: x.aircraft, flight: x.flight, airfield: x.airfield, wingmen: x.wingmen, role: x.role }))) expect(line.value).not.toMatch(/^[a-z0-9]+$/)
})
