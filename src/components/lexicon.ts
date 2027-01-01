import type { Lexicon } from '../data/schema'

/** Without accents nor capitals: a pilot in a hurry types « echelon ». */
const plain = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('’', "'").toLowerCase().trim()

/** The groups with an entry that holds these words. An entry with the word as its name comes first in its group. */
export function findInLexicon({ groups }: Lexicon, search: string): Lexicon['groups'] {
  const wanted = plain(search)
  if (!wanted) return groups
  const names = (x: Lexicon['groups'][number]['entries'][number]) => plain([x.term, ...(x.also ?? [])].join(' '))
  return groups.flatMap(({ id, entries }) => {
    const named = entries.filter((x) => names(x).includes(wanted))
    const told = entries.filter((x) => !named.includes(x) && plain(`${x.stands ?? ''} ${x.meaning}`).includes(wanted))
    return named.length + told.length ? [{ id, entries: [...named, ...told] }] : []
  })
}
