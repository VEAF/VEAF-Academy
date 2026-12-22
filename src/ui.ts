import ui from './data/ui/fr.json'

export { ui }

/** Fills {name} in an interface text. */
export const format = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? `{${key}}`))
