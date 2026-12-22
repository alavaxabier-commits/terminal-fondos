import { useEffect, useState } from 'react'
import { calcularCartera } from '../calculo/cartera'
import { fecha, hoy, pct } from '../calculo/formato'
import { tintas } from '../calculo/jornada'
import { rendimientos, simularCartera } from '../calculo/metricas'
import { haceAnos, haceDias, variacion, type Punto } from '../calculo/series'
import { tramo } from '../calculo/ejes'
import { textoDif, titular } from '../calculo/frase'
import type { Tarea } from '../calculo/vigilancia'
import { evolucion, type NotaSemanal } from '../calculo/senales'
import { porRevisar, type PorRevisar as PorRevisarFondo } from '../calculo/pendientes'
import type { Estado } from '../App'
import CajaNota from '../componentes/CajaNota'
import FrenteReferencia from '../componentes/FrenteReferencia'
import Relieve from '../componentes/Relieve'
import TarjetaCartera, { MiniTarjeta } from '../componentes/TarjetaCartera'
import { cartera as leerCartera, categoriasReferencia, indicesReferencia, nuevaCartera, carteras as leerCarteras, notasDe, referenciaSeries, refCartera, seguidos, type Cartera, fondosEnCarteras, datosNovedades, umbrales } from '../datos/consultas'
import { cargarFondo } from '../datos/series'
import { novedades, umbralesNovedades, type Novedad } from '../calculo/novedades'
import Fallo from '../componentes/Fallo'

/** El periodo de las tarjetas: el mismo para todas. */
const PERIODOS = [['ytd', 'Este año'], ['1a', '1 año'], ['3a', '3 años']] as const
type Periodo = (typeof PERIODOS)[number][0]
/** La cartera y su referencia en un periodo: lo que ganan (sin anualizar) y su línea. */
type Tramo = { r: number | null; ref: number | null; linea: Punto[]; lineaRef: Punto[] }
type ResumenCartera = {
  periodos: Record<Periodo, Tramo>
  semana: number | null
  ultimo: string // día del último valor simulado
  tres?: Record<string, number>; tresRef?: Record<string, number> // a 3 años, la cartera y su referencia
}
type Seguido = { isin: string; nombre: string; categoria: string | null; nota: number | null; mes: number; nuevo: boolean; novedades: Novedad[] } // mes: puntos de nota ganados en un mes, redondeados

type Comun = { cats: Awaited<ReturnType<typeof categoriasReferencia>>; rf: Map<string, number> }

/** La cartera simulada con su rebalanceo, calculada como en su pantalla (mismas referencias, €STR y bandas), más la línea
 *  de cada periodo frente a su referencia. */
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
  // sin historia hasta el principio del periodo, ni cifra ni línea: no se compara desde otra fecha
  const periodo = (desde: string): Tramo => ({
    r: variacion(sim, desde), ref: variacion(calc.referenciaSerie, desde), linea: tramo(sim, desde), lineaRef: tramo(calc.referenciaSerie, desde),
  })
  return {
    ultimo,
    // la del año de la referencia, con cierres de mes exactos, como en la pantalla de la cartera
    periodos: { ytd: { ...periodo(`${+ultimo.slice(0, 4) - 1}-12-31`), ref: calc.referencia?.ytd?.rentabilidad ?? null }, '1a': periodo(haceAnos(ultimo, 1)), '3a': periodo(haceAnos(ultimo, 3)) },
    semana: variacion(sim, haceDias(ultimo, 7)),
    tres: m['3a'], tresRef: calc.referencia?.['3a'],
  }
}

const tono = (v: number) => (v >= 0 ? 'text-sube' : 'text-baja')
/** Bloque en panel: título y, a la derecha, su enlace. */
const Bloque = ({ titulo, extra, className = '', children }: { className?: string; titulo: React.ReactNode; extra?: React.ReactNode; children: React.ReactNode }) => (
  <section className={`min-w-0 panel px-4.5 py-3.5 ${className}`}>
    <div className="mb-1 flex items-baseline justify-between gap-3">
      <h2 className="text-lg">{titulo}</h2>{extra}
    </div>
    {children}
  </section>
)
const LeerFallo = ({ e }: { e: Error }) => <Fallo>No se ha podido leer: {e.message}</Fallo>
const Cargando = () => <p className="py-2 text-suave">Cargando…</p>

/** Lo que sale como mucho en «Por revisar» y, entre las dos listas de la derecha, para que no sean más altas que tres carteras. */
const MAX_REVISAR = 6, MAX_DERECHA = 8

/** Inicio, en una pantalla de portátil: a la izquierda, una fila por cartera modelo (su panel de color), con el mismo periodo, la misma escala y el mismo
 *  día señalado en todas; a la derecha, lo que hay que revisar y el seguimiento. Los índices están en Mercado. Descargas y revisión
 *  llegan de App, que las lee una vez para la barra de estado. */
export default function Inicio({ estado: { descargas, revision, error: errorEstado } }: { estado: Estado }) {
  // Cada parte: null mientras carga, Error si falla su lectura (lo dice ella misma, no se queda «cargando»).
  const [carteras, setCarteras] = useState<Cartera[] | Error | null>(null)
  const [indices, setIndices] = useState<Map<string, string>>(new Map()) // nombre de cada índice de referencia
  const [resumenes, setResumenes] = useState<Map<number, ResumenCartera | null | Error>>(new Map())
  const [seg, setSeg] = useState<Seguido[] | Error | null>(null)
  const [error, setError] = useState('')
  const [periodo, setPeriodo] = useState<Periodo>('ytd')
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
  const valores = [...resumenes.values()].flatMap((r) => (r && !(r instanceof Error) ? [...r.periodos[periodo].linea, ...r.periodos[periodo].lineaRef] : [])).map((p) => p.valor)
  const escala: [number, number] = [Math.min(0, ...valores), Math.max(0, ...valores)] // la misma en todas, para compararlas

  return (
    <div className="space-y-2.5">
      <h1 className="sr-only">Inicio</h1>
      {errorEstado && <p className="text-baja">No se ha podido leer el estado (descargas, base o revisión): {errorEstado}</p>}
      {error && <p className="text-baja">No se ha podido crear la cartera: {error}</p>}
      {descargas && <AlarmasDescargas tareas={descargas} />}

      {Array.isArray(carteras) && carteras.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-4">
            <p className="text-xl font-extrabold tracking-tight sm:text-2xl">{titular(conTarjeta.map((c) => {
              const r = resumenes.get(c.id), p = r && !(r instanceof Error) ? r.periodos[periodo] : null
              return { nombre: c.nombre, r: p?.r ?? null, ref: p?.ref ?? null }
            })) || 'Calculando las carteras…'}</p>
            <p className="text-sm text-suave">{ultimoDato && `hasta el ${diaCorto(ultimoDato)} · `}línea fina, la referencia</p>
          </div>
          {vacias.map((c) => <p key={c.id} className="text-suave">{c.nombre}: sin fondos o sin datos suficientes. <a href={`#/cartera/${c.id}`} className="font-medium text-texto underline">Añadir fondos</a></p>)}
          <div role="group" aria-label="Periodo de las carteras" className="pestanas ml-auto">
            {PERIODOS.map(([k, t]) => <button key={k} onClick={() => setPeriodo(k)} aria-pressed={periodo === k} className="pestana">{t}</button>)}
          </div>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 xl:grid-cols-[minmax(0,1fr)_21.5rem]">
        <div className="flex min-w-0 flex-col gap-2.5">
          {!carteras ? <Cargando />
            : carteras instanceof Error ? <LeerFallo e={carteras} />
            : !carteras.length ? <p className="py-2 text-suave">Aún no hay ninguna cartera modelo. <button onClick={nueva} className="text-acento underline">+ nueva cartera</button></p>
            : !conTarjeta.length ? <p className="py-2 text-suave">Ninguna cartera tiene fondos todavía.</p>
            : conTarjeta.map((c) => <FilaCartera key={c.id} c={c} r={resumenes.get(c.id)} tinta={tinta.get(c.id)!} periodo={periodo} escala={escala} baja={conTarjeta.length > 3} cursor={cursor} alMover={setCursor}
              referencia={c.referencia ? indices.get(c.referencia) ?? c.referencia : 'Ref. de sus fondos'} />)}
        </div>
        <div className="flex min-w-0 flex-col gap-2.5">
          <PorRevisar lista={revisar} fallo={!!errorEstado} tinta={tinta} />
          <ListaSeguimiento seg={seg} n={MAX_DERECHA - Math.min(revisar?.length ?? 0, MAX_REVISAR)} />
        </div>
      </div>
    </div>
  )
}

const diaCorto = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })

/** Una cartera: su panel de color, con lo ganado en el periodo y su relieve frente a la referencia, y sus cifras a 3 años, siempre en el
 *  mismo sitio para compararlas entre filas. Se calcula por su cuenta: mientras tanto, o si falla, lo dice ella. */
function FilaCartera({ c, r, tinta, referencia, periodo, escala, baja, cursor, alMover }: {
  c: Cartera; r: ResumenCartera | null | Error | undefined; tinta: string; referencia: string
  periodo: Periodo; escala: [number, number]; baja: boolean; cursor: string | null; alMover: (fecha: string | null) => void
}) {
  const ok = r && !(r instanceof Error) ? r : null
  const p = ok?.periodos[periodo]
  const nombrePeriodo = PERIODOS.find(([k]) => k === periodo)![1].toLowerCase()
  const alto = baja ? 'min-h-32' : 'min-h-43' // con cuatro carteras o más, filas más bajas
  const { tres, tresRef } = ok ?? {}
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] grow md:grid-cols-[minmax(0,1fr)_17.5rem]">
      <TarjetaCartera tinta={tinta} className="grid grid-cols-[minmax(0,1fr)] sm:grid-cols-[15.5rem_minmax(0,1fr)]">
        <div className={`flex flex-col justify-between gap-1.5 py-3.5 pr-2 pl-5 ${baja ? 'sm:h-32 sm:py-2.5' : 'sm:h-43'}`}>
          <div>
            <h2 className="text-lg leading-tight"><a href={`#/cartera/${c.id}`} className="line-clamp-2 hover:underline">{c.nombre}</a></h2>
            <p className="truncate text-sm" title={referencia}>{referencia.replace(/ \(.*/, '')}</p>
          </div>
          <p className={`cifra whitespace-nowrap leading-none ${baja ? 'text-2xl' : 'text-3xl'}`}>{p ? pct(p.r) : '…'}</p>
          <p className="text-sm font-semibold">{p?.r != null && p.ref != null ? textoDif(p.r - p.ref) : p ? 'Sin referencia en este periodo' : r instanceof Error ? 'Sin calcular' : 'Calculando…'}</p>
        </div>
        {p && (p.linea.length > 1
          ? <Relieve serie={p.linea} referencia={p.lineaRef} finRef={p.ref} tinta={tinta} escala={escala} cursor={cursor} alMover={alMover} className={alto}
            etiqueta={`${c.nombre}, ${nombrePeriodo}: ${pct(p.r)}${p.ref != null ? `; ${referencia}, ${pct(p.ref)}` : ''}`} />
          : <p className={`grid place-items-center text-sm ${alto}`}>Sin historia suficiente para este periodo.</p>)}
      </TarjetaCartera>
      <div className="flex items-center bg-panel px-5 py-2.5">
        {r instanceof Error ? <LeerFallo e={r} /> : ok && <FrenteReferencia filas={[
          ['3 años, anual', pct(tres?.rentabilidad), pct(tresRef?.rentabilidad)],
          ['Volatilidad', pct(tres?.volatilidad, 1, false), pct(tresRef?.volatilidad, 1, false)],
          ['Caída máxima', pct(tres?.max_caida), pct(tresRef?.max_caida)],
          ['Semana', pct(ok.semana), null],
        ]} />}
      </div>
    </section>
  )
}

/** Los fondos de las carteras con algo pendiente, los mismos que cuenta la barra de estado: dos líneas cada uno; el detalle, en Revisión. */
function PorRevisar({ lista, fallo, tinta }: { lista: PorRevisarFondo[] | null; fallo: boolean; tinta: Map<number, string> }) {
  const n = lista?.length ?? 0
  return (
    <Bloque titulo={<>Por revisar{n > 0 && <span className="font-normal text-suave"> {n}</span>}</>}
      extra={<a href="#/revision" className="text-sm font-medium underline">{n > MAX_REVISAR ? `Ver los ${n}` : 'Abrir revisión'}</a>}>
      {!lista ? fallo ? <p className="py-2 text-suave">Sin leer.</p> : <Cargando />
        : !n ? <p className="py-1 text-suave">Nada: ni señales, ni fondos fuera de banda, ni novedades.</p>
        : (
          <ul className="divide-y divide-borde">
            {lista.slice(0, MAX_REVISAR).map((f) => (
              <li key={f.isin} className="py-1.5 last:pb-0">
                <p className="flex items-center gap-1.5">
                  <a href={`#/fondo/${f.isin}`} title={f.nombre} className="min-w-0 flex-1 truncate leading-snug font-semibold hover:underline">{f.nombre}</a>
                  {f.carteras.map((c) => <MiniTarjeta key={c.id} tinta={tinta.get(c.id)} nombre={c.nombre} />)}
                </p>
                <p className="truncate text-sm leading-snug" title={f.motivos.map((m) => `${m.titulo}: ${m.texto}`).join(' ')}>
                  <span className="font-semibold text-baja">{[...new Set(f.motivos.map((m) => m.titulo))].join(' y ')}</span>: {f.motivos.map((m) => m.corto).join(', ')}
                </p>
              </li>
            ))}
          </ul>
        )}
    </Bloque>
  )
}

/** Los `n` primeros del seguimiento: los que tienen novedades (gestor, flujos, patrimonio) y los que más cambian de nota en un mes. */
function ListaSeguimiento({ seg, n }: { seg: Seguido[] | Error | null; n: number }) {
  return (
    <Bloque className="flex-1" titulo="Seguimiento" extra={<a href="#/seguimiento" className="text-sm font-medium underline">{Array.isArray(seg) && seg.length ? `Ver los ${seg.length}` : 'Ver lista'}</a>}>
      {seg instanceof Error ? <LeerFallo e={seg} /> : !seg ? <Cargando /> : !seg.length ? <p className="py-2 text-suave">No sigues ningún fondo. Desde el screener o una ficha, «s» lo añade.</p>
        : (<>
          <p className="text-xs text-suave">Los que más cambian de nota en un mes</p>
          <ul>
            {seg.slice(0, n).map((f) => (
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
        </>)}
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
