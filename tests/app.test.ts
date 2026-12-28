import { expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import App from '../src/App.vue'
import { ui } from '../src/ui'

// Neither the types nor the other tests see a value read before it exists: the page stays blank.
it('the first screen shows', async () => {
  const page = await renderToString(createSSRApp(App))
  expect(page).toContain(ui.lesson.legend)
  // A lesson is ready to look at: nothing else to choose.
  expect(page).not.toContain('data-tutorial="place"')
})
