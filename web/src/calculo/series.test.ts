import { expect, it } from 'vitest'
import { desdeAlta, gana, ganadoDesde } from './series'

it('gana: solo cuentan las fechas comunes', () => {
  const p = (xs: [string, number][]) => xs.map(([fecha, valor]) => ({ fecha, valor }))
  const a = p([['2025-01-01', 5], ['2025-01-02', 1], ['2025-01-03', 9]])
  expect(gana(a, p([['2025-01-01', 4], ['2025-01-02', 1]]))).toBe(0.5)
  expect(gana(a, [])).toBeNull()
})

it('ganadoDesde: mismas fechas para los dos, y al año solo si es más de uno', () => {
  const a = [{ fecha: '2020-01-01', valor: 50 }, { fecha: '2022-01-01', valor: 100 }, { fecha: '2024-01-01', valor: 121 }, { fecha: '2024-02-01', valor: 999 }]
  const b = [{ fecha: '2022-01-01', valor: 10 }, { fecha: '2024-01-01', valor: 10 }]
  const x = ganadoDesde(a, b, '2019-01-01')! // la referencia empieza en 2022 y acaba antes que el fondo
  expect(x).toMatchObject({ desde: '2022-01-01', b: 0, anual: true })
  expect(x.a).toBeCloseTo(0.1, 3)
  expect(ganadoDesde(a, [], '2024-01-01')).toMatchObject({ b: null, anual: false })
  expect(ganadoDesde([], b, '2022-01-01')).toBeNull()
  expect(ganadoDesde(a, b, '2025-01-01')).toBeNull()
})

it('desdeAlta: el fondo, desde el alta; la diferencia, entre cierres de semana que tienen los dos', () => {
  const p = (xs: [string, number][]) => xs.map(([fecha, valor]) => ({ fecha, valor }))
  const fondo = p([['2026-11-13', 100], ['2026-11-16', 90], ['2026-12-18', 99], ['2026-12-21', 108]])
  const ref = p([['2026-11-13', 10], ['2026-11-20', 9], ['2026-12-18', 10.5], ['2026-12-25', 20]]) // la semana en curso, sin cerrar, no cuenta
  const x = desdeAlta(fondo, ref, '2026-11-16')
  expect(x.a).toBeCloseTo(0.2)
  expect(x.dif).toBeCloseTo(-0.01 - 0.05)
  expect(desdeAlta(fondo, [], '2026-11-16').dif).toBeNull()
  expect(desdeAlta(fondo, ref, '2026-12-21')).toEqual({ a: null, dif: null }) // seguido hoy
})
