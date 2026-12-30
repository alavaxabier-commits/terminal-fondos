import { expect, it } from 'vitest'
import { desdeAlta, gana, ganadoDesde, sinSaltos, ventaja } from './series'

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

it('ventaja: cuánto más tendrías con uno que con otro, en las fechas que comparten', () => {
  const p = (fecha: string, valor: number) => ({ fecha, valor })
  const v = ventaja([p('2026-01-01', 10), p('2026-01-02', 12), p('2026-01-03', 99), p('2026-01-04', 11)], [p('2026-01-01', 50), p('2026-01-02', 50), p('2026-01-04', 55)])
  expect(v.map((x) => [x.fecha, Number(x.valor.toFixed(6))])).toEqual([['2026-01-01', 0], ['2026-01-02', 20], ['2026-01-04', 0]])
  expect(ventaja([p('2026-01-01', 1)], [])).toEqual([])
})

it('sinSaltos: peniques a libras, un día suelto y otra serie (los mismos casos que tests/test_validacion.py)', () => {
  const limpia = (xs: number[]) => sinSaltos(xs.map((valor, i) => ({ fecha: `2026-01-0${i + 1}`, valor }))).map((p) => Math.round(p.valor * 1e6) / 1e6)
  expect(limpia([470, 472.1, 4.722, 4.73])).toEqual([4.7, 4.721, 4.722, 4.73])
  expect(limpia([4.7, 4.72, 472.1])).toEqual([470, 472, 472.1])
  expect(limpia([1114.8, 114.1, 1114.9])).toEqual([1114.8, 1114.9])
  expect(limpia([240, 248.64, 98806.35, 98900])).toEqual([98806.35, 98900])
  expect(limpia([81.662, 8.934, 6.1])).toEqual([81.662, 8.934, 6.1]) // −89 %: hay fondos que caen así
  expect(limpia([])).toEqual([])
})
