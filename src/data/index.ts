import type { Aircraft, Airfield, AirfieldMap, Callsigns, Exercise, ExerciseTexts, Lesson, Lexicon, Radio, Sources, Tutorial } from './schema'
import { textsWithLeaders, withBases, withLeaders, type WithBase } from './base'
import callsignsFile from './callsigns.json'
import radioFile from './radio.json'
import lexiconFile from './lexicon.json'
import sourcesFile from './sources.json'
import tutorialFile from './tutorial.json'

// A new file in one of these folders is picked up without touching the code.
const load = <T>(files: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(files).map(([path, content]) => [path.replace(/^.*\/|\.json$/g, ''), content as T]),
  )

export const aircraft = load<Aircraft>(import.meta.glob('./aircraft/*.json', { eager: true, import: 'default' }))
export const airfields = load<Airfield>(import.meta.glob('./airfields/*.json', { eager: true, import: 'default' }))
export const maps = load<AirfieldMap>(import.meta.glob('./maps/*.json', { eager: true, import: 'default' }))
export const exercises = withLeaders(withBases<Exercise>(load(import.meta.glob('./exercises/*.json', { eager: true, import: 'default' }))))
/** As they are in their files, before their bases: where a sentence is really written. */
export const textFiles = load<WithBase>(import.meta.glob('./texts/fr/*.json', { eager: true, import: 'default' }))
export const exerciseTexts = textsWithLeaders(withBases<ExerciseTexts>(textFiles), exercises)
export const lessons = load<Lesson>(import.meta.glob('./lessons/*.json', { eager: true, import: 'default' }))
export const callsigns = callsignsFile as Callsigns
export const radio = radioFile as Radio
export const sources = sourcesFile as Sources
export const lexicon = lexiconFile as Lexicon
export const tutorial = tutorialFile as Tutorial
