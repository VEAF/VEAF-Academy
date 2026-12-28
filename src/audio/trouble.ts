/** Why a sentence was not heard: nobody has made its voice yet, or something went wrong. */
export type SoundTrouble = 'noVoice' | 'broken'

const LONGEST_MS = 2000

async function isMissing(file: string): Promise<boolean> {
  const answer = await fetch(`${import.meta.env.BASE_URL}audio/${file}`, { method: 'HEAD', signal: AbortSignal.timeout(LONGEST_MS) })
  // The development server answers the page of the app in place of a file that is not there.
  return answer.status === 404 || (answer.ok && !answer.headers.get('content-type')?.startsWith('audio/'))
}

/** Asked only once a sentence could not be played. One piece without a voice is enough. */
export async function troubleOf(files: string[]): Promise<SoundTrouble> {
  const missing = await Promise.all(files.map((x) => isMissing(x).catch(() => false)))
  return missing.includes(true) ? 'noVoice' : 'broken'
}
