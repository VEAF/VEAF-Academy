import { sources } from '../src/data'
import { sourceGroups } from '../src/exercise/sourceList'

/** Prints, in Markdown, what has no source yet, then where the rest comes from. */
export default function main() {
  const groups = sourceGroups()
  console.log('# À valider')
  for (const { title, toValidate } of groups) {
    if (toValidate.length) console.log(`\n## ${title}\n`)
    for (const { about, ref } of toValidate) console.log(`- **${about}** : ${ref.toValidate}`)
  }
  console.log('\n# Sourcé')
  for (const { title, sourced } of groups) {
    if (sourced.length) console.log(`\n## ${title}\n`)
    for (const { about, ref } of sourced) console.log(`- ${about} : ${sources[ref.source]?.title}, ${ref.where}${ref.note ? ` (${ref.note})` : ''}`)
  }
}
