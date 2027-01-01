import { exerciseTexts, lexicon, sources } from '../src/data'
import { lessonRefs } from '../src/exercise/lesson'
import { allRefs, type NamedRef } from '../src/exercise/refs'
import { exerciseIds, loadScenario } from '../src/exercise/scenario'
import { ui } from '../src/ui'

/** Prints, in Markdown, what has no source yet, then where the rest comes from. */
export default function main() {
  const parts: { title: string; refs: NamedRef[] }[] = [
    ...exerciseIds.map((id) => ({ title: exerciseTexts[id]!.title, refs: [...allRefs(loadScenario(id)), ...lessonRefs(id)] })),
    { title: ui.lexicon.title, refs: lexicon.groups.flatMap((x) => x.entries.map(({ term, ref }) => ({ about: term, ref }))) },
  ]
  for (const { title, refs } of parts) {
    console.log(`\n# ${title}\n\n## À valider\n`)
    for (const { about, ref } of refs) if ('toValidate' in ref) console.log(`- **${about}** : ${ref.toValidate}`)
    console.log('\n## Sourcé\n')
    for (const { about, ref } of refs) {
      if ('source' in ref) console.log(`- ${about} : ${sources[ref.source]?.title}, ${ref.where}${ref.note ? ` (${ref.note})` : ''}`)
    }
  }
}
