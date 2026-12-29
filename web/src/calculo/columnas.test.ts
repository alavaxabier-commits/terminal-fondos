import { describe, expect, it } from 'vitest'
import type { Cartera, Fondo } from '../datos/consultas'
import type { DatosFondo } from '../datos/series'
import { calcularColumna } from './columnas'
import { solapamiento } from './exposicion'

const dias = Array.from({ length: 1300 }, (_, i) => new Date(Date.UTC(2022, 0, 3) + i * 864e5).toISOString().slice(0, 10))
const datosDe = (paso: number, per: number, empresa: string): DatosFondo => ({
  serie: dias.map((fecha, i) => ({ fecha, valor: 100 + i * paso + (i % 7) })), fechaCartera: null, metricas: new Map(), percentiles: new Map(), ref: null,
  comp: { activos: { neto: { '1': 100 } }, regiones: { '1': 100 }, estadisticas_rv: { ProspectiveEarningsYield: per }, posiciones: [{ nombre: empresa, isin: empresa, peso: 50, tipo: 'E' }, { nombre: 'Común', isin: 'C', peso: 10, tipo: 'E' }], posiciones_todas: true },
})
const fondo = (isin: string, ter: number | null) => ({ isin, nombre: isin, categoria: null, ter, duracion_efectiva: null }) as unknown as Fondo
const base = {
  id: 'x', nombre: 'X', columna: 'X', color: 'serie1', refFija: null, rf: new Map<string, number>(), notas: new Map([['A', 80], ['B', 60]]),
  cartera: { rebalanceo: 'anual', banda: 5, banda_tipo: 'puntos', revision: 'diaria' } as Cartera,
  datos: new Map([['A', datosDe(0.05, 10, 'a')], ['B', datosDe(0.02, 30, 'b')]]),
}

describe('una cartera en columna', () => {
  it('pondera coste, nota y PER (media armónica) con sus pesos y trae sus métricas', () => {
    const c = calcularColumna({ ...base, lineas: [{ fondo: fondo('A', 1), peso: 50 }, { fondo: fondo('B', 0.2), peso: 50 }] })
    expect([c.ter, c.nota]).toEqual([0.6, 70])
    expect(c.x!.estadisticasRv[0][1]).toBeCloseTo(15, 6)
    expect(c.f.cifras!['3a|rentabilidad'][0]).toBe(c.calc!.metricas['3a'].rentabilidad)
  })
  it('sin fondos o sin el TER de alguno, no se inventa nada', () => {
    const vacia = calcularColumna({ ...base, lineas: [] })
    expect([vacia.calc, vacia.x, vacia.ter, vacia.nota]).toEqual([null, null, null, null])
    expect(calcularColumna({ ...base, lineas: [{ fondo: fondo('A', null), peso: 100 }] }).ter).toBeNull()
  })
  it('una posición corta en las dos no resta de lo que comparten', () => {
    const corta = { posiciones: [{ nombre: 'D', isin: 'D', peso: -8, tipo: 'O' }, { nombre: 'C', isin: 'C', peso: 5, tipo: 'E' }] }
    expect(solapamiento([{ nombre: 'a', c: corta }, { nombre: 'b', c: corta }])[0].pct).toBe(5)
  })
  it('lo que comparten dos carteras cuenta con el peso de cada fondo', () => {
    const a = calcularColumna({ ...base, lineas: [{ fondo: fondo('A', 1), peso: 100 }] }), b = calcularColumna({ ...base, lineas: [{ fondo: fondo('A', 1), peso: 50 }, { fondo: fondo('B', 1), peso: 50 }] })
    expect(solapamiento([{ nombre: 'a', c: a.c }, { nombre: 'b', c: b.c }])[0]).toMatchObject({ pct: 35, completo: true })
  })
})
