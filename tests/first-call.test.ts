import { describe, expect, it } from 'vitest'
import type { PilotLine } from '../src/data/schema'
import { minutesAway, offeredAt, placeFrom } from '../src/exercise/direction'
import { cardOfStep, cardsOf, lessonFilm, lessonSeen } from '../src/exercise/lesson'
import { compose, judged, labels, rightMessage, startLive, wholeRouteOf } from '../src/exercise/live'
import { stepAt } from '../src/exercise/route'
import { loadScenario, startState, type Flight } from '../src/exercise/scenario'
import { flyCase } from './fly'

const directions = ['north', 'east', 'south', 'west'] as const
const flight = (id: string, x: Partial<Flight>) => loadScenario(id, undefined, { start: 'arrival', weatherKnown: true, others: [], ...x })
const first = (s: ReturnType<typeof flight>) => stepAt(s, wholeRouteOf(s, startLive(s)), 0)

describe('the first call to the controller of Kobuleti', () => {
  it.each(directions.flatMap((from) => ([0, 1, 3] as const).map((wingmen) => [from, wingmen] as const)))('from the %s, %i wingmen', (from, wingmen) => {
    const s = flight('tour-kobuleti', { from, wingmen })
    const line = s.texts.steps[first(s).id]!.radio![0] as PilotLine
    const here = startState(s)
    const planes = `${['un', 'deux', '', 'quatre'][wingmen]} A-10`
    const place = placeFrom(s, here)
    const around = ['au nord', 'au nord-est', "à l'est", 'au sud-est', 'au sud', 'au sud-ouest', "à l'ouest", 'au nord-ouest']
    const far = around[(around.indexOf(place) + 4) % 8]!
    const n = minutesAway(s, here)
    const altitude = s.interpolate('{cruise} pieds')
    const say = (...parts: string[]) => {
      const all = ['Kobuleti', 'Archer', ...parts]
      return judged(s, line, here, { text: `${all.join(', ')}.`, parts: all }).problems
    }
    expect(rightMessage(s, offeredAt(s, line, here)).text).toBe('Kobuleti, Archer, bonjour.')
    // What is true and not needed yet is right.
    for (const parts of [[], ['bonjour'], [`${planes} ${place}`], [`${planes} en arrivée`], [`à ${n} minutes de vos installations`], [altitude], ['bonjour', `${planes} ${place}`, `à ${n + 1} minutes de vos installations`, altitude]]) {
      expect(say(...parts), parts.join()).toBeUndefined()
    }
    // What is false is not.
    expect(say(`${planes} ${far}`)?.whys[0]).toContain(`vous êtes ${place}`)
    expect(say(`à ${n + 3} minutes de vos installations`)?.whys[0]).toContain(`${n} minutes environ`)
    expect(say(`${planes} en arrivée`, `${wingmen ? 'on' : 'je'} rappelle au point d'entrée ${s.interpolate('{gate}')}`)?.whys[0]).toMatch(/contrôleur qui vous donne le point/)
    expect(compose(s, offeredAt(s, line, here), ['Kobuleti', 'bonjour']).problems?.missing).toEqual(['Indicatif'])
    // All of it is in the list, and what the list has that is false is refused.
    const offered = labels(s, offeredAt(s, line, here))
    for (const x of [`${planes} ${place}`, `${planes} en arrivée`, `à ${n} minutes de vos installations`, altitude, `${planes} ${far}`]) expect(offered).toContain(x)
    // The minutes are hard to tell: only the right ones are offered.
    expect(offered.filter((x) => /\d minute/.test(x))).toHaveLength(1)
    expect(new Set(offered).size).toBe(offered.length)
  })
})

describe('the cards opened from a flight with a controller', () => {
  const flights = [
    ...(['tour-de-piste', 'tour-kobuleti'] as const).flatMap((id) => ([0, 1, 3] as const).flatMap((wingmen) => (['north', 'south'] as const).map((from) => [`${id}, ${wingmen} wingmen from the ${from}`, flight(id, { from, wingmen })] as const))),
    ['a circuit', loadScenario('tour-de-piste')] as const,
    ['a departure', flight('tour-de-piste', { start: 'parking', gate: 'OQIZO', wingmen: 3 })] as const,
  ]
  it.each(flights)('%s: the first card shows a call that the exercise accepts, and no sentence comes from a flight without a controller', (_, s) => {
    const { route } = flyCase(s)
    const seen = new Map<string, ReturnType<typeof cardsOf>>()
    route.forEach((step, i) => {
      const lines = s.texts.steps[s.exercise.steps[step]!.id]!.radio ?? []
      for (const nth of [undefined, ...lines.flatMap((x, n) => (x.who === 'pilot' ? [n] : []))]) {
        const place = cardOfStep(s, route, step, nth)
        if (place?.card === undefined) continue
        const { lesson, card } = place
        const { scenario } = lessonSeen(lesson, s, false)
        const cards = seen.get(lesson.id) ?? cardsOf(lesson, scenario, lessonFilm(lesson, scenario))
        seen.set(lesson.id, cards)
        const said = cards[card]!.exchange.filter((x) => x.who === 'pilot')
        if (!scenario.exercise.controlled) expect(said, `${lesson.id}: ${cards[card]!.pause.title}`).toEqual([])
        if (i || nth !== 0) continue
        expect(judged(s, lines[0] as PilotLine, startState(s), { text: said[0]!.text, parts: said[0]!.text.replace(/\.$/, '').split(', ') }).problems).toBeUndefined()
        if (s.exercise.id === 'tour-kobuleti') {
          expect(said[0]!.text).toBe('Kobuleti, Archer, bonjour.')
          expect(cards[card]!.pause.note).toMatch(/seconde annonce, à tous/)
        }
      }
    })
  })
})
