import { useEffect, useState } from 'react'
import { calcularCartera, enPlazo, PLAZOS_INICIO, type EnPlazo, type PlazoInicio } from '../calculo/cartera'
import { cifra, delta, fecha, hoy, pct } from '../calculo/formato'
import { tintas } from '../calculo/jornada'
import { atrasados, rendimientos, simularCartera } from '../calculo/metricas'
import { haceDias, variacion } from '../calculo/series'
import { IGUAL, titular } from '../calculo/frase'
import type { Tarea } from '../calculo/vigilancia'
import { evolucion, type NotaSemanal } from '../calculo/senales'
import { aRevisar, pendientes, porRevisar, type PorRevisar as PorRevisarFondo } from '../calculo/pendientes'
import type { Metricas } from '../calculo/metricas'
import type { Estado } from '../App'
import Cargando from '../componentes/Cargando'
import CajaNota from '../componentes/CajaNota'
import Relieve from '../componentes/Relieve'
import TarjetaCartera, { MiniTarjeta } from '../componentes/TarjetaCartera'
import { cartera as leerCartera, categoriasReferencia, indicesReferencia, nuevaCartera, carteras as leerCarteras, notasDe, referenciaSeries, refCartera, seguidos, type Cartera, fondosEnCarteras, datosNovedades, umbrales } from '../datos/consultas'
import { cargarFondo } from '../datos/series'
import type { Revision } from '../datos/revision'
import { novedades, umbralesNovedades, type Novedad } from '../calculo/novedades'
import Fallo from '../componentes/Fallo'

/** Una cartera y su referencia: lo que ganan en cada plazo (y su línea) y sus métricas, las mismas de su pantalla. */
type ResumenCartera = {
  plazos: Record<PlazoInicio, EnPlazo>
  semana: number | null
  ultimo: string // día del último valor simulado
  sinPrecio: number // fondos que aún no han publicado el de ese día
  m: Metricas; ref: Metricas | null
}
type Seguido = { isin: string; nombre: string; categoria: string | null; nota: number | null; mes: number; nuevo: boolean; novedades: Novedad[] } // mes: puntos de nota ganados en un mes, redondeados

type Comun = { cats: Awaited<ReturnType<typeof categoriasReferencia>>; rf: Map<string, number> }

/** La cartera simulada con su rebalanceo, calculada como en su pantalla (mismas referencias, €STR y bandas), en cada
 *  plazo del selector. */
async function resumen(c: Cartera, { cats, rf }: Comun): Promise<ResumenCartera | null> {
  const d = await leerCartera(c.id)
  const lineas = d?.fondos.filter((l) => l.peso > 0) ?? []
  if (!lineas.length) return null
  const fs = await Promise.all(lineas.map(async (l) => {
    const x = await cargarFondo(l.fondo, cats)
    return { isin: l.fondo.isin, peso: l.peso, ...x, vol3: x.metricas.get('3a|volatilidad') ?? null }
  }))
  const bandas = { banda: c.banda || 5, tipo: c.banda_tipo, revision: c.revision }
  const sim = simularCartera(fs, c.rebalanceo, bandas).valor
  const calc = calcularCartera(fs, c.rebalanceo, rf, hoy(), bandas, await refCartera(c))
  const m = calc?.metricas
  if (!calc || !m || !sim.length) return null
  const ultimo = sim.at(-1)!.fecha
  return {
    ultimo, m, ref: calc.referencia, sinPrecio: atrasados(fs, ultimo).length,
    plazos: Object.fromEntries(PLAZOS_INICIO.map(([, p]) => [p, enPlazo(p, sim, calc.referenciaSerie, m, calc.referencia, hoy())])) as ResumenCartera['plazos'],
    semana: variacion(sim, haceDias(ultimo, 7)),
  }
}

const tono = (v: number) => (v >= 0 ? 'text-sube' : 'text-baja')
/** Bloque: título y, a la derecha, su enlace. */
const Bloque = ({ titulo, extra, children }: { titulo: React.ReactNode; extra?: React.ReactNode; children: React.ReactNode }) => (
  <section className="min-w-0 panel px-4.5 py-3">
    <div className="mb-1 flex items-baseline justify-between gap-3">
      <h2 className="text-lg">{titulo}</h2><span className="shrink-0">{extra}</span>
    </div>
    {children}
  </section>
)
const LeerFallo = ({ e }: { e: Error }) => <Fallo>No se ha podido leer: {e.message}</Fallo>

/** Lo que sale como mucho en cada lista de abajo, para que todo quepa en una pantalla de portátil. */
const MAX_REVISAR = 3, MAX_SEGUIDOS = 6

/** Inicio, en una pantalla de portátil: una columna por cartera modelo, con su panel de color y sus cifras al lado de las de su
 *  referencia, todas con el mismo plazo, la misma escala y el mismo día señalado; debajo, lo que hay que revisar, con su cambio, y el seguimiento. Los índices
 *  están en Mercado. Descargas y revisión llegan de App, que las lee una vez para la barra de estado. */
export default function Inicio({ estado: { descargas, revision, error: errorEstado } }: { estado: Estado }) {
  // Cada parte: null mientras carga, Error si falla su lectura (lo dice ella misma, no se queda «cargando»).
  const [carteras, setCarteras] = useState<Cartera[] | Error | null>(null)
  const [indices, setIndices] = useState<Map<string, string>>(new Map()) // nombre de cada índice de referencia
  const [resumenes, setResumenes] = useState<Map<number, ResumenCartera | null | Error>>(new Map())
  const [seg, setSeg] = useState<Seguido[] | Error | null>(null)
  const [error, setError] = useState('')
  const [plazo, setPlazo] = useState<PlazoInicio>('ytd') // el de la cifra grande y el gráfico de todas
  const [cursor, setCursor] = useState<string | null>(null) // el día señalado, en todas las tarjetas a la vez

  useEffect(() => {
    Promise.all([leerCarteras(), categoriasReferencia(), referenciaSeries(['indice:estr']), indicesReferencia()]).then(([cs, cats, estr, is]) => {
      setCarteras(cs)
      setIndices(new Map(is.map((i) => [i.id, i.nombre])))
      const comun = { cats, rf: rendimientos(estr.get('indice:estr')?.semanal ?? new Map()) }
      for (const c of cs) resumen(c, comun).catch((e: Error) => e).then((r) => setResumenes((m) => new Map(m).set(c.id, r)))
    }).catch(setCarteras)
    Promise.all([seguidos(), fondosEnCarteras(), umbrales()]).then(async ([fs, enCarteras, us]) => {
      const u = umbralesNovedades(us)
      const desde = new Date(Date.now() - u.novedad_dias * 864e5).toISOString().slice(0, 10)
      // las novedades de los que están en una cartera ya salen en «Por revisar»
      const [notas, datos] = await Promise.all([notasDe(fs.map((f) => f.isin)), datosNovedades(fs.map((f) => f.isin).filter((i) => !enCarteras.has(i)), desde)])
      const porIsin = new Map<string, NotaSemanal[]>()
      for (const n of notas) porIsin.set(n.isin, [...(porIsin.get(n.isin) ?? []), n])
      const nov = novedades(datos, u), semana = Date.now() - 7 * 864e5
      setSeg(fs.map((f): Seguido => {
        const e = evolucion(porIsin.get(f.isin) ?? [], 1)
        return { isin: f.isin, nombre: f.fondo.nombre, categoria: f.fondo.categoria, nota: e?.nota ?? null, mes: Math.round(e?.periodo ?? 0), nuevo: Date.parse(f.alta) >= semana, novedades: nov.filter((n) => n.isin === f.isin) }
      }).sort((a, b) => Number(b.novedades.length > 0) - Number(a.novedades.length > 0) || Math.abs(b.mes) - Math.abs(a.mes) || Number(b.nuevo) - Number(a.nuevo) || (b.nota ?? 0) - (a.nota ?? 0)))
    }).catch(setSeg)
  }, [])

  const cs = Array.isArray(carteras) ? carteras : []
  const tinta = tintas(cs.map((c) => c.id))
  const ultimoDato = [...resumenes.values()].flatMap((r) => (r && !(r instanceof Error) ? [r.ultimo] : [])).sort().at(-1)
  const revisar = revision && porRevisar(revision.carteras)
  const nueva = () => nuevaCartera().then((id) => (location.hash = `#/cartera/${id}`)).catch((e: Error) => setError(e.message))

  // una cartera sin fondos no gasta una tarjeta: se dice en la barra
  const vacias = cs.filter((c) => resumenes.has(c.id) && resumenes.get(c.id) === null)
  const conTarjeta = cs.filter((c) => !vacias.includes(c))
  const valores = [...resumenes.values()].flatMap((r) => (r && !(r instanceof Error) ? [...r.plazos[plazo].linea, ...r.plazos[plazo].lineaRef] : [])).map((p) => p.valor)
  const escala: [number, number] = [Math.min(0, ...valores), Math.max(0, ...valores)] // la misma en todas, para compararlas

  return (
    <div className="flex grow flex-col gap-2.5">
      <h1 className="sr-only">Inicio</h1>
      {errorEstado && <p className="text-baja">No se ha podido leer el estado (descargas, base o revisión): {errorEstado}</p>}
      {error && <p className="text-baja">No se ha podido crear la cartera: {error}</p>}
      {descargas && <AlarmasDescargas tareas={descargas} />}

      {Array.isArray(carteras) && carteras.length > 0 && (
        <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1">
          <p className="text-xl font-extrabold tracking-tight">{titular(conTarjeta.map((c) => {
            const r = resumenes.get(c.id), ok = r && !(r instanceof Error) ? r : null
            return { nombre: c.nombre, r: ok?.plazos[plazo].r ?? null, ref: ok?.plazos[plazo].ref ?? null }
          })) || (conTarjeta.every((c) => resumenes.has(c.id)) ? 'Sin historia para este plazo' : 'Calculando las carteras…')}</p>
          <p className="text-sm text-suave">{SUBTITULO[plazo]}, con sus pesos de hoy{ultimoDato && `, hasta el ${diaCorto(ultimoDato)}`}<span className="sm:hidden">. En gris, la referencia</span></p>
          {vacias.map((c) => <p key={c.id} className="text-suave">{c.nombre}: sin fondos o sin datos suficientes. <a href={`#/cartera/${c.id}`} className="font-medium text-texto underline">Añadir fondos</a></p>)}
          <div role="group" aria-label="Plazo" className="casillas sm:ml-auto">
            {PLAZOS_INICIO.map(([t, p]) => <button key={p} type="button" onClick={() => { setPlazo(p); setCursor(null) }} aria-pressed={plazo === p} className="pestana">{t}</button>)}
          </div>
        </div>
      )}

      {/* mientras se leen, el hueco de la barra y de tres carteras, a su altura: al llegar no salta nada */}
      {!carteras ? <>
        <div className="h-9 max-sm:h-36"><Cargando texto="Cargando las carteras…" alto="h-7 max-w-xl" /></div>
        <div aria-hidden="true" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18.5rem),1fr))] gap-2.5 xl:max-h-[38rem] xl:grow">
          {[0, 1, 2].map((i) => <div key={i} className="h-78 rounded-panel bg-borde/50 motion-safe:animate-pulse sm:h-112 xl:h-auto" />)}
        </div>
      </>
        : carteras instanceof Error ? <LeerFallo e={carteras} />
        : !carteras.length ? <p className="py-2 text-suave">Aún no hay ninguna cartera modelo. <button onClick={nueva} className="text-acento underline">+ nueva cartera</button></p>
        : !conTarjeta.length ? <p className="py-2 text-suave">Ninguna cartera tiene fondos todavía.</p>
        : <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18.5rem),1fr))] gap-2.5 xl:max-h-[38rem] xl:grow">
          {conTarjeta.map((c) => {
            const rev = revision?.carteras.find((x) => x.cartera.id === c.id)
            return <ColumnaCartera key={c.id} c={c} r={resumenes.get(c.id)} plazo={plazo} tinta={tinta.get(c.id)!} escala={escala} baja={conTarjeta.length > 4} cursor={cursor} alMover={setCursor}
              porRevisar={rev ? aRevisar(pendientes(rev)) : null} referencia={c.referencia ? indices.get(c.referencia) ?? c.referencia : 'Ref. de sus fondos'} />
          })}
        </div>}
      <div className="hoja lg:grid-cols-2">
        <PorRevisar lista={revisar} revision={revision} fallo={!!errorEstado} tinta={tinta} />
        <ListaSeguimiento seg={seg} />
      </div>
    </div>
  )
}

const mesAno = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' })
const SUBTITULO: Record<PlazoInicio, string> = { ytd: 'Este año', '1a': 'En 1 año', '3a': 'En 3 años, acumulado', '5a': 'En 5 años, acumulado', todo: 'Desde su inicio, acumulado' }
const diaCorto = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })

/** Los KPIs de cada cartera, siempre los mismos y con su plazo: el selector solo cambia la cifra grande y el gráfico. */
const KPIS: [string, string, '1a' | '3a', string, (v: number | undefined) => string][] = [
  ['1 año', '', '1a', 'rentabilidad', (v) => pct(v)], ['3 años', 'anual', '3a', 'rentabilidad', (v) => pct(v)],
  ['Volatilidad', '3 años', '3a', 'volatilidad', (v) => pct(v, 1, false)], ['Caída máx.', '3 años', '3a', 'max_caida', (v) => pct(v)], ['Sharpe', '3 años', '3a', 'sharpe', (v) => cifra(v)],
]

/** Una cartera: su panel de color, con lo ganado en el plazo y su relieve frente a la referencia, y debajo sus KPIs al lado de los de la
 *  referencia (en el móvil, encima). Se calcula por su cuenta: mientras tanto, o si falla, lo dice ella. */
function ColumnaCartera({ c, r, plazo, tinta, referencia, porRevisar: n, escala, baja, cursor, alMover }: {
  c: Cartera; r: ResumenCartera | null | Error | undefined; plazo: PlazoInicio; tinta: string; referencia: string; porRevisar: number | null
  escala: [number, number]; baja: boolean; cursor: string | null; alMover: (fecha: string | null) => void
}) {
  const ok = r && !(r instanceof Error) ? r : null
  const alto = baja ? 'h-20' : 'h-24 sm:h-32 xl:h-auto xl:min-h-32 xl:grow' // con cinco carteras o más, dos filas: gráficos más bajos; en pantalla ancha, los gráficos llenan el alto que sobra
  const { linea = [], lineaRef = [], r: ganado = null, ref: ganadoRef = null } = ok?.plazos[plazo] ?? {}
  const dif = ganado != null && ganadoRef != null ? ganado - ganadoRef : null
  const faltan = !ok?.sinPrecio ? '' : ok.sinPrecio === 1 ? 'falta 1 precio' : `faltan ${ok.sinPrecio} precios`
  const nota = plazo === 'todo' && linea.length ? `desde ${mesAno(linea[0].fecha)}` : faltan // una sola, para que quepa el nombre
  return (
    <section className="panel @container flex min-w-0 flex-col overflow-hidden">
      <TarjetaCartera tinta={tinta} className="flex flex-col rounded-b-none xl:grow">
        <div className="px-4.5 pt-3">
          <div className="flex items-baseline gap-x-2">
            <h2 className="min-w-0 truncate text-lg leading-tight" title={c.nombre}><a href={`#/cartera/${c.id}`} className="hover:underline">{c.nombre}</a></h2>
            {nota && <p className="ml-auto shrink-0 text-xs" title={faltan && `${faltan}: fondos que aún no han publicado el del último día; cuentan con el precio anterior`}>{nota}</p>}
          </div>
          <div className="mt-1.5 flex h-13 items-end gap-3">
            <p className="cifra shrink-0 text-2xl whitespace-nowrap @min-[23rem]:text-3xl">{ok ? pct(ganado) : '…'}</p>
            {ok && ganado != null && <div className="min-w-0 pb-0.5 text-sm leading-snug">
              {dif != null && <p className="font-semibold whitespace-nowrap">{Math.abs(dif) < IGUAL ? 'igual' : <>{dif > 0 ? '▲' : '▼'}<span className="sr-only">{dif > 0 ? 'más' : 'menos'}</span> {cifra(Math.abs(dif) * 100, 1)} pts</>}</p>}
              <p className="flex gap-1 whitespace-nowrap" title={referencia}><span className="truncate">{referencia.replace(/ \(.*/, '')}</span> <span className="shrink-0">{ganadoRef != null ? pct(ganadoRef) : 'sin dato'}</span></p>
            </div>}
          </div>
        </div>
        {linea.length
          ? <Relieve serie={linea} referencia={lineaRef} finRef={ganadoRef} tinta={tinta} escala={escala} cursor={cursor && cursor >= linea[0].fecha ? cursor : null} alMover={alMover} className={alto}
            etiqueta={`${c.nombre}, ${SUBTITULO[plazo].toLowerCase()}: ${pct(ganado)}${ganadoRef != null ? `; ${referencia}, ${pct(ganadoRef)}` : ''}`} />
          : <p className={`grid place-items-center text-sm ${alto}`}>{ok ? 'Sin historia suficiente para este plazo.' : r instanceof Error ? 'Sin calcular' : 'Calculando…'}</p>}
      </TarjetaCartera>
      <div className="px-4.5 py-2 max-xl:grow">
        {r instanceof Error ? <LeerFallo e={r} /> : <>
          <p aria-hidden="true" className="hidden grid-cols-[1fr_4.25rem_5rem] @min-[21rem]:grid-cols-[1fr_5.5rem_5.5rem] pb-1 text-right text-xs text-suave sm:grid">
            <span className="col-start-2 flex items-center justify-end gap-1"><i className="hidden h-[3px] w-3 @min-[21rem]:block" style={{ background: tinta }} />Cartera</span>
            <span className="flex items-center justify-end gap-1"><i className="hidden h-px w-3 bg-suave @min-[21rem]:block" />Referencia</span>
          </p>
          <dl className="grid grid-cols-[repeat(5,auto)] justify-between text-right whitespace-nowrap sm:grid-cols-1 sm:divide-y sm:divide-borde sm:border-t sm:border-borde">
            {KPIS.map(([t, sub, v, k, f]) => (
              <div key={t} className="sm:grid sm:grid-cols-[1fr_4.25rem_5rem] sm:@min-[21rem]:grid-cols-[1fr_5.5rem_5.5rem] sm:items-baseline sm:py-0.5">
                <dt className="text-xs text-suave sm:text-left sm:text-sm">{t} <span className="block min-h-[1.4em] text-xs sm:inline">{sub}</span></dt>
                <dd className="cifra whitespace-nowrap">{ok ? f(ok.m[v]?.[k]) : '…'}</dd>
                <dd className="text-sm whitespace-nowrap text-suave"><span className="sr-only">referencia </span>{ok ? f(ok.ref?.[v]?.[k]) : '…'}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-1 flex justify-between gap-3 border-t border-borde pt-1.5 text-sm">
            <span>Esta semana <b className="font-semibold">{ok ? pct(ok.semana) : '…'}</b></span>
            {n == null ? <span className="text-suave">…</span> : n ? <a href="#/revision" className="font-semibold text-aviso hover:underline">▲ {n} a revisar</a> : <span className="text-suave">nada que revisar</span>}
          </p>
        </>}
      </div>
    </section>
  )
}

/** Los fondos de las carteras con algo pendiente, los mismos que cuenta la barra de estado: qué pasa y, si la hay, su mejor alternativa, para
 *  probarla en el simulador; el detalle, en Revisión. */
function PorRevisar({ lista, revision, fallo, tinta }: { lista: PorRevisarFondo[] | null; revision: Revision | null; fallo: boolean; tinta: Map<number, string> }) {
  const n = lista?.length ?? 0
  return (
    <Bloque titulo="Por revisar"
      extra={<a href="#/revision" className="text-sm font-medium underline">{n > MAX_REVISAR ? `Ver los ${n}` : 'Abrir revisión'}</a>}>
      {!lista ? fallo ? <p className="py-2 text-suave">Sin leer.</p> : <Cargando alto="h-32" />
        : !n ? <p className="py-1 text-suave">Nada: ni señales, ni fondos fuera de banda, ni novedades.</p>
        : (
          <ul className="divide-y divide-borde">
            {lista.slice(0, MAX_REVISAR).map((f) => {
              const x = revision?.carteras.find((c) => c.cartera.id === f.carteras[0].id)?.fondos.find((y) => y.fondo.isin === f.isin), alt = x?.alternativas[0]
              // la nota de un indexado y la de un activo no van en la misma escala
              const mas = alt && alt.ventaja === undefined && x.nota && (alt.gestion === 'indexada') === (x.fondo.gestion === 'indexada') ? Math.round(alt.nota - x.nota.nota) : null
              // que hay algo mejor ya lo dice la alternativa de al lado
              const otros = alt ? f.motivos.filter((m) => m.titulo !== 'Hay algo claramente mejor') : [], motivos = otros.length ? otros : f.motivos
              return (
              <li key={f.isin} className="grid grid-cols-[minmax(0,1fr)] gap-x-4 py-1.5 last:pb-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="min-w-0">
                <p className="flex items-center gap-1.5">
                  {f.carteras.map((c) => <MiniTarjeta key={c.id} tinta={tinta.get(c.id)} nombre={c.nombre} />)}
                  <a href={`#/fondo/${f.isin}`} title={f.nombre} className="min-w-0 truncate leading-snug font-semibold hover:underline">{f.nombre}</a>
                </p>
                <p className="truncate text-sm leading-snug" title={f.motivos.map((m) => `${m.titulo}: ${m.texto}`).join(' ')}>
                  <span className="font-semibold text-baja">{[...new Set(motivos.map((m) => m.titulo))].join(' y ')}</span>: {motivos.map((m) => m.corto).join(', ')}
                </p>
                </div>
                {alt && <div className="min-w-0">
                  <a href={`#/simular/${f.carteras[0].id}/${f.isin}/${alt.isin}`} title={`Probar ${alt.nombre} en ${f.carteras[0].nombre}`} className="block truncate leading-snug font-medium underline">Probar {alt.nombre}</a>
                  <p className="truncate text-sm leading-snug text-suave">{alt.ventaja != null ? `${delta(alt.ventaja, 2)} puntos al año, ` : mas != null && `${mas > 0 ? '+' : ''}${mas} de nota, `}{alt.myinvestor ? 'en MyInvestor' : 'no está en MyInvestor'}</p>
                </div>}
              </li>
              )
            })}
          </ul>
        )}
    </Bloque>
  )
}

/** Lo que se mueve en el seguimiento: los que tienen novedades (gestor, flujos, patrimonio) y los que cambian 2 puntos de nota o más en un mes. */
function ListaSeguimiento({ seg }: { seg: Seguido[] | Error | null }) {
  const mueven = Array.isArray(seg) ? seg.filter((f) => f.novedades.length || Math.abs(f.mes) >= 2) : []
  return (
    <Bloque titulo={<>Seguimiento{mueven.length > 0 && <span className="font-normal text-suave"> {mueven.length}</span>} <span className="text-xs font-normal text-suave">novedades y cambios de 2 puntos o más en un mes</span></>} extra={<a href="#/seguimiento" className="text-sm font-medium underline">{Array.isArray(seg) && seg.length ? `Ver los ${seg.length}` : 'Ver lista'}</a>}>
      {seg instanceof Error ? <LeerFallo e={seg} /> : !seg ? <Cargando alto="h-32" /> : !seg.length ? <p className="py-2 text-suave">No sigues ningún fondo. Desde el screener o una ficha, «s» lo añade.</p>
        : !mueven.length ? <p className="py-1 text-suave">Nada: ni novedades ni cambios de nota.</p>
        : (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-6 sm:grid-cols-2">
            {mueven.slice(0, MAX_SEGUIDOS).map((f) => (
              <li key={f.isin}>
                <a href={`#/fondo/${f.isin}`} className="group flex items-center gap-2.5 py-[3px]">
                  {f.nota == null ? <span className="grid h-9 w-9 shrink-0 place-items-center text-suave" title="Sin nota">—</span> : <CajaNota nota={f.nota} className="h-8 w-9 text-base" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate leading-snug font-semibold group-hover:underline" title={f.nombre}>{f.nombre}</span>
                    {f.novedades.length ? <span className="block truncate text-xs text-aviso" title={f.novedades.map((x) => `${x.titulo}: ${x.texto}`).join(' ')}><b className="font-semibold">{f.novedades[0].titulo}</b>: {f.novedades[0].corto}</span>
                      : <span className="block truncate text-xs text-suave">{f.categoria ?? 'Sin categoría'}{f.nuevo && <b className="font-medium text-texto"> · nuevo</b>}</span>}
                  </span>
                  <span title="Cambio de nota en un mes" className={`shrink-0 text-sm font-medium ${Math.abs(f.mes) >= 2 ? tono(f.mes) : 'text-suave'}`}>{f.mes > 0 ? `▲${f.mes}` : f.mes < 0 ? `▼${-f.mes}` : '='}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
    </Bloque>
  )
}

const hora = (ts: string) => `${fecha(ts)} ${new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`

/** En teja, las alarmas y las tareas que no han pasado cuando tocaba (si todo va bien, solo lo dice la barra de estado). */
function AlarmasDescargas({ tareas }: { tareas: Tarea[] }) {
  const mal = tareas.filter((t) => t.alarmas.length || t.atrasada)
  if (!mal.length) return null
  return (
    <section role="alert" className="panel border border-baja/60 px-5 py-3">
      <h2 className="mb-1 rotulo text-baja!">Alarmas de las descargas</h2>
      <ul className="space-y-1">
        {mal.flatMap((t) => [
          ...t.alarmas.map((a) => <li key={t.tarea + a}><span className="text-suave">{t.tarea} · {hora(t.ts)} · </span>{a}</li>),
          ...(t.atrasada ? [<li key={t.tarea + 'atrasada'}><span className="text-suave">{t.tarea} · </span>no ha pasado desde el {hora(t.ts)}</li>] : []),
        ])}
      </ul>
      <p className="mt-2 text-suave">Puede que Morningstar haya cambiado algo: el detalle está en GitHub Actions y en el registro de descargas.</p>
    </section>
  )
}
