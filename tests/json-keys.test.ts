import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** The keys written twice in the same object. `JSON.parse` keeps the last one and says nothing; neither do the types nor the lint. */
function writtenTwice(json: string): string[] {
  const twice: string[] = []
  /** The objects and lists around this place: the keys of an object, nothing for a list. */
  const around: (Set<string> | undefined)[] = []
  for (const [token, name, colon] of json.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?|[{}[\]]/g)) {
    if (token === '{') around.push(new Set())
    else if (token === '[') around.push(undefined)
    else if (token === '}' || token === ']') around.pop()
    else if (name && colon) {
      const keys = around.at(-1)!
      const key = JSON.parse(name) as string
      if (keys.has(key)) twice.push(key)
      keys.add(key)
    }
  }
  return twice
}

describe('the keys of the data', () => {
  it('are found when they are written twice, only in the same object', () => {
    expect(writtenTwice('{ "a": "b: {", "c": [{ "a": 1 }, { "a": "\\"a\\": 2" }], "a": { "c": 1, "c" : 2 } }')).toEqual(['a', 'c'])
  })
  it('are written once each, in every file', () => {
    const files = readdirSync('src/data', { recursive: true, encoding: 'utf8' }).filter((x) => x.endsWith('.json'))
    expect(files.length).toBeGreaterThan(10)
    expect(files.flatMap((file) => writtenTwice(readFileSync(`src/data/${file}`, 'utf8')).map((key) => `${file.replaceAll('\\', '/')}: ${key}`))).toEqual([])
  })
})
