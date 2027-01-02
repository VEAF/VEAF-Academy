/** A journal in plain words: for the pilot before they send it, and for who reads it. */
import { startT, worldOf } from '../exercise/scenario'
import { tunedTo } from '../stations'
import { lessons } from '../data'
import { titleOf } from '../components/titles'
import { circuitGivesRunway, laps, scenarioAt, stepAt, textsAt } from '../exercise/route'
import { clock, format, ui } from '../ui'
import type { Entry, Journal } from './format'
import { replay, type Replay } from './replay'

const texts = ui.journal

export interface TellingLine {
  /** Second of flight, and second on the clock of the pilot. */
  t: number
  at: number
  text: string
}
export interface Telling {
  about: string[]
  lines: TellingLine[]
  /** Flown again without a trouble, up to the same place. Otherwise, only what the pilot did is told. */
  same: boolean
  /** Where it could not be flown any more, and why. No entry: from the beginning. */
  broken?: { entry?: number; why: string }
}
function flownAgain(journal: Journal): { again?: Replay; broken?: Telling['broken'] } {
  try {
    const again = replay(journal)
    return { again, broken: again.broken }
  } catch (error) {
    return { broken: { why: error instanceof Error ? error.message : String(error) } }
  }
}
const modeOf = ({ exam, mode }: Journal) => (exam ? ui.feedback.exam : ui.modes[mode])
const versionOf = ({ version, date }: Journal) => format(texts.version, { version, date })

function aboutOf(journal: Journal, { s, end }: Replay, whole: boolean): string[] {
  const { flight, callsign } = { flight: s, callsign: s.callsign.short }
  const { conditions } = journal
  const world = worldOf(s)
  /** What the pilot still has to find by themselves. */
  const secret = !whole && isGoingOn(journal)
  /** The tower gives it later: until the end, it stays a secret too. */
  const qnhHpa = conditions?.qnhHpa ?? (secret ? undefined : s.qnhHpa)
  const noRunway = secret && circuitGivesRunway(scenarioAt(s, end.route), end)
  return [
    `${modeOf(journal)} : ${(journal.lesson && lessons[journal.lesson]?.title) ?? s.texts.title}`,
    format(texts.plane, { aircraft: s.aircraft.name, callsign, wingmen: ui.flight.wing[String(s.wingmen) as '0' | '1' | '3'] + (s.leads ? `. ${s.interpolate(texts.seat)}` : '') }),
    format(texts.place, { airfield: s.airfield.name, start: ui.flight.starts[flight.start], runway: noRunway ? ui.feedback.unknownRunway : s.runway }) + (s.start === 'arrival' ? ` ${ui.flight.directions[s.from]}.` : ''),
    ...(noRunway ? [] : [format(ui.wind, { deg: String(s.wind.fromDeg).padStart(3, '0'), kt: s.wind.kt }) + (qnhHpa === undefined ? '' : `, QNH ${qnhHpa}`) + (s.weatherKnown ? '' : `. ${ui.noWeatherBrief}`)]),
    ...(!secret && s.gate ? [format(texts.gate, { gate: s.gate.name })] : []),
    ...(!secret && world.others.length
      ? [format(texts.others, { others: world.others.map((x) => x.callsign.short).join(', ') })]
      : []),
    ...(journal.draw ? [format(ui.scenario.numberIs, { number: journal.draw.number })] : []),
    versionOf(journal),
  ]
}

/** Is there still something to find, or to fly? A lesson hides nothing. */
export const isGoingOn = ({ mode, last }: Journal): boolean => mode !== 'lesson' && last.phase !== 'finished' && last.phase !== 'stopped'

/** `whole`: for who reads it. Otherwise, a flight that goes on keeps its secrets: the runway to find, and who comes. */
export function tell(journal: Journal, whole = false): Telling {
  const { again, broken } = flownAgain(journal)
  const lines: TellingLine[] = []
  let known = new Set<string>()
  let place = ''
  let speed = ''
  /** Older journals, and lessons, only say that the time went faster. */
  const saysSpeed = journal.entries.some((x) => x.do === 'speed')
  const sinceT = again ? startT(again.s) : 0
  const add = ({ at }: Entry, t: number, text: string) => void lines.push({ t: t - sinceT, at, text })

  journal.entries.forEach((entry, i) => {
    const s = again?.s
    const before = i ? again?.after[i - 1] : again?.start
    const now = again?.after[i]
    const flown = now && again
    if (broken && i === (broken.entry ?? 0)) add(entry, entry.t, texts.broken)
    /** What was said during this entry. */
    const fresh = (now?.log ?? []).filter((x) => !x.unheard && !known.has(`${x.t} ${x.text}`))
    if (now) known = new Set(now.log.map((x) => `${x.t} ${x.text}`))
    const own = ownWords(entry)
    if (own) add(entry, entry.t, own)
    if (entry.do !== 'go') {
      for (const x of fresh) {
        const who = x.who === 'pilot' ? ('byApp' in x && x.byApp ? texts.byApp : texts.pilot) : (x.callsign ?? s!.interpolate(x.magic ? '{magic}' : '{station}'))
        add(entry, x.t, format(x.flight ? texts.saidToFlight : texts.said, { who, text: x.text }))
      }
      if ((entry.do === 'say' || entry.do === 'answer') && entry.message && now && !fresh.some((x) => x.who === 'pilot')) add(entry, entry.t, format(texts.notHeard, { text: entry.message.text }))
    }
    if (now && s) {
      const title = titleOf(s, now.route[now.stepIndex]!, laps(now.route)[now.stepIndex]!)
      if (`${now.stepIndex} ${title}` !== place) add(entry, place ? now.flight.t : startT(s), format(texts.step, { title }))
      place = `${now.stepIndex} ${title}`
    }

    function ownWords(entry: Entry): string | undefined {
      switch (entry.do) {
        case 'fly': {
          const before = speed
          speed = entry.fast ? texts.fast : texts.normal
          return before && before !== speed && !saysSpeed ? speed : undefined
        }
        case 'speed': return entry.rate ? format(entry.kept ? texts.kept : texts.held, { rate: entry.rate }) : texts.normal
        case 'choose': {
          const option = flown && before && 'scores' in before ? textsAt(flown.s, before.route, before.stepIndex).options[entry.option]?.text : undefined
          const step = flown && before && stepAt(flown.s, before.route, before.stepIndex)
          return format(entry.wrong ? texts.wrongChoice : texts.choice, { option: option ? scenarioAt(flown!.s, before!.route, before!.stepIndex).interpolate(option) : `${step?.id ?? ''} ${entry.option}`.trim() })
        }
        case 'missed': return entry.asked ? texts.incomplete : format(texts.missed, { text: entry.text ?? '?' })
        // A lesson begins at the first moment of its film.
        case 'go': return 'film' in entry && !entry.film ? undefined : format(texts.go, { time: clock((now?.flight.t ?? entry.t) - sinceT) })
        case 'say': case 'answer': return !entry.message ? texts.answerNobody : flown ? undefined : format(texts.said, { who: texts.pilot, text: entry.message.text })
        case 'passed': return flown || !entry.text ? undefined : format(texts.said, { who: texts.pilot, text: entry.text })
        case 'tune': return again && format(texts.tuned, { station: tunedTo(again.s, entry.to) })
        case 'change': return format(texts.changed, { preset: `${ui.talk.radios[entry.radio]} ${entry.preset}` })
        case 'quiet': return entry.wrong ? texts.quietWrong : texts.quiet
        case 'skip': case 'retry': case 'comeBack': case 'toReport': case 'goOn': case 'cut': case 'left': return texts[entry.do]
        case 'pause': case 'compose': case 'card': case 'voices': return texts[entry.do][entry.on ? 'on' : 'off']
        case 'look': return entry.to === undefined ? texts.present : format(texts.look, { time: clock(entry.to - sinceT) })
        // While the flight goes on, the pilot finds it in the results, not here.
        case 'fault': return entry.quiet ? (whole || !isGoingOn(journal) ? (entry.kind === 'wrong' ? texts.incomplete : texts.oversight) : undefined) : format(texts.fault, { kind: entry.kind === 'late' && !entry.said ? ui.faults.late : ui.faults[entry.kind as 'wrong'], why: (entry.why ?? []).join(' ') }).trim()
        case 'noSound': return format(texts.noSound, { files: entry.files.join(', '), error: entry.error })
        case 'error': return format(texts.error, { error: [entry.error, ...(entry.where ?? [])].join(' < ') })
        case 'over': return entry.phase === 'stopped' ? texts.stopped : texts.over
        case 'heard': case 'next': return undefined
      }
    }
  })
  if (journal.full) lines.push({ ...(lines.at(-1) ?? { t: 0, at: 0 }), text: texts.full })
  // Not even the exercise is known: the names of the files are better than nothing.
  const about = again ? aboutOf(journal, again, whole) : [`${modeOf(journal)} : ${[journal.lesson ?? journal.exercise, journal.flight?.aircraft].filter(Boolean).join(', ')}`, versionOf(journal)]
  return { about, lines, same: again?.same ?? false, ...(broken && { broken }) }
}

/** One line each: the second of flight, then what happened. */
export const linesOf = ({ lines }: Telling): string[] => lines.map((x) => `${clock(x.t).padStart(5)}  ${x.text}`)
