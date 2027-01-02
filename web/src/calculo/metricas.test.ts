import { describe, expect, it } from 'vitest'
import caso from './caso_metricas.json'
import { anosDeMeses, atrasados, BANDAS, caidaEn, contribuciones, metricasFondo, rendMeses, riesgo, semanal, simularCartera } from './metricas'

const puntos = (xs: number[][] | (string | number)[][]) => xs.map(([f, v]) => ({ fecha: String(f), valor: Number(v) }))

describe('motor de métricas (port de Python)', () => {
  it('da lo mismo que Python en el caso común', () => {
    const rf = new Map(caso.rf.map(([f, x]) => [String(f), Number(x)]))
    const serie = puntos(caso.serie)
    const m = metricasFondo(semanal(serie), semanal(puntos(caso.referencia)), rf, caso.hoy, serie)
    const plano = Object.fromEntries(Object.entries(m).flatMap(([v, ns]) => Object.entries(ns).map(([n, x]) => [`${v}|${n}`, x])))
    const sinPort = (k: string) => /captura|consistencia/.test(k) // no se usan en las carteras
    const esperado = Object.entries(caso.esperado as Record<string, number>).filter(([k]) => !sinPort(k))
    expect(Object.keys(plano).sort()).toEqual(esperado.map(([k]) => k).sort())
    for (const [k, x] of esperado) expect(plano[k], k).toBeCloseTo(x, 9)
  })
})

describe('carteras', () => {
  const a = puntos([['2025-12-30', 100], ['2025-12-31', 200], ['2026-01-02', 400]]) // se duplica dos veces
  const b = puntos([['2025-12-30', 100], ['2025-12-31', 100], ['2026-01-02', 100]]) // plano

  it('rebalancea al cerrar el año; lo que aporta cada fondo suma la rentabilidad de la cartera', () => {
    const sim = simularCartera([{ serie: a, peso: 50 }, { serie: b, peso: 50 }], 'anual')
    // 31/12: 50·2 + 50 = 150 y vuelve al 50/50; 2/1: 75·2 + 75 = 225
    expect(sim.valor.map((p) => p.valor)).toEqual([100, 150, 225])
    expect(sim.ultimoRebalanceo).toBe('2025-12-31')
    expect(sim.pesosHoy[0]).toBeCloseTo(150 / 225)
    expect(simularCartera([{ serie: a, peso: 50 }, { serie: b, peso: 50 }], 'ninguno').valor.at(-1)!.valor).toBe(250)
    // mensual: el 31/12 también cierra mes y rebalancea; en un semestre sin cambio de periodo, no
    expect(simularCartera([{ serie: a, peso: 50 }, { serie: b, peso: 50 }], 'mensual').valor.at(-1)!.valor).toBe(225)
    const c = puntos([['2026-02-27', 100], ['2026-03-31', 200], ['2026-04-30', 400]])
    const d = puntos([['2026-02-27', 100], ['2026-03-31', 100], ['2026-04-30', 100]])
    expect(simularCartera([{ serie: c, peso: 50 }, { serie: d, peso: 50 }], 'semestral').valor.at(-1)!.valor).toBe(250)
    expect(simularCartera([{ serie: c, peso: 50 }, { serie: d, peso: 50 }], 'trimestral').valor.at(-1)!.valor).toBe(225)
    // bandas: el 31/12 y el 2/1 «a» pesa 66,7 % (+16,7 puntos): con ±5 rebalancea los dos días; con ±20 solo el 2/1,
    // cuando sin rebalancear ya pesa 80 % (+30), y al cierre: el valor es el de no rebalancear
    const ab = [{ serie: a, peso: 50 }, { serie: b, peso: 50 }]
    expect(simularCartera(ab, 'bandas', { ...BANDAS, banda: 5 })).toMatchObject({ rebalanceos: 2, ultimoRebalanceo: '2026-01-02' })
    expect(simularCartera(ab, 'bandas', { ...BANDAS, banda: 5 }).valor.at(-1)!.valor).toBe(225)
    // el peso de hoy es el de antes de rebalancear el último día: 75·2 / 225
    expect(simularCartera(ab, 'bandas', { ...BANDAS, banda: 5 }).pesosHoy[0]).toBeCloseTo(2 / 3)
    expect(simularCartera(ab, 'bandas', { ...BANDAS, banda: 20 }).valor.at(-1)!.valor).toBe(250)
    expect(simularCartera(ab, 'bandas', { ...BANDAS, banda: 20 })).toMatchObject({ rebalanceos: 1, ultimoRebalanceo: '2026-01-02' })
    expect(simularCartera(ab, 'anual').rebalanceos).toBe(1)
    // el primer día se compra: no cuenta como rebalanceo ni como el último
    expect(simularCartera(ab, 'ninguno')).toMatchObject({ rebalanceos: 0, ultimoRebalanceo: null })
    // revisada solo al final de cada año: rebalancea el 31/12 pero no el 2/1 (no cierra año)
    expect(simularCartera(ab, 'bandas', { banda: 5, tipo: 'puntos', revision: 'anual' })).toMatchObject({ rebalanceos: 1, ultimoRebalanceo: '2025-12-31' })
    // 20/80: el 31/12 «a» pesa 33,3 % (+13,3 puntos). ±15 puntos no salta hasta el 2/1 (+30); ±50 % de su peso (±10) sí
    const ab2 = [{ serie: a, peso: 20 }, { serie: b, peso: 80 }]
    expect(simularCartera(ab2, 'bandas', { banda: 15, tipo: 'puntos', revision: 'diaria' })).toMatchObject({ rebalanceos: 1, ultimoRebalanceo: '2026-01-02' })
    expect(simularCartera(ab2, 'bandas', { banda: 50, tipo: 'relativa', revision: 'diaria' }).rebalanceos).toBe(2)
    expect(contribuciones(sim, '2025-12-30')).toEqual([1.25, 0])
    expect(contribuciones(sim, '2025-01-01')).toBeNull() // sin historia desde esa fecha
  })

  it('caída en un tramo y su recuperación, aunque sea fuera del tramo', () => {
    const s = new Map([['2020-02-03', 100], ['2020-02-10', 110], ['2020-02-17', 88], ['2020-02-24', 99], ['2020-03-02', 111]])
    expect(caidaEn(s, '2020-02-01', '2020-02-29')).toEqual([expect.closeTo(-0.2), 3])
    expect(caidaEn(new Map([...s].slice(0, 3)), '2020-02-01', '2020-02-29')![1]).toBe(-1)
    expect(caidaEn(s, '2019-01-01', '2019-03-01')).toBeNull()
  })

  it('correlaciones y reparto del riesgo', () => {
    const lunes = Array.from({ length: 52 }, (_, i) => new Date(Date.UTC(2020, 0, 6 + 7 * i)).toISOString().slice(0, 10))
    const x = new Map(lunes.map((k, i) => [k, 0.01 * (-1) ** i]))
    const y = new Map([...x].map(([k, v]) => [k, 2 * v]))
    const z = new Map([...x].map(([k, v]) => [k, -v]))
    const r = riesgo([x, y, z], [50, 25, 25])!
    expect(r.matriz[0][1]).toBeCloseTo(1)
    expect(r.matriz[0][2]).toBeCloseTo(-1)
    expect(r.partes.reduce((s, p) => s! + p!, 0)).toBeCloseTo(1)
    expect(riesgo([new Map([...x].slice(0, 20))], [100])).toBeNull()
  })

  it('años naturales de la referencia con cierres de mes', () => {
    const s = new Map(Array.from({ length: 14 }, (_, i) => [new Date(Date.UTC(2024, 11 + i, 1)).toISOString().slice(0, 10), 100 * 1.01 ** i]))
    expect(anosDeMeses(rendMeses(s), '2026-05-01')['2025'].rentabilidad).toBeCloseTo(1.01 ** 12 - 1)
    expect(anosDeMeses(rendMeses(s), '2026-05-01')['2024']).toBeUndefined()
    // año en curso: de enero al último mes con dato (el actual o el anterior); si faltan más, nada
    const t = new Map(Array.from({ length: 16 }, (_, i) => [new Date(Date.UTC(2024, 11 + i, 1)).toISOString().slice(0, 10), 100 * 1.01 ** i]))
    expect(anosDeMeses(rendMeses(t), '2026-03-20').ytd.rentabilidad).toBeCloseTo(1.01 ** 3 - 1)
    expect(anosDeMeses(rendMeses(t), '2026-04-02').ytd.rentabilidad).toBeCloseTo(1.01 ** 3 - 1)
    expect(anosDeMeses(rendMeses(t), '2026-06-10').ytd).toBeUndefined()
  })
})

it('un fondo que publica tarde se queda con su último precio; uno parado, no', () => {
  const p = (fecha: string, valor: number) => ({ fecha, valor })
  const a = [p('2026-12-16', 100), p('2026-12-17', 100), p('2026-12-18', 110), p('2026-12-21', 120)]
  const tarde = [p('2026-12-16', 100), p('2026-12-17', 110)], fs = [{ serie: a, peso: 50 }, { serie: tarde, peso: 50 }]
  expect(simularCartera(fs, 'ninguno').valor.map((x) => [x.fecha, Math.round(x.valor)])).toEqual([['2026-12-16', 100], ['2026-12-17', 105], ['2026-12-18', 110], ['2026-12-21', 115]])
  expect(atrasados(fs, '2026-12-21')).toEqual([fs[1]])
  const lejos = [...a, p('2026-12-28', 130)]
  expect(simularCartera([{ serie: lejos, peso: 50 }, { serie: tarde, peso: 50 }], 'ninguno').valor.at(-1)!.fecha).toBe('2026-12-17')
})

it('un fondo semanal no quita días a los demás: entre valor y valor se queda con su último precio', () => {
  const p = (fecha: string, valor: number) => ({ fecha, valor })
  // el diario fecha el viernes (día 11) en domingo; el semanal solo publica en viernes: no coinciden ni un día
  const diario = [p('2026-12-07', 100), p('2026-12-10', 100), p('2026-12-13', 110), p('2026-12-14', 120), p('2026-12-17', 120)]
  const semanal = [p('2026-12-04', 100), p('2026-12-11', 110), p('2026-12-18', 120)]
  const v = (s: typeof semanal) => simularCartera([{ serie: diario, peso: 50 }, { serie: s, peso: 50 }], 'ninguno').valor.map((x) => [x.fecha, Math.round(x.valor)])
  expect(v(semanal)).toEqual([['2026-12-07', 100], ['2026-12-10', 100], ['2026-12-11', 105], ['2026-12-13', 110], ['2026-12-14', 115], ['2026-12-17', 115], ['2026-12-18', 120]])
  // sin publicar 10 días o más está parado: esos días no cuentan
  expect(v([p('2026-12-07', 100), p('2026-12-17', 110)]).map(([f]) => f)).toEqual(['2026-12-07', '2026-12-17'])
})

it('sin cifras frente a un índice más corto que el plazo (como en Python)', () => {
  const lunes = (i: number) => new Date(Date.UTC(2016, 11, 26) + i * 7 * 864e5).toISOString().slice(0, 10)
  const s = new Map(Array.from({ length: 523 }, (_, i) => [lunes(i), 100 * 1.001 ** i * (i % 2 ? 1.01 : 1)]))
  for (const [semanas, hay] of [[16, true], [120, false]] as const) {
    const m = metricasFondo(s, new Map([...s].slice(semanas)), new Map(), '2027-01-02')
    expect(m['5a'].beta).toBeCloseTo(1, 9)
    expect(m['10a'].rentabilidad).toBeDefined()
    expect(m['10a'].beta != null).toBe(hay)
    expect(m['10a'].diferencia_seguimiento != null).toBe(hay)
  }
})
