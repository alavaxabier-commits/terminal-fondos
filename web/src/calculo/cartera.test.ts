import { describe, expect, it } from 'vitest'
import { anualDe, calcularCartera, conRentabilidad, enPlazo, lecturaRiesgo, montecarlo, periodos, rendMensuales, repartoMeses, type CalculoCartera } from './cartera'
import caso from './caso_metricas.json'
import { semanal } from './metricas'

const puntos = (xs: (string | number)[][]) => xs.map(([f, v]) => ({ fecha: String(f), valor: Number(v) }))
// cierres de mes con clave el día 1, como los guarda Python
const meses = (p: { fecha: string; valor: number }[]) => new Map(p.map((x) => [x.fecha.slice(0, 7) + '-01', x.valor]))

describe('calcularCartera', () => {
  const a = puntos(caso.serie), b = puntos(caso.referencia)
  const ref = { semanal: semanal(b), meses: meses(b) }
  const rf = new Map(caso.rf.map(([f, x]) => [String(f), Number(x)]))
  const c = calcularCartera(
    [{ isin: 'A', peso: 60, serie: a, ref, vol3: 0.07 }, { isin: 'B', peso: 40, serie: b, ref, vol3: 0.06 }],
    'anual', rf, caso.hoy,
  )!

  it('métricas de la cartera y de su referencia', () => {
    expect(c.desde).toBe('2018-01-02')
    expect(c.metricas['5a'].beta).toBeGreaterThan(0)
    expect(c.referencia!['5a'].rentabilidad).toBeDefined()
    const cierre = (a: string) => b.filter((p) => p.fecha < a).at(-1)!.valor
    expect(c.referencia!['2023'].rentabilidad).toBeCloseTo(cierre('2024') / cierre('2023') - 1, 9)
    expect(c.crisis.covid.propia![0]).toBeLessThan(-0.2)
  })

  it('aportaciones que suman la acumulada y riesgo que suma 100 %', () => {
    const suma = c.fondos.reduce((s, f) => s + f.aporta['3a'], 0)
    expect(suma).toBeCloseTo(c.metricas['3a'].acumulada, 1)
    expect(c.fondos.reduce((s, f) => s + f.riesgo!, 0)).toBeCloseTo(1)
    expect(c.volatilidadMedia).toBeCloseTo(0.066)
  })

  it('meses y aportaciones de este año', () => {
    expect(c.meses).toHaveLength(12)
    expect(c.meses.at(-1)!.mes).toBe(c.hasta.slice(0, 7))
    const deEsteAno = c.meses.filter((m) => m.mes.startsWith(c.hasta.slice(0, 4)))
    const ytd = (k: 'cartera' | 'referencia') => deEsteAno.reduce((r, m) => r * (1 + m[k]!), 1) - 1
    expect(ytd('cartera')).toBeCloseTo(c.metricas.ytd.rentabilidad, 9)
    expect(ytd('referencia')).toBeCloseTo(c.referencia!.ytd.rentabilidad, 9)
    expect(c.fondos.reduce((s, f) => s + f.aporta.ytd, 0)).toBeCloseTo(c.metricas.ytd.rentabilidad, 9)
  })

  it('con un índice elegido, la referencia es ese índice', () => {
    const solo = calcularCartera([{ isin: 'A', peso: 100, serie: a, ref: null, vol3: null }], 'anual', rf, caso.hoy, undefined, ref)!
    expect(solo.referencia!['2023'].rentabilidad).toBeCloseTo(c.referencia!['2023'].rentabilidad!, 9)
    expect(solo.referenciaSerie.length).toBeGreaterThan(0)
  })

  it('sin precios de algún fondo no hay cálculo', () => {
    expect(calcularCartera([{ isin: 'A', peso: 100, serie: [], ref: null, vol3: null }], 'anual', rf, caso.hoy)).toBeNull()
  })
})

describe('lecturaRiesgo', () => {
  it('diversificación, fondo con más riesgo, pareja más parecida y parecido ponderado', () => {
    const calc = {
      metricas: { '3a': { volatilidad: 0.066 } }, volatilidadMedia: 0.084,
      correlacion: { semanas: 156, matriz: [[1, 0.08, 0.27], [0.08, 1, 0.45], [0.27, 0.45, 1]] },
      fondos: [{ riesgo: 0.84 }, { riesgo: 0.01 }, { riesgo: 0.15 }],
    } as unknown as CalculoCartera
    const l = lecturaRiesgo(calc, [50, 30, 20])
    expect(l.quita).toBeCloseTo(0.018)
    expect(l.mayor).toBe(0)
    expect(l.pareja).toEqual({ a: 1, b: 2, c: 0.45 })
    expect(l.parecido[0]).toBeCloseTo((30 * 0.08 + 20 * 0.27) / 50)
  })
  it('sin correlaciones ni volatilidad media', () => {
    const calc = { metricas: {}, volatilidadMedia: null, correlacion: null, fondos: [{ riesgo: null }] } as unknown as CalculoCartera
    expect(lecturaRiesgo(calc, [100])).toEqual({ vol: null, quita: null, mayor: null, pareja: null, parecido: [null] })
  })
})

describe('montecarlo', () => {
  it('con un rendimiento fijo, todos los caminos coinciden', () => {
    const r = montecarlo([0.01, 0.01, 0.01], 24, {}, 200)
    expect(r.bandas).toHaveLength(25)
    for (const v of r.bandas[24]) expect(v).toBeCloseTo(100 * 1.01 ** 24)
    expect(r.perdida[24]).toBe(0)
    expect(montecarlo([-0.01], 12, {}, 50).perdida[12]).toBe(1)
  })
  it('percentiles ordenados y el mismo resultado con la misma semilla', () => {
    const rends = [0.05, -0.04, 0.02, -0.08, 0.06, 0.01, -0.02, 0.03, 0.04, -0.05, 0.02, 0.01, -0.03, 0.07]
    const r = montecarlo(rends, 60)
    for (const b of r.bandas) expect([...b].sort((x, y) => x - y)).toEqual(b)
    expect(r.bandas[60][0]).toBeLessThan(r.bandas[60][4])
    expect(r.perdida[60]).toBeGreaterThan(0)
    expect(r.perdida[60]).toBeLessThan(1)
    expect(montecarlo(rends, 60)).toEqual(r)
  })
  it('aportaciones: entran al empezar el mes y cuentan en lo aportado', () => {
    const r = montecarlo([0.1], 2, { inicial: 1000, aportes: [100, 0] }, 10)
    expect(r.bandas[1][2]).toBeCloseTo(1210) // (1000 + 100) × 1,1
    expect(r.bandas[2][2]).toBeCloseTo(1331)
    expect(r.aportado).toEqual([1000, 1100, 1100])
    expect(montecarlo([0], 12, { inicial: 0, aportes: Array(12).fill(50) }, 10).perdida[12]).toBe(0) // sin ganar ni perder: no acaba con menos
  })
  it('los mismos meses con otra rentabilidad anual', () => {
    const rends = [0.05, -0.04, 0.02, 0.01]
    const p = conRentabilidad(rends, 0.05)
    expect(anualDe(p)).toBeCloseTo(0.05)
    expect((1 + p[0]) / (1 + p[1])).toBeCloseTo(1.05 / 0.96) // la distancia entre meses no cambia
  })
  it('meses de una serie diaria, sin el mes en curso', () => {
    const s = puntos([['2026-01-15', 100], ['2026-01-31', 100], ['2026-02-27', 110], ['2026-03-31', 99], ['2026-04-10', 120]])
    expect(rendMensuales(s).map((x) => +x.toFixed(4))).toEqual([0.1, -0.1])
  })
})

describe('repartoMeses', () => {
  it('cuenta cada mes en su tramo de 1 punto y lleva los extremos al primero y al último', () => {
    const t = repartoMeses([0.004, 0.015, -0.002, -0.09, 0.2], 6)
    expect(t).toHaveLength(12)
    expect(t[0]).toEqual({ desde: -6, n: 1 }) // −9 %
    expect(t.find((x) => x.desde === -1)!.n).toBe(1) // −0,2 %
    expect(t.find((x) => x.desde === 0)!.n).toBe(1)
    expect(t.find((x) => x.desde === 1)!.n).toBe(1)
    expect(t[11]).toEqual({ desde: 5, n: 1 }) // +20 %
  })
})

describe('periodos', () => {
  // cierres de ene a may: 100, 110, 99, 120, 132; junio va a medias y no cuenta
  const s = puntos([['2024-01-31', 100], ['2024-02-29', 110], ['2024-03-29', 99], ['2024-04-30', 120], ['2024-05-31', 132], ['2024-06-10', 50]])
  it('mejor, peor y % en positivo de cada ventana', () => {
    const p = periodos(s, 1)!
    expect(p.mejor).toEqual({ desde: '2024-04', hasta: '2024-04', r: expect.closeTo(120 / 99 - 1, 9) })
    expect(p.peor.hasta).toBe('2024-03')
    expect(p.peor.r).toBeCloseTo(-0.1, 9)
    expect(p.positivos).toBe(0.75)
    expect(periodos(s, 2)!.peor).toEqual({ desde: '2024-02', hasta: '2024-03', r: expect.closeTo(-0.01, 9) })
  })
  it('anualiza desde 12 meses y sin historia suficiente no da nada', () => {
    expect(periodos(s, 12)).toBeNull()
    const largo = Array.from({ length: 26 }, (_, i) => ({ fecha: `${2020 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-28`, valor: 100 * 1.21 ** (i / 24) }))
    expect(periodos(largo, 24)!.mejor.r).toBeCloseTo(0.1, 9)
  })
})

describe('enPlazo: lo de cada plazo del selector de Inicio', () => {
  const sim = puntos([['2024-06-03', 100], ['2025-12-30', 110], ['2026-06-30', 120], ['2026-12-22', 132]])
  const ref = puntos([['2024-05-31', 50], ['2025-12-26', 55], ['2026-12-18', 60.5]])
  const m = { ytd: { rentabilidad: 0.2 }, '1a': { rentabilidad: 0.19, acumulada: 0.19 } }
  const en = (p: Parameters<typeof enPlazo>[0], hoy = '2026-12-24', r = ref) => enPlazo(p, sim, r, m, { ytd: { rentabilidad: 0.1 } }, hoy)

  it('las cifras, de las métricas; con «todo», el final de cada línea desde el mismo día', () => {
    expect(en('ytd')).toMatchObject({ r: 0.2, ref: 0.1 })
    expect(en('ytd').linea[0]).toEqual({ fecha: '2025-12-30', valor: 0 })
    expect(en('1a')).toMatchObject({ r: 0.19, ref: null })
    expect(en('todo').r).toBeCloseTo(0.32, 9)
    expect(en('todo').ref).toBeCloseTo(0.21, 9)
  })
  it('vacío si la cartera no llega, si el año acaba de empezar o si la referencia empieza después', () => {
    expect(en('3a')).toEqual({ linea: [], lineaRef: [], r: null, ref: null })
    expect(en('ytd', '2027-01-01').r).toBeNull()
    expect(en('todo', '2026-12-24', ref.slice(1)).ref).toBeNull()
  })
})
