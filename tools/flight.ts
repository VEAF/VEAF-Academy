import { existsSync, readdirSync, readFileSync } from 'node:fs'
import type { Journal } from '../src/journal/format'
import { linesOf, tell } from '../src/journal/tell'

const FOLDER = 'trial-flights'

/**
 * Tells what happened in a flight kept by `tools/try_accounts.py`, or sent with a remark: `npm run flight`, for the last
 * one, or `npm run flight -- <file>`. `-- --list`: the files, from the newest one.
 */
export default function main(args: string[]) {
  const files = existsSync(FOLDER) ? readdirSync(FOLDER).filter((x) => x.endsWith('.json')).toSorted().toReversed() : []
  if (args[0] === '--list') return console.log(files.join('\n') || `No flight in ${FOLDER}/`)
  const file = args[0] ? (existsSync(args[0]) ? args[0] : `${FOLDER}/${args[0].replace(/\.json$/, '')}.json`) : files[0] && `${FOLDER}/${files[0]}`
  if (!file || !existsSync(file)) return console.log(`No such flight. They are in ${FOLDER}/`)
  const journal = JSON.parse(readFileSync(file, 'utf8')) as Journal
  const told = tell(journal)
  console.log([file, ...told.about, `settings: ${JSON.stringify(journal.settings)}`, ''].join('\n'))
  console.log(linesOf(told).join('\n'))
  const { t, phase, mistakes } = journal.last
  console.log(`\nLast known: ${t} s of flight, ${phase}, ${mistakes} mistake(s). Flown again: ${told.same ? 'the same flight' : 'NOT the same: another version of the app?'}`)
}
