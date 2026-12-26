import { config } from 'zod'

// Zod tries `eval` to go faster. The headers of the site refuse it (see `nginx.conf`), and each visit would
// leave an error in the console. Imported first: Zod reads this when a schema is made.
config({ jitless: true })
