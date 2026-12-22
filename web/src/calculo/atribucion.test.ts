import { describe, expect, it } from 'vitest'
import { atribuir } from './atribucion'
import type { FondoCartera, RefSerie } from './cartera'
import { simularCartera } from './metricas'

const dia = (k: number) => new Date(Date.UTC(2020, 0, 6) + k * 7 * 864e5).toISOString().slice(0, 10) // lunes
const serie = (r: (k: number) => number, n: number) => { let v = 100; return Array.from({ length: n + 1 }, (_, k) => ({ fecha: dia(k), valor: k ? (v *= 1 + r(k)) : v })) }
const ref = (r: (k: number) => number, n: number): RefSerie => ({ semanal: new Map(serie(r, n).map((p) => [p.fecha, p.valor])), meses: new Map() })
const fondo = (isin: string, peso: number, r: (k: number) => number, i: ((k: number) => number) | null, n = 60): FondoCartera =>
  ({ isin, peso, serie: serie(r, n), ref: i && ref(i, n), vol3: null })
const sim = (fs: FondoCartera[]) => simularCartera(fs, 'anual').valor

describe('de dónde sale la diferencia con la referencia', () => {
  it('un fondo: reparto y selección exactos', () => {
    const fs = [fondo('A', 100, () => 0.002, () => 0.001)]
    const a = atribuir(fs, sim(fs), ref(() => 0.0005, 60), 1)!
    expect(a.semanas).toBe(52)
    expect(a.seleccion).toBeCloseTo(1.002 ** 52 - 1.001 ** 52, 10)
    expect(a.reparto).toBeCloseTo(1.001 ** 52 - 1.0005 ** 52, 10)
    expect(a.rebalanceo).toBeCloseTo(0, 10)
  })
  it('las tres partes suman la diferencia y los fondos, la selección', () => {
    const fs = [fondo('A', 60, (k) => 0.004 * Math.sin(k) + 0.002, (k) => 0.004 * Math.sin(k)), fondo('B', 20, (k) => 0.01 * Math.cos(k), () => 0.001)]
    const a = atribuir(fs, sim(fs), ref((k) => 0.002 * Math.cos(k), 60), 1)!
    expect(Math.abs(a.reparto + a.seleccion + a.rebalanceo - a.total)).toBeLessThan(1e-12)
    expect(Math.abs(a.fondos.reduce((s, f) => s + f.aporta, 0) - a.seleccion)).toBeLessThan(1e-12)
    expect(a.fondos[0].aporta).toBeGreaterThan(a.fondos[1].aporta)
    expect(Math.abs(a.rebalanceo)).toBeGreaterThan(0)
  })
  it('sin índice elegido, el reparto no cuenta', () => {
    const fs = [fondo('A', 100, () => 0.002, () => 0.001)]
    expect(atribuir(fs, sim(fs), null, 1)!.reparto).toBe(0)
  })
  it('un fondo clavado a su índice no aporta nada, aunque el mercado suba mucho', () => {
    const fs = [fondo('A', 50, () => 0.02, () => 0.015), fondo('B', 50, (k) => 0.01 + 0.02 * Math.sin(k), (k) => 0.01 + 0.02 * Math.sin(k))]
    const a = atribuir(fs, sim(fs), null, 1)!
    expect(a.fondos[1].aporta).toBeCloseTo(0, 12)
    expect(a.fondos[0].aporta).toBeCloseTo(a.seleccion, 12)
  })
  it('un fondo que publica un día más tarde no inventa rebalanceo ni selección', () => {
    const diaria = (n: number) => Array.from({ length: 5 * 70 - n }, (_, i) => // de lunes a viernes; el último viernes sube un 2 %
      ({ fecha: new Date(Date.parse(dia(Math.floor(i / 5))) + (i % 5) * 864e5).toISOString().slice(0, 10), valor: i === 349 ? 102 : 100 }))
    const indice: RefSerie = { semanal: new Map(diaria(0).filter((_, i) => i % 5 === 4).map((p, k) => [dia(k), p.valor])), meses: new Map() }
    const fs = [0, 1].map((n) => ({ isin: String(n), peso: 50, serie: diaria(n), ref: indice, vol3: null }))
    const a = atribuir(fs, sim(fs), null, 1)!
    for (const x of [a.total, a.seleccion, a.rebalanceo]) expect(x).toBeCloseTo(0, 12)
  })
  it('sin referencia de algún fondo o sin historia bastante, null', () => {
    const sin = [fondo('A', 50, () => 0.002, () => 0.001), fondo('B', 50, () => 0.002, null)]
    expect(atribuir(sin, sim(sin), null, 1)).toBeNull()
    const corto = [fondo('A', 100, () => 0.002, () => 0.001, 51)]
    expect(atribuir(corto, sim(corto), null, 1)).toBeNull()
    expect(atribuir([], [], null, 1)).toBeNull()
  })
})
