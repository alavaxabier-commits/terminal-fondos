import { expect, test } from 'vitest'
import { tramo } from './EstadisticasCartera'

test('tramos de la matriz de correlación, como el X-Ray', () => {
  expect([1, 0.6, 0.59, 0.2, 0.19, -0.2, -0.21, -0.6, -0.61, -1].map(tramo)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4])
})
