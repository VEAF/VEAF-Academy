import { expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import App from '../src/App.vue'
import { ui } from '../src/ui'

// Neither the types nor the other tests see a value read before it exists: the page stays blank.
it('the first screen shows', async () => {
  expect(await renderToString(createSSRApp(App))).toContain(ui.flight.start)
})
