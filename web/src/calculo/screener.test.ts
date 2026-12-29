import { describe, expect, it } from 'vitest'
import type { FilaScreener } from '../datos/consultas'
import { PESOS_TIPO_DEFECTO } from './nota'
import type { Filtros } from './screener'
import { comparaTer, filaDe, frenteALoTuyo, mejora, mismaDivisa, otraDivisa, textoExpo, filtrosPuestos, alternativas, cubierta, deModo, vistaMonetarios, type Puntuado, grupo, grupos, subgrupo, subgrupos, mediana, ordenar, pasa, plazoDe, puntuar, tipoActivo } from './screener'

const fila = (x: Partial<FilaScreener>): FilaScreener => ({
  isin: 'X', nombre: 'X', categoria: 'C', divisa: 'EUR', ter: 0.5, srri: 4, gestion: null, patrimonio_meur: 100,
  fecha_lanzamiento: '2018-01-01', myinvestor: false, pct: null, r5: null, r3: null, cifras: null, ...x,
})

describe('screener', () => {
  it('filtra por TER, SRRI, antigüedad, gestión y exclusiones', () => {
    const f = fila({})
    expect(pasa(f, { terMax: 0.5, srriMax: 4, anosMin: 8 }, '2026-11-13', new Set())).toBe(true)
    expect(pasa(f, { anosMin: 9 }, '2026-11-13', new Set())).toBe(false)
    expect(pasa(f, { terMax: 0.4 }, '2026-11-13', new Set())).toBe(false)
    expect(pasa(fila({ srri: null }), { srriMax: 7 }, '2026-11-13', new Set())).toBe(false)
    expect(pasa(f, { gestion: 'activa' }, '2026-11-13', new Set())).toBe(true) // sin gestión cuenta como activa
    expect(pasa(f, { gestion: 'indexada' }, '2026-11-13', new Set())).toBe(false)
    expect(pasa(f, {}, '2026-11-13', new Set(['X']))).toBe(false)
    expect(pasa(fila({ categoria: 'EUR Diversified Bond' }), { tipo: 'renta fija' }, '2026-11-13', new Set())).toBe(true)
    expect(pasa(fila({ categoria: 'EUR Diversified Bond' }), { tipo: 'renta variable' }, '2026-11-13', new Set())).toBe(false)
  })

  it('tipo de activo por la categoría', () => {
    expect(['Global Large-Cap Blend Equity', 'EUR Corporate Bond', 'EUR Moderate Allocation - Global', 'EUR Money Market - Short Term', 'Commodities - Precious Metals']
      .map(tipoActivo)).toEqual(['renta variable', 'renta fija', 'mixto', 'monetario', 'otros'])
  })

  it('ordena por nota y deja al final los que no la tienen', () => {
    const r = puntuar([
      fila({ isin: 'A', nombre: 'A', pct: { '1a|rentabilidad': 90 } }),
      fila({ isin: 'B', nombre: 'B', pct: { 'nota|rentabilidad': 20 } }),
      fila({ isin: 'C', nombre: 'C', pct: { 'nota|rentabilidad': 80, 'nota|coste': 100 } }),
    ], PESOS_TIPO_DEFECTO)
    expect(r.map((x) => x.isin)).toEqual(['C', 'B', 'A'])
    expect(r[0].nota).toBeCloseTo(80) // Coste no cuenta en la nota
    expect(r[2].nota).toBeNull()
  })
})

describe('filtros por rango', () => {
  const f = fila({ cifras: { '3a|volatilidad': [0.1, 50], '3a|sharpe': [0.8, 60], '5a|max_caida': [-0.22, 40] } })
  const pasaR = (rangos: Filtros['rangos'], x = f) => pasa(x, { rangos }, '2026-11-13', new Set())
  it('en %, la caída en positivo y el Sharpe tal cual; sin el dato no pasa', () => {
    expect(pasaR({ volatilidad: { plazo: '3a', min: 5, max: 12 } })).toBe(true)
    expect(pasaR({ volatilidad: { plazo: '3a', max: 9 } })).toBe(false)
    expect(pasaR({ sharpe: { plazo: '3a', min: 1 } })).toBe(false)
    expect(pasaR({ max_caida: { plazo: '5a', max: 25 } })).toBe(true)
    expect(pasaR({ max_caida: { plazo: '5a', max: 20 } })).toBe(false)
    expect(pasaR({ volatilidad: { plazo: '5a', max: 50 } })).toBe(false)
    expect(pasaR({ volatilidad: { plazo: '5a' } })).toBe(true) // sin límites no filtra
  })
})

describe('clase cubierta por el nombre', () => {
  it('reconoce las formas habituales', () => {
    expect(['M&G (Lux) Glb Macro Bd A H EUR Acc', 'JPM Flexible Credit D div EUR Hdg', 'PIMCO GIS Income E EUR Hedged Inc', 'Fidelity Global Inc A-QInc(G)-EUR H', 'X Fund (H) EUR']
      .map(cubierta)).toEqual([true, true, true, true, true])
    expect(['Vanguard Global Stock Index EUR Acc', 'Hermes Global Equity F', 'Janus Henderson UK Alpha I Acc', 'Schroder ISF Inflation Plus A Acc EUR']
      .map(cubierta)).toEqual([false, false, false, false])
  })
})

describe('región o estilo', () => {
  it('clasifica las categorías dentro de su tipo', () => {
    const casos: [string, string | null][] = [
      ['Global Large-Cap Blend Equity', 'global'], ['Global Emerging Markets Equity', 'emergentes'], ['US Small-Cap Equity', 'EE. UU.'],
      ['Eurozone Large-Cap Equity', 'Europa'], ['Spain Equity', 'Europa'], ['Japan Large-Cap Blend Equity', 'Japón'],
      ['Asia ex-Japan Equity', 'Asia y Pacífico'], ['Sector Equity Technology', 'sectoriales y temáticos'], ['Long/Short Equity - Europe', 'otros'],
      ['EUR Corporate Bond - Short Term', 'corto plazo y vencimiento fijo'], ['Global High Yield Bond - EUR Hedged', 'high yield'], ['EUR Government Bond', 'gobierno'],
      ['Global Emerging Markets Bond', 'emergentes'], ['EUR Flexible Bond', 'flexible y diversificada'], ['Other Bond', 'otros'],
      ['JPY Bond', 'otras divisas'], ['USD Flexible Bond', 'otras divisas'], ['Global Diversified Bond - USD Hedged', 'otras divisas'],
      ['Global Flexible Bond - EUR Hedged', 'flexible y diversificada'], ['EUR Bond - Long Term', 'flexible y diversificada'], ['USD Government Bond', 'gobierno'],
      ['EUR Cautious Allocation - Global', 'conservador'], ['GBP Allocation 80%+ Equity', 'agresivo'], ['EUR Money Market', null],
    ]
    for (const [c, g] of casos) expect(grupo(c), c).toBe(g)
  })

  it('ordena por TER o rentabilidad, sin dato al final', () => {
    const fs = puntuar([fila({ isin: 'A', ter: 1, r5: 0.02 }), fila({ isin: 'B', ter: null, r5: null, r3: 0.05 }), fila({ isin: 'C', ter: 0.5, r5: null })], PESOS_TIPO_DEFECTO)
    expect(ordenar(fs, 'ter').map((f) => f.isin)).toEqual(['C', 'A', 'B'])
    expect(ordenar(fs, 'r5').map((f) => f.isin)).toEqual(['A', 'B', 'C'])
    expect(ordenar(fs, 'r3').map((f) => f.isin)).toEqual(['B', 'A', 'C'])
  })

  it('ordena por las cifras de la vista: volatilidad de menor a mayor, monetarios por 3M y meses negativos', () => {
    const fs = puntuar([
      fila({ isin: 'A', cifras: { '3a|volatilidad': [0.12, 40], '3m|rentabilidad': [0.031, 90], '12m|meses_negativos': [1, 10] } }),
      fila({ isin: 'B', cifras: { '3a|volatilidad': [0.08, 80], '3m|rentabilidad': [0.028, 30], '12m|meses_negativos': [0, 80] } }),
      fila({ isin: 'C' }),
    ], PESOS_TIPO_DEFECTO)
    expect(ordenar(fs, 'v3').map((f) => f.isin)).toEqual(['B', 'A', 'C'])
    expect(ordenar(fs, 'm3').map((f) => f.isin)).toEqual(['A', 'B', 'C'])
    expect(ordenar(fs, 'mneg').map((f) => f.isin)).toEqual(['B', 'A', 'C'])
    expect(ordenar(fs, '3a|volatilidad').map((f) => f.isin)).toEqual(['B', 'A', 'C'])
    expect(ordenar(fs, 'no-existe').map((f) => f.isin)).toEqual(fs.map((f) => f.isin)) // orden guardado de otra versión
    expect(mediana([3, null, 1, 2])).toBe(2)
    expect(mediana([4, 1, 2, 3])).toBe(2.5)
    expect(mediana([null])).toBeNull()
  })

  it('la diversificación entra en la nota si hay cartera', () => {
    const f = fila({ pct: { 'nota|rentabilidad': 50 } })
    expect(puntuar([f], PESOS_TIPO_DEFECTO)[0].nota).toBe(50)
    expect(puntuar([f], PESOS_TIPO_DEFECTO, new Map([['X', 100]]))[0].nota).toBeCloseTo((50 * 5 + 100 * 10) / 15)
  })

  it('alternativas en su categoría: más nota y más barato primero, luego parecida y más barata, luego mucha más nota', () => {
    const pct = (n: number) => ({ 'nota|rentabilidad': n, 'nota|coste': n, '5a|rentabilidad': n })
    const fs = puntuar([
      fila({ isin: 'YO', categoria: 'C', ter: 0.4, pct: pct(60) }),
      fila({ isin: 'MEJOR', categoria: 'C', ter: 0.2, pct: pct(70) }),
      fila({ isin: 'PARECIDO', categoria: 'C', ter: 0.3, pct: pct(58) }),
      fila({ isin: 'CARO', categoria: 'C', ter: 0.9, pct: pct(80) }),
      fila({ isin: 'PEOR', categoria: 'C', ter: 0.1, pct: pct(20) }),
      fila({ isin: 'OTRA', categoria: 'D', ter: 0.1, pct: pct(99) }),
      fila({ isin: 'INDEXADO', categoria: 'C', ter: 0.1, gestion: 'indexada', pct: pct(95) }), // otra escala de nota
    ], PESOS_TIPO_DEFECTO)
    const yo = fs.find((f) => f.isin === 'YO')!
    expect(alternativas(yo, fs, false).map((a) => [a.f.isin, a.motivo])).toEqual([
      ['MEJOR', 'Más nota y más barato'], ['PARECIDO', 'Nota parecida y 0,10 puntos más barato'], ['CARO', 'Más nota'],
    ])
    expect(plazoDe(yo)).toBe('5a')
    expect(plazoDe(fila({ pct: { '3a|rentabilidad': 50 } }))).toBe('3a')
    expect(plazoDe(yo, '10a')).toBe('10a')
  })

  it('los subgrupos parten la renta variable global por estilo y dejan el resto como está', () => {
    const casos = [
      ['Global Large-Cap Value Equity', 'global, valor'], ['Global Large-Cap Growth Equity', 'global, crecimiento'], ['Global Equity Income', 'global, dividendo'],
      ['Global Small/Mid-Cap Equity', 'global, pequeñas y medianas'], ['Global Large-Cap Blend Equity', 'global, mixto y flexible'], ['Global Flex-Cap Equity', 'global, mixto y flexible'],
      ['Global Emerging Markets Equity', 'emergentes'], ['Europe Large-Cap Value Equity', 'Europa'], ['Equity Market Neutral EUR', 'otros'], ['Global Flexible Bond - EUR Hedged', 'flexible y diversificada'],
    ]
    for (const [c, g] of casos) { expect(subgrupo(c), c).toBe(g); expect(subgrupos(tipoActivo(c)), c).toContain(g) }
    expect(subgrupo('EUR Money Market')).toBeNull()
    expect(subgrupos('monetario')).toEqual([])
  })
  it('los grupos de cada tipo, en orden de lectura y con todos los de las reglas', () => {
    expect(grupos('renta variable')[0]).toBe('global')
    expect(grupos('renta variable').at(-1)).toBe('otros')
    expect(grupos('monetario')).toEqual([])
    for (const t of ['renta variable', 'renta fija', 'mixto'] as const)
      for (const [c] of [['Global Large-Cap Blend Equity'], ['EUR Government Bond'], ['EUR Moderate Allocation - Global']])
        if (tipoActivo(c) === t) expect(grupos(t)).toContain(grupo(c))
  })
})

describe('deModo', () => {
  it('los modos antiguos indexados y activos pasan al filtro de gestión', () => {
    expect(deModo('indexados', { tipo: 'mixto' })).toEqual({ modo: 'juntos', filtros: { tipo: 'mixto', gestion: 'indexada' } })
    expect(deModo('activos', {})).toEqual({ modo: 'juntos', filtros: { gestion: 'activa' } })
    expect(deModo('separados', { gestion: 'activa' })).toEqual({ modo: 'separados', filtros: { gestion: 'activa' } })
    expect(deModo(undefined, {})).toEqual({ modo: 'juntos', filtros: {} })
  })
  it('la categoría única de antes pasa a la lista', () => {
    expect(deModo(undefined, { categoria: 'A' })).toEqual({ modo: 'juntos', filtros: { categorias: ['A'] } })
  })
})

describe('varias categorías', () => {
  const x = { categorias: ['Global Large-Cap Blend Equity', 'Global Large-Cap Growth Equity'] }
  it('pasa cualquiera de las elegidas', () => {
    expect(pasa(fila({ categoria: 'Global Large-Cap Growth Equity' }), x, '2026-11-13', new Set())).toBe(true)
    expect(pasa(fila({ categoria: 'US Large-Cap Blend Equity' }), x, '2026-11-13', new Set())).toBe(false)
    expect(pasa(fila({ categoria: 'C' }), { categorias: [] }, '2026-11-13', new Set())).toBe(true)
  })
  it('monetarios con renta fija a ultracorto van a la vista Monetarios; la renta fija a corto sola, no', () => {
    expect(vistaMonetarios({ categorias: ['EUR Money Market', 'EUR Ultra Short-Term Bond'] })).toBe(true)
    expect(vistaMonetarios({ categorias: ['EUR Ultra Short-Term Bond'] })).toBe(false)
    expect(vistaMonetarios({ categorias: ['EUR Money Market', 'EUR Diversified Bond'] })).toBe(false)
    expect(vistaMonetarios({ tipo: 'monetario' })).toBe(true)
  })
})

describe('filtros de exposición', () => {
  const f = fila({ isin: 'A' })
  const expo = { A: { 'Renta variable': 80, Emergentes: 12, 'Duración': 4 } }
  const pasaE = (exposicion: Filtros['exposicion'], e: Record<string, Record<string, number>> | null = expo) =>
    pasa(f, { exposicion }, '2026-11-13', new Set(), e ?? undefined)
  it('mínimo y máximo; sin el desglose o sin la exposición cargada no pasa; sin límites no filtra', () => {
    expect(pasaE({ 'Renta variable': { min: 60, max: 90 } })).toBe(true)
    expect(pasaE({ Emergentes: { min: 15 } })).toBe(false)
    expect(pasaE({ 'Duración': { max: 3 } })).toBe(false)
    expect(pasaE({ 'Japón': { max: 50 } })).toBe(false)
    expect(pasaE({ 'Renta variable': { min: 60 } }, null)).toBe(false)
    expect(pasaE({ 'Japón': {} })).toBe(true)
    expect(pasaE(undefined, null)).toBe(true)
  })
  it('etiqueta en % del fondo, la duración en años', () => {
    expect(textoExpo('Emergentes', { min: 10 })).toBe('Emergentes ≥ 10 % del fondo')
    expect(textoExpo('Renta variable', { min: 60, max: 80 })).toBe('Renta variable 60–80 % del fondo')
    expect(textoExpo('Duración', { max: 3.5 })).toBe('Duración ≤ 3,5 años')
  })
})

describe('seguimiento frente a lo tuyo', () => {
  const p = (x: Partial<FilaScreener>, nota: number | null = 80) => ({ ...fila(x), bloques: {}, solo3a: false, nota })
  it('cada seguido, bajo los tuyos de su categoría; ni los que ya tienes ni los sin categoría', () => {
    const [m1, m2, m3] = [p({ isin: 'm1', categoria: 'A' }), p({ isin: 'm2', categoria: 'A' }), p({ isin: 'm3', categoria: null })]
    const [a, b, c] = [p({ isin: 'a', categoria: 'A' }), p({ isin: 'b', categoria: 'B' }), p({ isin: 'c', categoria: null })]
    const r = frenteALoTuyo([m1, a, b, c], [m1, m2, m3])
    expect(r.pares.map((x) => [x.tuyo.isin, x.otros.map((f) => f.isin)])).toEqual([['m1', ['a']], ['m2', ['a']]])
    expect(r.sueltos.map((f) => f.isin)).toEqual(['b', 'c'])
  })
  it('mejora: con el signo de cada columna, más de un 5 % y sin mezclar notas de activos e indexados', () => {
    const cif = (c: number, v: number) => ({ '3a|max_caida': [c, null], '3a|volatilidad': [v, null] }) as FilaScreener['cifras']
    const tuyo = p({ ter: 1, cifras: cif(-0.2, 0.1) }), otro = p({ ter: 0.5, cifras: cif(-0.1, 0.2) }, 82)
    expect(['ter', '3a|max_caida', '3a|volatilidad', 'nota', '3a|sharpe'].map((k) => mejora(otro, tuyo, k))).toEqual([1, 1, -1, 0, null])
    expect(mejora({ ...otro, nota: 99, gestion: 'indexada' }, tuyo, 'nota')).toBeNull()
  })
  it('filaDe: la misma fila que da la vista', () => {
    const { pct, cifras, r3, r5, myinvestor, ...ficha } = fila({})
    const f = filaDe(ficha, true, [{ ventana: '3a', nombre: 'rentabilidad', valor: 0.1, percentil: 70 }, { ventana: '3a', nombre: 'beta', valor: 1, percentil: null }])
    expect(f).toMatchObject({ r3: 0.1, r5: null, myinvestor: true, pct: { '3a|rentabilidad': 70 }, cifras: { '3a|rentabilidad': [0.1, 70], '3a|beta': [1, null] } })
    expect(Object.keys(f.pct!)).toHaveLength(1)
    void [pct, cifras, r3, r5, myinvestor]
  })
})

it('el TER de una alternativa frente al del fondo', () => {
  expect(comparaTer(1.86, 1.45)).toBe('0,41 más barato')
  expect(comparaTer(0.6, 1.6)).toBe('1,00 más caro')
  expect(comparaTer(0.6, 0.601)).toBe('mismo TER')
  expect(comparaTer(null, 0.6)).toBe('TER 0,60 %')
  expect(comparaTer(0.6, null)).toBe('sin TER')
})

describe('monetarios con riesgo de divisa', () => {
  const m = (isin: string, r: number, ter: number, cambio?: number): Puntuado => ({ ...fila({ isin, categoria: 'Money Market - Other', ter,
    cifras: { '3m|rentabilidad': [r, null], '1a|rentabilidad': [r, null], ...(cambio == null ? {} : { '3m|cambio': [cambio, null] as [number, null] }) } }), bloques: {}, solo3a: false, nota: null })
  const euro = m('EURO', 0.025, 0.2), euro2 = m('EURO2', 0.028, 0.1), dolar = m('DOLAR', 0.035, 0.2, 0.074), dolar2 = m('DOLAR2', 0.038, 0.1, 0.071), yen = m('YEN', 0.05, 0.05, 0.047)
  const todos = [euro, euro2, dolar, dolar2, yen]
  it('se reconocen por el cambio guardado, no por la divisa de la clase', () => {
    expect(todos.map(otraDivisa)).toEqual([false, false, true, true, true])
    expect([mismaDivisa(euro, euro2), mismaDivisa(dolar, dolar2), mismaDivisa(euro, dolar), mismaDivisa(dolar, yen)]).toEqual([true, true, false, false])
  })
  it('las alternativas, solo de la misma divisa', () => {
    expect(alternativas(euro, todos, true).map((a) => a.f.isin)).toEqual(['EURO2'])
    expect(alternativas(dolar, todos, true).map((a) => a.f.isin)).toEqual(['DOLAR2'])
  })
  it('lo que rinden en monedas distintas no se compara; lo ganado en euros, sí', () => {
    expect([mejora(dolar, euro, 'm3'), mejora(dolar, euro, 'm12'), mejora(dolar2, dolar, 'm3')]).toEqual([null, 1, 1])
    expect(frenteALoTuyo([dolar, euro2], [euro]).sueltos.map((f) => f.isin)).toEqual(['DOLAR'])
  })
})

describe('filtrosPuestos', () => {
  const f: Filtros = { tipo: 'mixto', categorias: ['A', 'B'], terMax: 1, soloMyinvestor: true, rangos: { sharpe: { plazo: '3a', min: 0.5 }, volatilidad: { plazo: '3a' } }, exposicion: { Emergentes: { min: 10 }, Duración: {} } }
  it('uno por filtro que de verdad filtra, sin el tipo', () => {
    expect(filtrosPuestos(f).map((x) => x.texto)).toEqual(['A', 'B', 'TER ≤ 1,00 %', 'Sharpe a 3 años ≥ 0,50', 'Emergentes ≥ 10 % del fondo', 'solo MyInvestor'])
    expect(filtrosPuestos({})).toEqual([])
    expect(filtrosPuestos({ categorias: ['A', 'B', 'C', 'D'] }).map((x) => x.texto)).toEqual(['4 categorías'])
  })
  it('quitar uno deja los demás, y quitándolos todos no queda nada', () => {
    expect(filtrosPuestos({ ...f, ...filtrosPuestos(f)[0].sin }).map((x) => x.texto)[0]).toBe('B')
    let g = f
    for (let n = 6; n > 0; n--) { expect(filtrosPuestos(g)).toHaveLength(n); g = { ...g, ...filtrosPuestos(g)[0].sin } }
    expect(filtrosPuestos(g)).toEqual([])
    expect(g.tipo).toBe('mixto')
  })
})
