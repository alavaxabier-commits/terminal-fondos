// Screener: filtros y nota de cada fondo del universo con los pesos elegidos (sin red).
import type { FilaScreener } from '../datos/consultas'
import type { ExpoFondo } from './exposicion'
import { cifra, enAnos } from './formato'
import { bloques, grupoPesos, nota, PLAZOS, tipoActivo, type Bloque, type PesosTipo, type Plazo, type Tipo } from './nota'
export { TIPOS, tipoActivo, type Tipo } from './nota'

/** Segundo nivel dentro del tipo: región o estilo, por el nombre de la categoría (el orden de las reglas importa). */
const GRUPOS: Partial<Record<Tipo, [string, RegExp][]>> = {
  'renta variable': [
    ['sectoriales y temáticos', /^(sector|thematic)/i], ['otros', /long\/short|market neutral|private equity|^other/i],
    ['emergentes', /emerging|frontier|latin america|brazil|africa/i], ['global', /^(global|islamic global)/i],
    ['EE. UU.', /^us /i], ['Japón', /^japan/i],
    ['Asia y Pacífico', /asia|asean|china|hong kong|india|indonesia|korea|taiwan|vietnam|pacific|australia/i],
    ['Europa', /europe|eurozone|^uk |france|germany|italy|spain|switzerland|nordic|norway|sweden/i],
  ],
  'renta fija': [
    ['convertibles', /convertible/i], ['emergentes', /emerging|asia|china|rmb|hkd/i], ['high yield', /high yield/i],
    ['corto plazo y vencimiento fijo', /short.term|fixed term/i], ['gobierno', /government|inflation/i], ['corporativa', /corporate|subordinated/i],
    // bonos en (o cubiertos a) otra divisa: en euros los mueve sobre todo el cambio, no la gestión
    ['otras divisas', /^(usd|chf|gbp|jpy|dkk|nok|sek) |- (usd|chf|gbp) hedged/i],
    ['flexible y diversificada', /flexible|diversified|bond - long term|^eur bond/i],
  ],
  mixto: [
    ['conservador', /cautious|0-20%|20-40%/i], ['moderado', /moderate|40-60%/i], ['agresivo', /aggressive|60-80%|80%\+/i],
    ['flexible', /flexible/i],
  ],
}
/** Orden en que se enseñan los grupos (el de GRUPOS es el de las reglas); «otros» siempre al final. */
const ORDEN_GRUPOS: Partial<Record<Tipo, string[]>> = {
  'renta variable': ['global', 'EE. UU.', 'Europa', 'Japón', 'Asia y Pacífico', 'emergentes', 'sectoriales y temáticos'],
  'renta fija': ['gobierno', 'corporativa', 'corto plazo y vencimiento fijo', 'flexible y diversificada', 'high yield', 'emergentes', 'convertibles', 'otras divisas'],
  mixto: ['conservador', 'moderado', 'agresivo', 'flexible'],
}
export const grupos = (tipo: Tipo) => (GRUPOS[tipo] ? [...(ORDEN_GRUPOS[tipo] ?? []), 'otros'] : [])
/** Qué es el segundo nivel en cada tipo. */
export const NOMBRE_GRUPO: Partial<Record<Tipo, string>> = { 'renta variable': 'Región o estilo', 'renta fija': 'Tipo de bono', mixto: 'Perfil' }
export function grupo(categoria: string | null): string | null {
  const reglas = GRUPOS[tipoActivo(categoria)]
  return reglas ? reglas.find(([, r]) => r.test(categoria ?? ''))?.[0] ?? 'otros' : null
}

const ESTILOS: [string, RegExp][] = [['global, valor', /value/i], ['global, crecimiento', /growth/i], ['global, dividendo', /income/i], ['global, pequeñas y medianas', /small|mid-cap/i]]
const GLOBAL_RESTO = 'global, mixto y flexible'
/** El grupo, con la renta variable global partida por estilo: es donde cae casi todo lo que se sigue. */
export function subgrupo(categoria: string | null): string | null {
  const g = grupo(categoria)
  return g === 'global' ? ESTILOS.find(([, r]) => r.test(categoria ?? ''))?.[0] ?? GLOBAL_RESTO : g
}
export const subgrupos = (tipo: Tipo) => grupos(tipo).flatMap((g) => (g === 'global' ? [...ESTILOS.map(([e]) => e), GLOBAL_RESTO] : [g]))

export type Filtros = {
  tipo?: Tipo; grupo?: string; categorias?: string[]; gestion?: 'activa' | 'indexada'; terMax?: number; srriMax?: number; anosMin?: number
  patrimonioMin?: number; divisa?: string; soloMyinvestor?: boolean; rangos?: Partial<Record<MetricaRango, Rango>>
  exposicion?: Record<string, RangoExpo | undefined>
  otrasDivisas?: boolean // en la vista Monetarios, los que tienen riesgo de divisa en lugar de los de euros
}
/** Regla de exposición: mínimo y máximo en % del fondo (la duración, en años). */
export type RangoExpo = { min?: number; max?: number }
export const conLimite = (r: RangoExpo | undefined): r is RangoExpo => r?.min != null || r?.max != null
export function textoExpo(dim: string, r: RangoExpo): string {
  const n = (v: number) => cifra(v, Number.isInteger(v) ? 0 : 1)
  const que = r.min != null && r.max != null ? `${n(r.min)}–${n(r.max)}` : r.min != null ? `≥ ${n(r.min)}` : `≤ ${n(r.max!)}`
  return `${dim} ${que} ${dim === 'Duración' ? 'años' : '% del fondo'}`
}
/** Métricas que se pueden filtrar por rango, con su unidad: rentabilidad, volatilidad y caída en %, la caída en positivo. */
export const METRICAS_RANGO = [['rentabilidad', 'Rentabilidad anual', '%'], ['volatilidad', 'Volatilidad', '%'], ['sharpe', 'Sharpe', ''], ['max_caida', 'Caída máxima', '%']] as const
export type MetricaRango = (typeof METRICAS_RANGO)[number][0]
export type Rango = { plazo: Plazo; min?: number; max?: number }
export const textoRango = (m: MetricaRango, x: Rango) => {
  const [, nombre, u] = METRICAS_RANGO.find(([k]) => k === m)!
  const n = (v: number) => cifra(v, m === 'sharpe' ? 2 : 1)
  const que = x.min != null && x.max != null ? `${n(x.min)}–${n(x.max)}` : x.min != null ? `≥ ${n(x.min)}` : `≤ ${n(x.max!)}`
  return `${nombre} a ${enAnos(parseInt(x.plazo))} ${que}${u && ` ${u}`}`
}
/** Cada filtro puesto, con lo que hay que cambiar para quitar solo ese (el tipo y el grupo no: se ven en sus pestañas). */
export function filtrosPuestos(f: Filtros): { texto: string; sin: Partial<Filtros> }[] {
  const cs = f.categorias ?? []
  return [
    ...(cs.length > 3 ? [{ texto: `${cs.length} categorías`, sin: { categorias: undefined } }]
      : cs.map((c) => ({ texto: c, sin: { categorias: cs.length > 1 ? cs.filter((x) => x !== c) : undefined } }))),
    ...(f.gestion ? [{ texto: f.gestion === 'indexada' ? 'indexados' : 'activos', sin: { gestion: undefined } }] : []),
    ...(f.terMax != null ? [{ texto: `TER ≤ ${cifra(f.terMax)} %`, sin: { terMax: undefined } }] : []),
    ...(f.srriMax ? [{ texto: `SRRI ≤ ${f.srriMax}`, sin: { srriMax: undefined } }] : []),
    ...(f.anosMin != null ? [{ texto: `≥ ${cifra(f.anosMin, 0)} años`, sin: { anosMin: undefined } }] : []),
    ...(f.patrimonioMin != null ? [{ texto: `≥ ${cifra(f.patrimonioMin, 0)} M€`, sin: { patrimonioMin: undefined } }] : []),
    ...(Object.entries(f.rangos ?? {}) as [MetricaRango, Rango | undefined][])
      .flatMap(([m, r]) => (r && (r.min != null || r.max != null) ? [{ texto: textoRango(m, r), sin: { rangos: { ...f.rangos, [m]: undefined } } }] : [])),
    ...Object.entries(f.exposicion ?? {}).flatMap(([d, r]) => (conLimite(r) ? [{ texto: textoExpo(d, r), sin: { exposicion: { ...f.exposicion, [d]: undefined } } }] : [])),
    ...(f.soloMyinvestor ? [{ texto: 'solo MyInvestor', sin: { soloMyinvestor: undefined } }] : []),
    ...(f.divisa ? [{ texto: `clase en ${f.divisa}`, sin: { divisa: undefined } }] : []),
  ]
}
/** La cifra en la unidad del filtro: % (la caída, en positivo) o tal cual (Sharpe). */
export const enUnidad = (m: MetricaRango, v: number) => (m === 'sharpe' ? v : m === 'max_caida' ? Math.abs(v) * 100 : v * 100)
// Indexados y activos se eligen con el filtro de gestión; el modo solo dice si van en una tabla o en dos.
export type Modo = 'juntos' | 'separados'

/** Los modos antiguos «indexados» y «activos» eran el filtro de gestión: perfiles y estado guardados con ellos se leen así. */
export function deModo(modo: string | undefined, guardados: Filtros & { categoria?: string }): { modo: Modo; filtros: Filtros } {
  // antes se elegía una sola categoría («categoria»); ahora, una lista
  const { categoria, ...resto } = guardados
  const filtros: Filtros = categoria && !resto.categorias ? { ...resto, categorias: [categoria] } : resto
  if (modo === 'indexados' || modo === 'activos') return { modo: 'juntos', filtros: { ...filtros, gestion: modo === 'indexados' ? 'indexada' : 'activa' } }
  return { modo: modo === 'separados' ? 'separados' : 'juntos', filtros }
}
export type Puntuado = FilaScreener & { bloques: Partial<Record<Bloque, number>>; solo3a: boolean; nota: number | null }

/** Clase con la divisa cubierta, por el nombre (Morningstar no lo da aparte): «Hdg», «Hedged», «H», «(H)», «H2»…
 * shortcut: deducido del nombre, puede fallar en alguna clase rara; si Morningstar lo diera en la ficha, guardarlo. */
export const cubierta = (nombre: string) => /\b(hdg|hedged?)\b|(^|[\s(])H\d?($|[\s)])/i.test(nombre)

/** Categorías con el rendimiento reciente de la vista Monetarios (igual que `rendimiento_reciente` de Python). */
export const conRendimientoReciente = (categoria: string | null) => /money market|short[- ]term/i.test(categoria ?? '')
/** La vista Monetarios: con el tipo monetario o con categorías elegidas que lo tienen todas y alguna monetaria
 * (p. ej. monetarios con renta fija a ultracorto); solo renta fija a corto sigue con la nota. */
export const vistaMonetarios = (x: Filtros) => x.tipo === 'monetario' ||
  (!!x.categorias?.length && x.categorias.every(conRendimientoReciente) && x.categorias.some((c) => tipoActivo(c) === 'monetario'))

/** Sin gestión conocida, el fondo cuenta como activo (igual que la nota de Python). */
export const indexada = (f: FilaScreener) => f.gestion === 'indexada'

export function pasa(f: FilaScreener, x: Filtros, hoy: string, excluir: Set<string>, expo?: Record<string, ExpoFondo>): boolean {
  if (excluir.has(f.isin)) return false
  if (x.tipo && tipoActivo(f.categoria) !== x.tipo) return false
  if (x.grupo && grupo(f.categoria) !== x.grupo) return false
  if (x.categorias?.length && !x.categorias.includes(f.categoria ?? '')) return false
  if (x.gestion && (x.gestion === 'indexada') !== indexada(f)) return false
  if (x.terMax != null && (f.ter == null || f.ter > x.terMax)) return false
  if (x.srriMax != null && (f.srri == null || f.srri > x.srriMax)) return false
  if (x.patrimonioMin != null && (f.patrimonio_meur ?? 0) < x.patrimonioMin) return false
  if (x.divisa && f.divisa !== x.divisa) return false
  if (x.soloMyinvestor && !f.myinvestor) return false
  for (const [m, r] of Object.entries(x.rangos ?? {}) as [MetricaRango, Rango | undefined][]) {
    if (!r || (r.min == null && r.max == null)) continue
    const v = cifraDe(f, `${r.plazo}|${m}`)
    if (v == null) return false
    const y = enUnidad(m, v)
    if ((r.min != null && y < r.min) || (r.max != null && y > r.max)) return false
  }
  for (const [dim, r] of Object.entries(x.exposicion ?? {})) {
    if (!conLimite(r)) continue
    const v = expo?.[f.isin]?.[dim]
    if (v == null || (r.min != null && v < r.min) || (r.max != null && v > r.max)) return false
  }
  if (x.anosMin != null) {
    const limite = `${+hoy.slice(0, 4) - x.anosMin}${hoy.slice(4, 10)}`
    if (!f.fecha_lanzamiento || f.fecha_lanzamiento > limite) return false
  }
  return true
}

/** Nota de cada fondo con los pesos de su tipo de activo, de mejor a peor; los que no tienen nota (menos de 3 años), al final.
 * `diversificacion`: percentil de cada fondo frente a la cartera elegida (sin cartera, el bloque no tiene datos). */
/** Con menos fondos en la categoría, su percentil (y la nota) dice poco: «el mejor de 3» saca 100. */
export const MIN_CATEGORIA = 5

/** Cifra guardada en la vista (valor y percentil en su categoría), p. ej. '3a|volatilidad' o '3m|rentabilidad'. */
export const cifraDe = (f: Pick<FilaScreener, 'cifras'>, clave: string): number | null => f.cifras?.[clave]?.[0] ?? null
export const percentilDe = (f: Pick<FilaScreener, 'cifras'>, clave: string): number | null => f.cifras?.[clave]?.[1] ?? null

/** Monetario (o renta fija a corto) que se mueve con otra divisa, aunque la clase esté en euros: lo decide Python con su serie
 *  (`divisa_de_riesgo`) y entonces guarda aparte el cambio. Lo que rinde va en su moneda. */
export const otraDivisa = (f: FilaScreener) => cambioDe(f) != null
const cambioDe = (f: FilaScreener) => cifraDe(f, '3m|cambio') ?? cifraDe(f, '1m|cambio')
/** Si el rendimiento reciente de dos fondos se puede comparar: los dos sin riesgo de divisa o los dos con la misma.
 * shortcut: la misma si el cambio les sumó casi igual (1 punto, por si no acaban el mismo día); si dos divisas coincidieran, guardar cuál es. */
export function mismaDivisa(a: FilaScreener, b: FilaScreener): boolean {
  const x = cambioDe(a), y = cambioDe(b)
  return x == null || y == null ? x === y : Math.abs(x - y) <= 0.01
}

/** Columnas ordenables: cómo se lee el valor y si menos es mejor (entonces se ordena de menor a mayor). */
export const COLUMNAS = {
  ter: [(f: FilaScreener) => f.ter, true], r3: [(f: FilaScreener) => f.r3, false], r5: [(f: FilaScreener) => f.r5, false],
  v3: [(f: FilaScreener) => cifraDe(f, '3a|volatilidad'), true], s3: [(f: FilaScreener) => cifraDe(f, '3a|sharpe'), false],
  m1: [(f: FilaScreener) => cifraDe(f, '1m|rentabilidad'), false], m2: [(f: FilaScreener) => cifraDe(f, '2m|rentabilidad'), false],
  m3: [(f: FilaScreener) => cifraDe(f, '3m|rentabilidad'), false], m12: [(f: FilaScreener) => cifraDe(f, '1a|rentabilidad'), false],
  dif: [(f: FilaScreener) => cifraDe(f, '3m|diferencial_estr'), false],
  c3: [(f: FilaScreener) => cifraDe(f, '3m|cambio'), false], c12: [(f: FilaScreener) => cifraDe(f, '1a|cambio'), false],
  mneg: [(f: FilaScreener) => cifraDe(f, '12m|meses_negativos'), true], ytd: [(f: FilaScreener) => cifraDe(f, 'ytd|rentabilidad'), false],
  srri: [(f: FilaScreener) => f.srri, true], patrimonio: [(f: FilaScreener) => f.patrimonio_meur, false],
  // cada métrica de la vista a cada plazo ('3a|volatilidad'…), para las columnas que se eligen
  ...Object.fromEntries(PLAZOS.flatMap((p) => METRICAS_RANGO.map(([n]) => [`${p}|${n}`, [(f: FilaScreener) => cifraDe(f, `${p}|${n}`), n === 'volatilidad']]))),
} as Record<string, [(f: FilaScreener) => number | null, boolean]>
export type Orden = string // 'nota' o una clave de COLUMNAS
/** Columnas propias de la vista Monetarios (con el tipo «monetario», el ranking cambia a ellas; por defecto, 3M). */
export const DE_MONETARIOS: Orden[] = ['m1', 'm2', 'm3', 'm12', 'dif', 'mneg', 'c3', 'c12']

/** Orden de la tabla: por nota (como sale de puntuar) o por una columna; los que no tienen el dato, al final. */
export function ordenar(filas: Puntuado[], orden: Orden): Puntuado[] {
  if (orden === 'nota' || !COLUMNAS[orden]) return filas
  const [v, menos] = COLUMNAS[orden]
  const signo = menos ? 1 : -1
  return [...filas].sort((a, b) => (v(a) == null ? 1 : 0) - (v(b) == null ? 1 : 0) || signo * ((v(a) ?? 0) - (v(b) ?? 0)))
}

/** Una clase de cada fondo, en el sitio de esa clase en la lista: la que tienes, si no una de MyInvestor y, si no, la primera. */
export function unaPorFondo(filas: Puntuado[], tuyos: { has: (isin: string) => boolean }): Puntuado[] {
  const vale = (f: Puntuado) => (tuyos.has(f.isin) ? 2 : f.myinvestor ? 1 : 0)
  const clave = (f: Puntuado) => f.fund_id ?? f.isin
  const mejor = new Map<string, Puntuado>()
  for (const f of filas) { const m = mejor.get(clave(f)); if (!m || vale(f) > vale(m)) mejor.set(clave(f), f) }
  return filas.filter((f) => mejor.get(clave(f)) === f)
}

/** Por nota: los que se comparan con muy pocos (un 100 entre dos dice poco), detrás de los demás; los que no tienen nota, al final. */
export function pocosDetras(filas: Puntuado[], pocos: (f: Puntuado) => boolean): Puntuado[] {
  const de = (f: Puntuado) => (f.nota == null ? 2 : pocos(f) ? 1 : 0)
  return [0, 1, 2].flatMap((k) => filas.filter((f) => de(f) === k))
}

/** Cada categoría con sus tres mejores y, si no está entre ellos, el mejor de los tuyos; primero las categorías donde tienes
 *  algo y luego las de más fondos. Fuera quedan las de menos de MIN_CATEGORIA fondos con `valor` (nota o, en monetarios, rendimiento). */
export type Liga = { categoria: string; n: number; top: Puntuado[]; tuyo: Puntuado | null; tuya: boolean }
export function ligas(filas: Puntuado[], valor: (f: Puntuado) => number | null, tuyos: { has: (isin: string) => boolean }): Liga[] {
  const m = new Map<string, Puntuado[]>()
  for (const f of filas) if (f.categoria && valor(f) != null) m.set(f.categoria, [...(m.get(f.categoria) ?? []), f])
  return [...m].filter(([, xs]) => xs.length >= MIN_CATEGORIA).map(([categoria, xs]) => {
    const orden = [...xs].sort((a, b) => valor(b)! - valor(a)!), top = orden.slice(0, 3), mio = orden.find((f) => tuyos.has(f.isin))
    return { categoria, n: xs.length, top, tuyo: mio && !top.includes(mio) ? mio : null, tuya: !!mio }
  }).sort((a, b) => Number(b.tuya) - Number(a.tuya) || b.n - a.n)
}

/** Fila como las de la vista `screener`, hecha con la ficha y las métricas guardadas de un fondo (también si no está en el universo). */
export function filaDe(f: Omit<FilaScreener, 'pct' | 'cifras' | 'r3' | 'r5' | 'myinvestor'>, myinvestor: boolean, ms: { ventana: string; nombre: string; valor: number; percentil: number | null }[]): FilaScreener {
  const cifras = Object.fromEntries(ms.map((m): [string, [number, number | null]] => [`${m.ventana}|${m.nombre}`, [m.valor, m.percentil]]))
  const pct = Object.fromEntries(Object.entries(cifras).flatMap(([k, [, p]]) => (p == null ? [] : [[k, p]])))
  return { ...f, ter: f.ter == null ? null : Number(f.ter), myinvestor, cifras, pct, r3: cifras['3a|rentabilidad']?.[0] ?? null, r5: cifras['5a|rentabilidad']?.[0] ?? null }
}

/** Los que sigues y no tienes, bajo cada fondo tuyo de su categoría (uno puede salir bajo varios); los demás, en `sueltos`. */
export function frenteALoTuyo(seguidos: Puntuado[], tuyos: Puntuado[]): { pares: { tuyo: Puntuado; otros: Puntuado[] }[]; sueltos: Puntuado[] } {
  const libres = seguidos.filter((f) => !tuyos.some((t) => t.isin === f.isin))
  const pares = tuyos.map((tuyo) => ({ tuyo, otros: libres.filter((f) => f.categoria != null && f.categoria === tuyo.categoria && mismaDivisa(f, tuyo)) })).filter((p) => p.otros.length)
  return { pares: pares.sort((a, b) => b.otros.length - a.otros.length || a.tuyo.nombre.localeCompare(b.tuyo.nombre)), sueltos: libres.filter((f) => !pares.some((p) => p.otros.includes(f))) }
}

/** Las columnas que van en la moneda del fondo: entre divisas distintas no se comparan. */
export const EN_SU_MONEDA: Orden[] = ['m1', 'm2', 'm3']
/** Si `f` mejora (1) o empeora (−1) a `tuyo` en una columna más de un 5 %; 0 si van parecidos y null si no se pueden comparar:
 *  sin dato, la nota de un indexado con la de un activo, que van en escalas distintas, o lo que rinden en monedas distintas. */
export function mejora(f: Puntuado, tuyo: Puntuado, col: Orden): 1 | 0 | -1 | null {
  if (col === 'nota' && indexada(f) !== indexada(tuyo)) return null
  if (EN_SU_MONEDA.includes(col) && !mismaDivisa(f, tuyo)) return null
  const v = valorDe(col), a = v(f), b = v(tuyo)
  if (a == null || b == null) return null
  const d = (a - b) * (COLUMNAS[col]?.[1] ? -1 : 1)
  return Math.abs(d) <= Math.abs(b) * 0.05 ? 0 : d > 0 ? 1 : -1
}
/** La cifra de una columna, con la nota. */
export const valorDe = (col: Orden) => (f: Puntuado): number | null => (col === 'nota' ? f.nota : COLUMNAS[col][0](f))

/** Mediana de las cifras que hay (null si ninguna): para la franja del screener. */
export function mediana(xs: (number | null | undefined)[]): number | null {
  const v = xs.filter((x): x is number => x != null).sort((a, b) => a - b)
  if (!v.length) return null
  const m = v.length >> 1
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

export function puntuar(filas: FilaScreener[], pesos: PesosTipo, diversificacion?: Map<string, number>, plazo?: Plazo): Puntuado[] {
  return filas
    .map((f) => {
      const b = bloques(f.pct ?? {}, plazo)
      const d = diversificacion?.get(f.isin)
      const bs = b ? (d == null ? b.bloques : { ...b.bloques, diversificacion: d }) : {}
      return { ...f, bloques: bs, solo3a: b?.solo3a ?? false, nota: b ? nota(bs, pesos[grupoPesos(f.categoria, indexada(f))]) : null }
    })
    .sort((a, b) => (b.nota ?? -1) - (a.nota ?? -1) || a.nombre.localeCompare(b.nombre))
}

/** Plazo de las cifras de la tarjeta: el elegido o, en automático, el de la nota del fondo (5 años si los tiene, si no 3). */
export const plazoDe = (f: FilaScreener, plazo?: Plazo): Plazo => plazo ?? (f.pct && '5a|rentabilidad' in f.pct ? '5a' : '3a')

/** El TER de una alternativa frente al del fondo: «0,41 más barato». */
export function comparaTer(suyo: number | null, otro: number | null): string {
  if (otro == null) return 'sin TER'
  if (suyo == null) return `TER ${cifra(otro)} %`
  const d = cifra(Math.abs(suyo - otro))
  return d === '0,00' ? 'mismo TER' : `${d} más ${otro < suyo ? 'barato' : 'caro'}`
}

/** Hasta tres fondos de la misma categoría que el elegido que merecen una mirada, con el porqué: más nota y más
 * barato; nota parecida (±3) y al menos 0,05 puntos de TER menos; o claramente más nota (+5). En los monetarios
 * cuenta lo que rinden a 3 meses en lugar de la nota (parecido = ±0,05 puntos), solo entre los de la misma divisa. */
export function alternativas(f: Puntuado, todos: Puntuado[], monetario: boolean): { f: Puntuado; motivo: string }[] {
  const valor = (x: Puntuado) => (monetario ? cifraDe(x, '3m|rentabilidad') : x.nota)
  const v = valor(f)
  if (v == null) return []
  const parecido = monetario ? 0.0005 : 3
  const claro = monetario ? 0.001 : 5
  const out: { f: Puntuado; motivo: string; orden: number }[] = []
  for (const x of todos) {
    const w = valor(x)
    if (x.isin === f.isin || x.categoria !== f.categoria || indexada(x) !== indexada(f) || w == null || (monetario && !mismaDivisa(x, f))) continue // notas de activos e indexados: escalas distintas
    const barato = x.ter != null && f.ter != null && x.ter <= f.ter - 0.05
    const masBarato = x.ter != null && f.ter != null && x.ter < f.ter
    const que = monetario ? 'Rinde más' : 'Más nota'
    if (w > v && masBarato) out.push({ f: x, motivo: `${que} y más barato`, orden: 0 })
    else if (Math.abs(w - v) <= parecido && barato) out.push({ f: x, motivo: `${monetario ? 'Rinde casi igual' : 'Nota parecida'} y ${(f.ter! - x.ter!).toFixed(2).replace('.', ',')} puntos más barato`, orden: 1 })
    else if (w - v >= claro) out.push({ f: x, motivo: que, orden: 2 })
  }
  return out.sort((a, b) => a.orden - b.orden || (valor(b.f) ?? 0) - (valor(a.f) ?? 0)).slice(0, 3).map(({ f, motivo }) => ({ f, motivo }))
}
