/** The words of a sentence written for the voice. « vingt-cinq » is one word, and so is a number in figures. */
export const wordsOf = (spoken: string): string[] => spoken.toLowerCase().match(/[\p{L}\d]+(?:-[\p{L}\d]+)*/gu) ?? []

/** The words that nobody has listened to yet, each one with the first sentence that says it. */
export function newWords<T extends { spoken: string }>(lines: readonly T[], heard: readonly string[]): Map<string, T> {
  const known = new Set(heard)
  const found = new Map<string, T>()
  for (const line of lines) for (const word of wordsOf(line.spoken)) if (!known.has(word) && !found.has(word)) found.set(word, line)
  return found
}
