import { useEffect, useState } from 'react'
import { calcularCartera } from '../calculo/cartera'
import { cifra, fecha, hoy, pct } from '../calculo/formato'
import { tintas } from '../calculo/jornada'
import { rendimientos, simularCartera } from '../calculo/metricas'
import { haceAnos, haceDias, variacion, type Punto } from '../calculo/series'
import { cercano, tramo } from '../calculo/ejes'
import type { Tarea } from '../calculo/vigilancia'
import { evolucion, type NotaSemanal } from '../calculo/senales'
import { porRevisar, type PorRevisar as PorRevisarFondo } from '../calculo/pendientes'
import type { Estado } from '../App'
import AnilloNota from '../componentes/AnilloNota'
import LineaTarjeta from '../componentes/LineaTarjeta'
import TarjetaCartera, { MiniTarjeta } from '../componentes/TarjetaCartera'
import { cartera as leerCartera, categoriasReferencia, indicesReferencia, nuevaCartera, carteras as leerCarteras, notasDe, referenciaSeries, refCartera, seguidos, type Cartera, fondosEnCarteras, datosNovedades, umbrales } from '../datos/consultas'
import { cargarFondo } from '../datos/series'
import { novedades, umbralesNovedades, type Novedad } from '../calculo/novedades'
import Fallo from '../componentes/Fallo'

/** El periodo de las tarjetas: el mismo para todas. */
const PERIODOS = [['ytd', 'Este año'], ['1a', '12 meses'], ['3a', '3 años']] as const
type Periodo = (typeof PERIODOS)[number][0]
/** La cartera y su referencia en un periodo: lo que ganan (sin anualizar) y su línea. */
type Tramo = { r: number | null; ref: number | null; linea: Punto[]; lineaRef: Punto[] }
type ResumenCartera = {
  periodos: Record<Periodo, Tramo>
  semana: number | null
  ultimo: string // día del último valor simulado
  r3?: number; vol3?: number; caida3?: number
  vsRef3: number | null // rentabilidad anual a 3 años menos la de la referencia combinada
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
  const r3 = m['3a']?.rentabilidad, ref3 = calc.referencia?.['3a']?.rentabilidad
  // sin historia hasta el principio del periodo, ni cifra ni línea: no se compara desde otra fecha
  const periodo = (desde: string): Tramo => ({
    r: variacion(sim, desde), ref: variacion(calc.referenciaSerie, desde), linea: tramo(sim, desde), lineaRef: tramo(calc.referenciaSerie, desde),
  })
  return {
    ultimo,
    // la del año de la referencia, con cierres de mes exactos, como en la pantalla de la cartera
    periodos: { ytd: { ...periodo(`${+ultimo.slice(0, 4) - 1}-12-31`), ref: calc.referencia?.ytd?.rentabilidad ?? null }, '1a': periodo(haceAnos(ultimo, 1)), '3a': periodo(haceAnos(ultimo, 3)) },
    semana: variacion(sim, haceDias(ultimo, 7)),
    r3, vol3: m['3a']?.volatilidad, caida3: m['3a']?.max_caida,
    vsRef3: r3 != null && ref3 != null ? r3 - ref3 : null,
  }
}

const tono = (v: number) => (v >= 0 ? 'text-sube' : 'text-baja')
/** Bloque en panel: título y, a la derecha, su enlace. */
const Bloque = ({ titulo, extra, className = '', children }: { className?: string; titulo: React.ReactNode; extra?: React.ReactNode; children: React.ReactNode }) => (
  <section className={`min-w-0 panel px-5 py-3 ${className}`}>
    <div className="mb-1 flex items-baseline justify-between gap-3">
      <h2 className="estrecha text-lg font-semibold">{titulo}</h2>{extra}
    </div>
    {children}
  </section>
)
const LeerFallo = ({ e }: { e: Error }) => <Fallo>No se ha podido leer: {e.message}</Fallo>
const Cargando = () => <p className="py-2 text-suave">Cargando…</p>

/** Lo que sale como mucho en «Por revisar» y, entre las dos listas de la derecha, para que no sean más altas que tres carteras. */
const MAX_REVISAR = 6, MAX_DERECHA = 9

/** Inicio, en una pantalla de portátil: a la izquierda, una fila por cartera modelo, con el mismo periodo, la misma escala y el mismo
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
    <div className="space-y-3">
      <h1 className="sr-only">Inicio</h1>
      {errorEstado && <p className="text-baja">No se ha podido leer el estado (descargas, base o revisión): {errorEstado}</p>}
      {error && <p className="text-baja">No se ha podido crear la cartera: {error}</p>}
      {descargas && <AlarmasDescargas tareas={descargas} />}

      {Array.isArray(carteras) && carteras.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <p className="text-lg font-semibold">{PERIODOS.find(([k]) => k === periodo)![1]}{ultimoDato && `, hasta el ${diaCorto(ultimoDato)}`}
            <span className="text-sm font-normal text-suave"> · a trazos, la referencia de cada cartera</span></p>
          {vacias.map((c) => <p key={c.id} className="text-suave">{c.nombre}: sin fondos o sin datos suficientes. <a href={`#/cartera/${c.id}`} className="font-medium text-texto underline">Añadir fondos</a></p>)}
          <div role="group" aria-label="Periodo de las carteras" className="pestanas ml-auto">
            {PERIODOS.map(([k, t]) => <button key={k} onClick={() => setPeriodo(k)} aria-pressed={periodo === k} className="pestana">{t}</button>)}
          </div>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_23.75rem]">
        <div className="flex min-w-0 flex-col panel py-1 pr-5 pl-3">
          {!carteras ? <Cargando />
            : carteras instanceof Error ? <LeerFallo e={carteras} />
            : !carteras.length ? <p className="py-2 text-suave">Aún no hay ninguna cartera modelo. <button onClick={nueva} className="text-acento underline">+ nueva cartera</button></p>
            : !conTarjeta.length ? <p className="py-2 text-suave">Ninguna cartera tiene fondos todavía.</p>
            : conTarjeta.map((c) => <FilaCartera key={c.id} c={c} r={resumenes.get(c.id)} tinta={tinta.get(c.id)!} periodo={periodo} escala={escala} baja={conTarjeta.length > 3} cursor={cursor} alMover={setCursor}
              referencia={c.referencia ? indices.get(c.referencia) ?? c.referencia : 'Ref. de sus fondos'} />)}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <PorRevisar lista={revisar} fallo={!!errorEstado} tinta={tinta} />
          <ListaSeguimiento seg={seg} n={MAX_DERECHA - Math.min(revisar?.length ?? 0, MAX_REVISAR)} />
        </div>
      </div>
    </div>
  )
}

const diaCorto = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })
const puntos = (v: number | null) => (v == null ? '—' : `${v > 0 ? '+' : ''}${cifra(v * 100, 1)} pts`)

/** Una cartera: su tarjeta de color con lo ganado en el periodo, la línea frente a su referencia y seis cifras, siempre en el mismo
 *  sitio para compararlas entre filas. Se calcula por su cuenta: mientras tanto, o si falla, lo dice ella. */
function FilaCartera({ c, r, tinta, referencia, periodo, escala, baja, cursor, alMover }: {
  c: Cartera; r: ResumenCartera | null | Error | undefined; tinta: string; referencia: string
  periodo: Periodo; escala: [number, number]; baja: boolean; cursor: string | null; alMover: (fecha: string | null) => void
}) {
  const ok = r && !(r instanceof Error) ? r : null
  const p = ok?.periodos[periodo]
  const dif = p?.r != null && p.ref != null ? p.r - p.ref : null
  const dia = cursor && p?.linea.length ? cercano(p.linea, cursor) : null
  const nombrePeriodo = PERIODOS.find(([k]) => k === periodo)![1].toLowerCase()
  const alto = baja ? 'h-29' : 'h-39' // con cuatro carteras o más, filas más bajas
  return (
    <section className={`grid flex-1 items-center gap-x-5 gap-y-3 border-t border-borde first:border-t-0 lg:grid-cols-[14.25rem_minmax(0,1fr)_14.75rem] ${baja ? 'py-1.5' : 'py-3'}`}>
      <TarjetaCartera tinta={tinta} className={`flex flex-col justify-between gap-2 px-4 py-3 ${baja ? 'lg:h-29' : 'lg:h-39'}`}>
        <h2 className="text-lg font-semibold leading-tight"><a href={`#/cartera/${c.id}`} className="line-clamp-2 hover:underline">{c.nombre}</a></h2>
        <div>
          <p className={`cifra whitespace-nowrap ${baja ? 'text-2xl' : 'text-3xl'}`}>{p ? pct(p.r) : '…'}</p>
          <p className="mt-1 truncate text-sm" title={referencia}>{referencia.replace(/ \(.*/, '')}{p?.ref != null && `, ${pct(p.ref)}`}</p>
        </div>
      </TarjetaCartera>
      {!ok || !p ? <div className="text-suave lg:col-span-2">{r instanceof Error ? <LeerFallo e={r} /> : 'Calculando…'}</div> : (<>
        <div className="relative min-w-0">
          {p.linea.length > 1 ? <LineaTarjeta serie={p.linea} referencia={p.lineaRef} tinta={tinta} escala={escala} cursor={cursor} alMover={alMover} className={alto}
            etiqueta={`${c.nombre}, ${nombrePeriodo}: ${pct(p.r)}${p.ref != null ? `; ${referencia}, ${pct(p.ref)}` : ''}`} />
            : <p className={`grid place-items-center text-suave ${alto}`}>Sin historia suficiente para este periodo.</p>}
          {dia && <p className="pointer-events-none absolute top-0 left-14 rounded-sm bg-panel px-2 text-sm text-suave">{diaCorto(dia.fecha)}: <b className="font-semibold text-texto">{pct(dia.valor)}</b>{p.lineaRef.length > 0 && `, ref. ${pct(cercano(p.lineaRef, dia.fecha).valor)}`}</p>}
        </div>
        <dl className="grid grid-cols-2 gap-x-4">
          {([[`vs ref. ${nombrePeriodo}`, puntos(dif), dif == null ? '' : tono(dif)], ['Semana', pct(ok.semana)], ['vs ref. 3 a., anual', puntos(ok.vsRef3)], ['3 años, anual', pct(ok.r3)],
            ['Caída máx. 3 años', pct(ok.caida3)], ['Volatilidad 3 años', pct(ok.vol3, 1, false)]] as const).map(([et, v, color = '']) => (
            <div key={et} className={`min-w-0 border-t border-borde nth-[-n+2]:border-t-0 ${baja ? '' : 'py-1'}`}><dt className="truncate text-xs text-suave">{et}</dt><dd className={`cifra whitespace-nowrap text-lg ${color}`}>{v}</dd></div>
          ))}
        </dl>
      </>)}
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
                  <a href={`#/fondo/${f.isin}`} title={f.nombre} className="min-w-0 flex-1 truncate leading-snug font-medium hover:underline">{f.nombre}</a>
                  {f.carteras.map((c) => <MiniTarjeta key={c.id} tinta={tinta.get(c.id)} nombre={c.nombre} />)}
                </p>
                <p className="truncate text-sm leading-snug" title={f.motivos.map((m) => `${m.titulo}: ${m.texto}`).join(' ')}>
                  <span className="font-semibold text-aviso">{[...new Set(f.motivos.map((m) => m.titulo))].join(' y ')}</span>: {f.motivos.map((m) => m.corto).join(', ')}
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
                  {f.nota == null ? <span className="grid h-9 w-9 shrink-0 place-items-center text-suave" title="Sin nota">—</span> : <AnilloNota nota={f.nota} className="h-9 w-9 p-[3px] text-base" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate leading-snug font-medium group-hover:underline" title={f.nombre}>{f.nombre}</span>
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

/** En coral, las alarmas y las tareas que no han pasado cuando tocaba (si todo va bien, solo lo dice la barra de estado). */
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
