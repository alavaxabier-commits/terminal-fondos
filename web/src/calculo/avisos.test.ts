import { expect, it } from 'vitest'
import { avisosNovedades, avisosSenales, type FondoMedido } from './avisos'
import type { Medidas } from './senales'

const U = { nota_baja_percentil: 50, empeora_puntos: 15, mejor_puntos: 15, caro_puntos_ter: 0.5, redundante_correlacion: 0.95, indice_r2: 95, indice_ter: 1 }
const m = (v: number | null, parte: number | null = null) => ({ v, parte })
const fondo = (isin: string, x: Partial<Record<'puesto' | 'cambio' | 'mejor' | 'ter' | 'corr' | 'copia', number>>, coste = 1.5): FondoMedido => ({
  fondo: { isin, nombre: isin, ter: coste }, senales: [],
  medidas: { puesto: m(x.puesto ?? null), cambio: m(x.cambio ?? null), mejor: m(x.mejor ?? null), ter: m(x.ter ?? null), correlacion: { ...m(x.corr ?? null), con: null }, copia: x.copia ?? null, sigue: false },
})

it('avisa en el umbral justo, salvo la nota, que avisa por debajo; el más cercano, primero', () => {
  const a = avisosSenales([fondo('A', { puesto: 50, cambio: -15, mejor: 15, ter: 0.5, corr: 0.95, copia: 95 }), fondo('B', { puesto: 49, cambio: -14, ter: 0.2, corr: 0.9, copia: 99 }, 0.9)], U)
  expect(Object.fromEntries(Object.entries(a).map(([k, x]) => [k, x.n]))).toEqual({ nota: 1, empeora: 1, mejor: 1, caro: 1, redundante: 1, copia: 1 })
  expect(a.nota.puntos.map((p) => p.isin)).toEqual(['B', 'A'])
  expect(a.copia.puntos.map((p) => p.isin)).toEqual(['A']) // B cobra menos del TER mínimo
})

it('un fondo en dos carteras cuenta una vez, con su correlación más alta', () => {
  const a = avisosSenales([fondo('A', { corr: 0.97 }), fondo('A', { corr: 0.2 })], U)
  expect(a.redundante).toMatchObject({ n: 1, puntos: [{ v: 0.97 }] })
})

it('los indexados que siguen a su índice no salen con su nota, pero cuentan si avisan', () => {
  const x = fondo('I', { puesto: 10, cambio: -40, mejor: 30 })
  const medidas: Medidas = { ...x.medidas, sigue: true, cambio: m(null, 1.2) }
  const a = avisosSenales([{ ...x, medidas, senales: [{ tipo: 'Hay algo claramente mejor', motivo: '', corto: '' }] }], U)
  expect([a.nota, a.empeora, a.mejor]).toEqual([{ puntos: [], n: 0 }, { puntos: [], n: 1 }, { puntos: [], n: 1 }])
})

it('novedades con los umbrales dados', () => {
  const f = { isin: 'A', nombre: 'A', patrimonio: 40, flujo3m: -20, flujoPct3m: -0.1, cambios: [{ fecha: '2026-11-30', entran: ['X'], salen: [], salen_desde: [] }] }
  const u = { novedad_dias: 30, novedad_patrimonio_meur: 50, novedad_salidas_pct: 10, novedad_entradas_pct: 25 }
  expect(avisosNovedades([f], u, '2026-12-23')).toEqual({ gestor: 1, patrimonio: 1, salidas: 1, entradas: 0 })
  expect(avisosNovedades([f], { ...u, novedad_dias: 10, novedad_patrimonio_meur: 30, novedad_salidas_pct: 11 }, '2026-12-23')).toEqual({ gestor: 0, patrimonio: 0, salidas: 0, entradas: 0 })
})
