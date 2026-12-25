/** What the address says when the pilot comes with a link, or back from Discord. After « # », no server sees it. */
export type Arrival =
  | { kind: 'invite'; token: string }
  | { kind: 'password'; token: string }
  | { kind: 'discord'; result: 'ok' | 'complet' | 'annule' | 'echec' }

const results = ['ok', 'complet', 'annule', 'echec'] as const

export function readArrival(hash: string): Arrival | undefined {
  const [, name, value = ''] = /^#([a-z-]+)=([\w-]+)$/.exec(hash) ?? []
  if (name === 'invitation') return { kind: 'invite', token: value }
  if (name === 'mot-de-passe') return { kind: 'password', token: value }
  const result = results.find((x) => x === value)
  return name === 'compte' && result ? { kind: 'discord', result } : undefined
}
