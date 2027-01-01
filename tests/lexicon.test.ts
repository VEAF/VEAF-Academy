import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import LexiconDialog from '../src/components/LexiconDialog.vue'
import { findInLexicon } from '../src/components/lexicon'
import { lexicon, sources } from '../src/data'
import { lexiconGroups, lexiconSchema } from '../src/data/schema'
import { ui } from '../src/ui'

const entries = lexicon.groups.flatMap((x) => x.entries)
const found = (search: string) => findInLexicon(lexicon, search).flatMap((x) => x.entries.map((y) => y.term))

describe('the lexicon', () => {
  it('has the expected shape, with each group and each word once', () => {
    lexiconSchema.parse(lexicon)
    expect(lexicon.groups.map((x) => x.id)).toEqual([...lexiconGroups])
    expect(new Set(entries.map((x) => x.term)).size).toBe(entries.length)
  })
  it('only quotes known sources', () => {
    for (const { term, ref } of entries) if ('source' in ref) expect(Object.keys(sources), term).toContain(ref.source)
  })
  it('explains the words that beginners ask for', () => {
    const terms = entries.map((x) => x.term)
    for (const term of ['IAF', 'QFU', 'QNH', 'DME', 'Vent arrière', 'Break', 'Auto-information']) expect(terms).toContain(term)
  })
  it('shows every word, with its source or « À valider »', async () => {
    const html = (await renderToString(createSSRApp(LexiconDialog, { open: false }))).replaceAll('&#39;', "'")
    for (const { term, meaning, ref } of entries) {
      expect(html).toContain(`<strong>${term}</strong>`)
      expect(html).toContain(meaning)
      expect(html).toContain('source' in ref ? ref.where : ref.toValidate)
    }
    expect(html.split(`${ui.toValidate}.</strong>`)).toHaveLength(entries.filter((x) => 'toValidate' in x.ref).length + 1)
  })
})

describe('the search', () => {
  it('ignores accents, capitals and the shape of the apostrophe', () => {
    expect(found('ECHELON')).toContain('Échelon')
    expect(found('point d’attente')).toContain("Point d'attente")
  })
  it('finds another name of the same thing, and the words of an abbreviation', () => {
    expect(found('piste en service')).toContain('QFU')
    expect(found('initial approach fix')).toEqual(['IAF'])
  })
  it('puts the word itself before those that speak of it', () => {
    const [flight] = findInLexicon(lexicon, 'break').filter((x) => x.id === 'flight')
    expect(flight!.entries[0]!.term).toBe('Break')
    expect(flight!.entries.length).toBeGreaterThan(1)
  })
  it('gives everything without a word, and nothing for an unknown one', () => {
    expect(findInLexicon(lexicon, '  ')).toEqual(lexicon.groups)
    expect(found('xyzzy')).toEqual([])
  })
})
