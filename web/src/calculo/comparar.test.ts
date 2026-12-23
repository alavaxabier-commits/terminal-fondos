import { expect, it } from 'vitest'
import { extremos, nombresColumna, repetidas } from './comparar'
import { volatilidadMovil } from './metricas'

it('extremos: el mejor y el peor, solo si se llevan más de un 5 %', () => {
  expect(extremos([10, null, 12, 8])).toEqual({ mejor: 12, peor: 8 })
  expect(extremos([10, 12, 8], true)).toEqual({ mejor: 8, peor: 12 })
  expect(extremos([-0.2, -0.1])).toEqual({ mejor: -0.1, peor: -0.2 })
  for (const xs of [[1, 1.04], [3, null], [], [0, 0]]) expect(extremos(xs)).toEqual({ mejor: null, peor: null })
})

it('nombresColumna: la primera palabra, y lo que distingue a los que la comparten', () => {
  expect(nombresColumna(['Alfa Valor Mundial', 'Beta Países Ricos', 'Beta Emergentes Uno'])).toEqual(['Alfa', 'Beta Países', 'Beta Emergentes'])
  expect(nombresColumna(['T. Rowe Price Uno', 'Alfa Dos'])).toEqual(['T.\u00a0Rowe', 'Alfa'])
  expect(nombresColumna(['Fondo A', 'Fondo A'])).toEqual(['Fondo 1', 'Fondo 2'])
})

it('repetidas: lo que comparten dos o más, sin la liquidez', () => {
  const c = (...ps: [string, number, string?][]) => ({ posiciones: ps.map(([isin, peso, tipo = 'E']) => ({ isin, nombre: isin, peso, tipo })) })
  expect(repetidas([c(['a', 3], ['b', 1], ['x', 9, 'C'], ['b', 1]), c(['b', 5], ['a', 1], ['x', 9, 'C'], ['z', 4]), null]))
    .toEqual([{ nombre: 'b', pesos: [2, 5, 0] }, { nombre: 'a', pesos: [3, 1, 0] }])
})

it('volatilidadMovil: la semanal anualizada de cada tramo completo', () => {
  const serie = Array.from({ length: 60 }, (_, i) => ({ fecha: new Date(Date.UTC(2025, 0, 3 + 7 * i)).toISOString().slice(0, 10), valor: i % 2 ? 101 : 100 }))
  const v = volatilidadMovil(serie, 1)
  expect(v).toHaveLength(60 - 52)
  expect(v[0].fecha).toBe(serie[52].fecha)
  expect(v[0].valor).toBeCloseTo(((0.01 + 1 / 101) / 2) * Math.sqrt(52) * 100, 6)
})
