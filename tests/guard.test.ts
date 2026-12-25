import { expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import FlightBroken from '../src/components/FlightBroken.vue'
import { useGuard } from '../src/components/useGuard'
import { ui } from '../src/ui'

it('an error in the flight is written in the console, stops the flight, and offers another one', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => {})
  const { broken, guard } = useGuard()
  const frames: number[] = []
  const frame = guard((n: number) => {
    if (n === 2) throw new Error('This way never gets there')
    frames.push(n)
  })
  for (const n of [1, 2, 3]) frame(n)
  expect(frames).toEqual([1])
  expect(broken.value).toBe(true)
  expect(said).toHaveBeenCalledOnce()
  said.mockRestore()
  const page = (x: boolean) => renderToString(createSSRApp(FlightBroken, { broken: x }))
  expect(await page(true)).toContain(ui.broken.again)
  expect(await page(false)).not.toContain(ui.broken.again)
})
