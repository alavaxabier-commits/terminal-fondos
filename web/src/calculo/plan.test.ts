import { describe, expect, it } from 'vitest'
import { calcularPlan, categoriasDe, frentePlan, mixtoParecido, seriePlan } from './plan'
import type { RefSerie } from './cartera'

// n semanas desde el lunes 2018-01-01 y n meses desde 2018-01-01, creciendo a un ritmo fijo
function ref(semana: number, mes: number, n = 300): RefSerie {
  const semanal = new Map<string, number>(), meses = new Map<string, number>()
  for (let i = 0; i < n; i++) {
    semanal.set(new Date(Date.UTC(2018, 0, 1 + 7 * i)).toISOString().slice(0, 10), 100 * (1 + semana) ** i)
    if (i < 60) meses.set(new Date(Date.UTC(2018, i, 1)).toISOString().slice(0, 10), 100 * (1 + mes) ** i)
  }
  return { semanal, meses }
}

describe('seriePlan', () => {
  const a = ref(0.02, 0.05), b = ref(0, 0)
  it('combina los rendimientos con pesos constantes', () => {
    const s = seriePlan([[a, 50], [b, 50]])!
    const v = [...s.semanal.values()]
    expect(v[1] / v[0] - 1).toBeCloseTo(0.01, 12)
    expect(v.at(-1)! / v.at(-2)! - 1).toBeCloseTo(0.01, 12)
    const m = [...s.meses.values()]
    expect(m[1] / m[0] - 1).toBeCloseTo(0.025, 12)
  })
  it('normaliza los pesos', () => {
    expect([...seriePlan([[a, 30], [b, 30]])!.semanal]).toEqual([...seriePlan([[a, 50], [b, 50]])!.semanal])
  })
  it('sin huecos o con uno sin serie, nada', () => {
    expect(seriePlan([])).toBeNull()
    expect(seriePlan([[a, 50], [{ semanal: new Map(), meses: new Map() }, 50]])).toBeNull()
  })
})

describe('calcularPlan', () => {
  it('métricas por ventanas y serie fechada el viernes', () => {
    const r = calcularPlan(seriePlan([[ref(0.002, 0.01), 100]])!, new Map(), '2023-10-01')
    expect(r.metricas['3a'].rentabilidad).toBeCloseTo(1.002 ** 52 - 1, 2)
    expect(r.serie[0].fecha).toBe('2018-01-12') // el primer rendimiento es el de la semana del 8
  })
})

describe('frentePlan', () => {
  const cubierto = new Map([['msci-world', 'msci-world-h']])
  const cats = new Map([['Global Large-Cap Blend Equity', { indice_id: 'msci-world' }], ['Other Bond', { indice_id: null }]])
  it('sin índice propio, el fondo lleva el de su categoría', () => {
    const r = frentePlan([{ indice_id: 'msci-world', peso: 100 }],
      [{ isin: 'A', peso: 60, indice_id: null, categoria: 'Global Large-Cap Blend Equity' }, { isin: 'B', peso: 25, indice_id: null, categoria: 'Other Bond' },
        { isin: 'C', peso: 15, indice_id: 'sp500', categoria: 'Global Large-Cap Blend Equity' }], cats, cubierto) // el propio manda
    expect(r.huecos[0].actual).toBe(60)
    expect(r.fuera).toEqual(['B', 'C'])
  })
  it('cuenta las versiones cubiertas en su hueco y separa lo que queda fuera', () => {
    const r = frentePlan(
      [{ indice_id: 'msci-world', peso: 70 }, { indice_id: 'bbg-euro-agg', peso: 30 }],
      [{ isin: 'A', peso: 40, indice_id: 'msci-world', categoria: null }, { isin: 'B', peso: 25, indice_id: 'msci-world-h', categoria: null },
        { isin: 'C', peso: 20, indice_id: 'bbg-euro-agg', categoria: null }, { isin: 'D', peso: 15, indice_id: 'sp500', categoria: null }],
      cats, cubierto,
    )
    expect(r.huecos).toEqual([{ indice_id: 'msci-world', plan: 70, actual: 65 }, { indice_id: 'bbg-euro-agg', plan: 30, actual: 20 }])
    expect(r.fuera).toEqual(['D'])
  })
  it('un fondo sin cubrir cuenta en un hueco cubierto', () => {
    const r = frentePlan([{ indice_id: 'msci-world-h', peso: 100 }], [{ isin: 'A', peso: 100, indice_id: 'msci-world', categoria: null }], cats, cubierto)
    expect(r.huecos[0].actual).toBe(100)
    expect(r.fuera).toEqual([])
  })
})

describe('categoriasDe', () => {
  const cats = new Map([['Global Large-Cap Blend Equity', { indice_id: 'msci-world' }], ['US Large-Cap Blend Equity', { indice_id: 'sp500' }],
    ['Global Large-Cap Growth Equity', { indice_id: 'msci-world' }], ['Other Bond', { indice_id: null }]])
  const indices = [{ id: 'msci-world', cubierto: 'msci-world-h' }, { id: 'msci-world-h', cubierto: null }, { id: 'sp500', cubierto: 'sp500-h' }]
  it('las del índice y, para una versión cubierta, las del índice sin cubrir', () => {
    expect(categoriasDe('msci-world', cats, indices)).toEqual(['Global Large-Cap Blend Equity', 'Global Large-Cap Growth Equity'])
    expect(categoriasDe('msci-world-h', cats, indices)).toEqual(['Global Large-Cap Blend Equity', 'Global Large-Cap Growth Equity'])
    expect(categoriasDe('estr', cats, indices)).toEqual([])
  })
})

describe('mixtoParecido', () => {
  const vols = new Map([['mixto-30-70', 0.05], ['mixto-60-40', 0.09], ['sin-serie', undefined]])
  it('el de volatilidad más cercana', () => expect(mixtoParecido(0.034, vols)).toBe('mixto-30-70'))
  it('sin volatilidad del plan o de los índices, el 60/40', () => {
    expect(mixtoParecido(undefined, vols)).toBe('mixto-60-40')
    expect(mixtoParecido(0.034, new Map())).toBe('mixto-60-40')
  })
})
