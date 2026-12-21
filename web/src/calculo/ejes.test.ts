import { expect, test } from 'vitest'
import { cercano, marcasFecha, marcasValor, tramo } from './ejes'

const s = [['2025-12-30', 100], ['2026-01-02', 110], ['2026-01-05', 121]].map(([fecha, valor]) => ({ fecha: fecha as string, valor: valor as number }))

test('tramo: parte del último valor hasta la fecha y acaba en el último', () => {
  expect(tramo(s, '2025-12-31').map((p) => +p.valor.toFixed(4))).toEqual([0, 0.1, 0.21])
  expect(tramo(s, '2025-12-29')).toEqual([])
  expect(tramo(s, '2026-01-05')).toEqual([])
  const largo = Array.from({ length: 1000 }, (_, i) => ({ fecha: new Date(i * 864e5).toISOString().slice(0, 10), valor: 1 + i }))
  const t = tramo(largo, '1970-01-01')
  expect(t.length).toBeLessThanOrEqual(161)
  expect([t[0].fecha, t.at(-1)!.fecha]).toEqual([largo[0].fecha, largo.at(-1)!.fecha])
})
test('cercano', () => { expect(cercano(s, '2026-01-04').fecha).toBe('2026-01-05') })
test('marcas de valor: redondas, con el 0', () => {
  expect(marcasValor(-0.03, 0.14)).toEqual([0, 0.05, 0.1])
  expect(marcasValor(0, 0.12)).toEqual([0, 0.05, 0.1])
  expect(marcasValor(0, 0.004)).toEqual([0])
})
test('marcas de fecha: meses en un año; años si es más largo', () => {
  expect(marcasFecha('2025-12-31', '2026-03-14').map((x) => x[1])).toEqual(['ene', 'feb', 'mar'])
  expect(marcasFecha('2023-12-14', '2026-12-14').map((x) => x[1])).toEqual(['2024', '2025', '2026'])
})
