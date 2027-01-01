import { Refusal } from '../account/client'
import { ui } from '../ui'

/** Where a scenario stands in the library. */
export interface Publishing {
  /** The exercise that it is published as, if any. */
  id?: number
  /** The library says the same thing. */
  same: boolean
  busy: boolean
  /** Why the last try did not work. */
  trouble: string
}

const errors: Record<string, string> = { ...ui.account.errors, ...ui.library.errors }
/** Why the service did not take it, in words for the instructor. */
export const whyRefused = (error: unknown): string => errors[error instanceof Refusal ? error.code : 'other'] ?? errors.other!
