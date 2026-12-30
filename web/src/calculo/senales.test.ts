import { describe, expect, it } from 'vitest'
import { alternativas, evolucion, senalesCatalogo, ventajaIndice } from './senales'

const n = (fecha: string, nota: number) => ({ isin: 'X', fecha, nota, percentil: 50 })

describe('evolución de la nota', () => {
  it('cambio en la semana y frente a la nota más antigua de los 12 meses', () => {
    const e = evolucion([n('2026-11-09', 60), n('2025-11-10', 80), n('2025-11-03', 90), n('2026-11-02', 58)])
    expect(e).toMatchObject({ fecha: '2026-11-09', nota: 60, semana: 2, periodo: -20 })
  })
  it('sin semana anterior ni historial', () => {
    expect(evolucion([n('2026-11-09', 60)])).toMatchObject({ semana: null, periodo: null })
    expect(evolucion([])).toBeNull()
  })
})

import { medidas, senalCopia, senales, senalesAntes, type Par, type Umbrales } from './senales'

const U: Umbrales = { nota_baja_percentil: 50, empeora_puntos: 15, empeora_meses: 12, mejor_puntos: 15, caro_puntos_ter: 0.5, redundante_correlacion: 0.95 }
const par = (isin: string, nota: number, ter: number, fund_id: string | null = null): Par => ({ isin, nombre: isin, categoria: 'C', ter, fund_id, nota, percentil: null })

describe('señales de revisión', () => {
  it('de cada fondo alternativo, solo su mejor clase', () => {
    const pares = [par('A', 50, 1), par('B1', 80, 1, 'FB'), par('B2', 85, 1, 'FB'), par('C', 70, 1), par('D', 60, 1)]
    expect(alternativas({ isin: 'A', fund_id: null }, pares).map((p) => p.isin)).toEqual(['B2', 'C', 'D'])
  })

  const pares = [par('A', 50, 1.5, 'FA'), par('B', 70, 0.5), par('C', 66, 0.4), par('D', 90, 2), par('A2', 95, 0.1, 'FA')]
  const notas = [{ ...n('2025-11-17', 70), isin: 'A' }, { ...n('2026-11-09', 50), isin: 'A', percentil: 20 }]

  it('marca nota baja, empeora, algo mejor (sin otras clases del mismo fondo), caro y redundante', () => {
    const s = senales({ isin: 'A', ter: 1.5, fund_id: 'FA' }, notas, pares, U, [{ nombre: 'B', c: 0.97 }, { nombre: 'C', c: 0.5 }])
    expect(s.map((x) => x.tipo)).toEqual(['Nota baja', 'Empeora', 'Hay algo claramente mejor', 'Caro', 'Redundante'])
    expect(s[2].motivo).toMatch(/^B tiene 20 puntos más.*en total, 2 fondos/)   // D es más caro; A2 es el mismo fondo
    expect(s[3].motivo).toMatch(/mediana de 0,50 %.*\+1,00 puntos/)           // mediana de 1,5 · 0,5 · 0,4 · 2 · 0,1
  })

  it('las medidas llegan a su umbral justo cuando salta la señal', () => {
    const partes = (m: ReturnType<typeof medidas>) => [m.puesto, m.cambio, m.mejor, m.ter, m.correlacion].map((x) => (x.parte ?? 0) >= 1)
    const m = medidas({ isin: 'A', ter: 1.5, fund_id: 'FA' }, notas, pares, U, [{ nombre: 'C', c: 0.5 }, { nombre: 'B', c: 0.97 }])
    expect(partes(m)).toEqual([true, true, true, true, true])
    expect(m).toMatchObject({ puesto: { v: 20 }, cambio: { v: -20 }, mejor: { v: 20 }, ter: { v: 1 }, correlacion: { v: 0.97, con: 'B' }, sigue: false })
    const b = medidas({ isin: 'B', ter: 0.5, fund_id: null }, [{ ...n('2026-11-09', 70), isin: 'B', percentil: 80 }], pares.filter((p) => p.isin !== 'A2'), U, [{ nombre: 'C', c: 0.94 }])
    expect(partes(b)).toEqual([false, false, false, false, false])
    expect(b.mejor.v).toBeNull() // el único mejor es más caro
  })

  it('sin nada que marcar', () => {
    const sinA2 = pares.filter((p) => p.isin !== 'A2') // A2: 25 puntos más y TER 0,1 → sí sería «algo mejor»
    expect(senales({ isin: 'B', ter: 0.5, fund_id: null }, [{ ...n('2026-11-09', 70), isin: 'B', percentil: 80 }], sinA2, U, [{ nombre: 'C', c: 0.94 }])).toEqual([])
  })
})

describe('indexados que siguen a su índice', () => {
  const idx = (exceso: number, exceso1a: number, r2 = 100) => ({ r2, exceso, exceso1a, conIndice: true, gestion: 'indexada', distribucion: false })
  const f = { isin: 'A', ter: 0.12, fund_id: null }
  const notas = [{ ...n('2025-11-17', 80), isin: 'A' }, { ...n('2026-11-09', 60), isin: 'A', percentil: 60 }]
  const pares = [par('A', 60, 0.12), par('B', 80, 0.1)]
  const tipos = (a: ReturnType<typeof idx>, b: ReturnType<typeof idx>) => senales(f, notas, pares, U, [], pares, new Map([['A', a], ['B', b]])).map((s) => s.tipo)

  it('perder puesto entre fondos casi iguales no avisa; seguir peor al índice o que otro lo siga mejor de verdad, sí', () => {
    expect(tipos(idx(-0.001, -0.002), idx(0, 0))).toEqual([])
    expect(tipos(idx(-0.001, -0.004), idx(0, 0))).toEqual(['Empeora'])
    expect(senales(f, notas, pares, U, [], pares, new Map([['A', idx(-0.001, -0.004)]]))[0].corto).toBe('−0,40 frente al índice, 1 año')
    expect(ventajaIndice(idx(-0.001, 0), idx(0.002, 0))).toBeCloseTo(0.3)
    expect(ventajaIndice(idx(0, 0), idx(0, 0, 90))).toBeNull() // el otro no lo sigue
    expect(ventajaIndice(idx(0, 0, 90), idx(0, 0))).toBeUndefined() // por la nota
    const m = medidas(f, notas, pares, U, [], pares, new Map([['A', idx(-0.001, -0.004)]]))
    expect([m.sigue, m.cambio.v, m.cambio.parte! >= 1, m.mejor.v]).toEqual([true, null, true, null])
    expect(tipos(idx(-0.004, -0.004), idx(-0.001, 0))).toEqual(['Hay algo claramente mejor'])
  })
  it('un puesto bajo no avisa: decide la diferencia con el índice', () => {
    const baja = [{ ...n('2026-11-09', 60), isin: 'A', percentil: 5 }]
    const con = (r2: number) => new Map([['A', idx(0, 0, r2)]])
    expect(senales(f, baja, [], U, [], [], con(100))).toEqual([])
    expect(medidas(f, baja, [], U, [], [], con(100)).puesto).toEqual({ v: 5, parte: null })
    expect(senales(f, baja, [], U, [], [], con(90)).map((s) => s.tipo)).toEqual(['Nota baja'])
  })
  it('si la referencia no es su índice (R² < 98), manda la nota', () => {
    expect(tipos(idx(0, 0, 90), idx(0, 0))).toEqual(['Empeora', 'Hay algo claramente mejor'])
  })
  it('un «Empeora» por el índice no sale como nuevo cada semana', () => {
    expect(senalesAntes(f, notas, pares, U, new Map([['A', idx(-0.001, -0.004)]]))).toEqual(['Empeora'])
  })
})

describe('candidatos (solo MyInvestor)', () => {
  it('«algo mejor» solo mira los candidatos; la mediana del TER, toda la categoría', () => {
    const pares = [par('A', 50, 1.5), par('B', 80, 0.5), par('C', 60, 0.4)]
    const notas = [{ ...n('2026-11-09', 50), isin: 'A', percentil: 60 }]
    const todos = senales({ isin: 'A', ter: 1.5, fund_id: null }, notas, pares, U, [])
    const soloC = senales({ isin: 'A', ter: 1.5, fund_id: null }, notas, pares, U, [], [pares[2]])
    expect(todos.map((s) => s.tipo)).toEqual(['Hay algo claramente mejor', 'Caro'])
    expect(soloC.map((s) => s.tipo)).toEqual(['Caro']) // C solo tiene 10 puntos más
  })
})

describe('señales de la semana anterior', () => {
  it('solo las comparables, con las notas sin la última semana', () => {
    const notas = [{ ...n('2025-11-17', 70), isin: 'A', percentil: 60 }, { ...n('2026-11-02', 66), isin: 'A', percentil: 55 }, { ...n('2026-11-09', 50), isin: 'A', percentil: 20 }]
    expect(senalesAntes({ isin: 'A', ter: 1.5, fund_id: null }, notas, [par('B', 99, 0.1)], U)).toEqual([])          // la nota baja es de esta semana
    expect(senalesAntes({ isin: 'A', ter: 1.5, fund_id: null }, notas.slice(0, 2).concat({ ...notas[1], fecha: '2026-11-09' }), [], U)).toEqual([])
    const antes = [{ ...n('2026-11-02', 40), isin: 'A', percentil: 10 }, { ...n('2026-11-09', 41), isin: 'A', percentil: 12 }]
    expect(senalesAntes({ isin: 'A', ter: 1.5, fund_id: null }, antes, [], U)).toEqual(['Nota baja'])
  })
})

describe('fondos que ya no se pueden comprar o no publican valores', () => {
  it('fuera del catálogo, 10 días sin valor o sin valores; nada si está al día', () => {
    expect(senalesCatalogo(true, '2026-11-24', '2026-11-25')).toEqual([])
    expect(senalesCatalogo(true, '2026-11-16', '2026-11-25')).toEqual([])
    expect(senalesCatalogo(false, '2026-11-15', '2026-11-25').map((s) => s.tipo)).toEqual(['Fuera de MyInvestor', 'Sin valores'])
    expect(senalesCatalogo(true, '2026-11-15', '2026-11-25')[0].motivo).toMatch(/15\/11\/2026: 10 días/)
    expect(senalesCatalogo(true, null, '2026-11-25')[0].tipo).toBe('Sin valores')
  })
})

describe('copia al índice', () => {
  const u = { ...U, indice_r2: 95, indice_ter: 1 }
  const x = { r2: 97, exceso: -0.01, conIndice: true, gestion: 'activa', distribucion: false }
  it('activo caro, pegado a su índice y sin batirlo', () => {
    const [s, ...mas] = senalCopia(1.5, x, u)
    expect(mas).toEqual([])
    expect(s.tipo).toBe('Copia al índice')
    expect(s.motivo).toMatch(/R² 97.*1,50 %.*1,0 puntos/)
    expect(senalCopia(1, { ...x, r2: 95, exceso: 0 }, u)[0].motivo).toMatch(/no lo ha batido/) // los umbrales cuentan
  })
  it.each([
    ['indexado', 1.5, { gestion: 'indexada' }], ['se separa del índice', 1.5, { r2: 94 }], ['barato', 0.9, {}],
    ['bate al índice', 1.5, { exceso: 0.002 }], ['clase de reparto (serie sin dividendos)', 1.5, { distribucion: true }],
    ['su referencia es la media de la categoría', 1.5, { conIndice: false }], ['sin R²', 1.5, { r2: null }],
    ['sin exceso', 1.5, { exceso: null }], ['sin TER', null, {}],
  ] as const)('sin señal: %s', (_, ter, cambio) => {
    expect(senalCopia(ter, { ...x, ...cambio }, u)).toEqual([])
  })
  it('sin datos del fondo o sin umbrales, nada', () => {
    expect(senalCopia(1.5, undefined, u)).toEqual([])
    expect(senalCopia(1.5, x, U)).toEqual([])
  })
})
