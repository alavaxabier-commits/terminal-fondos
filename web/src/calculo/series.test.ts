import { expect, it } from 'vitest'
import { gana } from './series'

it('gana: solo cuentan las fechas comunes', () => {
  const p = (xs: [string, number][]) => xs.map(([fecha, valor]) => ({ fecha, valor }))
  const a = p([['2025-01-01', 5], ['2025-01-02', 1], ['2025-01-03', 9]])
  expect(gana(a, p([['2025-01-01', 4], ['2025-01-02', 1]]))).toBe(0.5)
  expect(gana(a, [])).toBeNull()
})
