// X-Ray de una cartera modelo (sin red): la composición de cada fondo ponderada por su peso, como Morningstar.
// Los desgloses de renta variable (regiones, sectores, estilo…) son % de la parte en acciones de cada fondo y se ponderan
// por peso × % en acciones; los de renta fija, por peso × % en bonos (o bonos y liquidez). Cada bloque suma ~100 sobre su parte.

import { cubierta } from './screener'

export type Desglose = Record<string, number>
export type Posicion = { nombre: string; isin?: string; peso: number; tipo?: string; sector?: string; pais?: string }
export type Composicion = {
  activos?: { neto?: Desglose; corto?: Desglose }
  regiones?: Desglose
  paises_rv?: Desglose
  sectores_rv?: Desglose
  estilo_rv?: Desglose
  capitalizacion?: Desglose
  estadisticas_rv?: Record<string, number | string>
  sectores_rf?: Desglose
  vencimientos?: Desglose
  paises_rf?: Desglose
  calidad_rf?: Desglose
  estilo_rf?: Desglose
  estadisticas_rf?: Record<string, number | string>
  posiciones?: Posicion[]
  posiciones_todas?: boolean
  fecha_posiciones?: string // si las posiciones son de una cartera anterior (la última no las traía todas)
  n_posiciones?: { total?: number | null; Stock?: number | null; Bond?: number | null } // posiciones largas, según Morningstar
}
export type Fila = [nombre: string, pct: number]
type Nombres = Record<string, string> | ((codigo: string) => string | undefined)

// Códigos de Morningstar → nombre (comprobados con los países, sectores y duraciones de fondos reales)
export const ACTIVOS: Record<string, string> = {
  '1': 'Acciones', '3': 'Bonos', '5': 'Preferentes', '6': 'Convertibles', '7': 'Liquidez', '8': 'Otros', '99': 'Sin clasificar',
}
export const REGIONES: Record<string, string> = {
  '1': 'Estados Unidos', '2': 'Canadá', '3': 'Latinoamérica', '4': 'Reino Unido', '5': 'Zona euro', '6': 'Europa fuera del euro',
  '7': 'Europa emergente', '8': 'África', '9': 'Oriente Medio', '10': 'Japón', '11': 'Australasia', '12': 'Asia desarrollada',
  '13': 'Asia emergente',
}
const BLOQUES_REGION: [string, string[]][] = [
  ['América', ['1', '2', '3']],
  ['Europa, África y Oriente Medio', ['4', '5', '6', '7', '8', '9']],
  ['Asia y Oceanía', ['10', '11', '12', '13']],
]
const MERCADOS: Record<string, string> = { '15': 'Desarrollados', '14': 'Emergentes' }
export const SECTORES: Record<string, string> = {
  '101': 'Materiales básicos', '102': 'Consumo cíclico', '103': 'Servicios financieros', '104': 'Inmobiliario',
  '205': 'Consumo defensivo', '206': 'Salud', '207': 'Servicios públicos', '308': 'Comunicaciones', '309': 'Energía',
  '310': 'Industria', '311': 'Tecnología',
}
export const GRUPOS_SECTOR: [string, string][] = [['Cíclico', '1'], ['Sensible', '3'], ['Defensivo', '2']] // primera cifra del código
const CAPITALIZACION: Record<string, string> = { '1': 'Gigante', '2': 'Grande', '3': 'Mediana', '4': 'Pequeña', '5': 'Micro' }
export const SECTORES_RF: Record<string, string> = {
  '10': 'Gubernamental', '20': 'Municipal', '30': 'Corporativo', '40': 'Titulizado', '50': 'Liquidez', '60': 'Derivados',
}
export const CALIDAD: Record<string, string> = {
  '2': 'AAA', '3': 'AA', '4': 'A', '5': 'BBB', '6': 'BB', '7': 'B', '8': 'Inferior a B', '9': 'Sin calificación',
}
/** Tramos de vencimiento, del más corto al más largo, con sus códigos. Es el vencimiento legal: un perpetuo cuenta como largo aunque se pueda amortizar antes. */
const VENCIMIENTOS: [string, string[]][] = [['Menos de 1 año', ['9', '10', '11', '12', '13']], ['1 a 3 años', ['1']], ['3 a 5 años', ['2']],
  ['5 a 7 años', ['3']], ['7 a 10 años', ['4']], ['10 a 20 años', ['5', '6']], ['Más de 20 años', ['7', '8']]]
// Cajas de estilo 3×3: casillas 1–9 por filas desde arriba a la izquierda
const CASILLAS: Record<string, string> = Object.fromEntries(['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((c) => [c, c]))
export const CAJA_RV = { filas: ['Grande', 'Mediana', 'Pequeña'], cols: ['Valor', 'Mixto', 'Crecim.'] }
export const CAJA_RF = { filas: ['Alta', 'Media', 'Baja'], cols: ['Baja', 'Media', 'Alta'], fila: 'Calidad crediticia', col: 'Sensibilidad a los tipos' }

// Los múltiplos (PER, P/VC, P/CF) con media armónica ponderada, como Morningstar; el resto, con media ponderada
const ARMONICAS = new Set(['ProspectiveEarningsYield', 'ProspectiveBookValueYield', 'ProspectiveCashFlowYield'])
const ESTAD_RV: [string, string, string][] = [
  ['PER', 'ProspectiveEarningsYield', ''], // pese al nombre, Morningstar da aquí el múltiplo (iShares Dev. World: 18)
  ['Precio / valor contable', 'ProspectiveBookValueYield', ''],
  ['Precio / flujo de caja', 'ProspectiveCashFlowYield', ''],
  ['Rentabilidad por dividendo', 'ProspectiveDividendYield', '%'],
  ['ROE', 'ROE', '%'],
  ['Crecimiento esperado del beneficio', 'ForecastedEarningsGrowth', '%'],
]
const ESTAD_RF: [string, string, string][] = [
  ['TIR', 'YieldToMaturity', '%'],
  ['Cupón medio', 'AverageCoupon', '%'],
  ['Rentabilidad corriente', 'CurrentYield', '%'],
  ['Precio medio', 'AveragePrice', ''],
  ['Duración modificada', 'ModifiedDuration', 'años'],
  ['Vencimiento efectivo', 'EffectiveMaturity', 'años'],
]
// Países (ISO de tres letras) → nombre; los que no estén se enseñan con su código
const PAISES: Record<string, string> = {
  USA: 'Estados Unidos', CAN: 'Canadá', MEX: 'México', BRA: 'Brasil', CHL: 'Chile', COL: 'Colombia', PER: 'Perú', ARG: 'Argentina',
  GBR: 'Reino Unido', IRL: 'Irlanda', FRA: 'Francia', DEU: 'Alemania', ESP: 'España', ITA: 'Italia', PRT: 'Portugal',
  NLD: 'Países Bajos', BEL: 'Bélgica', LUX: 'Luxemburgo', AUT: 'Austria', FIN: 'Finlandia', GRC: 'Grecia', CHE: 'Suiza',
  SWE: 'Suecia', NOR: 'Noruega', DNK: 'Dinamarca', POL: 'Polonia', CZE: 'Chequia', HUN: 'Hungría', ROU: 'Rumanía', TUR: 'Turquía',
  RUS: 'Rusia', ISR: 'Israel', SAU: 'Arabia Saudí', ARE: 'Emiratos Árabes', QAT: 'Catar', KWT: 'Kuwait', ZAF: 'Sudáfrica',
  EGY: 'Egipto', JPN: 'Japón', CHN: 'China', HKG: 'Hong Kong', TWN: 'Taiwán', KOR: 'Corea del Sur', IND: 'India',
  IDN: 'Indonesia', MYS: 'Malasia', THA: 'Tailandia', PHL: 'Filipinas', SGP: 'Singapur', VNM: 'Vietnam', AUS: 'Australia',
  NZL: 'Nueva Zelanda', CYM: 'Islas Caimán', BMU: 'Bermudas', JEY: 'Jersey', GGY: 'Guernsey', CUW: 'Curazao', PAN: 'Panamá',
  XSN: 'Supranacional',
}

// Las posiciones traen sector y país con nombre en inglés (los desgloses, con código)
export const SECTOR_POSICION: Record<string, string> = {
  'Basic Materials': 'Materiales básicos', 'Consumer Cyclical': 'Consumo cíclico', 'Financial Services': 'Servicios financieros',
  'Real Estate': 'Inmobiliario', 'Consumer Defensive': 'Consumo defensivo', Healthcare: 'Salud', Utilities: 'Servicios públicos',
  'Communication Services': 'Comunicaciones', Energy: 'Energía', Industrials: 'Industria', Technology: 'Tecnología',
  government: 'Gubernamental', governmentRelated: 'Agencias y supranacionales', municipal: 'Municipal', corporate: 'Corporativo',
  'Corporate Bond': 'Corporativo', securitized: 'Titulizado', 'Asset Backed': 'Titulizado', derivative: 'Derivados', Swap: 'Derivados',
}
const PAIS_POSICION: Record<string, string> = {
  'United States': 'Estados Unidos', 'United Kingdom': 'Reino Unido', Germany: 'Alemania', France: 'Francia', Japan: 'Japón',
  Netherlands: 'Países Bajos', Switzerland: 'Suiza', Canada: 'Canadá', Spain: 'España', Italy: 'Italia', Ireland: 'Irlanda',
  Sweden: 'Suecia', Denmark: 'Dinamarca', Finland: 'Finlandia', Norway: 'Noruega', Belgium: 'Bélgica', Austria: 'Austria',
  Luxembourg: 'Luxemburgo', Portugal: 'Portugal', Australia: 'Australia', 'New Zealand': 'Nueva Zelanda', China: 'China',
  'Hong Kong': 'Hong Kong', Taiwan: 'Taiwán', 'South Korea': 'Corea del Sur', India: 'India', Singapore: 'Singapur',
  Brazil: 'Brasil', Mexico: 'México', Colombia: 'Colombia', Chile: 'Chile', 'South Africa': 'Sudáfrica', Israel: 'Israel',
  Supranational: 'Supranacional', Poland: 'Polonia', Hungary: 'Hungría', 'Saudi Arabia': 'Arabia Saudí',
  Malaysia: 'Malasia', Thailand: 'Tailandia', Indonesia: 'Indonesia', Philippines: 'Filipinas', Vietnam: 'Vietnam', Turkey: 'Turquía',
  Greece: 'Grecia', 'Czech Republic': 'Chequia', Romania: 'Rumanía', Peru: 'Perú', Argentina: 'Argentina', Egypt: 'Egipto',
  'United Arab Emirates': 'Emiratos Árabes', Qatar: 'Catar', Kuwait: 'Kuwait',
}
/** Región de cada país (código de REGIONES → países), para saber de qué región es una empresa. */
const PAISES_REGION: Record<string, string> = {
  '1': 'USA', '2': 'CAN', '3': 'MEX BRA CHL COL PER ARG PAN', '4': 'GBR', '5': 'IRL FRA DEU ESP ITA PRT NLD BEL LUX AUT FIN GRC', '6': 'CHE SWE NOR DNK',
  '7': 'POL CZE HUN ROU TUR RUS', '8': 'ZAF EGY', '9': 'ISR SAU ARE QAT KWT', '10': 'JPN', '11': 'AUS NZL', '12': 'HKG TWN KOR SGP', '13': 'CHN IND IDN MYS THA PHL VNM',
}
const REGION_DE = new Map(Object.entries(PAISES_REGION).flatMap(([k, ps]) => ps.split(' ').map((c) => [PAISES[c], REGIONES[k]] as const)))
export const regionDe = (pais?: string) => (pais ? REGION_DE.get(pais) : undefined)

type Parte = { w: number; d?: Desglose }

/** Media ponderada de desgloses, solo con las partes que lo tienen; con nombres y de mayor a menor. */
export function mezclar(partes: Parte[], nombres: Nombres): Fila[] {
  const nombre = typeof nombres === 'function' ? nombres : (k: string) => nombres[k]
  const validas = partes.filter((p) => p.d && p.w > 0)
  const total = validas.reduce((s, p) => s + p.w, 0)
  if (!total) return []
  const suma = new Map<string, number>()
  for (const p of validas)
    for (const [k, v] of Object.entries(p.d!)) {
      const n = nombre(k)
      if (n) suma.set(n, (suma.get(n) ?? 0) + (p.w * v) / total)
    }
  return [...suma].filter(([, v]) => Math.abs(v) >= 0.05).sort((a, b) => b[1] - a[1])
}

/** Media ponderada de un número, con las partes que lo tienen. */
function media(partes: { w: number; v: unknown }[], armonica = false): number | null {
  // en la armónica, un múltiplo negativo o cero (pérdidas) no cuenta, como en Morningstar
  const ok = partes.filter((p) => p.v != null && p.v !== '' && isFinite(Number(p.v)) && p.w > 0 && (!armonica || Number(p.v) > 0))
  const w = ok.reduce((s, p) => s + p.w, 0)
  if (!w) return null
  return armonica ? w / ok.reduce((s, p) => s + p.w / Number(p.v), 0) : ok.reduce((s, p) => s + p.w * Number(p.v), 0) / w
}

const caja = (filas: Fila[]) => Object.fromEntries(filas) as Record<string, number>
const de = (filas: Fila[], nombre: string) => filas.find(([n]) => n === nombre)?.[1] ?? 0

export type FichaExposicion = { capitalizacion_media?: number | null; estilo_rf?: number | null; calidad_media?: string | null }
export type Fondo = { peso: number; nombre: string; c: Composicion | null; duracion?: number | null; ficha?: FichaExposicion }
export type Grupo = { nombre: string; pct: number; filas: Fila[] }
export type Cifra = [nombre: string, valor: number | null, unidad: string]
export type PosicionCartera = { nombre: string; isin?: string; peso: number; fondos: number; sector?: string; pais?: string; tipo?: string; de?: Set<string> }
export type Exposicion = {
  cobertura: number // % del peso de la cartera con composición
  activos: Fila[]
  rv: number // % en acciones
  rf: number // % en bonos, liquidez y el resto
  regiones: Grupo[] // América / Europa… / Asia, con sus regiones
  mercados: Fila[]
  paises: Fila[]
  sectores: Grupo[] // cíclico / sensible / defensivo, con sus sectores
  estiloRv: Record<string, number> // casilla 1–9 → %
  capitalizacion: Fila[]
  capitalizacionMedia: number | null // millones de euros
  estadisticasRv: Cifra[]
  sectoresRf: Fila[]
  calidad: Fila[]
  calidadNeta: Fila[] // de todos los fondos que la dan, también con negativos por derivados
  calidadNetaDe: number // % de los bonos con ese reparto
  vencimientos: Fila[] // en orden, del más corto al más largo; vacío si no se puede leer
  paisesRf: Fila[]
  calidadDe: number // % de los bonos de la cartera con un reparto por calidad que se puede leer
  estiloRf: Record<string, number>
  estiloRfDe: number // % de los bonos con casilla
  estiloRfEstimado: string[] // fondos cuya casilla no la da Morningstar
  estadisticasRf: Cifra[]
  acciones: PosicionCartera[] // posiciones en acciones, % de la cartera
  otras: PosicionCartera[] // bonos y el resto (sin la liquidez)
  incompletas: string[] // fondos de los que Morningstar no da todas las posiciones
  cortos: string[] // fondos con posiciones cortas (las cifras son netas)
}

/** Con derivados, Morningstar da calidades negativas y otras por encima de 100: ese reparto no se puede leer y no cuenta. */
const legible = (d: Desglose | undefined) => (d && Object.entries(d).every(([k, v]) => k === 'nc' || v >= -1) ? d : undefined)
export const calidadLegible = (c: Composicion): Desglose | undefined =>
  c.calidad_rf && Object.entries(c.calidad_rf).every(([k, v]) => !CALIDAD[k] || v >= -1) ? c.calidad_rf : undefined

/** Casilla (1–9) de los bonos de un fondo que Morningstar no sitúa: duración hasta 3,5, hasta 6 o más años, y calidad alta (media AA o
 *  mejor), media (la mitad o más con grado de inversión) o baja. En los fondos que sí la traen coincide la fila en el 94 %. */
function casillaEstimada(f: Fondo): number | null {
  const media = f.ficha?.calidad_media, cal = f.c?.calidad_rf
  if (f.duracion == null || (!media && !cal)) return null
  const grado = cal ? ['2', '3', '4', '5'].reduce((s, k) => s + (cal[k] ?? 0), 0) >= 50 : ['A', 'BBB'].includes(media!)
  const fila = media === 'AAA' || media === 'AA' ? 0 : grado ? 1 : 2
  return fila * 3 + (f.duracion <= 3.5 ? 1 : f.duracion <= 6 ? 2 : 3)
}

const nombrePais = (k: string) => PAISES[k] ?? (/^[A-Z]{3}$/.test(k) ? k : undefined)

export function exposicion(fondos: Fondo[]): Exposicion {
  const con = fondos.filter((f) => f.c?.activos?.neto)
  const total = fondos.reduce((s, f) => s + f.peso, 0) || 1
  const neto = (f: Fondo, k: string) => f.c!.activos!.neto![k] ?? 0
  const rv = (f: Fondo) => f.peso * neto(f, '1')
  const bonos = (f: Fondo) => f.peso * neto(f, '3')
  const parte = (w: (f: Fondo) => number, d: (c: Composicion) => Desglose | undefined) => con.map((f) => ({ w: w(f), d: d(f.c!) }))

  const activos = mezclar(parte((f) => f.peso, (c) => c.activos!.neto), ACTIVOS)
  const regiones = mezclar(parte(rv, (c) => c.regiones), REGIONES)
  const sectores = mezclar(parte(rv, (c) => c.sectores_rv), SECTORES)

  const vencimientos = mezclar(parte(bonos, (c) => legible(c.vencimientos)), (k) => VENCIMIENTOS.find(([, cods]) => cods.includes(k))?.[0])

  // cuánto de los bonos de la cartera está en los fondos que cumplen algo
  const deBonos = (si: (f: Fondo) => boolean) =>
    (con.filter(si).reduce((s, f) => s + Math.max(bonos(f), 0), 0) / (con.reduce((s, f) => s + Math.max(bonos(f), 0), 0) || 1)) * 100
  const estimados = new Set(con.filter((f) => bonos(f) > 0 && !f.c!.estilo_rf && !f.ficha?.estilo_rf && casillaEstimada(f)))
  const casilla = (f: Fondo): Desglose | undefined => {
    if (f.c!.estilo_rf) return f.c!.estilo_rf
    const k = f.ficha?.estilo_rf ?? casillaEstimada(f)
    return k ? { [k]: 100 } : undefined
  }
  // media geométrica ponderada, como Morningstar: con la aritmética mandarían unas pocas gigantes
  const conCap = con.filter((f) => rv(f) > 0 && Number(f.ficha?.capitalizacion_media) > 0)
  const wCap = conCap.reduce((s, f) => s + rv(f), 0)

  const posiciones = new Map<string, PosicionCartera>()
  for (const f of con)
    for (const p of f.c!.posiciones ?? []) {
      if (p.tipo === 'C' || p.sector === 'cashAndEquivalents') continue // liquidez: ya está en «Tipo de activo»
      const k = p.isin || p.nombre
      const x = posiciones.get(k) ?? {
        nombre: p.nombre, isin: p.isin, peso: 0, fondos: 0, tipo: p.tipo,
        sector: p.sector && (SECTOR_POSICION[p.sector] ?? p.sector), pais: p.pais && (PAIS_POSICION[p.pais] ?? p.pais),
      }
      x.peso += (f.peso / total) * p.peso
      x.de = (x.de ?? new Set()).add(f.nombre) // una línea repetida en el mismo fondo no cuenta como otro fondo
      x.fondos = x.de.size
      posiciones.set(k, x)
    }
  const todas = [...posiciones.values()].sort((a, b) => b.peso - a.peso)
  const cifras = (lista: [string, string, string][], w: (f: Fondo) => number, est: (c: Composicion) => Record<string, number | string> | undefined): Cifra[] =>
    lista.map(([n, k, u]) => [n, media(con.map((f) => ({ w: w(f), v: est(f.c!)?.[k] })), ARMONICAS.has(k)), u])

  return {
    cobertura: (con.reduce((s, f) => s + f.peso, 0) / total) * 100,
    activos,
    rv: de(activos, 'Acciones'),
    rf: activos.filter(([n]) => n !== 'Acciones').reduce((s, [, v]) => s + v, 0),
    regiones: BLOQUES_REGION.map(([nombre, cods]) => {
      const filas = regiones.filter(([n]) => cods.some((c) => REGIONES[c] === n))
      return { nombre, pct: filas.reduce((s, [, v]) => s + v, 0), filas }
    }),
    mercados: mezclar(parte(rv, (c) => c.regiones), MERCADOS),
    paises: mezclar(parte(rv, (c) => c.paises_rv), nombrePais),
    sectores: GRUPOS_SECTOR.map(([nombre, ini]) => {
      const filas = sectores.filter(([n]) => Object.entries(SECTORES).some(([c, s]) => s === n && c.startsWith(ini)))
      return { nombre, pct: filas.reduce((s, [, v]) => s + v, 0), filas }
    }),
    estiloRv: caja(mezclar(parte(rv, (c) => c.estilo_rv), CASILLAS)),
    capitalizacion: mezclar(parte(rv, (c) => c.capitalizacion), CAPITALIZACION).sort(
      (a, b) => Object.values(CAPITALIZACION).indexOf(a[0]) - Object.values(CAPITALIZACION).indexOf(b[0]),
    ),
    capitalizacionMedia: wCap ? Math.exp(conCap.reduce((s, f) => s + rv(f) * Math.log(Number(f.ficha!.capitalizacion_media)), 0) / wCap) : null,
    estadisticasRv: cifras(ESTAD_RV, rv, (c) => c.estadisticas_rv),
    sectoresRf: mezclar(parte((f) => f.peso * (neto(f, '3') + neto(f, '7')), (c) => c.sectores_rf), SECTORES_RF),
    calidad: mezclar(parte(bonos, calidadLegible), CALIDAD),
    vencimientos: VENCIMIENTOS.map(([n]): Fila => [n, de(vencimientos, n)]).filter(() => vencimientos.length > 0),
    paisesRf: mezclar(parte(bonos, (c) => legible(c.paises_rf)), nombrePais).slice(0, 7),
    calidadDe: deBonos((f) => !!calidadLegible(f.c!)),
    calidadNeta: mezclar(parte(bonos, (c) => c.calidad_rf), CALIDAD),
    calidadNetaDe: deBonos((f) => !!f.c!.calidad_rf),
    estiloRf: caja(mezclar(con.map((f) => ({ w: bonos(f), d: casilla(f) })), CASILLAS)),
    estiloRfDe: deBonos((f) => !!casilla(f)),
    estiloRfEstimado: [...estimados].map((f) => f.nombre),
    estadisticasRf: [
      ['Duración efectiva', media(con.map((f) => ({ w: bonos(f), v: f.duracion }))), 'años'],
      ...cifras(ESTAD_RF, bonos, (c) => c.estadisticas_rf),
    ],
    acciones: todas.filter((p) => p.tipo === 'E'),
    otras: todas.filter((p) => p.tipo !== 'E'),
    incompletas: con.filter((f) => !f.c!.posiciones_todas).map((f) => f.nombre),
    // cortos de verdad (acciones o bonos), no las coberturas de liquidez que tienen casi todos
    cortos: con.filter((f) => ['1', '3'].some((k) => (f.c!.activos!.corto?.[k] ?? 0) >= 10)).map((f) => f.nombre),
  }
}

export type FilaIndice = { nombre: string; pct: number; indice: number }
/** Un desglose junto al del índice, grupo a grupo: también lo que solo tiene el índice, porque no tenerlo dice tanto como tenerlo.
 *  Los sectores van de más a menos dentro de su grupo; las regiones, siempre en su orden del mapa. */
export function conIndice(x: Exposicion, indice: Exposicion | null, vista: 'regiones' | 'sectores'): (FilaIndice & { filas: FilaIndice[] })[] {
  return x[vista].map((g, i) => {
    const suyo = indice?.[vista][i], orden = vista === 'sectores' ? Object.values(SECTORES) : Object.values(REGIONES)
    const filas = orden.map((nombre) => ({ nombre, pct: de(g.filas, nombre), indice: de(suyo?.filas ?? [], nombre) })).filter((f) => f.pct || f.indice)
    return { nombre: g.nombre, pct: g.pct, indice: suyo?.pct ?? 0, filas: vista === 'sectores' ? filas.sort((a, b) => b.pct - a.pct || b.indice - a.indice) : filas }
  }).filter((g) => g.filas.length)
}

type IndiceBase = { id: string; proxy_isin: string | null; componentes: { id: string; peso: number }[] | null }
/** Fondos (sustitutos) que hay detrás de unos índices con pesos, con los combinados repartidos en los suyos. */
export function sustitutos(pesos: { id: string; peso: number }[], indices: Map<string, IndiceBase>): { isin: string; peso: number }[] {
  const suma = new Map<string, number>()
  for (const { id, peso } of pesos)
    for (const c of indices.get(id)?.componentes ?? [{ id, peso: 1 }]) {
      const isin = indices.get(c.id)?.proxy_isin
      if (isin) suma.set(isin, (suma.get(isin) ?? 0) + peso * c.peso)
    }
  return [...suma].map(([isin, peso]) => ({ isin, peso }))
}

/** Cuánto se parecen dos repartos, en %: la suma del menor de los dos en cada parte. 100 = iguales. */
export const parecido = (a: Fila[], b: Fila[]) => a.reduce((s, [n, v]) => s + Math.max(0, Math.min(v, de(b, n))), 0)

export type Vista = 'regiones' | 'sectores' | 'paises' | 'calidad'
export type Aporte = {
  cols: string[]
  filas: { nombre: string; peso: number; valores: number[] | null; sin?: string }[] // null: el fondo no tiene esa parte (o no la desglosa)
  total: number[] // la cartera: la suma de las filas, igual que en exposicion()
}

/**
 * Quién aporta qué: puntos de la parte de la cartera (acciones para regiones y sectores, bonos para la calidad) que pone
 * cada fondo en cada región, sector, país o calidad. Cada celda es su % en esa casilla × su parte de la de la cartera.
 */
export function aportaciones(fondos: Fondo[], vista: Vista): Aporte {
  const rf = vista === 'calidad'
  const neto = (f: Fondo) => f.c?.activos?.neto?.[rf ? '3' : '1'] ?? 0
  const desglosa = (c: Composicion) => !!(vista === 'regiones' ? c.regiones : vista === 'sectores' ? c.sectores_rv : vista === 'paises' ? c.paises_rv : calidadLegible(c))
  const con = fondos.filter((f) => f.c && neto(f) > 0 && desglosa(f.c))
  const total = con.reduce((s, f) => s + f.peso * neto(f), 0)
  const cols = vista === 'regiones' ? Object.values(REGIONES)
    : vista === 'sectores' ? GRUPOS_SECTOR.flatMap(([, ini]) => Object.entries(SECTORES).filter(([c]) => c.startsWith(ini)).map(([, n]) => n))
      : vista === 'paises' ? exposicion(fondos).paises.map(([n]) => n)
        : Object.values(CALIDAD)
  const filas = fondos.map((f) => {
    if (!total || !con.includes(f)) return { nombre: f.nombre, peso: f.peso, valores: null, sin: neto(f) > 0 ? 'Sin desglose' : rf ? 'Sin bonos' : 'Sin renta variable' }
    const x = exposicion([{ ...f, peso: 100 }])
    const de: Fila[] = vista === 'regiones' || vista === 'sectores' ? x[vista].flatMap((g) => g.filas) : x[vista]
    const w = (f.peso * neto(f)) / total
    return { nombre: f.nombre, peso: f.peso, valores: cols.map((n) => (de.find(([k]) => k === n)?.[1] ?? 0) * w) }
  })
  const suma = cols.map((_, i) => filas.reduce((s, r) => s + (r.valores?.[i] ?? 0), 0))
  const quedan = cols.map((_, i) => filas.some((r) => Math.abs(r.valores?.[i] ?? 0) >= 0.05)) // sin columnas vacías
  return {
    cols: cols.filter((_, i) => quedan[i]),
    filas: filas.map((r) => ({ ...r, valores: r.valores && r.valores.filter((_, i) => quedan[i]) })),
    total: suma.filter((_, i) => quedan[i]),
  }
}

export type Solape = { a: string; b: string; pct: number; comunes: string[]; completo: boolean }

/**
 * Cuánto comparten dos fondos, como Morningstar: la suma, en las posiciones comunes (por ISIN o nombre, sin liquidez),
 * del menor de sus dos pesos. 100 = la misma cartera. `completo`: los dos dan todas sus posiciones.
 */
export function solapamiento(fondos: { nombre: string; c: Composicion | null }[]): Solape[] {
  const pesos = fondos
    .filter((f) => f.c?.posiciones?.length)
    .map((f) => {
      const m = new Map<string, { nombre: string; peso: number }>()
      for (const p of f.c!.posiciones!) {
        if (p.tipo === 'C' || p.sector === 'cashAndEquivalents') continue
        const k = p.isin || p.nombre
        m.set(k, { nombre: p.nombre, peso: (m.get(k)?.peso ?? 0) + p.peso })
      }
      return { nombre: f.nombre, todas: !!f.c!.posiciones_todas, m }
    })
  const out: Solape[] = []
  pesos.forEach((x, i) =>
    pesos.slice(i + 1).forEach((y) => {
      const comunes = [...x.m].filter(([k]) => y.m.has(k)).map(([k, p]) => ({ nombre: p.nombre, peso: Math.min(p.peso, y.m.get(k)!.peso) })).filter((p) => p.peso > 0) // una posición corta (derivados) no se comparte
      comunes.sort((a, b) => b.peso - a.peso)
      out.push({ a: x.nombre, b: y.nombre, pct: comunes.reduce((s, p) => s + p.peso, 0), comunes: comunes.slice(0, 3).map((p) => p.nombre), completo: x.todas && y.todas })
    }),
  )
  return out.sort((a, b) => b.pct - a.pct)
}

// Región de la renta variable → divisa en que cotiza (aproximada: Europa fuera del euro, Asia desarrollada… juntan varias)
const DIVISA_REGION: Record<string, string> = {
  '1': 'Dólar', '2': 'Otras desarrolladas', '3': 'Emergentes', '4': 'Libra', '5': 'Euro', '6': 'Otras europeas', '7': 'Emergentes',
  '8': 'Emergentes', '9': 'Emergentes', '10': 'Yen', '11': 'Otras desarrolladas', '12': 'Otras desarrolladas', '13': 'Emergentes',
}

/** Divisa estimada de la cartera, en %: las acciones según su región; los bonos, en euros si la categoría es en euros o
 *  cubierta (los países de los bonos son del emisor, no dicen la divisa); las clases cubiertas, la liquidez y el resto, en euros. */
export function divisas(fondos: { peso: number; nombre: string; categoria: string | null; c: Composicion | null }[]): Fila[] {
  const total = fondos.reduce((s, f) => s + f.peso, 0) || 1
  const suma = new Map<string, number>()
  const sumar = (k: string, v: number) => v > 0 && suma.set(k, (suma.get(k) ?? 0) + (v / total) * 100)
  for (const f of fondos) {
    const neto = f.c?.activos?.neto
    if (!neto) { sumar('Sin composición', f.peso); continue }
    if (cubierta(f.nombre)) { sumar('Euro', f.peso); continue }
    const rv = (neto['1'] ?? 0) / 100, rf = (neto['3'] ?? 0) / 100
    const reg = Object.entries(f.c?.regiones ?? {}).filter(([k]) => DIVISA_REGION[k])
    const enReg = reg.reduce((s, [, v]) => s + v, 0)
    if (enReg) for (const [k, v] of reg) sumar(DIVISA_REGION[k], (f.peso * rv * v) / enReg)
    else sumar('Acciones sin región', f.peso * rv)
    sumar(/\b(EUR|Euro)\b/i.test(f.categoria ?? '') ? 'Euro' : 'Bonos sin divisa conocida', f.peso * rf)
    sumar('Euro', f.peso * Math.max(0, 1 - rv - rf))
  }
  return [...suma].sort((a, b) => b[1] - a[1])
}

export type ExpoFondo = Record<string, number> // dimensión → % del fondo (Duración: años)

const GRADO = ['AAA', 'AA', 'A', 'BBB']
const ESPECULATIVO = ['BB', 'B', 'Inferior a B']
export const ESTILOS: [string, string[]][] = [['Valor', ['1', '4', '7']], ['Mixto', ['2', '5', '8']], ['Crecimiento', ['3', '6', '9']]]
export const DIMENSIONES: { grupo: string; claves: string[] }[] = [
  { grupo: 'Tipo de activo', claves: ['Renta variable', 'Renta fija', 'Liquidez'] },
  { grupo: 'Regiones', claves: [...BLOQUES_REGION.map(([n]) => n), ...Object.values(REGIONES), 'Desarrollados', 'Emergentes'] },
  { grupo: 'Sectores', claves: [...GRUPOS_SECTOR.map(([n]) => n), ...Object.values(SECTORES)] },
  { grupo: 'Tamaño y estilo', claves: [...Object.values(CAPITALIZACION), 'Pequeña y micro', ...ESTILOS.map(([n]) => n)] },
  { grupo: 'Renta fija', claves: ['Gubernamental', 'Corporativo', 'Grado de inversión', 'High yield', 'Duración'] },
]

/** Exposición de un fondo en % del fondo (no de su parte en acciones o bonos), para filtrar el screener. Solo trae los
 *  grupos que el fondo desglosa; dentro de un grupo, lo que no tiene vale 0. */
export function exposicionFondo(c: Composicion, duracion: number | null): ExpoFondo {
  if (!c.activos?.neto) return {}
  const x = exposicion([{ peso: 1, nombre: '', c, duracion }])
  const acc = de(x.activos, 'Acciones'), bon = de(x.activos, 'Bonos'), liq = de(x.activos, 'Liquidez')
  const out: ExpoFondo = { 'Renta variable': acc, 'Renta fija': bon, Liquidez: liq }
  const poner = (filas: Fila[], claves: string[], parte: number) => claves.forEach((k) => (out[k] = (de(filas, k) * parte) / 100))
  const sumar = (filas: Fila[], claves: string[], parte: number) => claves.reduce((s, k) => s + (de(filas, k) * parte) / 100, 0)
  if (c.regiones && acc > 0) {
    poner(x.regiones.flatMap((g) => g.filas), Object.values(REGIONES), acc)
    poner(x.regiones.map((g) => [g.nombre, g.pct]), BLOQUES_REGION.map(([n]) => n), acc)
    poner(x.mercados, ['Desarrollados', 'Emergentes'], acc)
  }
  if (c.sectores_rv && acc > 0) {
    poner(x.sectores.flatMap((g) => g.filas), Object.values(SECTORES), acc)
    poner(x.sectores.map((g) => [g.nombre, g.pct]), GRUPOS_SECTOR.map(([n]) => n), acc)
  }
  if (c.capitalizacion && acc > 0) {
    poner(x.capitalizacion, Object.values(CAPITALIZACION), acc)
    out['Pequeña y micro'] = sumar(x.capitalizacion, ['Pequeña', 'Micro'], acc)
  }
  if (c.estilo_rv && acc > 0) for (const [n, casillas] of ESTILOS) out[n] = casillas.reduce((s, k) => s + ((x.estiloRv[k] ?? 0) * acc) / 100, 0)
  if (c.sectores_rf && bon + liq > 0) poner(x.sectoresRf, ['Gubernamental', 'Corporativo'], bon + liq)
  if (calidadLegible(c) && bon > 0) {
    out['Grado de inversión'] = sumar(x.calidad, GRADO, bon)
    out['High yield'] = sumar(x.calidad, ESPECULATIVO, bon)
  }
  if (duracion != null && bon > 0) out['Duración'] = duracion
  return out
}
