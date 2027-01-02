import { describe, expect, it } from 'vitest'
import { aportaciones, conIndice, DIMENSIONES, divisas, exposicion, exposicionFondo, mezclar, parecido, regionDe, SECTORES, solapamiento, sustitutos } from './exposicion'

// 60 % en un fondo de acciones (todo EE. UU.) y 40 % en uno mixto (50 % acciones de Japón, 50 % bonos)
const acciones = {
  activos: { neto: { '1': 100 } },
  regiones: { '1': 100, '15': 100, nc: 0 },
  paises_rv: { USA: 100 },
  sectores_rv: { '311': 100 },
  estilo_rv: { '3': 100 },
  capitalizacion: { '1': 50, '2': 50 },
  estadisticas_rv: { ProspectiveEarningsYield: 20, ProspectiveDividendYield: 1 },
  posiciones: [
    { nombre: 'Apple', isin: 'US0378331005', peso: 10, tipo: 'E', sector: 'Technology', pais: 'United States' },
    { nombre: 'BlackRock ICS USD Liquidity', peso: 1, tipo: 'FM', sector: 'cashAndEquivalents' },
  ],
  posiciones_todas: true,
}
const mixto = {
  activos: { neto: { '1': 50, '3': 50 }, corto: { '1': 20, '7': 3 } },
  regiones: { '10': 100, '15': 100 },
  paises_rv: { JPN: 100 },
  sectores_rv: { '103': 100 },
  estilo_rv: { '1': 100 },
  capitalizacion: { '3': 100 },
  estadisticas_rv: { ProspectiveEarningsYield: 10 },
  calidad_rf: { '2': 100 },
  estilo_rf: { '2': 100 },
  estadisticas_rf: { YieldToMaturity: 3, AverageCoupon: 2 },
  posiciones: [
    { nombre: 'Apple Inc', isin: 'US0378331005', peso: 5, tipo: 'E' },
    { nombre: 'Bund 2%', peso: 15, tipo: 'GS' },
    { nombre: 'Bund 2%', peso: 10, tipo: 'GS' }, // misma línea repetida en el mismo fondo
    { nombre: 'Settle Date Cash', peso: 30, tipo: 'C' },
  ],
}
const cifra = (filas: [string, number | null, string][], n: string) => filas.find(([x]) => x === n)?.[1]

describe('exposicion', () => {
  const x = exposicion([
    { peso: 60, nombre: 'RV', c: acciones },
    { peso: 40, nombre: 'Mixto', c: mixto, duracion: 4 },
  ])

  it('reparte los activos por el peso de cada fondo', () => {
    expect(x.cobertura).toBe(100)
    expect(x.activos).toEqual([['Acciones', 80], ['Bonos', 20]])
    expect([x.rv, x.rf]).toEqual([80, 20])
  })

  it('regiones, países y sectores sobre la parte en acciones (60 de EE. UU. frente a 20 de Japón), agrupados', () => {
    expect(x.regiones.map((g) => [g.nombre, g.pct])).toEqual([['América', 75], ['Europa, África y Oriente Medio', 0], ['Asia y Oceanía', 25]])
    expect(x.regiones[0].filas).toEqual([['Estados Unidos', 75]])
    expect(x.mercados).toEqual([['Desarrollados', 100]])
    expect(x.paises).toEqual([['Estados Unidos', 75], ['Japón', 25]])
    expect(x.sectores.map((g) => [g.nombre, g.pct])).toEqual([['Cíclico', 25], ['Sensible', 75], ['Defensivo', 0]])
  })

  it('estilo, capitalización y estadísticas de la renta variable', () => {
    expect(x.estiloRv).toEqual({ '3': 75, '1': 25 })
    expect(x.capitalizacion).toEqual([['Gigante', 37.5], ['Grande', 37.5], ['Mediana', 25]])
    expect(cifra(x.estadisticasRv, 'PER')).toBeCloseTo(16) // armónica: 1 / (75 % / 20 + 25 % / 10)
    expect(cifra(x.estadisticasRv, 'Rentabilidad por dividendo')).toBe(1) // solo el fondo que lo da
    expect(cifra(x.estadisticasRv, 'ROE')).toBeNull()
  })

  it('renta fija sobre la parte en bonos', () => {
    expect(x.calidad).toEqual([['AAA', 100]])
    expect(x.estiloRf).toEqual({ '2': 100 })
    expect(x.estadisticasRf.slice(0, 3)).toEqual([['Duración efectiva', 4, 'años'], ['TIR', 3, '%'], ['Cupón medio', 2, '%']])
  })

  it('la calidad con porcentajes negativos (derivados) no cuenta y se dice de qué parte de los bonos es', () => {
    const bonos = (calidad_rf: Record<string, number>) => ({ activos: { neto: { '3': 100 } }, calidad_rf })
    const derivados = { peso: 25, nombre: 'Derivados', c: bonos({ '2': 18, '4': -28, '9': 110 }) }
    const y = exposicion([derivados, { peso: 75, nombre: 'Bonos', c: bonos({ '4': 100 }) }])
    expect(y.calidad).toEqual([['A', 100]])
    expect(y.calidadDe).toBe(75)
    expect(exposicion([derivados]).calidad).toEqual([])
    expect(aportaciones([derivados], 'calidad').cols).toEqual([])
  })

  it('posiciones sumadas por ISIN entre fondos, acciones aparte y sin la liquidez', () => {
    expect(x.acciones).toHaveLength(1)
    expect(x.acciones[0]).toMatchObject({ isin: 'US0378331005', fondos: 2, sector: 'Tecnología', pais: 'Estados Unidos' })
    expect(x.acciones[0].peso).toBeCloseTo(8) // 60 % × 10 + 40 % × 5
    expect(x.otras.map((p) => [p.nombre, p.peso])).toEqual([['Bund 2%', 10]])
    expect(x.incompletas).toEqual(['Mixto'])
    expect(x.cortos).toEqual(['Mixto'])
    const z = exposicion([{ peso: 100, nombre: 'Cubre liquidez', c: { activos: { neto: { '1': 100 }, corto: { '7': 2 } } } }])
    expect(z.cortos).toEqual([]) // una cobertura de liquidez no es «tener cortos»
  })

  it('sin composición, el fondo no cuenta y se ve en la cobertura', () => {
    const y = exposicion([{ peso: 75, nombre: 'RV', c: acciones }, { peso: 25, nombre: 'Sin datos', c: null }])
    expect(y.cobertura).toBe(75)
    expect(y.activos).toEqual([['Acciones', 100]])
    expect(y.estadisticasRf.every(([, v]) => v === null)).toBe(true)
  })

  it('mezclar descarta códigos desconocidos y lo que no llega a 0,05 %', () => {
    expect(mezclar([{ w: 1, d: { '311': 99.97, '101': 0.03, nc: 5 } }], SECTORES)).toEqual([['Tecnología', 99.97]])
    expect(mezclar([], SECTORES)).toEqual([])
  })
})

describe('solapamiento', () => {
  it('suma el menor peso de cada posición común, sin la liquidez', () => {
    const [s] = solapamiento([{ nombre: 'RV', c: acciones }, { nombre: 'Mixto', c: mixto }, { nombre: 'Sin datos', c: null }])
    expect(s).toEqual({ a: 'RV', b: 'Mixto', pct: 5, comunes: ['Apple'], completo: false }) // Apple: 10 y 5 → 5
  })
})

describe('la marca del índice', () => {
  const fondo = (regiones: Record<string, number>, sectores_rv: Record<string, number>) =>
    exposicion([{ peso: 100, nombre: 'A', c: { activos: { neto: { '1': 100 } }, regiones, sectores_rv } }])
  const x = fondo({ '10': 70, '1': 30 }, { '311': 40, '310': 60 }), indice = fondo({ '1': 90, '2': 10 }, { '311': 80, '206': 20 })

  it('regiones en su orden, no por peso, y también lo que solo tiene el índice', () => {
    expect(conIndice(x, indice, 'regiones')).toEqual([
      { nombre: 'América', pct: 30, indice: 100, filas: [{ nombre: 'Estados Unidos', pct: 30, indice: 90 }, { nombre: 'Canadá', pct: 0, indice: 10 }] },
      { nombre: 'Asia y Oceanía', pct: 70, indice: 0, filas: [{ nombre: 'Japón', pct: 70, indice: 0 }] },
    ])
  })
  it('sectores por grupo, de más a menos', () => {
    expect(conIndice(x, indice, 'sectores').map((g) => [g.nombre, ...g.filas.map((f) => f.nombre)])).toEqual([['Sensible', 'Industria', 'Tecnología'], ['Defensivo', 'Salud']])
    expect(conIndice(x, null, 'sectores')).toHaveLength(1)
  })
  it('un índice combinado se reparte en los suyos; el €STR no tiene fondo', () => {
    const m = new Map([['w', { id: 'w', proxy_isin: 'W', componentes: null }], ['b', { id: 'b', proxy_isin: 'B', componentes: null }],
      ['estr', { id: 'estr', proxy_isin: null, componentes: null }], ['mixto', { id: 'mixto', proxy_isin: null, componentes: [{ id: 'w', peso: 0.8 }, { id: 'b', peso: 0.2 }] }]])
    expect(sustitutos([{ id: 'mixto', peso: 50 }, { id: 'w', peso: 40 }, { id: 'estr', peso: 10 }], m)).toEqual([{ isin: 'W', peso: 80 }, { isin: 'B', peso: 10 }])
  })
  it('parecido: el menor de cada parte', () => {
    expect(parecido([['A', 60], ['B', 40]], [['A', 30], ['C', 70]])).toBe(30)
  })
  it('región de una empresa por su país', () => {
    expect([regionDe('España'), regionDe('Taiwán'), regionDe('Suiza'), regionDe()]).toEqual(['Zona euro', 'Asia desarrollada', 'Europa fuera del euro', undefined])
  })
})

describe('aportaciones', () => {
  const fondos = [
    { peso: 60, nombre: 'RV', c: acciones },
    { peso: 40, nombre: 'Mixto', c: mixto },
    { peso: 10, nombre: 'Sin datos', c: null },
  ]

  it('reparte cada región entre los fondos y la suma es la de la cartera', () => {
    const a = aportaciones(fondos, 'regiones')
    expect(a.cols).toEqual(['Estados Unidos', 'Japón']) // sin la columna vacía
    expect(a.filas[0].valores).toEqual([75, 0]) // 60 de acciones de 80 → 75 puntos de EE. UU.
    expect(a.filas[1].valores).toEqual([0, 25])
    expect(a.filas[2]).toMatchObject({ valores: null, sin: 'Sin renta variable' })
    expect(a.total).toEqual(exposicion(fondos).regiones.flatMap((g) => g.filas.map(([, v]) => v)))
  })

  it('países, los de la cartera', () => {
    expect(aportaciones(fondos, 'paises')).toMatchObject({ cols: ['Estados Unidos', 'Japón'], total: [75, 25] })
  })

  it('sectores en el orden de sus grupos; calidad solo con los fondos que tienen bonos', () => {
    expect(aportaciones(fondos, 'sectores').cols).toEqual(['Servicios financieros', 'Tecnología'])
    const c = aportaciones(fondos, 'calidad')
    expect(c.cols).toEqual(['AAA'])
    expect(c.filas.map((r) => r.valores)).toEqual([null, [100], null])
    expect(c.filas[0].sin).toBe('Sin bonos')
  })
})

describe('divisas', () => {
  it('acciones por región, bonos en euros solo si la categoría es en euros, cubiertas y liquidez en euros', () => {
    const d = Object.fromEntries(divisas([
      { peso: 50, nombre: 'Mundo Acc', categoria: 'Global Large-Cap', c: { activos: { neto: { '1': 90, '7': 10 } }, regiones: { '1': 60, '5': 40, '15': 100, nc: 0 } } },
      { peso: 25, nombre: 'Bonos EUR Hedged', categoria: 'Global Bond - EUR Hedged', c: { activos: { neto: { '3': 100 } } } },
      { peso: 15, nombre: 'Bonos globales', categoria: 'Global Bond', c: { activos: { neto: { '3': 100 } } } },
      { peso: 10, nombre: 'S&P 500 EUR Hdg', categoria: 'US Large-Cap', c: { activos: { neto: { '1': 100 } }, regiones: { '1': 100 } } },
    ]).map(([k, v]) => [k, Math.round(v * 10) / 10]))
    expect(d).toEqual({ Dólar: 27, Euro: 58, 'Bonos sin divisa conocida': 15 })
  })
})

describe('exposición de un fondo (filtro del screener)', () => {
  it('en % del fondo: lo de acciones × % en acciones, la calidad × % en bonos', () => {
    const x = exposicionFondo(mixto, 6)
    expect(x['Renta variable']).toBeCloseTo(50)
    expect(x['Renta fija']).toBeCloseTo(50)
    expect(x['Liquidez']).toBe(0)
    expect(x['Japón']).toBeCloseTo(50)
    expect(x['Asia y Oceanía']).toBeCloseTo(50)
    expect(x['Estados Unidos']).toBe(0)
    expect(x['Desarrollados']).toBeCloseTo(50)
    expect(x['Emergentes']).toBe(0)
    expect(x['Servicios financieros']).toBeCloseTo(50)
    expect(x['Cíclico']).toBeCloseTo(50)
    expect(x['Mediana']).toBeCloseTo(50)
    expect(x['Pequeña y micro']).toBe(0)
    expect(x['Valor']).toBeCloseTo(50)
    expect(x['Crecimiento']).toBe(0)
    expect(x['Grado de inversión']).toBeCloseTo(50)
    expect(x['High yield']).toBe(0)
    expect(x['Duración']).toBe(6)
  })
  it('sin desglose, la dimensión no está (y la duración solo con bonos)', () => {
    const x = exposicionFondo(acciones, 5)
    expect(x['Estados Unidos']).toBeCloseTo(100)
    expect(x['Tecnología']).toBeCloseTo(100)
    expect(x['Crecimiento']).toBeCloseTo(100)
    expect(x['Gigante']).toBeCloseTo(50)
    expect(x['Renta fija']).toBe(0)
    expect(x['Grado de inversión']).toBeUndefined()
    expect(x['Gubernamental']).toBeUndefined()
    expect(x['Duración']).toBeUndefined()
    expect(exposicionFondo({}, null)).toEqual({})
  })
  it('un desglose residual sin la parte (acciones o bonos) no cuenta', () => {
    expect(exposicionFondo({ activos: { neto: { '1': 0.01, '3': 90, '7': 10 } }, regiones: { '5': 100 } }, 5)['Zona euro']).toBeUndefined()
    expect(exposicionFondo({ activos: { neto: { '1': -17, '3': 100 } }, regiones: { '5': 100 } }, 5)['Zona euro']).toBeUndefined()
    expect(exposicionFondo({ activos: { neto: { '1': 100 } }, calidad_rf: { '2': 100 } }, null)['Grado de inversión']).toBeUndefined()
    // con derivados la calidad no se puede leer: sin dato, no 0 (pasaría «High yield ≤ 5»)
    expect(exposicionFondo({ activos: { neto: { '3': 100 } }, calidad_rf: { '2': 120, '6': -20 } }, null)['High yield']).toBeUndefined()
  })
  it('tipo de bono sobre bonos + liquidez; sin duración, no hay Duración', () => {
    const x = exposicionFondo({ activos: { neto: { '3': 80, '7': 20 } }, sectores_rf: { '10': 60, '30': 40 } }, null)
    expect(x['Gubernamental']).toBeCloseTo(60)
    expect(x['Corporativo']).toBeCloseTo(40)
    expect(x['Duración']).toBeUndefined()
  })
  it('todas las claves que calcula están en DIMENSIONES', () => {
    const todas = new Set(DIMENSIONES.flatMap((g) => g.claves))
    expect(Object.keys(exposicionFondo(mixto, 6)).filter((k) => !todas.has(k))).toEqual([])
  })
})

describe('vencimientos y países de los bonos', () => {
  const bonos = (vencimientos: Record<string, number>, paises_rf: Record<string, number>) =>
    exposicion([{ peso: 100, nombre: 'B', c: { activos: { neto: { '3': 100 } }, vencimientos, paises_rf } }])
  it('junta los códigos por tramos, en orden y con los vacíos; «nc» no cuenta', () => {
    const x = bonos({ '7': 30, '1': 40, '12': 10, '13': 20, nc: 35 }, { DEU: 60, XSN: 40, nc: 30 })
    expect(x.vencimientos.map(([, v]) => v)).toEqual([30, 40, 0, 0, 0, 0, 30])
    expect(x.vencimientos[0][0]).toBe('Menos de 1 año')
    expect(x.paisesRf).toEqual([['Alemania', 60], ['Supranacional', 40]])
  })
  it('con porcentajes negativos por derivados no se puede leer', () => {
    expect(bonos({ '1': 150, '4': -50 }, { DEU: 150, USA: -50 })).toMatchObject({ vencimientos: [], paisesRf: [] })
  })
})

describe('lo que sale de la ficha del fondo', () => {
  const rv = (peso: number, capitalizacion_media: number | null) => ({ peso, nombre: String(peso), c: { activos: { neto: { '1': 100 } } }, ficha: { capitalizacion_media } })
  const rf = (c: object, duracion: number | null, ficha: object) => ({ peso: 50, nombre: 'B', c: { activos: { neto: { '3': 100 } }, ...c }, duracion, ficha })
  it('capitalización media geométrica, solo con los fondos que la tienen', () => {
    expect(exposicion([rv(50, 100), rv(50.0001, 10000), rv(20, null)]).capitalizacionMedia).toBeCloseTo(1000, 1)
    expect(exposicion([rv(50, null)]).capitalizacionMedia).toBeNull()
  })
  it('casilla de los bonos: el reparto, la de la ficha o, si no, estimada', () => {
    expect(exposicion([rf({ estilo_rf: { '2': 100 } }, 1, { estilo_rf: 7 })]).estiloRf).toEqual({ '2': 100 })
    expect(exposicion([rf({}, 1, { estilo_rf: 7 })])).toMatchObject({ estiloRf: { '7': 100 }, estiloRfEstimado: [] })
    expect(exposicion([rf({ calidad_rf: { '5': 49, '6': 51 } }, 3.5, { calidad_media: 'BB' })])).toMatchObject({ estiloRf: { '7': 100 }, estiloRfEstimado: ['B'] })
    expect(exposicion([rf({ calidad_rf: { '5': 50, '6': 50 } }, 5, { calidad_media: 'BB' })]).estiloRf).toEqual({ '5': 100 })
    expect(exposicion([rf({}, 7, { calidad_media: 'AA' })]).estiloRf).toEqual({ '3': 100 })
    expect(exposicion([rf({}, null, { calidad_media: 'AA' })])).toMatchObject({ estiloRf: {}, estiloRfDe: 0 })
  })
  it('la calidad se enseña aunque traiga negativos, que no cuentan para filtrar', () => {
    const x = exposicion([rf({ calidad_rf: { '2': 120, '4': -20 } }, 1, {})])
    expect(x.calidadNeta).toEqual([['AAA', 120], ['A', -20]])
    expect(x.calidad).toEqual([])
  })
})
