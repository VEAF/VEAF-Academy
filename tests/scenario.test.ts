import { expect, it } from 'vitest'
import { exerciseFor, loadScenario } from '../src/exercise/scenario'

it('never breaks a line inside a number, before a unit or next to a French punctuation mark', () => {
  const { interpolate } = loadScenario('tour-de-piste')
  expect(interpolate('Palier à {pattern} ft, {final.speed} kt : « prêt » ?')).toBe(
    'Palier à 1\u00a0150\u00a0ft, 140\u00a0kt\u00a0: «\u00a0prêt\u00a0»\u00a0?',
  )
})

it('has an exercise for each beginning and each kind of airfield', () => {
  expect(exerciseFor('parking', false)).toBe('auto-information')
  expect(exerciseFor('arrival', false)).toBe('auto-information')
  expect(exerciseFor('parking', true)).toBe('tour-de-piste')
  expect(exerciseFor('arrival', true)).toBe('tour-de-piste')
  // A pilot goes up to the tower, for an arrival only.
  expect(exerciseFor('arrival', false, true)).toBe('tour-kobuleti')
  expect(exerciseFor('parking', false, true)).toBeUndefined()
})
