import { describe, expect, it } from 'vitest'
import { aRevisar, pendientes, type CarteraRevisada } from './pendientes'

// 60/40 que hoy pesa 64/36: los dos se han movido 4 puntos
const base: CarteraRevisada = {
  cartera: { id: 1, rebalanceo: 'bandas', banda: 5, banda_tipo: 'puntos', revision: 'diaria' },
  fondos: [{ fondo: { isin: 'A', nombre: 'Fondo A' }, peso: 60, senales: [] }, { fondo: { isin: 'B', nombre: 'Fondo B' }, peso: 40, senales: [] }],
  pesosHoy: new Map([['A', 0.64], ['B', 0.36]]),
  novedades: [],
}
const bandas = (c: Partial<CarteraRevisada['cartera']>) => pendientes({ ...base, cartera: { ...base.cartera, ...c } }).filter((p) => p.tipo === 'banda').map((p) => p.isin)

describe('pendientes de una cartera', () => {
  it('banda en puntos o relativa al peso, con la regla de la simulación', () => {
    expect(bandas({})).toEqual([]) // ±5 puntos: 4 no salta
    expect(bandas({ banda: 3 })).toEqual(['A', 'B']) // ±3 puntos
    expect(bandas({ banda: 8, banda_tipo: 'relativa' })).toEqual(['B']) // ±8 % del peso: A ±4,8 puntos, B ±3,2
  })

  it('sin rebalanceo por bandas, alejarse del peso no es un aviso', () => {
    expect(bandas({ rebalanceo: 'trimestral', banda: 3 })).toEqual([])
    expect(bandas({ rebalanceo: 'ninguno', banda: 3 })).toEqual([])
  })

  it('junta señales, banda y novedades; cuenta fondos distintos', () => {
    const ps = pendientes({
      ...base, cartera: { ...base.cartera, banda: 3 },
      fondos: [{ ...base.fondos[0], senales: [{ tipo: 'Nota baja', motivo: 'p20' }] }, base.fondos[1]],
      novedades: [{ isin: 'A', nombre: 'Fondo A', tipo: 'gestor', titulo: 'Cambio de gestor', texto: 'Sale X.', fecha: '2026-11-01' }],
    })
    expect(ps.map((p) => [p.isin, p.tipo, p.enlace])).toEqual([
      ['A', 'señal', '#/revision'], ['A', 'banda', '#/cartera/1'], ['B', 'banda', '#/cartera/1'], ['A', 'novedad', '#/fondo/A'],
    ])
    expect(aRevisar(ps)).toBe(2)
  })
})
