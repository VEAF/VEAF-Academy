import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createSSRApp, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import HelpView from '../src/components/HelpView.vue'
import LessonCardView from '../src/components/LessonCard.vue'
import { lessons, textFiles } from '../src/data'
import { ui } from '../src/ui'
import { cardsOf, everyLesson, lessonFilm, lessonScenario } from '../src/exercise/lesson'
import { cleanText, fromWritten, keyOf, LONGEST_TEXT, placeOf, readReview, reviewOf, textAt, toWrite, unknownIn, type Change, type Words } from '../src/review/format'
import { cardFields, cardOf, inList, nowAt, pieceOfCard, shownBriefing, shownMessage, standingOf, type Find, type Piece } from '../src/review/places'
import { compare, useReview } from '../src/review/useReview'
import { applyReview, locate, reportOf } from '../tools/apply-review'

const conditions: Record<string, string> = ui.review.conditions
const wordsOf = ({ value }: Piece): Words => ({ value, condition: (x) => conditions[x] ?? x })
const nothing: Find = () => undefined

const seen = everyLesson.flatMap((lesson) => [undefined, 1 as const, 3 as const].flatMap((wingmen) => {
  if (wingmen && !lesson.anySize) return []
  const s = lessonScenario(lesson, { aircraft: 'f16c', ...(wingmen && { wingmen }) })
  return [{ lesson, s, cards: cardsOf(lesson, s, lessonFilm(lesson, s)) }]
}))
/** Every text of every lesson that an instructor may change, with what is on screen. */
const everyPiece = seen.flatMap(({ s, cards }) => cards.flatMap((card) => {
  const at = cardOf(card.pause)
  const fields = cardFields.flatMap((x) => pieceOfCard(s, card.pause, x) ?? [])
  const messages = card.exchange.flatMap((said) => (shownBriefing(s, card, at, nothing) ?? shownMessage(s, card.route, said, at, nothing)).pieces)
  return [...fields, ...messages].map((piece) => ({ piece, at }))
}))
const changeOf = ({ piece, at }: (typeof everyPiece)[number], after?: string, comment?: string): Change => ({ ...piece.place, ...at, before: piece.raw, ...(after && { after }), ...(comment && { comment }) })

describe('the texts that an instructor may change', () => {
  it('are found in the data, where the app reads them', () => {
    expect(everyPiece.length).toBeGreaterThan(500)
    for (const x of everyPiece) expect(nowAt(changeOf(x)), keyOf(changeOf(x))).toBe(x.piece.raw)
  })
  it('include something of every message that the lessons explain', () => {
    const bare = new Set<string>()
    for (const { s, cards } of seen) for (const card of cards) for (const said of card.exchange) {
      const { text, pieces } = shownBriefing(s, card, cardOf(card.pause), nothing) ?? shownMessage(s, card.route, said, cardOf(card.pause), nothing)
      expect(text).toBe(said.text)
      // What the others say by mistake, and the answers to it, belong to no step: a comment is possible, not a change.
      if (!pieces.length && card.pause.at !== 'mistake') bare.add(said.text)
    }
    // Only names: nothing to write there.
    expect([...bare]).toEqual(['Kutaisi, Archer, OQIZO.', 'Batumi, Archer, au point Nord.', 'Batumi, Archer, au point Sud.', 'Archer 2.', 'Archer 4.', '4.'])
  })
  it('come back the same when the instructor changes nothing', () => {
    for (const { piece } of everyPiece) {
      const words = wordsOf(piece)
      expect(fromWritten(piece.raw, toWrite(piece.raw, words), words)).toBe(cleanText(piece.raw))
      expect(cleanText(piece.raw)).toBe(piece.raw)
      expect(piece.raw.length).toBeLessThan(LONGEST_TEXT)
    }
  })
  it('have words for every condition', () => {
    const used = everyPiece.flatMap(({ piece }) => [...piece.raw.matchAll(/\[(!?\w+):/g)].map((x) => x[1]!))
    expect(used.length).toBeGreaterThan(0)
    for (const x of used) expect(conditions).toHaveProperty([x])
    expect(new Set(Object.values(conditions)).size).toBe(Object.keys(conditions).length)
  })
  it('go to the file and back', () => {
    const all = [...new Map(everyPiece.map((x) => [keyOf(changeOf(x)), changeOf(x, `${x.piece.raw} Et voilà`, 'Pour voir\n« ici »')])).values()]
    // Far more than an instructor writes: in several files.
    for (let i = 0; i < all.length; i += 1000) {
      const some = reviewOf('abc1234', all.slice(i, i + 1000))
      expect(readReview(JSON.stringify(some))).toEqual({ review: some, skipped: 0 })
    }
    for (const x of all) expect(inList(x, x.after!)).toContain('Et voilà')
  })
})

describe('a change', () => {
  it('shows in its message, and nowhere else', () => {
    for (const { s, cards } of seen) for (const card of cards) for (const said of card.exchange) {
      const at = cardOf(card.pause)
      const show = (find: Find) => shownBriefing(s, card, at, find) ?? shownMessage(s, card.route, said, at, find)
      for (const piece of show(nothing).pieces) {
        const wanted = keyOf({ ...piece.place, ...at, before: '' })
        const { text, changed } = show((x) => (keyOf({ ...x.place, ...at, before: '' }) === wanted ? { ...piece.place, ...at, before: piece.raw, after: `zoulou ${piece.raw}` } : undefined))
        expect(changed).toBe(true)
        expect(text.replace(/zoulou /i, '').toLowerCase()).toBe(said.text.toLowerCase())
      }
    }
  })
  it('keeps the values of the app, and refuses the ones that it does not know', () => {
    const words: Words = { value: (x) => ({ a: '07', b: '07', c: '1\u00a0000 ft' })[x] ?? x, condition: (x) => ({ flaps: 'si volets' })[x] ?? x }
    const before = 'Piste {a}, piste {b}, à {c}[flaps:, volets sortis].'
    expect(toWrite(before, words)).toBe('Piste {07}, piste {07}, à {1 000 ft}[si volets:, volets sortis].')
    const after = fromWritten(before, 'À {1 000 ft},\n piste {07} [si volets:avec les volets].', words)
    expect(after).toBe('À {c}, piste {a} [flaps:avec les volets].')
    expect(unknownIn(before, after)).toBeUndefined()
    expect(unknownIn(before, 'Piste {d}')).toBe('{d}')
    expect(unknownIn(before, '[brakes: oui]')).toBe('[brakes: …]')
    for (const x of ['{', 'a } b', '[flaps: oui', '{a b}', '[flaps: [flaps: x]]']) expect(unknownIn(before, x)).toBeDefined()
  })
  it('is no longer shown once the app says something else, or the same', () => {
    const x = everyPiece[0]!
    expect(standingOf(changeOf(x, 'Autre'))).toBe('current')
    expect(standingOf({ ...changeOf(x, x.piece.raw), before: 'Ancien' })).toBe('taken')
    expect(standingOf({ ...changeOf(x, 'Autre'), before: 'Ancien' })).toBe('outdated')
    expect(standingOf({ ...changeOf(x, 'Autre'), lesson: 'nulle-part', card: 99 })).toBe('outdated')
  })
})

describe('a file from somebody', () => {
  const good = { kind: 'card', lesson: 'depart', card: 1, field: 'doing', before: 'Avant', after: 'Après' }
  const read = (changes: unknown[]) => {
    const found = readReview(JSON.stringify({ format: 'veaf-academy-relecture', version: 1, app: 'abc', changes }))
    if ('error' in found) throw new Error(found.error)
    return found
  }
  it('gives only what the app writes', () => {
    expect(read([{ ...good, path: '../../x', html: 1 }]).review.changes).toEqual([good])
    const bad = [
      null, 3, [], { ...good, kind: 'file' }, { ...good, lesson: '../depart' }, { ...good, lesson: '__proto__' }, { ...good, card: 0 }, { ...good, card: 1.5 }, { ...good, field: 'ref' }, { ...good, field: 'step' },
      { ...good, field: 'builds.0.example.x' }, { ...good, variant: '../x' }, { ...good, after: '' }, { ...good, after: 'Avant' }, { ...good, after: 'a\nb' }, { ...good, after: 'a\u202eb' }, { ...good, after: 'x'.repeat(2000) },
      { ...good, after: 'Une {valeur}' }, { ...good, after: undefined }, { ...good, comment: 5 },
      { ...good, kind: 'message', exercise: 'tour-de-piste', step: 'contact', line: 0, part: 'who' }, { ...good, kind: 'message', exercise: 'tour-de-piste', step: 'contact', line: 0, part: 'elements.0.role' },
      { ...good, kind: 'message', exercise: 'tour-de-piste', step: 'contact', line: '0', part: 'text' }, { ...good, kind: 'message', exercise: 'constructor/x', step: 'contact', line: 0, part: 'text' },
    ]
    expect(read(bad)).toMatchObject({ review: { changes: [] }, skipped: bad.length })
  })
  it('is refused when it is something else', () => {
    for (const x of ['', '{', '[]', 'null', '{"format":"autre"}', '{"format":"veaf-academy-relecture","version":1}']) expect(readReview(x)).toEqual({ error: 'notReview' })
    expect(readReview('{"format":"veaf-academy-relecture","version":2,"changes":[]}')).toEqual({ error: 'newer' })
    expect(readReview('x'.repeat(3_000_000))).toEqual({ error: 'tooLarge' })
  })
  it('never leads out of the data', () => {
    expect(textAt({}, ['constructor', 'name'])).toBeUndefined()
    expect(textAt(textFiles, ['__proto__'])).toBeUndefined()
    expect(placeOf({ ...good, kind: 'card' }).path).toEqual(['pauses', 0, 'doing'])
    expect(textAt(lessons.depart, ['pauses', 0, 'ref'])).toBeUndefined()
  })
})

describe('the changes put in the data', () => {
  const read = (path: string) => readFileSync(path, 'utf8')
  it('are written at their place, and everything else stays as it is', () => {
    for (const x of new Map(everyPiece.map((y) => [keyOf(changeOf(y)), y])).values()) {
      const change = changeOf(x, `« "Zoulou" \\ » $& ${x.piece.raw}`)
      const { done, files } = applyReview([change], read)
      expect(done).toEqual([{ change, result: 'applied' }])
      const [[path, json]] = [...files] as [[string, string]]
      expect(textAt(JSON.parse(json), placeOf(change).path)).toBe(change.after)
      expect(json.replace(JSON.stringify(change.after), () => JSON.stringify(change.before))).toBe(read(path))
    }
  })
  it('are refused when the text is no longer the one that was read', () => {
    const [x, y, z] = everyPiece.map((piece) => changeOf(piece, 'Autre chose')) as [Change, Change, Change]
    const { done, files } = applyReview([
      { ...x, before: 'Ancien texte' }, { ...y, lesson: 'nulle-part' }, { ...z, card: 99 }, { ...x, before: 'Ancien texte', after: x.before }, { ...x, after: undefined, comment: 'Pourquoi ?' },
    ], read)
    expect(done.map((d) => d.result)).toEqual(['otherText', 'noPlace', 'noPlace', 'already', 'comment'])
    expect(files.size).toBe(0)
    const report = reportOf(done, 2)
    for (const text of ['Appliqué : 0', 'Refusé : 3', 'Déjà dans les données : 1', 'Seulement commenté : 1', `Dans les données : ${x.before}`, 'Commentaire : Pourquoi ?', 'laissé de côté : 2']) expect(report).toContain(text)
  })
  it('are found in any JSON', () => {
    const json = '{ "a": ["x,{", {"b" : "\\"y\\"", "a": [1, true, ["z"]]}], "b": "z" }'
    const at = (path: (string | number)[]) => json.slice(...(locate(json, path) ?? [0, 0]))
    expect([at(['a', 0]), at(['a', 1, 'b']), at(['a', 1, 'a', 2, 0]), at(['b']), at(['c']), at(['a'])]).toEqual(['"x,{"', '"\\"y\\""', '"z"', '"z"', '', ''])
  })
})

describe('the review in the app', () => {
  const page = (x: Component, props: Record<string, unknown>) => renderToString(createSSRApp(x, props)).then((html) => html.replaceAll('&#39;', "'").replaceAll('&quot;', '"'))
  const review = useReview()
  const { lesson, s, cards } = seen.find((x) => x.lesson.id === 'tour-de-piste-tour')!
  const n = cards.findIndex((x) => x.exchange.length)
  const card = cards[n]!
  const said = card.exchange[0]!
  const shown = () => page(LessonCardView, { card, scenario: s, circuit: [], marked: [], n: n + 1, turned: true })
  const pieces = () => shownMessage(s, card.route, said, cardOf(card.pause), nothing).pieces

  it('shows nothing of itself to a pilot', async () => {
    const html = await shown()
    expect(html).toContain(said.text)
    expect(html).not.toContain(ui.review.edit.split('{')[0]!)
  })
  it('shows a change as text, and says that a message has no voice yet', async () => {
    const at = cardOf(card.pause)
    const why = pieceOfCard(s, card.pause, 'why')!
    const flown = JSON.stringify(lessonFilm(lesson, s).at(-1))
    review.on.value = true
    review.write({ ...at, title: '', texts: [{ label: '', piece: why }] }, ['<img src=x onerror=alert(1)>'], 'Voir')
    const before = await shown()
    expect(before).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(before).not.toContain('<img')
    expect(before).not.toContain(ui.review.noVoice)
    const piece = pieces()[0]!
    review.write({ ...at, title: '', texts: [{ label: '', piece }] }, [`${piece.raw} zoulou`], '')
    const html = await shown()
    expect(html).toContain('zoulou')
    expect(html).toContain(ui.review.noVoice)
    expect(html).not.toContain(`${ui.listen} : ${said.text}`)
    expect(review.changes.value).toHaveLength(2)
    // The flight does not know them.
    expect(JSON.stringify(lessonFilm(lesson, s).at(-1))).toBe(flown)
    // Out of the review, the texts of the app are back.
    review.on.value = false
    expect(await shown()).not.toContain('zoulou')
    review.remove(review.changes.value[0]!)
    expect(review.changes.value).toHaveLength(1)
    review.clear()
    expect(review.changes.value).toEqual([])
  })
  it('never puts a file in the place of the changes already made without saying so', () => {
    const [a, b, c] = [...new Map(everyPiece.map((x) => [keyOf(changeOf(x)), changeOf(x, 'Un')])).values()] as [Change, Change, Change]
    review.put([a, b])
    expect(compare([a, { ...b, after: 'Deux' }, c])).toEqual({ fresh: [c], same: [a], clashing: [{ ...b, after: 'Deux' }] })
    review.clear()
  })
  it('is offered in the help, to an instructor', async () => {
    const html = await page(HelpView, {})
    for (const text of [ui.review.offer, ui.review.offerButton]) expect(html).toContain(text)
  })
})
