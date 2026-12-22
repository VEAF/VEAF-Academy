import { exercises, sources } from '../src/data'
import { allRefs } from '../src/exercise/refs'
import { loadScenario } from '../src/exercise/scenario'

/** Prints, in Markdown, what has no source yet, then where the rest comes from. */
export default function main() {
  for (const id of Object.keys(exercises)) {
    const refs = allRefs(loadScenario(id))
    console.log('## À valider\n')
    for (const { about, ref } of refs) if ('toValidate' in ref) console.log(`- **${about}** : ${ref.toValidate}`)
    console.log('\n## Sourcé\n')
    for (const { about, ref } of refs) {
      if ('source' in ref) console.log(`- ${about} : ${sources[ref.source]?.title}, ${ref.where}${ref.note ? ` (${ref.note})` : ''}`)
    }
  }
}
