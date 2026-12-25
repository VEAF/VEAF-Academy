import ui from './data/ui/fr.json'

export { ui }

/** Fills {name} in an interface text. */
export const format = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? `{${key}}`))

/** « 4:07 ». What was heard before the beginning counts as the beginning. */
export function clock(seconds: number): string {
  const s = Math.max(Math.floor(seconds), 0)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
