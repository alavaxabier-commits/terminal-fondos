import { describe, expect, it } from 'vitest'
import { movimientos, porDias, resultados, type Cambio, type Dia } from './historial'
import { BANDAS } from './metricas'

const c = (id: number, fecha: string, antes: Cambio['antes'], despues: Cambio['despues'], motivo: string | null = null): Cambio => ({ id, fecha, motivo, antes, despues })

describe('historial de una cartera', () => {
  it('lo que sale, lo que entra y los cambios de peso', () => {
    expect(movimientos({ A: 50, B: 50 }, { A: 60, C: 40 })).toEqual([
      { tipo: 'sale', isin: 'B', antes: 50, despues: 0 }, { tipo: 'entra', isin: 'C', antes: 0, despues: 40 }, { tipo: 'peso', isin: 'A', antes: 50, despues: 60 }])
  })
  it('junta los guardados de un día y deja fuera los borradores, los que no cambian nada y los antiguos sin pesos', () => {
    const r = porDias([
      c(1, '2026-01-01', null, null), c(2, '2026-01-02', {}, { A: 100 }), c(3, '2026-01-02', { A: 100 }, { B: 100 }),
      c(4, '2026-02-01', { B: 100 }, { A: 50, B: 50 }, 'x'), c(5, '2026-02-01', { A: 50, B: 50 }, { A: 100 }, 'y'), c(6, '2026-02-01', { A: 100 }, { A: 70, B: 30 }, 'y'),
      c(7, '2026-03-01', { A: 70, B: 30 }, { A: 100 }), c(8, '2026-03-01', { A: 100 }, { A: 70, B: 30 }),
    ], '2026-01-01')
    expect(r).toEqual({ creada: '2026-01-02', dias: [{ fecha: '2026-02-01', ids: [4, 5, 6], motivo: 'x · y', antes: { B: 100 }, despues: { A: 70, B: 30 } }] })
  })
  it('compara cada cambio, y todos juntos, con no haberlo hecho', () => {
    const dias = ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04']
    const serie = (v: number[]) => dias.map((fecha, i) => ({ fecha, valor: v[i] }))
    const series = new Map([['A', serie([100, 110, 110, 110])], ['B', serie([100, 100, 120, 120])], ['C', serie([10, 10, 10, 15])]])
    const cambios: Dia[] = [
      { fecha: '2026-01-02', ids: [1], motivo: '', antes: { A: 100 }, despues: { B: 100 } },
      { fecha: '2026-01-03', ids: [2], motivo: '', antes: { B: 100 }, despues: { C: 100 } }]
    const r = resultados(cambios, series, 'ninguno', BANDAS)
    expect(r.dias[0]!.con).toBeCloseTo(0.2); expect(r.dias[0]!.sin).toBeCloseTo(0)
    expect(r.dias[1]!.con).toBeCloseTo(0.5); expect(r.dias[1]!.sin).toBeCloseTo(0)
    expect(r.total!.con).toBeCloseTo(0.8); expect(r.total!.sin).toBeCloseTo(0) // 1,2 × 1,5
    expect(resultados([{ ...cambios[0], fecha: '2026-01-04' }], series, 'ninguno', BANDAS)).toEqual({ dias: [null], total: null }) // hoy: sin precios después
    expect(resultados([{ ...cambios[0], despues: { Z: 100 } }], series, 'ninguno', BANDAS).dias).toEqual([null]) // un fondo sin precios
  })
})
