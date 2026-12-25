import { expect, it } from 'vitest'
import { loadScenario } from '../src/exercise/scenario'

it('never breaks a line inside a number, before a unit or next to a French punctuation mark', () => {
  const { interpolate } = loadScenario('tour-de-piste')
  expect(interpolate('Palier à {pattern} ft, {final.speed} kt : « prêt » ?')).toBe(
    'Palier à 1\u00a0150\u00a0ft, 65\u00a0kt\u00a0: «\u00a0prêt\u00a0»\u00a0?',
  )
})
