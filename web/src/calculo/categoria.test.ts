import { describe, expect, it } from 'vitest'
import { lectura, mediana, unaClasePorFondo } from './categoria'

describe('categoría', () => {
  it('una clase por fondo: acumulación y menor TER; la propia sustituye a su hermana', () => {
    const c = [
      { isin: 'B', fund_id: 'F1', distribucion: false, ter: 0.8 },
      { isin: 'A', fund_id: 'F1', distribucion: true, ter: 0.5 },
      { isin: 'C', fund_id: 'F1', distribucion: false, ter: null },
      { isin: 'D', fund_id: null, distribucion: false, ter: 1 },
    ]
    expect(unaClasePorFondo(c, 'X').map((x) => x.isin)).toEqual(['B', 'D'])
    expect(unaClasePorFondo(c, 'A').map((x) => x.isin)).toEqual(['A', 'D'])
  })
  it('mediana', () => {
    expect(mediana([3, 1, 2])).toBe(2)
    expect(mediana([4, 1, 2, 3])).toBe(2.5)
  })
  it('lectura: menos volatilidad es mejor', () => {
    const p = [{ isin: 'Y', x: 0.13, y: 0.10 }, { isin: 'a', x: 0.10, y: 0.20 }, { isin: 'b', x: 0.15, y: 0.15 }, { isin: 'c', x: 0.12, y: 0.05 }]
    expect(lectura(p, 'Y', 'volatilidad', 'rentabilidad')).toMatchObject({ n: 3, ganaY: 2, ganaAmbos: 1, ladoY: -1, ladoX: -1 })
    expect(lectura(p, 'Z', 'volatilidad', 'rentabilidad')).toBeNull()
    // Con pocos fondos, el propio no cuenta en la mediana: dos le ganan y uno no, así que queda por debajo.
    expect(lectura(p, 'Y', 'volatilidad', 'rentabilidad')).toMatchObject({ medY: 0.15, medX: 0.12 })
  })
})
