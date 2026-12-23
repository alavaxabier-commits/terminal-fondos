import { expect, it } from 'vitest'
import { limites, MAPA_MONETARIOS, mapas, marcas, puntosDe } from './mapa'
import { ligas, pocosDetras, unaPorFondo, type Puntuado } from './screener'

const f = (isin: string, x: Partial<Puntuado> = {}) => ({ isin, nombre: isin, categoria: 'A', myinvestor: false, nota: 50, ter: 1, bloques: {}, cifras: {}, ...x }) as Puntuado
const isins = (xs: Puntuado[]) => xs.map((x) => x.isin).join('')

it('unaPorFondo: la tuya, si no una de MyInvestor, si no la primera; sin fund_id no agrupa', () => {
  const xs = [f('a', { fund_id: '1' }), f('b', { fund_id: '1', myinvestor: true }), f('c', { fund_id: '1' }), f('d'), f('e')]
  expect(isins(unaPorFondo(xs, new Set()))).toBe('bde')
  expect(isins(unaPorFondo(xs, new Set(['c'])))).toBe('cde')
})

it('pocosDetras: los comparados con pocos, tras los demás y antes de los que no tienen nota', () => {
  expect(isins(pocosDetras([f('a', { nota: 100 }), f('b'), f('c', { nota: null }), f('d', { nota: 9 })], (x) => x.isin === 'a'))).toBe('bdac')
})

it('ligas: tres mejores, el tuyo si no está entre ellos y primero donde tienes algo', () => {
  const xs = [5, 9, 7, 8, 1].map((nota, i) => f(`a${i}`, { nota })).concat([1, 2, 3, 4, 5, 6].map((nota, i) => f(`b${i}`, { nota, categoria: 'B' })), f('c', { categoria: 'C' }))
  const [a, b, ...mas] = ligas(xs, (x) => x.nota, new Set(['a4']))
  expect([a.categoria, a.n, isins(a.top), a.tuyo?.isin]).toEqual(['A', 5, 'a1a3a2', 'a4'])
  expect([b.categoria, b.tuyo, b.tuya, mas.length]).toEqual(['B', null, false, 0])
})

it('mapa: solo los fondos con las dos cifras, y escala que no pierde lo elegido', () => {
  const m = mapas('3a').riesgo
  const c = (v: number, r: number): Partial<Puntuado> => ({ cifras: { '3a|volatilidad': [v, null], '3a|rentabilidad': [r, null] } })
  expect(puntosDe([f('a', c(0.1, 0.05)), f('b')], m)).toMatchObject([{ x: 10, y: 5 }])
  expect(puntosDe([f('a', { categoria: 'EUR Money Market', cifras: { '3m|rentabilidad': [0.02, null] } }), f('b', { categoria: 'USD Money Market', cifras: { '3m|rentabilidad': [0.3, null] } })], MAPA_MONETARIOS)).toHaveLength(1)
  const vs = Array.from({ length: 300 }, (_, i) => i / 10).concat(500)
  expect(limites(vs, m.x)[1]).toBeLessThan(40)
  expect(limites(vs, m.x, [500])[1]).toBeGreaterThan(500)
  expect(limites([], mapas('3a').precio.y)).toEqual([-3, 103])
  expect(marcas(-3, 23)).toEqual([0, 5, 10, 15, 20])
})
