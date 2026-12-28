import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { lessons, textFiles } from '../src/data'
import { keyOf, LARGEST_FILE, placeOf, readReview, textAt, type Change, type Path } from '../src/review/format'

/**
 * Puts the changes of an instructor in the data. The file comes from somebody else: it names no path, only a lesson or an
 * exercise that must already be there, and only the text at that place can change.
 */

const folders = { card: 'src/data/lessons', message: 'src/data/texts/fr' }
const known = { card: lessons, message: textFiles }

/** Where the value at this path is written in a JSON text, quotes included. Nothing: it is not there. */
export function locate(json: string, path: Path): [start: number, end: number] | undefined {
  /** The objects and lists around this place, with the key or the index of what comes. */
  const around: { list: boolean; at: string | number }[] = []
  for (const x of json.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?|[{}[\],]/g)) {
    const [token, value, colon] = x
    const last = around.at(-1)
    if (token === '{' || token === '[') around.push({ list: token === '[', at: token === '[' ? 0 : '' })
    else if (token === '}' || token === ']') around.pop()
    else if (token === ',') {
      if (last?.list) last.at = (last.at as number) + 1
    } else if (value && colon) last!.at = JSON.parse(value) as string
    else if (value && around.length === path.length && around.every(({ at }, i) => String(at) === String(path[i]))) return [x.index, x.index + value.length]
  }
  return undefined
}

export type Refusal = 'noPlace' | 'otherText' | 'notWritten'
export interface Done {
  change: Change
  /** `comment`: there is nothing to change. `already`: the data says so. */
  result: 'applied' | 'already' | 'comment' | Refusal
  /** What the data says there, when it is not the text that the instructor read. */
  now?: string
}

/** One change in the text of its file. Everything else stays as it is, down to the spaces. */
export function applyTo(json: string, change: Change): { json: string; done: Done } {
  const { path } = placeOf(change)
  const now = textAt(JSON.parse(json), path)
  const stays = (result: Done['result']) => ({ json, done: { change, result, ...(now !== undefined && now !== change.before && { now }) } })
  if (now === undefined) return stays('noPlace')
  if (change.after === undefined) return stays('comment')
  if (now === change.after) return stays('already')
  if (now !== change.before) return stays('otherText')
  const at = locate(json, path)
  if (!at) return stays('notWritten')
  const next = json.slice(0, at[0]) + JSON.stringify(change.after) + json.slice(at[1])
  // The same data, but for this text: or else nothing is written.
  const wanted: unknown = JSON.parse(json)
  const parent = path.slice(0, -1).reduce((here, key) => (here as Record<string | number, unknown>)[key], wanted)
  ;(parent as Record<string | number, unknown>)[path.at(-1)!] = change.after
  if (JSON.stringify(JSON.parse(next)) !== JSON.stringify(wanted)) return stays('notWritten')
  return { json: next, done: { change, result: 'applied' } }
}

/** `files`: the text of each file, read when it is asked for. */
export function applyReview(changes: readonly Change[], read: (path: string) => string): { done: Done[]; files: Map<string, string> } {
  const files = new Map<string, string>()
  const texts = new Map<string, string>()
  const done = changes.map((change) => {
    const { kind, file } = placeOf(change)
    // The name comes from the data of the app, never from what was received.
    const name = Object.keys(known[kind]).find((x) => x === file)
    if (!name) return { change, result: 'noPlace' } as Done
    const path = `${folders[kind]}/${name}.json`
    const before = texts.get(path) ?? read(path)
    const { json, done } = applyTo(before, change)
    texts.set(path, json)
    if (done.result === 'applied') files.set(path, json)
    return done
  })
  return { done, files }
}

const titles: [title: string, results: Done['result'][]][] = [
  ['Appliqué', ['applied']],
  ['Refusé', ['noPlace', 'otherText', 'notWritten']],
  ['Déjà dans les données', ['already']],
  ['Seulement commenté', ['comment']],
]
const reasons: Record<Refusal, string> = {
  noPlace: "ce texte n'existe plus dans les données",
  otherText: "le texte a changé depuis la relecture",
  notWritten: "le texte n'a pas pu être remplacé sans toucher au reste",
}
const isRefused = (x: Done): x is Done & { result: Refusal } => x.result in reasons
const lines = (text: string) => text.split('\n').join('\n    ')

export function reportOf(done: readonly Done[], skipped: number): string {
  const out: string[] = []
  for (const [title, results] of titles) {
    const some = done.filter((x) => results.includes(x.result))
    out.push(`\n${title} : ${some.length}`)
    for (const x of some) {
      const { lesson, card, before, after, comment } = x.change
      out.push(`\n- ${keyOf(x.change)} (lu dans la leçon ${lesson}, fiche ${card})`)
      if (isRefused(x)) out.push(`  Raison : ${reasons[x.result]}.`)
      out.push(`  Avant : ${before}`)
      if (after !== undefined) out.push(`  Après : ${after}`)
      if (x.now !== undefined && x.result !== 'already') out.push(`  Dans les données : ${x.now}`)
      if (comment) out.push(`  Commentaire : ${lines(comment)}`)
    }
  }
  if (skipped) out.push(`\nIllisible, laissé de côté : ${skipped}. L'app n'écrit pas de tels changements.`)
  if (done.some((x) => x.result === 'applied' && x.change.kind === 'message')) out.push("\nUn message radio a changé : refaites les sons (docs/DEVELOPPEMENT.md), sinon un test échoue.")
  return out.join('\n')
}

/** `npm run review:apply -- file.json`, with `--check` to change nothing. */
export default function main(args: string[]) {
  const check = args.includes('--check')
  const [file, ...more] = args.filter((x) => x !== '--check')
  const stop = (text: string) => {
    console.error(text)
    process.exitCode = 1
  }
  if (!file || more.length || file.startsWith('-')) return stop('Usage : npm run review:apply -- fichier.json [--check]')
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return stop(`Fichier introuvable : ${file}`)
  // In bytes, where the limit is in characters: up to three each.
  if (statSync(file).size > LARGEST_FILE * 3) return stop('Ce fichier est trop gros.')
  const read = readReview(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  if ('error' in read) return stop({ notReview: "Ce fichier n'est pas un fichier de relecture.", newer: "Ce fichier vient d'une autre version de l'app.", tooLarge: 'Ce fichier est trop gros.' }[read.error])
  const { done, files } = applyReview(read.review.changes, (path) => readFileSync(path, 'utf8'))
  if (!check) for (const [path, json] of files) writeFileSync(path, json)
  console.log(`Relecture faite avec la version ${read.review.app} de l'app.${check ? " Essai : rien n'est écrit." : ''}`)
  console.log(reportOf(done, read.skipped))
  if (files.size) console.log(`\n${check ? 'Fichiers à changer' : 'Fichiers changés'} :\n${[...files.keys()].map((x) => `- ${x}`).join('\n')}`)
  if (read.skipped || done.some(isRefused)) process.exitCode = 1
}
