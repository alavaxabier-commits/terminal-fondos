import { expect, test } from 'vitest'
import { textoCifra } from './TablaFondos'

test('la mediana se escribe como las cifras de su columna, sin «%»', () => {
  expect(['nota', 'ter', '3a|rentabilidad', '3a|volatilidad', '3a|sharpe', 'm3', 'dif'].map((k) => textoCifra(k, k === 'nota' ? 61.4 : 0.0123)))
    .toEqual(['61', '0,01', '+1,2', '1,2', '0,01', '1,23', '+1,23'])
})
