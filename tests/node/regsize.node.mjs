import { test, expect } from './kit.mjs'
import { statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// A card that would pass this size first moves code into hooks/lib/.
test('hooks/register.ts is at most 720,000 bytes', () => {
  expect(statSync(fileURLToPath(new URL('../../hooks/register.ts', import.meta.url))).size).toBeLessThanOrEqual(720000)
})
