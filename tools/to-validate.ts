import { exerciseTexts, sources } from '../src/data'
import { lessonRefs } from '../src/exercise/lesson'
import { allRefs } from '../src/exercise/refs'
import { exerciseIds, loadScenario } from '../src/exercise/scenario'

/** Prints, in Markdown, what has no source yet, then where the rest comes from. */
export default function main() {
  for (const id of exerciseIds) {
    const refs = [...allRefs(loadScenario(id)), ...lessonRefs(id)]
    console.log(`\n# ${exerciseTexts[id]!.title}\n\n## À valider\n`)
    for (const { about, ref } of refs) if ('toValidate' in ref) console.log(`- **${about}** : ${ref.toValidate}`)
    console.log('\n## Sourcé\n')
    for (const { about, ref } of refs) {
      if ('source' in ref) console.log(`- ${about} : ${sources[ref.source]?.title}, ${ref.where}${ref.note ? ` (${ref.note})` : ''}`)
    }
  }
}
