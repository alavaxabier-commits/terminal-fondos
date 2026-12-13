import { useEffect, useMemo, useState } from 'react'
import { cifra, colorPercentil, fecha, hoy, millones, pct } from '../calculo/formato'
import Percentil from '../componentes/Percentil'
import { anosDeMeses, rendMeses, type Metricas } from '../calculo/metricas'
import { AnoAno } from '../componentes/EstadisticasCartera'
import type { Composicion } from '../calculo/exposicion'
import { BLOQUES, bloques, grupoPesos, PESOS_TIPO_DEFECTO, pesosEfectivos, queMide, type Bloque } from '../calculo/nota'
import { evolucion, type NotaSemanal } from '../calculo/senales'
import { cubierta } from '../calculo/screener'
import { base100, combinar, haceAnos, inicioComun, sinGastos, type Punto } from '../calculo/series'
import Exposicion from '../componentes/Exposicion'
import Franja from '../componentes/Franja'
import Grafico from '../componentes/Grafico'
import Moviles from '../componentes/Moviles'
import Caidas from '../componentes/Caidas'
import { NombreBloque } from '../componentes/TablaNota'
import Tarjeta from '../componentes/Tarjeta'
import { escribiendo } from '../componentes/teclas'
import { alternar, MAX_BANDEJA, useBandeja } from '../datos/bandeja'
import * as q from '../datos/consultas'
import { serieEur } from '../datos/series'
import Cargando from '../componentes/Cargando'
import ListaNovedades from '../componentes/ListaNovedades'
import EnCategoria from '../componentes/EnCategoria'
import { novedades, umbralesNovedades } from '../calculo/novedades'
import Fallo from '../componentes/Fallo'

type Datos = {
  fondo: q.Fondo
  ref: q.Referencia
  serie: Punto[]
  serieRef: Punto[]
  refAnos: Metricas | null // años naturales de la referencia (referencia_serie, como en las carteras)
  metricas: q.Metrica[]
  comp: { datos: Composicion; fecha_cartera: string | null } | null
  notas: NotaSemanal[]
  clases: q.Fondo[]
  myinvestor: Set<string>
  carteras: { id: number; nombre: string; peso: number }[]
  seguido: boolean
  cambios: q.CambioGestor[]
  patrimonio: Punto[]
  dist: q.Distribucion | null
  umbrales: { clave: string; valor: number }[]
  documentos: q.Documentos | null
}

const DOCUMENTOS: [keyof q.Documentos, string][] = [['folleto', 'Folleto o KID'], ['semestral', 'Informe semestral'], ['memoria', 'Memoria']]

const RANGOS = [['1a', 1], ['3a', 3], ['5a', 5], ['10a', 10]] as const
const PESTANAS = ['resumen', 'métricas', 'exposición', 'fondo', 'clases'] as const
type Pestana = (typeof PESTANAS)[number]

/** Serie del índice de referencia: su sustituto con su TER devuelto (índice puro) o la combinación de sus componentes. */
async function serieIndice(ind: q.Indice | null): Promise<Punto[]> {
  if (!ind) return []
  if (ind.proxy_isin) {
    const proxy = await q.fondo(ind.proxy_isin)
    return sinGastos(await serieEur(ind.proxy_isin, proxy?.divisa ?? null), proxy?.ter)
  }
  if (ind.componentes?.length) {
    const comps = await q.indices(ind.componentes.map((c) => c.id))
    const series = await Promise.all(
      ind.componentes.map(async (c) => ({ serie: await serieIndice(comps.find((x) => x.id === c.id) ?? null), peso: c.peso })),
    )
    return combinar(series)
  }
  return []
}

async function cargar(isin: string): Promise<Datos | null> {
  const fondo = await q.fondo(isin)
  if (!fondo) return null
  const ref = await q.referencia(fondo)
  const clave = ref.metodo === 'indice' && ref.indice ? `indice:${ref.indice.id}` : ref.metodo === 'media_categoria' ? `media:${fondo.categoria}` : null
  const [refs, serie, serieRef, metricas, comps, notas, clases, carteras, seguidos, cambios, patrimonio, dist, umbrales, documentos] = await Promise.all([
    clave ? q.referenciaSeries([clave]) : Promise.resolve(null), serieEur(isin, fondo.divisa), serieIndice(ref.indice), q.metricas(isin), q.composiciones([isin]), q.notasDe([isin]),
    fondo.fund_id ? q.clases(fondo.fund_id) : Promise.resolve([]), q.carterasDe(isin), q.seguimiento(),
    q.cambiosGestor([isin]), q.historialPatrimonio(isin), fondo.en_universo && fondo.categoria ? q.distribucion(fondo.categoria) : Promise.resolve(null),
    q.umbrales(), q.documentos(isin),
  ])
  const myinvestor = await q.enMyinvestor([isin, ...clases.map((c) => c.isin)])
  const meses = clave ? refs?.get(clave)?.meses : undefined
  const refAnos = meses ? anosDeMeses(rendMeses(meses), hoy()) : null
  return { fondo, ref, serie, serieRef, refAnos, metricas, comp: comps[0] ?? null, notas, clases, myinvestor, carteras,
           seguido: seguidos.some((x) => x.isin === isin), cambios, patrimonio, dist, umbrales, documentos }
}

export const FILAS: [string, string, (v: number) => string][] = [
  ['rentabilidad', 'Rentabilidad anualizada', (v) => pct(v)],
  ['volatilidad', 'Volatilidad', (v) => pct(v, 1, false)],
  ['max_caida', 'Máxima caída', (v) => pct(v)],
  ['sharpe', 'Sharpe', (v) => cifra(v)],
  ['sortino', 'Sortino', (v) => cifra(v)],
  ['alfa', 'Alfa', (v) => pct(v)],
  ['beta', 'Beta', (v) => cifra(v)],
  ['tracking_error', 'Tracking error', (v) => pct(v, 1, false)],
  ['ratio_informacion', 'Ratio de información', (v) => cifra(v)],
  ['diferencia_seguimiento', 'Diferencia de seguimiento', (v) => pct(v)],
  ['volatilidad_mensual', 'Volatilidad (mensual)', (v) => pct(v, 1, false)],
  ['sharpe_mensual', 'Sharpe (mensual)', (v) => cifra(v)],
  ['captura_alcista', 'Captura alcista', (v) => cifra(v, 0)],
  ['captura_bajista', 'Captura bajista', (v) => cifra(v, 0)],
  ['r2', 'R²', (v) => cifra(v, 0)],
  ['acumulada', 'Rentabilidad acumulada', (v) => pct(v)],
]

/** Cuartil en la categoría a partir del percentil (100 = mejor): 1 es el mejor cuarto. */
export const cuartil = (p: number) => (p >= 75 ? 1 : p >= 50 ? 2 : p >= 25 ? 3 : 4)
// Mismo lenguaje que el mapa de métricas: texto verde azulado el mejor cuarto, coral el peor, neutro en medio. El número va siempre escrito.
function Cuartil({ p }: { p: number | null | undefined }) {
  if (p == null) return <span className="text-suave">—</span>
  return <span title={`Percentil ${Math.round(p)} en su categoría`} className={`inline-grid h-5 w-full max-w-9 place-items-center rounded-sm text-[11px] font-medium ${colorPercentil(p)}`}>
    {cuartil(p)}<span className="sr-only">.º cuartil, percentil {Math.round(p)}</span></span>
}
export const Pastilla = ({ children, className = '' }: { children: React.ReactNode; className?: string }) =>
  <span className={`rounded-sm bg-borde/50 px-2.5 py-0.5 text-[12px] ${className}`}>{children}</span>

/** Métricas de la pestaña, agrupadas por lo que miden, con una línea que explica cada una (claves de FILAS). */
export const GRUPOS: [string, string, [string, string][]][] = [
  ['Rentabilidad', 'Lo que ha ganado.', [
    ['rentabilidad', 'De media al año.'],
    ['acumulada', 'En todo el periodo.'],
  ]],
  ['Riesgo', 'Cuánto se mueve y cuánto puede caer. Menos es mejor.', [
    ['volatilidad', 'Cuánto oscila su valor, en % al año.'],
    ['max_caida', 'La peor bajada desde un máximo.'],
    ['volatilidad_mensual', 'Igual, con datos mensuales (como Morningstar).'],
  ]],
  ['Rentabilidad por riesgo', 'Lo que gana por cada unidad de riesgo. Más es mejor.', [
    ['sharpe', 'Lo que gana por encima del €STR, dividido entre la volatilidad.'],
    ['sortino', 'Como el Sharpe, pero solo cuenta las bajadas.'],
    ['sharpe_mensual', 'Igual, con datos mensuales (como Morningstar).'],
  ]],
  ['Frente a su referencia', 'Cómo se comporta comparado con su índice.', [
    ['diferencia_seguimiento', 'Lo que gana o pierde al año frente al índice (en un indexado, lo que cuesta de verdad).'],
    ['alfa', 'Lo que gana de más, descontando lo que se mueve con el índice.'],
    ['beta', 'Cuánto se mueve cuando se mueve el índice (1 = lo mismo).'],
    ['r2', 'Cuánto se parece su movimiento al del índice (100 = igual).'],
    ['tracking_error', 'Cuánto se separa del índice, en % al año.'],
    ['ratio_informacion', 'Lo que gana de más por cada unidad de separación.'],
    ['captura_alcista', 'Qué parte de las subidas del índice recoge (100 = todas).'],
    ['captura_bajista', 'Qué parte de las bajadas del índice sufre (menos es mejor).'],
  ]],
]

/** Franjas del resumen bajo el gráfico, con su percentil: rentabilidades y, debajo, riesgo y referencia a 3 años
 *  (etiqueta, ventana|métrica, formato, color por signo). El resto de cifras está en Métricas. */
type Celda = [string, string, (v: number) => string, boolean]
const FRANJAS: Celda[][] = [
  [['Este año', 'ytd|rentabilidad', (v) => pct(v), true], ['1 año', '1a|rentabilidad', (v) => pct(v), true], ['3 años, anual', '3a|rentabilidad', (v) => pct(v), true],
   ['5 años, anual', '5a|rentabilidad', (v) => pct(v), true], ['10 años, anual', '10a|rentabilidad', (v) => pct(v), true]],
  [['Volatilidad, 3 años', '3a|volatilidad', (v) => pct(v, 1, false), false], ['Sharpe, 3 años', '3a|sharpe', (v) => cifra(v), false],
   ['Caída máxima, 3 años', '3a|max_caida', (v) => pct(v), false], ['Frente a la ref., 3 años', '3a|diferencia_seguimiento', (v) => pct(v), true],
   ['Consistencia', 'hist|consistencia', (v) => `${cifra(v, 0)} %`, false]],
]

export default function Ficha({ isin }: { isin: string }) {
  const [datos, setDatos] = useState<Datos | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [rango, setRango] = useState<number>(5)
  const [seguido, setSeguido] = useState(false)
  const [pestana, setPestana] = useState<Pestana>('resumen')
  const [abierto, setAbierto] = useState<Bloque | null>(null) // bloque de la nota con su explicación a la vista
  const bandeja = useBandeja()

  useEffect(() => {
    cargar(isin).then((d) => { setDatos(d); setSeguido(d?.seguido ?? false) }).catch((e: Error) => setError(e.message))
  }, [isin])

  // la pestaña de clases solo si hay más de una; ← y → cambian de pestaña (los números ya son atajos de pantalla)
  const pestanas = PESTANAS.filter((p) => p !== 'clases' || (datos?.clases.length ?? 0) > 1)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (escribiendo(e) || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
      const i = pestanas.indexOf(pestana) + (e.key === 'ArrowRight' ? 1 : -1)
      if (pestanas[i]) setPestana(pestanas[i])
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  })

  const m = useMemo(() => {
    const out = new Map<string, q.Metrica>()
    for (const x of datos?.metricas ?? []) out.set(`${x.ventana}|${x.nombre}`, x)
    return out
  }, [datos])

  const lineas = useMemo(() => {
    if (!datos?.serie.length) return []
    const ultima = datos.serie.at(-1)!.fecha
    const desde = inicioComun([datos.serie, datos.serieRef], haceAnos(ultima, rango))
    const out = [{ nombre: 'Fondo', serie: base100(datos.serie, desde), color: 'acento' }]
    if (datos.serieRef.length) out.push({ nombre: datos.ref.indice?.nombre ?? 'Índice', serie: base100(datos.serieRef, desde), color: 'suave' })
    return out
  }, [datos, rango])

  // rentabilidad móvil con las series enteras (no las del periodo del gráfico de arriba)
  const movilesFicha = useMemo(() => !datos?.serie.length ? [] : [{ nombre: 'Fondo', serie: datos.serie, color: 'acento' },
    ...(datos.serieRef.length ? [{ nombre: datos.ref.indice?.nombre ?? 'Índice', serie: datos.serieRef, color: 'suave' }] : [])], [datos])

  if (error) return <Fallo>No se ha podido cargar el fondo: {error}</Fallo>
  if (datos === undefined) return <Cargando pagina texto={`Cargando ${isin}…`} />
  if (datos === null) return <p className="text-suave">No hay ningún fondo con ISIN {isin}.</p>

  const { fondo: f, ref } = datos
  const pctFondo = Object.fromEntries(datos.metricas.filter((x) => x.percentil != null).map((x) => [`${x.ventana}|${x.nombre}`, x.percentil!]))
  const b = bloques(pctFondo)
  const grupo = grupoPesos(f.categoria, f.gestion === 'indexada')
  const pesos = b ? pesosEfectivos(b.bloques, PESOS_TIPO_DEFECTO[grupo]) : {}
  const queMideBloque = queMide(grupo)
  const e = evolucion(datos.notas)
  const seguir = () => q.seguir(f.isin).then(() => setSeguido(true)).catch((x: Error) => setError(x.message))
  const anos = [...new Set((datos.metricas ?? []).filter((x) => /^\d{4}$/.test(x.ventana)).map((x) => x.ventana))].sort().reverse()
  const recup = m.get('10a|recuperacion_semanas')?.valor
  const plazoCaida = ['10a', '5a', '3a', '1a'].find((v) => m.has(`${v}|max_caida`))
  const doce = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10)
  const nov = novedades([{ isin: f.isin, nombre: f.nombre, patrimonio: f.patrimonio_meur == null ? null : Number(f.patrimonio_meur),
    flujo3m: m.get('3m|flujo')?.valor ?? null, flujoPct3m: m.get('3m|flujo_pct')?.valor ?? null, cambios: datos.cambios.filter((c) => c.fecha >= doce) }],
    umbralesNovedades(datos.umbrales))
  const textoRef = ref.metodo === 'indice' ? ref.indice?.nombre : ref.metodo === 'media_categoria' ? 'media de su categoría' : 'sin referencia'

  const enBandeja = bandeja.some((x) => x.isin === f.isin)
  const llena = !enBandeja && bandeja.length >= MAX_BANDEJA
  const ultimo = datos.serie.at(-1)
  // rentabilidad del periodo del gráfico: último valor en base 100 − 100 (fondo y referencia)
  const rendPeriodo = (i: number) => { const v = lineas[i]?.serie.at(-1)?.valor; return v == null ? null : v / 100 - 1 }
  const rendFondo = rendPeriodo(0), rendRef = rendPeriodo(1)
  // si la serie empieza después del periodo pedido (fondo joven o referencia corta), se dice desde cuándo
  const inicio = lineas[0]?.serie[0]?.fecha
  const plazo = !inicio || !ultimo || Date.parse(inicio) - Date.parse(haceAnos(ultimo.fecha, rango)) < 10 * 864e5
    ? `en ${rango === 1 ? '1 año' : `${rango} años`}` : `desde el ${fecha(inicio)}`
  const desdeHist = f.fecha_lanzamiento ?? datos.serie[0]?.fecha
  const anosHist = desdeHist ? Math.floor((Date.now() - Date.parse(desdeHist)) / (365.25 * 864e5)) : null
  const ytd = m.get('ytd|rentabilidad')?.valor ?? null
  const tono = (v: number | null) => (v == null ? 'text-suave' : v >= 0 ? 'text-sube' : 'text-baja')
  const ultimosAnos = [...anos].reverse().slice(-10) // los 10 últimos años naturales, del más antiguo al más reciente
  const pieP = (p: number | null | undefined) => (p == null ? 'sin percentil' : <Percentil p={p} className="text-[12px]" />)

  const ter = m.get('hoy|ter')
  // datos fijos del fondo en la columna; duración y calidad solo si los tiene (renta fija)
  const datosFondo: [string, React.ReactNode][] = [
    ['Gestora', f.gestora ?? '—'],
    ['Categoría', f.categoria ?? 'sin categoría'],
    ['Referencia', textoRef ?? '—'],
    ['Gestión', f.gestion === 'indexada' ? 'indexada' : f.gestion ? 'activa' : '—'],
    ['Clase', [f.distribucion == null ? null : f.distribucion ? 'reparte dividendos' : 'acumulación', `${f.divisa ?? ''}${cubierta(f.nombre) ? ' cubierta' : ''}`].filter(Boolean).join(' · ')],
    ['Historia', anosHist == null ? '—' : `${anosHist < 1 ? 'menos de 1 año' : `${anosHist} años`} · desde ${fecha(desdeHist)}`],
    ['Patrimonio', f.patrimonio_meur == null ? '—' : millones(Number(f.patrimonio_meur))],
    ['Gastos (TER)', ter ? <>{cifra(ter.valor)} % {ter.percentil != null && <Percentil p={ter.percentil} />}</> : f.ter == null ? '—' : `${cifra(Number(f.ter))} %`],
    ['Inversión mínima', f.inversion_minima == null ? '—' : `${cifra(Number(f.inversion_minima), 0)} ${f.divisa ?? ''}`],
    ...(f.duracion_efectiva != null || f.calidad_media ? [
      ['Duración efectiva', f.duracion_efectiva == null ? '—' : `${cifra(Number(f.duracion_efectiva), 1)} años`],
      ['Calidad media', f.calidad_media ?? '—'],
    ] as [string, React.ReactNode][] : []),
    ['Riesgo (SRRI)', f.srri == null ? '—' : (
      <span className="flex gap-0.5" aria-label={`${f.srri} de 7`}>
        {[1, 2, 3, 4, 5, 6, 7].map((i) => <i key={i} aria-hidden="true" className={`grid h-4 w-4 place-items-center text-[10px] not-italic ${i === Number(f.srri) ? 'bg-acento text-sobre-acento' : 'bg-borde/60 text-suave'}`}>{i}</i>)}
      </span>)],
    ...(datos.documentos ? [['Documentos', (
      <span className="flex flex-wrap justify-end gap-x-3">
        {DOCUMENTOS.filter(([k]) => datos.documentos?.[k]).map(([k, t]) => (
          <a key={k} href={datos.documentos![k]} target="_blank" rel="noopener noreferrer" className="underline decoration-borde underline-offset-2 hover:text-acento">{t}</a>))}
      </span>)]] as [string, React.ReactNode][] : []),
  ]

  // en el resumen va en la columna (en el móvil, al final, para no empujar el gráfico hacia abajo); en la pestaña Fondo, junto a la gestión
  const fichaFondo = (clase: string) => (
    <Tarjeta titulo="El fondo" className={clase}>
      <dl className="text-[13px]">
        {datosFondo.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 border-t border-borde py-1 first:border-t-0">
            <dt className="shrink-0 text-suave">{k}</dt><dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </Tarjeta>
  )

  return (
    <article className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-3xl! sm:text-4xl!">{f.nombre}</h1>
          <p className="text-[13px] text-suave"><span className="font-mono">{f.isin}</span> · {f.categoria ?? 'sin categoría'}
            {!f.en_universo && <span className="text-aviso"> · fuera del universo: sin nota ni percentiles</span>}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => alternar({ isin: f.isin, nombre: f.nombre })} disabled={llena} aria-pressed={enBandeja}
            title={llena ? `Como mucho ${MAX_BANDEJA} fondos en el comparador` : undefined}
            className={`boton ${enBandeja ? 'text-acento' : 'text-texto'}`}>{enBandeja ? '− Comparar' : '+ Comparar'}</button>
          <button onClick={seguir} disabled={seguido}
            className="boton-pri">{seguido ? '★ Siguiendo' : '★ Seguir'}</button>
        </div>
      </header>
      {f.distribucion && (
        <p role="status" className="border border-aviso/45 bg-aviso/5 px-3 py-2 text-[13px]">
          <span className="font-semibold text-aviso">Clase de reparto:</span> el valor liquidativo baja con cada dividendo y aquí no se suma, así que su
          rentabilidad, nota y percentiles salen por debajo de lo que de verdad ha dado.
          {datos.clases.some((c) => c.distribucion === false) && <> Mira mejor la <button onClick={() => setPestana('clases')} className="text-acento hover:underline">clase de acumulación</button>.</>}
        </p>
      )}

      <div role="tablist" aria-label="Secciones de la ficha" className="flex items-end gap-0.5 overflow-x-auto border-b-2 border-regla">
        {pestanas.map((p) => (
          <button key={p} id={`pestana-${p}`} role="tab" aria-selected={pestana === p} aria-controls="panel-ficha" onClick={() => setPestana(p)}
            className={`estrecha px-3.5 pt-1.5 pb-1 text-[15px] font-bold whitespace-nowrap uppercase ${pestana === p ? 'bg-texto text-fondo' : 'bg-borde/60 text-texto hover:bg-borde'}`}>
            {p}{p === 'clases' ? ` · ${datos.clases.length}` : ''}
          </button>
        ))}
        <span className="ml-auto self-center pl-3 text-[11px] whitespace-nowrap text-suave">← → cambiar</span>
      </div>

      <div id="panel-ficha" role="tabpanel" aria-labelledby={`pestana-${pestana}`} className="space-y-5">
        {pestana === 'resumen' && (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 lg:grid-cols-[300px_minmax(0,1fr)]">
            {/* Columna del resumen: la nota y por qué, lo que pinta para ti y los datos del fondo. */}
            <aside className="space-y-5 lg:border-r lg:border-borde lg:pr-6">
            <Tarjeta titulo={`Nota${b?.solo3a ? ' · con métricas a 3 años' : ''}`}>
              {e ? (
                <>
                  <div className="flex items-end gap-3" title={`Nota de la semana del ${fecha(e.fecha)}`}>
                    <span className="cifra text-6xl leading-[0.85]">{Math.round(e.nota)}</span>
                    <span className="text-[12px] text-suave">
                      {e.percentil != null && <><Percentil p={e.percentil} className="text-[12px]" /> en su categoría</>}
                      {e.semana != null && <span className={`block ${e.semana >= 0 ? 'text-sube' : 'text-baja'}`}>{e.semana >= 0 ? '▲' : '▼'} {cifra(Math.abs(e.semana), 1)} en la semana</span>}
                    </span>
                  </div>
                  {b && (
                    <ul className="mt-3 text-[12px]">
                      {BLOQUES.filter((k) => pesos[k] != null).sort((x, y) => pesos[y]! - pesos[x]!).map((k) => {
                        const v = b.bloques[k]!
                        return (
                          <li key={k} className="border-t border-borde">
                            <div className="grid grid-cols-[8.25rem_minmax(0,1fr)_2rem] items-center gap-2.5 py-1">
                              <NombreBloque k={k} texto={queMideBloque[k]} abierto={abierto === k} alternar={() => setAbierto(abierto === k ? null : k)} className="truncate" />
                              <span aria-hidden="true" className="relative h-1.5 bg-borde/70">
                                <span className={`mueve absolute inset-y-0 left-0 ${v >= 75 ? 'bg-sube' : v < 25 ? 'bg-baja' : 'bg-suave'}`} style={{ width: `${v}%` }} />
                              </span>
                              <span className="cifra text-right">{Math.round(v)}</span>
                            </div>
                            {abierto === k && <p className="pb-1.5 text-suave">Pesa {cifra(pesos[k]! * 100, 0)} %. {queMideBloque[k]}</p>}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  <p className="mt-2 text-[11px] text-suave">Cada bloque, de 0 a 100, de más a menos peso en la nota (los de su tipo de activo, sin Diversificación). Pulsa uno para ver qué mide.</p>
                </>
              ) : <p className="text-[13px] text-suave">Sin nota: fuera del universo o con menos de 3 años.</p>}
            </Tarjeta>
            <Tarjeta titulo="Lo tuyo">
              <ul className="space-y-1 text-[13px]">
                {datos.carteras.map((c) => (
                  <li key={c.id}><a href={`#/cartera/${c.id}`} className="flex justify-between gap-3 bg-tuyo px-2 py-1 hover:text-acento">
                    <span><i aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-2.5 bg-acento" />{c.nombre}</span><span className="cifra">{cifra(c.peso, 0)} %</span></a></li>
                ))}
                <li className="text-suave">{[datos.carteras.length ? null : 'En ninguna cartera', seguido ? '★ en seguimiento' : 'No está en seguimiento',
                  datos.myinvestor.has(f.isin) ? 'en MyInvestor' : 'no está en MyInvestor'].filter(Boolean).join(' · ')}</li>
              </ul>
            </Tarjeta>
              {fichaFondo('hidden lg:block')}
            </aside>
            <div className="min-w-0 space-y-5">
            {nov.length ? (
              <section aria-label="Novedades" className="border border-aviso/45 bg-aviso/5 px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-3"><h2 className="estrecha text-[17px] font-bold uppercase tracking-[0.02em]">Novedades · 12 meses</h2>
                  <span className="text-[12px] text-suave">cambios de gestor y movimientos fuertes de patrimonio</span></div>
                <ListaNovedades lista={nov} enlace={(n) => <button onClick={() => setPestana('fondo')} className="text-acento hover:underline">{n.tipo === 'gestor' ? 'ver gestión ›' : 'ver patrimonio ›'}</button>} />
              </section>
            ) : null}
            <Tarjeta>
                <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className={`cifra text-5xl ${tono(rendFondo)}`}>{pct(rendFondo)}</span>
                      <span className="text-[14px] text-suave">{plazo}
                        {rendRef != null && <> · {lineas[1].nombre} <span className="tabular">{pct(rendRef)}</span></>}</span>
                    </div>
                    {ultimo && <p className="text-[12px] text-suave">Valor liquidativo {cifra(ultimo.valor, ultimo.valor < 100 ? 4 : 2)} € · {fecha(ultimo.fecha)}</p>}
                  </div>
                  <div role="group" aria-label="Periodo del gráfico" className="flex gap-0.5 rounded-sm bg-borde/50 p-0.5 text-[12px]">
                    {RANGOS.map(([etiqueta, n]) => (
                      <button key={etiqueta} onClick={() => setRango(n)} aria-pressed={rango === n}
                        className={`rounded-sm px-3 py-0.5 ${rango === n ? 'bg-panel text-texto ring-1 ring-borde' : 'text-suave hover:text-texto'}`}>{etiqueta.toUpperCase()}</button>
                    ))}
                  </div>
                </div>
                {lineas.length ? <Grafico lineas={lineas} /> : <p className="text-suave">Aún no hay valores descargados de este fondo.</p>}
                {ref.metodo === 'media_categoria' && <p className="text-[11px] text-suave">La media de la categoría se usa en las métricas; no se dibuja.</p>}
            </Tarjeta>
            <div className="[&>dl+dl]:border-t-0">{FRANJAS.map((fila, i) => <Franja key={i} compacta cifras={fila.map(([et, k, fmt, signo]) => {
              const x = m.get(k)
              return { etiqueta: et, valor: x ? fmt(x.valor) : '—', clase: x && signo ? tono(x.valor) : '', pie: pieP(x?.percentil) }
            })} />)}</div>
            <AnoAno metricas={Object.fromEntries([...ultimosAnos, ...(ytd != null ? ['ytd'] : [])].map((a) => [a, { rentabilidad: m.get(`${a}|rentabilidad`)!.valor }]))}
                referencia={datos.refAnos} nombre="fondo" pie={(a) => <span className="mt-0.5 w-9"><Cuartil p={m.get(`${a}|rentabilidad`)?.percentil} /></span>} />
            {fichaFondo('lg:hidden')}
            </div>
          </div>
        )}

        {pestana === 'métricas' && (
          <>
            <EnCategoria fondo={f} m={m} dist={datos.dist} />
            {movilesFicha.length > 0 && (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
                <Tarjeta titulo="Rentabilidad móvil"><Moviles lineas={movilesFicha} /></Tarjeta>
                <Caidas lineas={movilesFicha} peor={m.get(`${plazoCaida}|max_caida`)?.valor} recupera={recup} ventana={plazoCaida} />
              </div>
            )}
            {datos.notas.length > 1 && (
              <Tarjeta titulo="Nota por semana">
                <Grafico lineas={[{ nombre: 'Nota', serie: datos.notas.map((n) => ({ fecha: n.fecha, valor: n.nota })), color: 'acento' }]} alto="h-40" />
              </Tarjeta>
            )}

            {m.has('3m|rentabilidad') && (
              <Tarjeta titulo="Rendimiento reciente" extra={<span className="text-[12px] text-suave">monetario · anualizado, con la serie diaria y neto de gastos</span>}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] tabular">
                    <thead><tr className="rotulo"><th />{['Último mes', '2 meses', '3 meses'].map((t) => <th key={t} className="w-[20%] pb-1.5 pl-4 text-right font-normal">{t}</th>)}</tr></thead>
                    <tbody>
                      {([['rentabilidad', 'Lo que rinde ahora, en % anual', 'Lo ganado en ese tiempo, pasado a un año.'], ['diferencial_estr', 'Frente al €STR', 'Lo que rinde de más sobre el €STR medio de esos meses.']] as const).map(([k, et, ayuda]) => (
                        <tr key={k} className="border-t border-borde/60">
                          <td className="py-2 pr-4 text-left" title={ayuda}>{et}</td>
                          {['1m', '2m', '3m'].map((v) => {
                            const x = m.get(`${v}|${k}`)
                            return <td key={v} className="py-2 pl-4 text-right align-top">{x ? <><span className="block">{pct(x.valor, 2, k !== 'rentabilidad')}</span>{x.percentil != null && <span className="mt-1 block"><Percentil p={x.percentil} barra /></span>}</> : <span className="text-suave">—</span>}</td>
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <dl className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-8 border-t border-borde pt-3 text-[13px] sm:grid-cols-2">
                  {([['12m|meses_negativos', 'Meses negativos (12 meses)', (v: number) => cifra(v, 0)]] as const).map(([k, et, fmt]) => {
                    const x = m.get(k)
                    return (
                      <div key={k} className="grid grid-cols-[minmax(0,1fr)_5rem_minmax(0,8rem)] items-center gap-3 py-1">
                        <dt className="text-suave">{et}</dt><dd className="text-right">{x ? fmt(x.valor) : '—'}</dd>
                        <dd>{x?.percentil != null && <Percentil p={x.percentil} barra />}</dd>
                      </div>
                    )
                  })}
                </dl>
                <p className="mt-2 text-[11px] text-suave">Un mes solo es ruidoso: mira los tres plazos juntos. En clases de distribución el cupón no entra y la cifra sale baja.</p>
              </Tarjeta>
            )}
          </>
        )}

        {pestana === 'exposición' && (
          <Exposicion fondos={[{ peso: 100, nombre: f.nombre, c: datos.comp?.datos ?? null, duracion: f.duracion_efectiva, fechaCartera: datos.comp?.fecha_cartera ?? null }]} />
        )}

        {pestana === 'fondo' && (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            <div className="space-y-4">
              {fichaFondo('')}
              <Tarjeta titulo="Gestión">
                {f.gestores?.length ? (
                  <ul className="divide-y divide-borde">
                    {f.gestores.map((g) => (
                      <li key={g.nombre} className="flex items-baseline justify-between gap-4 py-2">
                        <span><span className="block font-medium">{g.nombre}</span>{g.desde && <span className="text-[12px] text-suave">desde el {fecha(g.desde)}</span>}</span>
                        {g.desde && <span className="text-right"><span className="cifra text-[22px] leading-none font-extrabold">{Math.floor((Date.now() - Date.parse(g.desde)) / (365.25 * 864e5))}</span><span className="text-[12px] text-suave"> años</span></span>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-suave">Sin equipo gestor en la ficha de Morningstar.</p>}
                <h3 className="mt-4 mb-1 rotulo">Cambios en el equipo</h3>
                {datos.cambios.length ? (
                  <dl className="divide-y divide-borde text-[13px]">
                    {datos.cambios.map((c) => (
                      <div key={c.fecha} className="flex justify-between gap-4 py-1">
                        <dt className="text-suave">{fecha(c.fecha)}</dt>
                        <dd className="text-right">{[c.entran.length && `entra ${c.entran.join(', ')}`, c.salen.length && `sale ${c.salen.join(', ')}`].filter(Boolean).join(' · ')}</dd>
                      </div>
                    ))}
                  </dl>
                ) : <p className="text-[13px] text-suave">Ningún cambio desde noviembre de 2026, cuando se empezó a registrar.</p>}
              </Tarjeta>
            </div>
            <Tarjeta titulo="Patrimonio y flujos">
              <div className="flex flex-wrap items-baseline gap-x-3"><span className="cifra text-[34px] leading-none font-extrabold">{f.patrimonio_meur == null ? '—' : `${cifra(Number(f.patrimonio_meur), 1)} M`}</span>
                <span className="text-[12px] text-suave">patrimonio del fondo (todas sus clases), en millones de euros</span></div>
              <div className="my-4 grid grid-cols-2 gap-3">
                {([['3m', 'Flujo neto, 3 meses'], ['1a', 'Flujo neto, 12 meses']] as const).map(([v, t]) => {
                  const fl = m.get(`${v}|flujo`)?.valor, pc = m.get(`${v}|flujo_pct`)?.valor
                  return (
                    <div key={v} className="border-t-2 border-regla pt-1.5">
                      <div className="text-[12px] text-suave" title="Lo que cambia el patrimonio menos lo que explica la rentabilidad del fondo.">{t}</div>
                      <div className={`cifra text-[24px] font-extrabold ${fl == null ? 'text-suave' : Number(fl) >= 0 ? 'text-sube' : 'text-baja'}`}>{fl == null ? '—' : `${Number(fl) > 0 ? '+' : ''}${cifra(Number(fl), 0)} M`}</div>
                      {pc != null && <div className="text-[12px] text-suave">{pct(Number(pc), 1)} del patrimonio</div>}
                    </div>
                  )
                })}
              </div>
              {datos.patrimonio.length > 1
                ? <Grafico lineas={[{ nombre: 'Patrimonio (M)', serie: datos.patrimonio, color: 'acento' }]} alto="h-56" />
                : <p className="text-[13px] text-suave">Aún no hay flujos: el patrimonio se guarda desde el {datos.patrimonio[0] ? fecha(datos.patrimonio[0].fecha) : '16/11/2026'}.</p>}
            </Tarjeta>
          </div>
        )}

        {pestana === 'clases' && (
          <Tarjeta titulo={`Clases del mismo fondo · ${datos.clases.length}`} extra={<span className="text-[12px] text-suave">de menor a mayor gasto</span>}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] tabular">
                <thead>
                  <tr className="border-b border-borde text-[12px] text-suave">
                    <th className="pb-1.5 text-left font-normal">Clase</th><th className="text-left font-normal">Divisa</th><th className="text-left font-normal">Dividendos</th>
                    <th className="text-right font-normal">TER</th><th className="text-right font-normal">Mínimo</th><th className="text-right font-normal">MyInvestor</th>
                  </tr>
                </thead>
                <tbody>
                  {datos.clases.map((c) => (
                    <tr key={c.isin} className={`border-b border-borde/60 ${c.isin === f.isin ? 'bg-acento/10' : ''}`}>
                      <td className="py-2 pl-2 text-left">
                        <a href={`#/fondo/${c.isin}`} className="hover:text-acento">{c.nombre}</a>
                        {c.isin === f.isin && <span className="ml-2 rounded-sm bg-acento/15 px-2 text-[11px] text-acento">esta</span>}
                        <span className="block text-[12px] text-suave"><span className="font-mono">{c.isin}</span>{c.en_universo ? '' : ' · fuera del universo'}</span>
                      </td>
                      <td>{c.divisa ?? '—'}{cubierta(c.nombre) && <span className="text-suave"> cubierta</span>}</td>
                      <td>{c.distribucion == null ? '—' : c.distribucion ? 'reparte' : 'acumula'}</td>
                      <td className="text-right">{c.ter == null ? '—' : `${cifra(Number(c.ter))} %`}</td>
                      <td className="text-right">{c.inversion_minima == null ? '—' : cifra(Number(c.inversion_minima), 0)}</td>
                      <td className="pr-2 text-right">{datos.myinvestor.has(c.isin) ? <span className="rounded-sm border border-acento/60 px-1 text-[11px] font-medium text-acento" title="Se puede comprar en MyInvestor">MI</span> : <span className="text-suave">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Tarjeta>
        )}
      </div>
    </article>
  )
}
