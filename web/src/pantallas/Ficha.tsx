import { useEffect, useMemo, useState } from 'react'
import { cifra, fecha, hoy, millones, pct } from '../calculo/formato'
import Percentil from '../componentes/Percentil'
import { anosDeMeses, rendMeses, type Metricas } from '../calculo/metricas'
import { AnoAno } from '../componentes/EstadisticasCartera'
import type { Composicion } from '../calculo/exposicion'
import { tipoActivo, BLOQUES, bloques, grupoPesos, PESOS_TIPO_DEFECTO, pesosEfectivos, queMide, type Bloque } from '../calculo/nota'
import { evolucion, type NotaSemanal } from '../calculo/senales'
import { cubierta } from '../calculo/screener'
import { base100, combinar, haceAnos, inicioComun, sinGastos, type Punto } from '../calculo/series'
import EvolucionRF from '../componentes/EvolucionRF'
import Exposicion from '../componentes/Exposicion'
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
import AnilloNota from '../componentes/AnilloNota'
import TarjetaCartera from '../componentes/TarjetaCartera'
import { SIN_CARTERA, tintas, tokenDe } from '../calculo/jornada'
import { novedades, salientes, umbralesNovedades } from '../calculo/novedades'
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
  carteras: { id: number; nombre: string; peso: number }[] // de la de más peso a la de menos
  tinta: string // la de la primera de sus carteras, o la gris
  seguido: boolean
  cambios: q.CambioGestor[]
  patrimonio: Punto[]
  historialRf: q.HistorialRf[]
  dist: q.Distribucion | null
  umbrales: { clave: string; valor: number }[]
}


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
  const [refs, serie, serieRef, metricas, comps, notas, clases, carteras, seguidos, cambios, patrimonio, historialRf, dist, umbrales, todas] = await Promise.all([
    clave ? q.referenciaSeries([clave]) : Promise.resolve(null), serieEur(isin, fondo.divisa), serieIndice(ref.indice), q.metricas(isin), q.composiciones([isin]), q.notasDe([isin]),
    fondo.fund_id ? q.clases(fondo.fund_id) : Promise.resolve([]), q.carterasDe(isin), q.seguimiento(),
    q.cambiosGestor([isin]), q.historialPatrimonio(isin), q.historialRf(isin), fondo.en_universo && fondo.categoria ? q.distribucion(fondo.categoria) : Promise.resolve(null),
    q.umbrales(), q.carteras(),
  ])
  const myinvestor = await q.enMyinvestor([isin, ...clases.map((c) => c.isin)])
  const meses = clave ? refs?.get(clave)?.meses : undefined
  const refAnos = meses ? anosDeMeses(rendMeses(meses), hoy()) : null
  carteras.sort((a, b) => b.peso - a.peso)
  const tinta = tintas(todas.map((c) => c.id)).get(carteras[0]?.id) ?? SIN_CARTERA
  return { fondo, ref, serie, serieRef, refAnos, metricas, comp: comps[0] ?? null, notas, clases, myinvestor, carteras, tinta,
           seguido: seguidos.some((x) => x.isin === isin), cambios, patrimonio, historialRf, dist, umbrales }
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

export const Pastilla = ({ children, className = '' }: { children: React.ReactNode; className?: string }) =>
  <span className={`rounded-sm bg-borde/50 px-2.5 py-0.5 text-xs ${className}`}>{children}</span>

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

/** Las cifras del resumen, con su percentil: rentabilidades y riesgo (etiqueta, ventana|métrica, formato). El resto está en Métricas. */
type Celda = [string, string, (v: number) => string]
const CIFRAS: [string, Celda[]][] = [
  ['Rentabilidad', [['Este año', 'ytd|rentabilidad', (v) => pct(v)], ['1 año', '1a|rentabilidad', (v) => pct(v)], ['3 años, anual', '3a|rentabilidad', (v) => pct(v)],
    ['5 años, anual', '5a|rentabilidad', (v) => pct(v)], ['10 años, anual', '10a|rentabilidad', (v) => pct(v)]]],
  ['Riesgo y constancia, 3 años', [['Volatilidad', '3a|volatilidad', (v) => pct(v, 1, false)], ['Sharpe', '3a|sharpe', (v) => cifra(v)],
    ['Caída máxima', '3a|max_caida', (v) => pct(v)], ['Frente a la ref.', '3a|diferencia_seguimiento', (v) => pct(v)],
    ['Consistencia', 'hist|consistencia', (v) => `${cifra(v, 0)} %`]]],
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
    const out: { nombre: string; serie: Punto[]; color: string; relleno?: boolean }[] = [{ nombre: 'Fondo', serie: base100(datos.serie, desde), color: tokenDe(datos.tinta), relleno: true }]
    if (datos.serieRef.length) out.push({ nombre: datos.ref.indice?.nombre ?? 'Índice', serie: base100(datos.serieRef, desde), color: 'suave' })
    return out
  }, [datos, rango])

  // rentabilidad móvil con las series enteras (no las del periodo del gráfico de arriba)
  const movilesFicha = useMemo(() => !datos?.serie.length ? [] : [{ nombre: 'Fondo', serie: datos.serie, color: tokenDe(datos.tinta) },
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
  const dif = rendFondo != null && rendRef != null ? rendFondo - rendRef : null
  const ultimosAnos = [...anos].reverse().slice(-10) // los 10 últimos años naturales, del más antiguo al más reciente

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
        {[1, 2, 3, 4, 5, 6, 7].map((i) => <i key={i} aria-hidden="true" className={`grid h-4 w-4 place-items-center text-xs not-italic ${i === Number(f.srri) ? 'bg-acento text-sobre-acento' : 'bg-borde/60 text-suave'}`}>{i}</i>)}
      </span>)],
    ['MyInvestor', datos.myinvestor.has(f.isin) ? 'se puede comprar' : 'no se vende'],
    ['Documentos', (
      // fundinfo tiene siempre los últimos de cada ISIN (los enlaces del catálogo de MyInvestor pueden ser de hace años)
      <a href={`https://www.fundinfo.com/es/ES-priv/fund#OFST020000=${f.isin}`} target="_blank" rel="noopener noreferrer" className="underline decoration-borde underline-offset-2 hover:text-acento">Fundinfo</a>)],
  ]

  // en el resumen, a todo el ancho; en la pestaña Fondo, en una columna junto a la gestión
  const fichaFondo = (ancha: boolean) => (
    <Tarjeta titulo="El fondo">
      <dl className={ancha ? 'grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6' : 'text-sm'}>
        {datosFondo.map(([k, v]) => (
          <div key={k} className={ancha ? 'min-w-0' : 'flex items-center justify-between gap-3 border-t border-borde py-1 first:border-t-0'}>
            <dt className={`shrink-0 text-suave ${ancha ? 'text-xs' : ''}`}>{k}</dt><dd className={`first-letter:uppercase ${ancha ? '' : 'text-right'}`}>{v}</dd>
          </div>
        ))}
      </dl>
    </Tarjeta>
  )
  // la tarjeta del fondo, del color de su cartera: en el resumen, con lo ganado en el periodo; en las demás pestañas, solo quién es
  const tarjeta = (conCifra: boolean) => (
    <TarjetaCartera tinta={datos.tinta} className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-xl!">{f.nombre}</h1>
          <p className="mt-1 text-sm">{f.isin}, {f.categoria ?? 'sin categoría'}{!f.en_universo && ' · ▲ fuera del universo: sin nota ni percentiles'}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {datos.carteras.map((c) => <a key={c.id} href={`#/cartera/${c.id}`} className="rounded-sm bg-panel px-3 py-0.5 text-sm font-medium text-texto hover:underline">{cifra(c.peso, 0)} % de {c.nombre}</a>)}
          {!datos.carteras.length && <span className="text-sm">En ninguna cartera</span>}
        </div>
      </div>
      {conCifra && (
        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <span className="cifra whitespace-nowrap text-3xl">{pct(rendFondo)}</span>
          <span className="text-sm sm:text-right">
            {rendRef != null && <>{lineas[1].nombre}, {pct(rendRef)}<br /></>}
            {plazo[0].toUpperCase() + plazo.slice(1)}{ultimo && `, hasta el ${fecha(ultimo.fecha)}`}
          </span>
        </div>
      )}
    </TarjetaCartera>
  )

  return (
    <article className="space-y-4">
      {f.distribucion && (
        <p role="status" className="panel border border-aviso/45 px-5 py-3 text-sm">
          <span className="font-semibold text-aviso">Clase de reparto:</span> el valor liquidativo baja con cada dividendo y aquí no se suma, así que su
          rentabilidad, nota y percentiles salen por debajo de lo que de verdad ha dado.
          {datos.clases.some((c) => c.distribucion === false) && <> Mira mejor la <button onClick={() => setPestana('clases')} className="font-medium underline">clase de acumulación</button>.</>}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div role="tablist" aria-label="Secciones de la ficha" className="pestanas">
        {pestanas.map((p) => (
          <button key={p} id={`pestana-${p}`} role="tab" aria-selected={pestana === p} aria-controls="panel-ficha" onClick={() => setPestana(p)}
            className="pestana">
            {p}{p === 'clases' ? ` · ${datos.clases.length}` : ''}
          </button>
        ))}
      </div>
      <span className="text-xs max-md:hidden whitespace-nowrap text-suave">← → cambiar</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <button onClick={() => alternar({ isin: f.isin, nombre: f.nombre })} disabled={llena} aria-pressed={enBandeja}
            title={llena ? `Como mucho ${MAX_BANDEJA} fondos en el comparador` : undefined}
            className={`boton ${enBandeja ? 'text-acento' : 'text-texto'}`}>{enBandeja ? '− Comparar' : '+ Comparar'}</button>
          <button onClick={seguir} disabled={seguido}
            className="boton-pri">{seguido ? '★ Siguiendo' : '★ Seguir'}</button>
        </div>
      </div>
      {pestana !== 'resumen' && tarjeta(false)}

      <div id="panel-ficha" role="tabpanel" aria-labelledby={`pestana-${pestana}`} className="space-y-5">
        {pestana === 'resumen' && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            {nov.length ? (
              <section aria-label="Novedades" className="panel border border-aviso/45 px-5 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-3"><h2 className="text-lg font-semibold">Novedades, 12 meses</h2>
                  <span className="text-xs text-suave">cambios de gestor y movimientos fuertes de patrimonio</span></div>
                <ListaNovedades lista={nov} enlace={(n) => <button onClick={() => setPestana('fondo')} className="text-acento underline">{n.tipo === 'gestor' ? 'ver gestión' : 'ver patrimonio'}</button>} />
              </section>
            ) : null}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
              <section className="panel p-2 pb-3">
                {tarjeta(true)}
                <div className="px-3 pt-2.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                    {dif != null ? <span className={`rounded-sm px-2.5 py-0.5 text-sm font-medium ${dif >= 0 ? 'bg-tinte-sube text-sube' : 'bg-tinte-baja text-baja'}`}>{cifra(Math.abs(dif) * 100, 1)} pts {dif >= 0 ? 'más' : 'menos'} que su referencia</span> : <span />}
                    <div role="group" aria-label="Periodo del gráfico" className="pestanas">
                      {RANGOS.map(([etiqueta, n]) => <button key={etiqueta} onClick={() => setRango(n)} aria-pressed={rango === n} className="pestana">{etiqueta.toUpperCase()}</button>)}
                    </div>
                  </div>
                  {lineas.length ? <Grafico lineas={lineas} alto="h-64 sm:h-72" /> : <p className="py-6 text-suave">Aún no hay valores descargados de este fondo.</p>}
                  <p className="text-xs text-suave">{ultimo && `Valor liquidativo ${cifra(ultimo.valor, ultimo.valor < 100 ? 4 : 2)} €, ${fecha(ultimo.fecha)}. Gráfico en base 100.`}
                    {ref.metodo === 'media_categoria' && ' La media de la categoría se usa en las métricas; no se dibuja.'}</p>
                </div>
              </section>
              <section className="panel p-5">
                {e ? (
                  <>
                    <div className="flex items-center gap-4" title={`Nota de la semana del ${fecha(e.fecha)}`}>
                      <AnilloNota nota={e.nota} color={datos.tinta} className="h-24 w-24 p-2.5 text-2xl" />
                      <div>
                        <h2 className="text-lg font-semibold">Nota{b?.solo3a ? ', con métricas a 3 años' : ''}</h2>
                        <p className="text-sm text-suave">
                          {e.percentil != null && <><Percentil p={e.percentil} className="text-sm" /> en su categoría</>}
                          {e.semana != null && <span className={`block ${Math.round(e.semana * 10) === 0 ? '' : e.semana > 0 ? 'text-sube' : 'text-baja'}`}>{Math.round(e.semana * 10) === 0 ? 'Igual que la semana pasada' : `${e.semana > 0 ? '▲' : '▼'} ${cifra(Math.abs(e.semana), 1)} en la semana`}</span>}
                        </p>
                      </div>
                    </div>
                    {b && (
                      <ul className="mt-3">
                        {BLOQUES.filter((k) => pesos[k] != null).sort((x, y) => pesos[y]! - pesos[x]!).map((k) => {
                          const v = b.bloques[k]!
                          return (
                            <li key={k}>
                              <div className="grid grid-cols-[minmax(0,1fr)_minmax(4rem,7.5rem)_2rem] items-center gap-3 py-1.5">
                                <span className="min-w-0"><NombreBloque k={k} texto={queMideBloque[k]} abierto={abierto === k} alternar={() => setAbierto(abierto === k ? null : k)} /> <span className="text-xs text-suave">{cifra(pesos[k]! * 100, 0)} %</span></span>
                                <span aria-hidden="true" className="relative h-2 rounded-sm bg-segmento">
                                  <span className="mueve absolute inset-y-0 left-0 rounded-sm" style={{ width: `${v}%`, background: datos.tinta }} />
                                </span>
                                <span className="cifra text-right text-lg leading-none">{Math.round(v)}</span>
                              </div>
                              {abierto === k && <p className="pb-1.5 text-xs text-suave">{queMideBloque[k]}</p>}
                            </li>
                          )
                        })}
                      </ul>
                    )}
                    <p className="mt-2 text-xs text-suave">El % es lo que pesa cada bloque en la nota (los de su tipo de activo, sin Diversificación). Pulsa uno para ver qué mide.</p>
                  </>
                ) : <><h2 className="mb-1 text-lg font-semibold">Nota</h2><p className="text-sm text-suave">Sin nota: fuera del universo o con menos de 3 años.</p></>}
              </section>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
              <section className="panel divide-y divide-borde px-5 py-2">
                {CIFRAS.map(([titulo, fila], i) => (
                  <div key={titulo} className="py-3">
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3"><h2 className="text-lg font-semibold">{titulo}</h2>
                      {i === 0 && <span className="text-xs text-suave">p73: mejor que el 73 % de su categoría</span>}</div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-5">
                      {fila.map(([et, k, fmt]) => {
                        const x = m.get(k)
                        return <div key={k}><dt className="text-xs text-suave">{et}</dt><dd className="cifra whitespace-nowrap text-xl">{x ? fmt(x.valor) : '—'}</dd>
                          <dd className="text-xs text-suave">{x?.percentil == null ? 'sin percentil' : <Percentil p={x.percentil} />}</dd></div>
                      })}
                    </dl>
                  </div>
                ))}
              </section>
              <AnoAno metricas={Object.fromEntries([...ultimosAnos, ...(ytd != null ? ['ytd'] : [])].map((a) => [a, { rentabilidad: m.get(`${a}|rentabilidad`)!.valor }]))}
                referencia={datos.refAnos} nombre="fondo" color={datos.tinta} pie={(a) => <Percentil p={m.get(`${a}|rentabilidad`)?.percentil} />} />
            </div>
            {fichaFondo(true)}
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
                <Grafico lineas={[{ nombre: 'Nota', serie: datos.notas.map((n) => ({ fecha: n.fecha, valor: n.nota })), color: tokenDe(datos.tinta), relleno: true }]} alto="h-40" />
              </Tarjeta>
            )}

            {m.has('3m|rentabilidad') && (
              <Tarjeta titulo="Rendimiento reciente" extra={<span className="text-xs text-suave">monetario · anualizado, con la serie diaria y neto de gastos</span>}>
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
                <dl className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-8 border-t border-borde pt-3 text-sm sm:grid-cols-2">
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
                <p className="mt-2 text-xs text-suave">Un mes solo es ruidoso: mira los tres plazos juntos. En clases de distribución el cupón no entra y la cifra sale baja.</p>
              </Tarjeta>
            )}
          </>
        )}

        {pestana === 'exposición' && (<>
          <Exposicion fondos={[{ peso: 100, nombre: f.nombre, c: datos.comp?.datos ?? null, duracion: f.duracion_efectiva, fechaCartera: datos.comp?.fecha_cartera ?? null }]} />
          {/* en bolsa, unos pocos bonos sueltos también traen TIR: no dicen nada del fondo */}
          {tipoActivo(f.categoria) !== 'renta variable' && <EvolucionRF historial={datos.historialRf} color={tokenDe(datos.tinta)} />}
        </>)}

        {pestana === 'fondo' && (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            <div className="space-y-4">
              {fichaFondo(false)}
              <Tarjeta titulo="Gestión">
                {f.gestores?.length ? (
                  <ul className="divide-y divide-borde">
                    {f.gestores.map((g) => (
                      <li key={g.nombre} className="flex items-baseline justify-between gap-4 py-2">
                        <span><span className="block font-medium">{g.nombre}</span>{g.desde && <span className="text-xs text-suave">desde el {fecha(g.desde)}</span>}</span>
                        {g.desde && <span className="text-right"><span className="cifra text-xl leading-none font-extrabold">{Math.floor((Date.now() - Date.parse(g.desde)) / (365.25 * 864e5))}</span><span className="text-xs text-suave"> años</span></span>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-suave">Sin equipo gestor en la ficha de Morningstar.</p>}
                <h3 className="mt-4 mb-1 rotulo">Cambios en el equipo</h3>
                {datos.cambios.length ? (
                  <dl className="divide-y divide-borde text-sm">
                    {datos.cambios.map((c) => (
                      <div key={c.fecha} className="flex justify-between gap-4 py-1">
                        <dt className="text-suave">{fecha(c.fecha)}</dt>
                        <dd className="text-right">{[c.entran.length && `entra ${c.entran.join(', ')}`, c.salen.length && `sale ${salientes(c)}`].filter(Boolean).join(' · ')}</dd>
                      </div>
                    ))}
                  </dl>
                ) : <p className="text-sm text-suave">Ningún cambio desde noviembre de 2026, cuando se empezó a registrar.</p>}
              </Tarjeta>
            </div>
            <Tarjeta titulo="Patrimonio y flujos">
              <div className="flex flex-wrap items-baseline gap-x-3"><span className="cifra text-2xl leading-none font-extrabold">{f.patrimonio_meur == null ? '—' : `${cifra(Number(f.patrimonio_meur), 1)} M`}</span>
                <span className="text-xs text-suave">patrimonio del fondo (todas sus clases), en millones de euros</span></div>
              <div className="my-4 grid grid-cols-2 gap-3">
                {([['3m', 'Flujo neto, 3 meses'], ['1a', 'Flujo neto, 12 meses']] as const).map(([v, t]) => {
                  const fl = m.get(`${v}|flujo`)?.valor, pc = m.get(`${v}|flujo_pct`)?.valor
                  return (
                    <div key={v} className="border-t-2 border-regla pt-1.5">
                      <div className="text-xs text-suave" title="Lo que cambia el patrimonio menos lo que explica la rentabilidad del fondo.">{t}</div>
                      <div className={`cifra text-xl font-extrabold ${fl == null ? 'text-suave' : Number(fl) >= 0 ? 'text-sube' : 'text-baja'}`}>{fl == null ? '—' : `${Number(fl) > 0 ? '+' : ''}${cifra(Number(fl), 0)} M`}</div>
                      {pc != null && <div className="text-xs text-suave">{pct(Number(pc), 1)} del patrimonio</div>}
                    </div>
                  )
                })}
              </div>
              {datos.patrimonio.length > 1
                ? <Grafico lineas={[{ nombre: 'Patrimonio (M)', serie: datos.patrimonio, color: tokenDe(datos.tinta), relleno: true }]} alto="h-56" />
                : <p className="text-sm text-suave">Aún no hay flujos: el patrimonio se guarda desde el {datos.patrimonio[0] ? fecha(datos.patrimonio[0].fecha) : '16/11/2026'}.</p>}
            </Tarjeta>
          </div>
        )}

        {pestana === 'clases' && (
          <Tarjeta titulo={`Clases del mismo fondo · ${datos.clases.length}`} extra={<span className="text-xs text-suave">de menor a mayor gasto</span>}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] tabular">
                <thead>
                  <tr className="border-b border-borde text-xs text-suave">
                    <th className="pb-1.5 text-left font-normal">Clase</th><th className="text-left font-normal">Divisa</th><th className="text-left font-normal">Dividendos</th>
                    <th className="text-right font-normal">TER</th><th className="text-right font-normal">Mínimo</th><th className="text-right font-normal">MyInvestor</th>
                  </tr>
                </thead>
                <tbody>
                  {datos.clases.map((c) => (
                    <tr key={c.isin} className={`border-b border-borde/60 ${c.isin === f.isin ? 'bg-acento/10' : ''}`}>
                      <td className="py-2 pl-2 text-left">
                        <a href={`#/fondo/${c.isin}`} className="hover:text-acento">{c.nombre}</a>
                        {c.isin === f.isin && <span className="ml-2 rounded-sm bg-acento/15 px-2 text-xs text-acento">esta</span>}
                        <span className="block text-xs text-suave"><span className="font-mono">{c.isin}</span>{c.en_universo ? '' : ' · fuera del universo'}</span>
                      </td>
                      <td>{c.divisa ?? '—'}{cubierta(c.nombre) && <span className="text-suave"> cubierta</span>}</td>
                      <td>{c.distribucion == null ? '—' : c.distribucion ? 'reparte' : 'acumula'}</td>
                      <td className="text-right">{c.ter == null ? '—' : `${cifra(Number(c.ter))} %`}</td>
                      <td className="text-right">{c.inversion_minima == null ? '—' : cifra(Number(c.inversion_minima), 0)}</td>
                      <td className="pr-2 text-right">{datos.myinvestor.has(c.isin) ? <span className="rounded-sm border border-acento/60 px-1 text-xs font-medium text-acento" title="Se puede comprar en MyInvestor">MI</span> : <span className="text-suave">—</span>}</td>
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
