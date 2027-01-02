import { avisar } from './aviso'
import { enEspanol } from '../calculo/errores'
import type { RefSerie } from '../calculo/cartera'
import { seriePlan } from '../calculo/plan'
import { exposicion, exposicionFondo, sustitutos, type Composicion, type ExpoFondo, type Exposicion } from '../calculo/exposicion'
import { sinSaltos, type Punto } from '../calculo/series'
import { SECTOR_POSICION } from '../calculo/exposicion'
import { unaClasePorFondo } from '../calculo/categoria'
import { enCache, enCacheVarios } from './cache'
import { supabase } from './supabase'

export type Fondo = {
  isin: string
  nombre: string
  gestora: string | null
  categoria: string | null
  divisa: string | null
  ter: number | null
  duracion_efectiva?: number | null
  srri: number | null
  patrimonio_meur: number | null
  fecha_lanzamiento: string | null
  indice_id: string | null
  en_universo: boolean
  fund_id?: string | null
  gestion?: 'activa' | 'indexada' | null
  inversion_minima?: number | null
  calidad_media?: string | null
  capitalizacion_media?: number | null // millones de euros
  estilo_rf?: number | null // casilla 1–9 de Morningstar
  gestores?: { nombre: string; desde: string | null }[] | null // equipo gestor actual (ficha de detalle de Morningstar)
  vencimiento_efectivo?: number | null
  distribucion?: boolean | null // clase de reparto: sus series y métricas son de precio, sin los dividendos
}

export type Indice = { id: string; nombre: string; proxy_isin: string | null; componentes: { id: string; peso: number }[] | null }
export type Referencia = { metodo: 'indice' | 'media_categoria' | 'ninguna'; indice: Indice | null }
export type Metrica = { ventana: string; nombre: string; valor: number; percentil: number | null }

function error(e: { message: string } | null) {
  if (e) throw new Error(enEspanol(e.message))
}

function porClave<T>(xs: T[], clave: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const x of xs) {
    const k = clave(x), suyos = m.get(k)
    if (suyos) suyos.push(x)
    else m.set(k, [x])
  }
  return m
}

/** Lo que las tareas dejan hecho en la tabla `precalculado` (fondos.precalcular()). */
async function precalculado<T>(clave: 'screener' | 'categorias'): Promise<T> {
  const { data, error: e } = await supabase.from('precalculado').select('datos').eq('clave', clave).single()
  error(e)
  return data!.datos as T
}

/** Búsqueda por nombre o ISIN: primero los del universo y los de más patrimonio. */
export async function buscar(texto: string): Promise<Fondo[]> {
  const t = texto.replace(/[^\p{L}\p{N} .&-]/gu, '').trim()
  if (t.length < 2) return []
  const { data, error: e } = await supabase
    .from('fondo')
    .select('isin,nombre,gestora,categoria,divisa,ter,srri,patrimonio_meur,fecha_lanzamiento,indice_id,en_universo')
    .or(`nombre.ilike."*${t}*",isin.ilike."${t.toUpperCase()}*"`)
    .order('en_universo', { ascending: false })
    .order('patrimonio_meur', { ascending: false, nullsFirst: false })
    .limit(20)
  error(e)
  return (data ?? []) as Fondo[]
}

export async function fondo(isin: string): Promise<Fondo | null> {
  const { data, error: e } = await supabase.from('fondo').select('*').eq('isin', isin).maybeSingle()
  error(e)
  return data as Fondo | null
}

async function indices(ids: string[]): Promise<Indice[]> {
  if (!ids.length) return []
  const { data, error: e } = await supabase.from('indice').select('id,nombre,proxy_isin,componentes').in('id', ids)
  error(e)
  return (data ?? []) as Indice[]
}

/** Referencia del fondo: su índice propio o el de su categoría (o la media de la categoría, o ninguna). */
export async function referencia(f: Fondo): Promise<Referencia> {
  let metodo: Referencia['metodo'] = 'ninguna'
  let id = f.indice_id
  if (id) metodo = 'indice'
  else if (f.categoria) {
    const c = (await categoriasReferencia()).get(f.categoria)
    if (c) ({ metodo, indice_id: id } = c)
  }
  const [indice] = id ? await indices([id]) : []
  return { metodo, indice: indice ?? null }
}

export { indices }

/** Versión de los datos para la caché del navegador: el final de la última tarea (su línea de vigilancia); las líneas de cada
 *  descarga no cuentan, que en la semanal son horas. Se vuelve a mirar a los 10 minutos, por si la página se queda abierta. */
let version: { leida: Promise<string>; hora: number } | null = null
function versionDatos(): Promise<string> {
  if (!version || Date.now() - version.hora > 6e5) version = { hora: Date.now(), leida: (async () => {
    const { data, error: e } = await supabase.from('registro_descarga').select('ts').eq('fuente', 'vigilancia').order('ts', { ascending: false }).limit(1)
    error(e)
    return String(data?.[0]?.ts ?? '')
  })().catch((e) => { version = null; throw e }) }
  return version.leida
}

/** Todos los valores de una serie (la API devuelve como mucho 1.000 filas por petición: se pide por páginas). */
const paginado = (tabla: string, columnaValor: string, filtro: [string, string]) =>
  enCache(`${tabla}|${filtro[1]}`, versionDatos, () => leerPaginado(tabla, columnaValor, filtro))

async function leerPaginado(tabla: string, columnaValor: string, filtro: [string, string]): Promise<Punto[]> {
  const out: Punto[] = []
  const pagina = 1000
  for (let desde = 0; ; desde += pagina) {
    const { data, error: e } = await supabase
      .from(tabla)
      .select(`fecha,${columnaValor}`)
      .eq(filtro[0], filtro[1])
      .order('fecha')
      .range(desde, desde + pagina - 1)
    error(e)
    const filas = (data ?? []) as unknown as Record<string, string | number>[]
    for (const r of filas) out.push({ fecha: String(r.fecha), valor: Number(r[columnaValor]) })
    if (filas.length < pagina) return out
  }
}

export const valores = async (isin: string) => sinSaltos(await paginado('valor_liquidativo', 'valor', ['isin', isin]))
export const tiposCambio = (divisa: string) => paginado('tipo_cambio', 'por_eur', ['divisa', divisa])

export const metricas = (isin: string): Promise<Metrica[]> => metricasDe([isin])

/** Fondos que hacen de índice: atajos en la pantalla de inicio. */
/** Pantalla Mercado: índices y divisas con su serie de 3 años, liga de categorías, TIR y peso de los sectores (`fondos.mercado()`, una llamada). */
export type Mercado = {
  fecha: string
  indices: { id: string; ytd: number | null; serie: [string, number][] }[]
  liga: { categoria: string; n: number; ytd: number | null; r1a: number | null; r3a: number | null; carteras: { id: number; nombre: string; peso: number }[] }[]
  tir: { categoria: string; n: number; tir: number; duracion: number | null }[]
  sectores: Record<string, number> | null
}
export async function mercado(): Promise<Mercado> {
  const { data, error: e } = await supabase.rpc('mercado')
  error(e)
  return data as Mercado
}

export type { Rebalanceo } from '../calculo/metricas'
import type { Bandas, Rebalanceo } from '../calculo/metricas'
export type Cartera = { id: number; nombre: string; objetivo: string | null; rebalanceo: Rebalanceo; banda: number; banda_tipo: Bandas['tipo']; revision: Bandas['revision']; referencia: string | null; plan_id?: number | null } // para 'bandas'; referencia: id del índice elegido o null; plan_id: el plan del que sale
export type CarteraFondo = { peso: number; fondo: Fondo }

export async function carteras(): Promise<Cartera[]> {
  const { data, error: e } = await supabase.from('cartera').select('id,nombre,objetivo,rebalanceo,banda,banda_tipo,revision,referencia,plan_id').eq('archivada', false).order('nombre')
  error(e)
  return (data ?? []) as Cartera[]
}

/** Una cartera con sus fondos (de más a menos peso). */
export async function cartera(id: number): Promise<{ cartera: Cartera; fondos: CarteraFondo[] } | null> {
  const { data, error: e } = await supabase
    .from('cartera')
    .select('id,nombre,objetivo,rebalanceo,banda,banda_tipo,revision,referencia,plan_id,cartera_fondo(peso,fondo(*))')
    .eq('id', id)
    .maybeSingle()
  error(e)
  if (!data) return null
  const { cartera_fondo, ...c } = data as unknown as Cartera & { cartera_fondo: { peso: string; fondo: Fondo }[] }
  const fondos = cartera_fondo.map((x) => ({ peso: Number(x.peso), fondo: x.fondo })).sort((a, b) => b.peso - a.peso)
  return { cartera: { ...c, banda: Number(c.banda) }, fondos }
}

/** Fichas de varios fondos. */
export async function fichas(isins: string[]): Promise<Fondo[]> {
  if (!isins.length) return []
  const { data, error: e } = await supabase.from('fondo').select('*').in('isin', isins)
  error(e)
  return (data ?? []) as Fondo[]
}

/** Todas las clases de un fondo (también las de fuera del universo), de menor a mayor TER. */
export async function clases(fundId: string): Promise<Fondo[]> {
  const { data, error: e } = await supabase.from('fondo').select('isin,nombre,divisa,ter,en_universo,inversion_minima,distribucion')
    .eq('fund_id', fundId).order('ter', { nullsFirst: false }).limit(50)
  error(e)
  return (data ?? []) as Fondo[]
}

/** Puestos de cada fondo en su categoría en las últimas 8 semanas (nota guardada). */
export const puestos = (): Promise<Map<string, import('../calculo/jornada').Puestos>> => enCache('puestos', versionDatos, async () => {
  const { data, error: e } = await supabase.rpc('puestos_semanales')
  error(e)
  return new Map(Object.entries((data ?? {}) as Record<string, import('../calculo/jornada').Puestos>))
})

/** En qué carteras (no archivadas) está cada fondo, primero donde más pesa: para la tinta de cartera y el «once» del Screener. */
export async function fondosEnCarteras(): Promise<Map<string, { id: number; nombre: string }[]>> {
  const { data, error: e } = await supabase.from('cartera_fondo').select('isin,cartera!inner(id,nombre,archivada)').eq('cartera.archivada', false).order('peso', { ascending: false })
  error(e)
  const m = new Map<string, { id: number; nombre: string }[]>()
  for (const x of (data ?? []) as unknown as { isin: string; cartera: { id: number; nombre: string } }[])
    m.set(x.isin, [...(m.get(x.isin) ?? []), { id: x.cartera.id, nombre: x.cartera.nombre }])
  return m
}

/** Carteras (no archivadas) en las que está un fondo, con su peso. */
export async function carterasDe(isin: string): Promise<{ id: number; nombre: string; peso: number }[]> {
  const { data, error: e } = await supabase.from('cartera_fondo').select('peso,cartera!inner(id,nombre,archivada)')
    .eq('isin', isin).eq('cartera.archivada', false)
  error(e)
  return ((data ?? []) as unknown as { peso: string; cartera: { id: number; nombre: string } }[])
    .map((x) => ({ id: x.cartera.id, nombre: x.cartera.nombre, peso: Number(x.peso) }))
}

/** Métricas de varios fondos a la vez (la tabla de una cartera). */
export async function metricasDe(isins: string[]): Promise<(Metrica & { isin: string })[]> {
  return [...(await enCacheVarios('metrica', isins, versionDatos, async (faltan) => porClave(await leerMetricas(faltan), (m) => m.isin))).values()].flat()
}

async function leerMetricas(isins: string[]): Promise<(Metrica & { isin: string })[]> {
  const out: (Metrica & { isin: string })[] = []
  for (let desde = 0; ; desde += 1000) { // unas 70 por fondo: con más de 14 fondos pasa de una página
    const { data, error: e } = await supabase.from('metrica').select('isin,ventana,nombre,valor,percentil').in('isin', isins)
      .order('isin').order('ventana').order('nombre').range(desde, desde + 999)
    error(e)
    out.push(...((data ?? []) as (Metrica & { isin: string })[]))
    if ((data ?? []).length < 1000) return out
  }
}

/** Composición (X-Ray) de varios fondos: desgloses y posiciones, como los guarda la descarga. */
export async function composiciones(isins: string[]): Promise<{ isin: string; fecha_cartera: string | null; datos: Composicion }[]> {
  type Fila = { isin: string; fecha_cartera: string | null; datos: Composicion }
  return [...(await enCacheVarios('composicion', isins, versionDatos, async (faltan) => {
    const { data, error: e } = await supabase.from('composicion_completa').select('isin,fecha_cartera,datos').in('isin', faltan)
    error(e)
    return new Map(((data ?? []) as Fila[]).map((c) => [c.isin, c]))
  })).values()]
}

/** Exposición de uno o varios índices con sus pesos, sacada de los fondos que los siguen; null si ninguno tiene acciones que desglosar. */
export async function exposicionIndices(pesos: { id: string; peso: number }[]): Promise<{ nombre: string | null; x: Exposicion } | null> {
  const base = await indices(pesos.map((p) => p.id))
  const partes = await indices(base.flatMap((i) => i.componentes?.map((c) => c.id) ?? []))
  const fondos = sustitutos(pesos, new Map([...partes, ...base].map((i) => [i.id, i])))
  const { data, error: e } = await supabase.from('composicion')
    .select('isin,activos:datos->activos,regiones:datos->regiones,sectores_rv:datos->sectores_rv,paises_rv:datos->paises_rv,estilo_rv:datos->estilo_rv,capitalizacion:datos->capitalizacion,estadisticas_rv:datos->estadisticas_rv')
    .in('isin', fondos.map((f) => f.isin))
  error(e)
  const comp = new Map(((data ?? []) as unknown as ({ isin: string } & Composicion)[]).map((c) => [c.isin, c]))
  const x = exposicion(fondos.map((f) => ({ peso: f.peso, nombre: f.isin, c: comp.get(f.isin) ?? null })))
  return x.rv >= 5 ? { nombre: base.length === 1 ? base[0].nombre.replace(/ \(.*/, '') : null, x } : null
}

/** Qué referencia usa cada categoría (para saber la de cada fondo de una cartera). */
export const categoriasReferencia = (): Promise<Map<string, { metodo: Referencia['metodo']; indice_id: string | null }>> => enCache('categorias', versionDatos, async () => {
  const filas = await precalculado<{ categoria: string; metodo: Referencia['metodo']; indice_id: string | null }[]>('categorias')
  return new Map(filas.map((r) => [r.categoria, r]))
})

/** Clave de la serie de referencia de un fondo, como en fondos/calculo.py ('indice:<id>' o 'media:<categoría>'). */
export function claveReferencia(f: Fondo, cats: Awaited<ReturnType<typeof categoriasReferencia>>): string | null {
  if (f.indice_id) return `indice:${f.indice_id}`
  const c = f.categoria ? cats.get(f.categoria) : undefined
  if (c?.metodo === 'indice' && c.indice_id) return `indice:${c.indice_id}`
  if (c?.metodo === 'media_categoria') return `media:${f.categoria}`
  return null
}

/** Lo que miran las señales frente al índice de unos fondos: R² y exceso anual a 3 años, y exceso del último año. */
export const frenteAlIndice = (isins: string[]) => enCacheVarios('frente', isins, versionDatos, leerFrente)

async function leerFrente(isins: string[]): Promise<Map<string, import('../calculo/senales').FrenteIndice>> {
  if (isins.length > 200) { // de 200 en 200: la lista va en la dirección y cada respuesta trae como mucho 1.000 filas
    const [a, b] = await Promise.all([leerFrente(isins.slice(0, 200)), leerFrente(isins.slice(200))])
    return new Map([...a, ...b])
  }
  const [fichas, metricas, cats] = await Promise.all([
    supabase.from('fondo').select('isin,categoria,indice_id,gestion,distribucion').in('isin', isins),
    supabase.from('metrica').select('isin,ventana,nombre,valor').in('isin', isins).in('ventana', ['1a', '3a']).in('nombre', ['r2', 'diferencia_seguimiento']),
    categoriasReferencia(),
  ])
  error(fichas.error); error(metricas.error)
  const valor = new Map(((metricas.data ?? []) as { isin: string; ventana: string; nombre: string; valor: number }[]).map((m) => [`${m.isin}|${m.ventana}|${m.nombre}`, Number(m.valor)]))
  return new Map(((fichas.data ?? []) as Fondo[]).map((f) => [f.isin, {
    r2: valor.get(`${f.isin}|3a|r2`) ?? null, exceso: valor.get(`${f.isin}|3a|diferencia_seguimiento`) ?? null,
    exceso1a: valor.get(`${f.isin}|1a|diferencia_seguimiento`) ?? null,
    conIndice: !!claveReferencia(f, cats)?.startsWith('indice:'), gestion: f.gestion ?? null, distribucion: f.distribucion ?? null,
  }]))
}

/** Series de referencia ya hechas por Python (semanal y de cierre de mes). */
export const referenciaSeries = (claves: string[]) => enCacheVarios('referencia', claves, versionDatos, leerReferencias)

async function leerReferencias(claves: string[]): Promise<Map<string, RefSerie>> {
  const { data, error: e } = await supabase.from('referencia_serie').select('clave,semanas,valores_semana,meses,valores_mes').in('clave', claves)
  error(e)
  type Fila = { clave: string; semanas: string[]; valores_semana: number[]; meses: string[]; valores_mes: number[] }
  return new Map(((data ?? []) as Fila[]).map((r) => [r.clave, {
    semanal: new Map(r.semanas.map((f, i) => [f, Number(r.valores_semana[i])])),
    meses: new Map(r.meses.map((f, i) => [f, Number(r.valores_mes[i])])),
  }]))
}

// ------------------------------------------------------------------ edición de carteras (solo el propietario, por RLS)
export type CarteraEditable = Omit<Cartera, 'id'>

/** Crea una cartera (con un número al final si el nombre ya existe) y devuelve su id. */
/** Cartera vacía con los valores por defecto (Inicio y el menú de Carteras). */
export const nuevaCartera = () => crearCartera({ nombre: 'Cartera nueva', objetivo: null, rebalanceo: 'anual', banda: 5, banda_tipo: 'puntos', revision: 'diaria', referencia: null })

export async function crearCartera(c: CarteraEditable, fondos: { isin: string; peso: number }[] = []): Promise<number> {
  for (let n = 1; n <= 20; n++) {
    const nombre = n === 1 ? c.nombre : `${c.nombre} ${n}`
    const { data, error: e } = await supabase.from('cartera').insert({ ...c, nombre }).select('id').single()
    if (e?.code === '23505') continue // nombre repetido
    error(e)
    const id = (data as { id: number }).id
    if (fondos.length) {
      const { error: sinFondos } = await supabase.from('cartera_fondo').insert(fondos.map((f) => ({ cartera_id: id, ...f })))
      if (sinFondos) await borrarCartera(id).catch(() => {}) // que no quede vacía; shortcut: sin red tampoco se puede borrar, pasar a una función de la base si ocurre
      error(sinFondos)
    }
    return id
  }
  throw new Error('Ya hay muchas carteras con ese nombre')
}

/** Guarda nombre, rebalanceo y fondos de una cartera y, si cambian los pesos, lo anota en el historial con el motivo (en una transacción). */
export async function guardarCartera(id: number, c: CarteraEditable, fondos: { isin: string; peso: number }[], motivo: string) {
  error((await supabase.rpc('guardar_cartera', { p_id: id, p_cartera: c, p_fondos: fondos, p_cambios: [{ motivo: motivo.trim() || null }] })).error)
}

/** Índices que se pueden elegir como referencia de una cartera (todos tienen serie en referencia_serie). */
export async function indicesReferencia(): Promise<{ id: string; nombre: string; cubierto: string | null }[]> {
  const { data, error: e } = await supabase.from('indice').select('id,nombre,cubierto').order('nombre')
  error(e)
  return (data ?? []) as { id: string; nombre: string; cubierto: string | null }[]
}

/** Serie de la referencia fija de una cartera: el índice elegido o, si no hay y sale de un plan, sus índices con sus pesos.
 *  null si usa la combinada de sus fondos. */
export async function refCartera(c: Pick<Cartera, 'referencia' | 'plan_id'>): Promise<RefSerie | null> {
  if (c.referencia) return (await referenciaSeries([`indice:${c.referencia}`])).get(`indice:${c.referencia}`) ?? null
  if (!c.plan_id) return null
  const { data, error: e } = await supabase.from('plan_hueco').select('indice_id,peso').eq('plan_id', c.plan_id)
  error(e)
  const hs = (data ?? []) as { indice_id: string; peso: string }[]
  const s = await referenciaSeries(hs.map((h) => `indice:${h.indice_id}`))
  return hs.every((h) => s.has(`indice:${h.indice_id}`)) ? seriePlan(hs.map((h) => [s.get(`indice:${h.indice_id}`)!, Number(h.peso)])) : null
}

export async function elegirReferencia(id: number, referencia: string | null) {
  error((await supabase.from('cartera').update({ referencia }).eq('id', id)).error)
}

export async function enlazarPlan(id: number, plan_id: number | null) {
  error((await supabase.from('cartera').update({ plan_id }).eq('id', id)).error)
}

// ------------------------------------------------------------------ planes (solo el propietario, por RLS)
export type Hueco = { indice_id: string; peso: number }
export type Plan = { id: number; nombre: string; horizonte: number; inicial: number; aporte: number; notas: string | null; huecos: Hueco[] }

/** Los planes con sus huecos (de más a menos peso). */
export async function planes(): Promise<Plan[]> {
  const { data, error: e } = await supabase.from('plan').select('id,nombre,horizonte,inicial,aporte,notas,plan_hueco(indice_id,peso)').order('nombre')
  error(e)
  return ((data ?? []) as unknown as (Omit<Plan, 'huecos'> & { plan_hueco: { indice_id: string; peso: string }[] })[]).map(({ plan_hueco, ...p }) => ({
    ...p, inicial: Number(p.inicial), aporte: Number(p.aporte),
    huecos: plan_hueco.map((h) => ({ indice_id: h.indice_id, peso: Number(h.peso) })).sort((a, b) => b.peso - a.peso),
  }))
}

/** Plan vacío (con un número al final si el nombre ya existe); devuelve su id. */
export async function nuevoPlan(): Promise<number> {
  for (let n = 1; n <= 20; n++) {
    const { data, error: e } = await supabase.from('plan').insert({ nombre: n === 1 ? 'Plan nuevo' : `Plan nuevo ${n}` }).select('id').single()
    if (e?.code === '23505') continue
    error(e)
    return (data as { id: number }).id
  }
  throw new Error('Ya hay muchos planes con ese nombre')
}

/** Guarda los datos y los huecos de un plan en una transacción. */
export async function guardarPlan({ id, huecos, ...p }: Plan) {
  error((await supabase.rpc('guardar_plan', { p_id: id, p_plan: p, p_huecos: huecos })).error)
}

export async function borrarPlan(id: number) {
  error((await supabase.from('plan').delete().eq('id', id)).error)
}

export async function archivarCartera(id: number, archivada = true) {
  error((await supabase.from('cartera').update({ archivada }).eq('id', id)).error)
}

/** Borra una cartera que nunca se llegó a guardar (sin fondos ni historial). */
export async function borrarCartera(id: number) {
  error((await supabase.from('cartera').delete().eq('id', id)).error)
}

export type HistorialCartera = { creada: string; cambios: import('../calculo/historial').Cambio[] }
/** Cuándo se creó una cartera y sus cambios, del más antiguo al más reciente. */
export async function historialCartera(id: number): Promise<HistorialCartera | null> {
  const { data, error: e } = await supabase.from('cartera').select('creada,cartera_cambio(id,fecha,motivo,antes,despues)').eq('id', id).maybeSingle()
  error(e)
  const c = data as unknown as { creada: string; cartera_cambio: HistorialCartera['cambios'] } | null
  return c && { creada: c.creada, cambios: c.cartera_cambio.sort((a, b) => a.id - b.id) }
}

/** Quita cambios del historial; la cartera no cambia. */
export async function quitarCambios(ids: number[]) {
  error((await supabase.from('cartera_cambio').delete().in('id', ids)).error)
}

export async function nombresYDivisas(isins: string[]): Promise<{ isin: string; nombre: string; divisa: string | null }[]> {
  const { data, error: e } = await supabase.from('fondo').select('isin,nombre,divisa').in('isin', isins)
  error(e)
  return (data ?? []) as { isin: string; nombre: string; divisa: string | null }[]
}

/** Líneas de vigilancia de las descargas de los últimos 15 días (fondos/vigilancia.py), para Inicio. */
export async function vigilancia(): Promise<{ ts: string; estado: string; mensaje: string }[]> {
  const desde = new Date(Date.now() - 15 * 864e5).toISOString()
  const { data, error: e } = await supabase.from('registro_descarga').select('ts,estado,mensaje')
    .eq('fuente', 'vigilancia').gte('ts', desde).order('ts', { ascending: false }).limit(200)
  error(e)
  return (data ?? []) as { ts: string; estado: string; mensaje: string }[]
}

/** Fondos del universo y fichas guardadas en total (solo el recuento). */
export async function cuentaFondos(): Promise<{ universo: number; fichas: number }> {
  const [u, t] = await Promise.all([
    supabase.from('fondo').select('isin', { count: 'exact', head: true }).eq('en_universo', true),
    supabase.from('fondo').select('isin', { count: 'exact', head: true }),
  ])
  error(u.error); error(t.error)
  return { universo: u.count ?? 0, fichas: t.count ?? 0 }
}

/** Lo que ocupa la base (bytes) y sus 5 tablas mayores; null si no hay sesión del propietario. */
export async function tamanoBase(): Promise<{ total: number; tablas: { tabla: string; bytes: number }[] } | null> {
  const { data, error: e } = await supabase.rpc('tamano_base')
  error(e)
  return data
}

// ------------------------------------------------------------------ screener y seguimiento (fase 3)
export type FilaScreener = {
  isin: string; nombre: string; categoria: string | null; divisa: string | null; ter: number | null; srri: number | null
  gestion: 'activa' | 'indexada' | null; patrimonio_meur: number | null; fecha_lanzamiento: string | null
  myinvestor: boolean; pct: Record<string, number> | null; r5: number | null; r3: number | null
  cifras: Record<string, [number, number | null]> | null // valor y percentil: volatilidad, Sharpe, monetarios…
  fund_id?: string | null // el mismo en todas las clases de un fondo
}

// ~12 MB: en memoria para la visita (lo comparten el Screener y el cajón de candidatos) y en el navegador hasta la próxima tarea.
let universo: Promise<FilaScreener[]> | null = null
export const screener = () => (universo ??= enCache('screener-2', versionDatos, leerScreener).catch((e) => { universo = null; throw e }))

/** El universo entero con los percentiles de la nota (vista fondos.screener). */
const leerScreener = () => precalculado<FilaScreener[]>('screener')

// Solo los desgloses que usa el filtro de exposición; en caché, el mapa ya calculado (no las filas).
let expo: Promise<Record<string, ExpoFondo>> | null = null
export const exposiciones = () => (expo ??= enCache('exposicion', versionDatos, leerExposiciones).catch((e) => { expo = null; throw e }))

/** Exposición de cada fondo con composición, en % del fondo (calculo/exposicion.ts), de 1.000 en 1.000 por ISIN y no por offset, que calcula también las que se salta. */
async function leerExposiciones(): Promise<Record<string, ExpoFondo>> {
  const out: Record<string, ExpoFondo> = {}
  for (let ultimo = ''; ;) {
    const { data, error: e } = await supabase.from('composicion')
      .select('isin,activos:datos->activos,regiones:datos->regiones,sectores_rv:datos->sectores_rv,capitalizacion:datos->capitalizacion,estilo_rv:datos->estilo_rv,sectores_rf:datos->sectores_rf,calidad_rf:datos->calidad_rf,fondo(duracion_efectiva)')
      .gt('isin', ultimo).order('isin').limit(1000)
    error(e)
    const filas = (data ?? []) as unknown as ({ isin: string; fondo: { duracion_efectiva: number | null } | null } & Record<string, unknown>)[]
    for (const { isin, fondo, ...d } of filas) // los desgloses que no tiene llegan como null
      out[isin] = exposicionFondo(Object.fromEntries(Object.entries(d).filter(([, v]) => v != null)) as Composicion, fondo?.duracion_efectiva ?? null)
    if (filas.length < 1000) return out
    ultimo = filas[filas.length - 1].isin
  }
}

export type Perfil = { id: number; nombre: string; pesos: import('../calculo/nota').PesosTipo; filtros: Record<string, unknown>; modo: string }

export async function perfiles(): Promise<Perfil[]> {
  const { data, error: e } = await supabase.from('perfil_screener').select('id,nombre,pesos,filtros,modo').order('id')
  error(e)
  return (data ?? []) as Perfil[]
}

/** Guarda un perfil por su nombre (si existe, lo sustituye). */
export async function guardarPerfil(p: Omit<Perfil, 'id'>) {
  error((await supabase.from('perfil_screener').upsert(p, { onConflict: 'nombre' })).error)
}

export async function borrarPerfil(id: number) {
  error((await supabase.from('perfil_screener').delete().eq('id', id)).error)
}

export type Seguido = { isin: string; alta: string; nota: string | null }

export async function seguimiento(): Promise<Seguido[]> {
  const { data, error: e } = await supabase.from('seguimiento').select('isin,alta,nota').order('alta', { ascending: false })
  error(e)
  return (data ?? []) as Seguido[]
}

export async function seguir(isin: string, nota: string | null = null) {
  error((await supabase.from('seguimiento').upsert({ isin, nota }, { onConflict: 'isin', ignoreDuplicates: true })).error)
}

/** Notas semanales de varios fondos (13 meses como mucho por fondo), de 1.000 en 1.000. */
export async function notasDe(isins: string[]): Promise<import('../calculo/senales').NotaSemanal[]> {
  return [...(await enCacheVarios('notas', isins, versionDatos, async (faltan) => porClave(await leerNotas(faltan), (n) => n.isin))).values()].flat()
}

async function leerNotas(isins: string[]): Promise<import('../calculo/senales').NotaSemanal[]> {
  const out: import('../calculo/senales').NotaSemanal[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error: e } = await supabase.from('nota_semanal').select('isin,fecha,nota,percentil').in('isin', isins)
      .order('isin').order('fecha').range(desde, desde + 999)
    error(e)
    out.push(...((data ?? []) as { isin: string; fecha: string; nota: string; percentil: string | null }[])
      .map((r) => ({ ...r, nota: Number(r.nota), percentil: r.percentil == null ? null : Number(r.percentil) })))
    if ((data ?? []).length < 1000) return out
  }
}

type FondoSeguido = Pick<Fondo, 'nombre' | 'categoria' | 'ter' | 'divisa' | 'gestion' | 'srri' | 'fund_id' | 'patrimonio_meur'>

/** Fondos en seguimiento con su ficha y si se pueden comprar en MyInvestor (catálogo, clase abierta). */
export async function seguidos(): Promise<(Seguido & { fondo: FondoSeguido; myinvestor: boolean })[]> {
  const { data, error: e } = await supabase.from('seguimiento').select('isin,alta,nota,fondo(nombre,categoria,ter,divisa,gestion,srri,fund_id,patrimonio_meur)').order('alta', { ascending: false })
  error(e)
  const filas = (data ?? []) as unknown as (Seguido & { fondo: FondoSeguido })[]
  const en = await enMyinvestor(filas.map((f) => f.isin))
  return filas.map((f) => ({ ...f, myinvestor: en.has(f.isin) }))
}

export async function cambiarNotaSeguimiento(isin: string, nota: string | null) {
  error((await supabase.from('seguimiento').update({ nota }).eq('isin', isin)).error)
}

/** Al momento y con «Deshacer», que lo devuelve con su nota y su fecha de alta: `alVolver` lo pone otra vez en la pantalla. */
export async function dejarDeSeguir(isin: string, alVolver: (s: Seguido) => void) {
  const { data, error: e } = await supabase.from('seguimiento').delete().eq('isin', isin).select('isin,alta,nota').maybeSingle()
  error(e)
  const s = data as Seguido | null, donde = location.hash
  if (s) avisar({ texto: 'Has dejado de seguirlo', deshacer: async () => {
    error((await supabase.from('seguimiento').upsert(s, { onConflict: 'isin' })).error)
    if (location.hash === donde) alVolver(s)
    else location.reload() // en otra pantalla ya no se puede poner en su sitio: se lee de nuevo
  } })
}

export type Fiabilidad = {
  origen: 'publicada' | 'reconstruida'; semanas: number; grupo: string; quintil: number; fotos: number; n: number; sin_dato: number
  bate: number | null; exceso: number | null; caida: number | null
}
/** Cómo les fue después a los fondos según su nota (media de las fotos, fondos/fiabilidad.py) y la fecha de la primera foto publicada. */
export async function fiabilidadNota(): Promise<{ filas: Fiabilidad[]; primeraFoto: string | null }> {
  const [f, n] = await Promise.all([
    supabase.from('nota_fiabilidad_media').select('*'),
    supabase.from('nota_foto').select('fecha').order('fecha').limit(1),
  ])
  error(f.error)
  error(n.error)
  return { filas: (f.data ?? []) as Fiabilidad[], primeraFoto: (n.data?.[0]?.fecha as string | undefined) ?? null }
}

/** Umbrales de las señales (tabla ajuste). */
export async function umbrales(): Promise<{ clave: string; valor: number; descripcion: string }[]> {
  const { data, error: e } = await supabase.from('ajuste').select('clave,valor,descripcion').order('clave')
  error(e)
  return ((data ?? []) as { clave: string; valor: string; descripcion: string }[]).map((r) => ({ ...r, valor: Number(r.valor) }))
}

/** Crea el umbral si aún no está en la tabla. */
export async function guardarUmbral(clave: string, valor: number, descripcion: string) {
  error((await supabase.from('ajuste').upsert({ clave, valor, descripcion })).error)
}

/** Fondos de unas categorías con su nota de la última semana guardada (para comparar y buscar alternativas). */
export async function pares(categorias: string[]): Promise<import('../calculo/senales').Par[]> {
  return [...(await enCacheVarios('pares', categorias, versionDatos, async (faltan) => {
    const { data, error: e } = await supabase.rpc('pares', { p_categorias: faltan })
    error(e)
    return porClave(data as import('../calculo/senales').Par[], (p) => p.categoria!)
  })).values()].flat()
}

/** De unos ISIN, los que se pueden comprar en MyInvestor (catálogo, clase abierta). */
export async function enMyinvestor(isins: string[]): Promise<Set<string>> {
  const catalogo = await enCache('myinvestor', versionDatos, leerCatalogo)
  return new Set(isins.filter((i) => catalogo.has(i)))
}

/** Los ISIN del catálogo de MyInvestor (unos 2.500, clases abiertas), de 1.000 en 1.000. */
async function leerCatalogo(): Promise<Set<string>> {
  const out = new Set<string>()
  for (let desde = 0; ; desde += 1000) {
    const { data, error: e } = await supabase.from('myinvestor').select('isin').eq('abierto', true).order('isin').range(desde, desde + 999)
    error(e)
    for (const r of (data ?? []) as { isin: string }[]) out.add(r.isin)
    if ((data ?? []).length < 1000) return out
  }
}

/** Percentil de diversificación de cada fondo frente a una cartera y con qué fondos de ella se calculó. */
export async function diversificacion(carteraId: number): Promise<{ percentiles: Map<string, number>; base: { isins: string[]; calculada_en: string } | null }> {
  const percentiles = new Map<string, number>()
  for (let desde = 0; ; desde += 1000) {
    const { data, error: e } = await supabase.from('diversificacion').select('isin,percentil').eq('cartera_id', carteraId)
      .not('percentil', 'is', null).order('isin').range(desde, desde + 999)
    error(e)
    for (const r of (data ?? []) as { isin: string; percentil: string }[]) percentiles.set(r.isin, Number(r.percentil))
    if ((data ?? []).length < 1000) break
  }
  return { percentiles, base: await baseDiversificacion(carteraId) }
}

/** Correlación y percentil de diversificación de unos fondos frente a todas las carteras (los que están fuera del universo no tienen). */
export async function diversificacionDe(isins: string[]): Promise<import('../calculo/encaje').Diversificacion[]> {
  if (!isins.length) return []
  const { data, error: e } = await supabase.from('diversificacion').select('cartera_id,isin,correlacion,percentil').in('isin', isins).limit(1000)
  error(e)
  return ((data ?? []) as { cartera_id: number; isin: string; correlacion: string; percentil: string | null }[])
    .map((r) => ({ ...r, correlacion: Number(r.correlacion), percentil: r.percentil == null ? null : Number(r.percentil) }))
}

/** Con qué fondos de una cartera se calculó su diversificación, y cuándo. */
export async function baseDiversificacion(carteraId: number): Promise<{ isins: string[]; calculada_en: string } | null> {
  const { data, error: e } = await supabase.from('diversificacion_base').select('isins,calculada_en').eq('cartera_id', carteraId).maybeSingle()
  error(e)
  return data as { isins: string[]; calculada_en: string } | null
}

export type Mejora = {
  sale: string; entra: string; sharpe_3a: number; sharpe_5a: number | null; rentabilidad_3a: number; volatilidad_3a: number; caida_3a: number
  misma_categoria: boolean; myinvestor: boolean; fondo: Pick<Fondo, 'nombre' | 'categoria' | 'ter'>
}
/** Fondos que mejorarían la cartera en lugar de uno de los suyos (los calcula `metricas`), de mejor a peor en cada hueco, y con
 *  qué fondos y pesos se calcularon. */
export async function mejoras(carteraId: number): Promise<{ filas: Mejora[]; base: { isins: string[]; pesos: number[] | null; calculada_en: string } | null }> {
  const [m, b] = await Promise.all([
    supabase.from('cartera_mejora').select('sale,entra,sharpe_3a,sharpe_5a,rentabilidad_3a,volatilidad_3a,caida_3a,misma_categoria,myinvestor,fondo!cartera_mejora_entra_fkey(nombre,categoria,ter)')
      .eq('cartera_id', carteraId).order('orden').order('sale').limit(1000),
    supabase.from('diversificacion_base').select('isins,pesos,calculada_en').eq('cartera_id', carteraId).maybeSingle(),
  ])
  error(m.error)
  error(b.error)
  return { filas: (m.data ?? []) as unknown as Mejora[], base: b.data as { isins: string[]; pesos: number[] | null; calculada_en: string } | null }
}

/** Aviso si la diversificación de una cartera se calculó con otros fondos de los que tiene ahora (null si está al día). */
export function avisoDiversificacion(base: { isins: string[]; calculada_en: string } | null, isins: string[]): string | null {
  const ahora = [...isins].sort().join()
  if (base && base.isins.join() === ahora) return null
  return base
    ? `La cartera ha cambiado desde el ${new Date(base.calculada_en).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}: la diversificación del screener todavía usa sus fondos de entonces y se recalcula en la próxima descarga diaria (o lanzando «metricas» a mano).`
    : 'La diversificación de esta cartera aún no se ha calculado: estará tras la próxima descarga diaria (o lanzando «metricas» a mano).'
}

// ------------------------------------------------------------------ ficha: categoría, gestión, patrimonio y novedades
export type Distribucion = Map<string, { n: number; cuantiles: number[] }> // clave 'ventana|nombre'; cuantiles 10, 25, 50, 75, 90
/** Sector (en español) de unas acciones según los demás fondos que las tienen, para los fondos cuyas posiciones no lo traen. */
export async function sectoresAcciones(isins: string[]): Promise<Record<string, string>> {
  const { data, error: e } = await supabase.rpc('sectores_acciones', { p_isins: isins })
  error(e)
  return Object.fromEntries(((data ?? []) as { isin: string; sector: string }[]).map((r) => [r.isin, SECTOR_POSICION[r.sector] ?? r.sector]))
}

/** Cómo se reparte cada métrica en una categoría (una clase por fondo, como los percentiles). */
export const distribucion = (categoria: string): Promise<Distribucion> => enCache(`distribucion|${categoria}`, versionDatos, async () => {
  const { data, error: e } = await supabase.rpc('distribucion_categoria', { p_categoria: categoria })
  error(e)
  return new Map(((data ?? []) as { ventana: string; nombre: string; n: number; cuantiles: (string | number)[] }[])
    .map((r) => [`${r.ventana}|${r.nombre}`, { n: r.n, cuantiles: r.cuantiles.map(Number) }]))
})

export type FondoCategoria = { isin: string; nombre: string; valores: Map<string, number>; myinvestor: boolean } // clave 'ventana|nombre'; myinvestor: alguna clase del fondo se vende allí
/** Métricas de un plazo (y las históricas) de los fondos de una categoría, una clase por fondo (`unaClasePorFondo`). */
export async function metricasCategoria(categoria: string, ventana: string, propio: string): Promise<FondoCategoria[]> {
  const { data, error: e } = await supabase.from('fondo').select('isin,nombre,fund_id,distribucion,ter')
    .eq('en_universo', true).eq('categoria', categoria).limit(2000)
  error(e)
  const todas = ((data ?? []) as Fondo[]).map((f) => ({ ...f, ter: f.ter == null ? null : Number(f.ter) }))
  const clases = unaClasePorFondo(todas, propio)
  const vendidas = enMyinvestor(todas.map((f) => f.isin))
  const valores = new Map(clases.map((c) => [c.isin, new Map<string, number>()]))
  for (let desde = 0; ; desde += 1000) {
    const { data: filas, error: e2 } = await supabase.from('metrica').select('isin,ventana,nombre,valor').in('isin', [...valores.keys()])
      .in('ventana', [ventana, 'hist']).order('isin').order('ventana').order('nombre').range(desde, desde + 999)
    error(e2)
    for (const r of (filas ?? []) as { isin: string; ventana: string; nombre: string; valor: number }[])
      valores.get(r.isin)?.set(`${r.ventana}|${r.nombre}`, Number(r.valor))
    if ((filas ?? []).length < 1000) break
  }
  const mi = await vendidas
  const conMi = new Set(todas.filter((f) => mi.has(f.isin)).map((f) => f.fund_id ?? f.isin))
  return clases.map((c) => ({ isin: c.isin, nombre: c.nombre, valores: valores.get(c.isin)!, myinvestor: conMi.has(c.fund_id ?? c.isin) }))
}

export type CambioGestor = { isin: string; fecha: string; entran: string[]; salen: string[]; salen_desde: (string | null)[] }
/** Cambios en el equipo gestor de unos fondos, desde una fecha (los más recientes primero). */
export async function cambiosGestor(isins: string[], desde = '1900-01-01'): Promise<CambioGestor[]> {
  if (!isins.length) return []
  const { data, error: e } = await supabase.from('cambio_gestor').select('fecha,entran,salen,salen_desde,fondo!inner(isin)')
    .in('fondo.isin', isins).gte('fecha', desde).order('fecha', { ascending: false })
  error(e)
  return ((data ?? []) as unknown as (Omit<CambioGestor, 'isin'> & { fondo: { isin: string } })[]).map(({ fondo, ...c }) => ({ ...c, isin: fondo.isin }))
}

/** Patrimonio del fondo guardado cada domingo que cambia (millones de euros). */
export async function historialPatrimonio(isin: string): Promise<Punto[]> {
  const { data, error: e } = await supabase.from('historial_patrimonio').select('fecha,patrimonio_meur,fondo!inner(isin)')
    .eq('fondo.isin', isin).order('fecha')
  error(e)
  return ((data ?? []) as unknown as { fecha: string; patrimonio_meur: string }[]).map((r) => ({ fecha: r.fecha, valor: Number(r.patrimonio_meur) }))
}

/** TIR (%) y duración modificada (años) de cada cartera publicada de un fondo de renta fija, de la más antigua a la última. */
export type HistorialRf = { fecha: string; tir: number | null; duracion: number | null }
export async function historialRf(isin: string): Promise<HistorialRf[]> {
  const { data, error: e } = await supabase.from('historial_rf').select('fecha_cartera,tir,duracion,fondo!inner(isin)')
    .eq('fondo.isin', isin).order('fecha_cartera')
  error(e)
  const num = (x: string | null) => (x == null ? null : Number(x))
  return ((data ?? []) as unknown as { fecha_cartera: string; tir: string | null; duracion: string | null }[])
    .map((r) => ({ fecha: r.fecha_cartera, tir: num(r.tir), duracion: num(r.duracion) }))
}

/** Lo que necesitan las novedades de unos fondos: ficha, flujo a 3 meses y cambios de gestor desde una fecha. */
export async function datosNovedades(isins: string[], desde: string): Promise<import('../calculo/novedades').FondoNovedades[]> {
  if (!isins.length) return []
  const [fichas, flujos, cambios] = await Promise.all([
    supabase.from('fondo').select('isin,nombre,patrimonio_meur').in('isin', isins),
    metricasDe(isins),
    cambiosGestor(isins, desde),
  ])
  error(fichas.error)
  const flujo = (isin: string, nombre: string) => {
    const x = flujos.find((r) => r.isin === isin && r.ventana === '3m' && r.nombre === nombre)
    return x ? Number(x.valor) : null
  }
  return ((fichas.data ?? []) as { isin: string; nombre: string; patrimonio_meur: string | null }[]).map((f) => ({
    isin: f.isin, nombre: f.nombre, patrimonio: f.patrimonio_meur == null ? null : Number(f.patrimonio_meur),
    flujo3m: flujo(f.isin, 'flujo'), flujoPct3m: flujo(f.isin, 'flujo_pct'), cambios: cambios.filter((c) => c.isin === f.isin),
  }))
}
