import { useEffect, useState } from 'react'
import { calcularCartera } from '../calculo/cartera'
import { cifra, fecha, hoy, pct } from '../calculo/formato'
import { tintas } from '../calculo/jornada'
import { rendimientos, simularCartera } from '../calculo/metricas'
import { haceAnos, haceDias, variacion, type Punto } from '../calculo/series'
import { cercano, tramo } from '../calculo/ejes'
import type { Tarea } from '../calculo/vigilancia'
import { evolucion, type NotaSemanal } from '../calculo/senales'
import { aRevisar, pendientes, textoBanda } from '../calculo/pendientes'
import type { Estado } from '../App'
import AnilloNota from '../componentes/AnilloNota'
import LineaTarjeta from '../componentes/LineaTarjeta'
import TarjetaCartera from '../componentes/TarjetaCartera'
import { cartera as leerCartera, categoriasReferencia, indicesReferencia, nuevaCartera, carteras as leerCarteras, notasDe, referenciaSeries, refCartera, seguidos, type Cartera, fondosEnCarteras, datosNovedades, seguimiento, umbrales } from '../datos/consultas'
import { cargarFondo } from '../datos/series'
import { novedades, umbralesNovedades, type Novedad } from '../calculo/novedades'
import ListaNovedades from '../componentes/ListaNovedades'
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
  n: number // fondos
}
type Seguido = { isin: string; nombre: string; categoria: string | null; nota: number; semana: number | null; nuevo: boolean }
type Nov = { lista: Novedad[]; enCarteras: Map<string, { id: number }[]>; dias: number }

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
    n: lineas.length,
  }
}

/** En seguimiento, lo que merece mirarse: la nota 2 puntos arriba o abajo en la semana (los nuevos van detrás, marcados). */
const seMueve = (f: Seguido) => Math.abs(Math.round(f.semana ?? 0)) >= 2 // redondeada, como se ve
const tono = (v?: number | null) => (v == null ? 'text-suave' : v >= 0 ? 'text-sube' : 'text-baja')
/** Bloque en panel: título y, a la derecha, su enlace. */
const Bloque = ({ titulo, extra, children }: { titulo: string; extra?: React.ReactNode; children: React.ReactNode }) => (
  <section className="min-w-0 panel px-5 py-4">
    <div className="mb-1.5 flex items-baseline justify-between gap-3">
      <h2 className="estrecha text-lg font-semibold">{titulo}</h2>{extra}
    </div>
    {children}
  </section>
)
const LeerFallo = ({ e }: { e: Error }) => <Fallo>No se ha podido leer: {e.message}</Fallo>
const Cargando = () => <p className="py-2 text-suave">Cargando…</p>

/** Inicio, casi todo en una pantalla de portátil: las carteras modelo en una fila de tarjetas, con el mismo periodo y el mismo
 *  día señalado en todas, y debajo el seguimiento y las novedades; los índices están en Mercado. Descargas y revisión llegan de
 *  App, que las lee una vez para la barra de estado. */
export default function Inicio({ estado: { descargas, revision, error: errorEstado } }: { estado: Estado }) {
  // Cada parte: null mientras carga, Error si falla su lectura (lo dice ella misma, no se queda «cargando»).
  const [carteras, setCarteras] = useState<Cartera[] | Error | null>(null)
  const [indices, setIndices] = useState<Map<string, string>>(new Map()) // nombre de cada índice de referencia
  const [resumenes, setResumenes] = useState<Map<number, ResumenCartera | null | Error>>(new Map())
  const [seg, setSeg] = useState<Seguido[] | Error | null>(null)
  const [nov, setNov] = useState<Nov | Error | null>(null)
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
    seguidos().then(async (fs) => {
      const porIsin = new Map<string, NotaSemanal[]>()
      for (const n of await notasDe(fs.map((f) => f.isin))) porIsin.set(n.isin, [...(porIsin.get(n.isin) ?? []), n])
      const semana = Date.now() - 7 * 864e5
      setSeg(fs.flatMap((f) => {
        const e = evolucion(porIsin.get(f.isin) ?? [])
        return e ? [{ isin: f.isin, nombre: f.fondo.nombre, categoria: f.fondo.categoria, nota: e.nota, semana: e.semana, nuevo: Date.parse(f.alta) >= semana }] : []
      }).sort((a, b) => Number(seMueve(b)) - Number(seMueve(a)) || Number(b.nuevo) - Number(a.nuevo) || Math.abs(b.semana ?? 0) - Math.abs(a.semana ?? 0) || b.nota - a.nota))
    }).catch(setSeg)
    // Novedades de los fondos de tus carteras y de seguimiento (cambios de gestor de los últimos días, flujos y patrimonio).
    Promise.all([fondosEnCarteras(), seguimiento(), umbrales()]).then(async ([enCarteras, segs, us]) => {
      const u = umbralesNovedades(us)
      const isins = [...new Set([...enCarteras.keys(), ...segs.map((x) => x.isin)])]
      const desde = new Date(Date.now() - u.novedad_dias * 864e5).toISOString().slice(0, 10)
      setNov({ lista: novedades(await datosNovedades(isins, desde), u), enCarteras, dias: u.novedad_dias })
    }).catch(setNov)
  }, [])

  const cs = Array.isArray(carteras) ? carteras : []
  const tinta = tintas(cs.map((c) => c.id))
  const ultimoDato = [...resumenes.values()].flatMap((r) => (r && !(r instanceof Error) ? [r.ultimo] : [])).sort().at(-1)
  const nRevisar = new Map(revision?.carteras.map((rc) => [rc.cartera.id, aRevisar(pendientes(rc))])) // fondos de cada cartera, como en la barra de estado
  const nueva = () => nuevaCartera().then((id) => (location.hash = `#/cartera/${id}`)).catch((e: Error) => setError(e.message))

  // una cartera sin fondos no gasta una tarjeta: se dice en la barra
  const vacias = cs.filter((c) => resumenes.has(c.id) && resumenes.get(c.id) === null)
  const conTarjeta = cs.filter((c) => !vacias.includes(c))

  return (
    <div className="space-y-3">
      <h1 className="sr-only">Inicio</h1>
      {errorEstado && <p className="text-baja">No se ha podido leer el estado (descargas, base o revisión): {errorEstado}</p>}
      {error && <p className="text-baja">No se ha podido crear la cartera: {error}</p>}
      {descargas && <AlarmasDescargas tareas={descargas} />}

      {!carteras ? <Cargando />
        : carteras instanceof Error ? <LeerFallo e={carteras} />
        : !carteras.length ? <p className="text-suave">Aún no hay ninguna cartera modelo. <button onClick={nueva} className="text-acento underline">+ nueva cartera</button></p>
        : (<>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <p className="text-lg font-semibold">{PERIODOS.find(([k]) => k === periodo)![1]}{ultimoDato && `, hasta el ${diaCorto(ultimoDato)}`}</p>
            {vacias.map((c) => <p key={c.id} className="text-suave">{c.nombre}: {c.recibida ? 'sin precios suficientes todavía' : 'sin fondos o sin datos suficientes'}. <a href={`#/cartera/${c.id}`} className="font-medium text-texto underline">{c.recibida ? 'Ver' : 'Añadir fondos'}</a></p>)}
            <div role="group" aria-label="Periodo de las carteras" className="pestanas ml-auto">
              {PERIODOS.map(([k, t]) => <button key={k} onClick={() => setPeriodo(k)} aria-pressed={periodo === k} className="pestana">{t}</button>)}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-[repeat(auto-fit,minmax(20rem,1fr))]">
            {conTarjeta.map((c) => <ColumnaCartera key={c.id} c={c} r={resumenes.get(c.id)} tinta={tinta.get(c.id)!} revisar={nRevisar.get(c.id) ?? 0} periodo={periodo} cursor={cursor} alMover={setCursor}
              referencia={c.referencia ? indices.get(c.referencia) ?? c.referencia : 'Ref. de sus fondos'} />)}
          </div>
        </>)}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,2.6fr)_minmax(0,1fr)]">
        <ListaSeguimiento seg={seg} />
        <Novedades nov={nov} tinta={tinta} />
      </div>

      <p className="text-xs text-suave">
        A trazos, la referencia de cada cartera. Volatilidad y caída máxima a 3 años; vs ref., rentabilidad anual a 3 años menos la de su referencia. ▲ ▼, cambio de nota en la semana (en color, ±2 puntos o más).
      </p>
    </div>
  )
}

const diaCorto = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })
const puntos = (v: number | null) => (v == null ? '—' : `${v > 0 ? '+' : ''}${cifra(v * 100, 1)} pts`)
const nFondos = (n: number) => `${n} ${n === 1 ? 'fondo' : 'fondos'}`

/** Rebalanceo en pocas palabras («Real, pesos de hoy» en la que llega de Finanzas): la banda si rebalancea por bandas; si no, el calendario. */
const textoRebalanceo = (c: Cartera) => c.recibida ? 'Real, pesos de hoy' : c.rebalanceo === 'bandas' ? `Bandas ${textoBanda({ banda: c.banda || 5, tipo: c.banda_tipo })}`
  : c.rebalanceo === 'ninguno' ? 'Sin rebalanceo' : `${c.rebalanceo[0].toUpperCase()}${c.rebalanceo.slice(1)}`

/** Una cartera: su tarjeta de color con lo ganado en el periodo, la línea frente a su referencia y siete cifras.
 *  Se calcula por su cuenta: mientras tanto, o si falla, lo dice ella. */
function ColumnaCartera({ c, r, tinta, referencia, revisar, periodo, cursor, alMover }: {
  c: Cartera; r: ResumenCartera | null | Error | undefined; tinta: string; referencia: string; revisar: number
  periodo: Periodo; cursor: string | null; alMover: (fecha: string | null) => void
}) {
  const ok = r && !(r instanceof Error) ? r : null
  const p = ok?.periodos[periodo]
  const dif = p?.r != null && p.ref != null ? p.r - p.ref : null
  const dia = cursor && p?.linea.length ? cercano(p.linea, cursor) : null
  return (
    <section className="min-w-0 panel p-2">
      <TarjetaCartera tinta={tinta} className="px-4 pt-2.5 pb-3">
        <div className="flex min-h-7 items-center justify-between gap-3">
          <h2 className="min-w-0 text-lg font-semibold leading-tight"><a href={`#/cartera/${c.id}`} className="block truncate hover:underline">{c.nombre}</a></h2>
          {revisar > 0 && <a href="#/revision" className="shrink-0 rounded-sm bg-[#171a21] px-2.5 py-0.5 text-sm font-medium text-white hover:underline">▲ {revisar} a revisar</a>}
        </div>
        <div className="mt-2 flex items-end justify-between gap-3">
          <span className="cifra whitespace-nowrap text-3xl">{p ? pct(p.r) : '…'}</span>
          <span className="min-w-0 text-right text-sm leading-snug"><span title={referencia}>{referencia.replace(/ \(.*/, '')}</span>{p?.ref != null && `, ${pct(p.ref)}`}<br />{textoRebalanceo(c)}{ok && `, ${nFondos(ok.n)}`}</span>
        </div>
      </TarjetaCartera>
      {!ok || !p ? <div className="px-3 py-4 text-suave">{r instanceof Error ? <LeerFallo e={r} /> : 'Calculando…'}</div> : (
        <div className="px-3 pt-2 pb-2">
          <div className="mb-1.5 flex min-h-6 items-center justify-between gap-3 text-sm">
            <span className="text-suave tabular">{dia && <>{diaCorto(dia.fecha)}: <b className="font-semibold text-texto">{pct(dia.valor)}</b>{p.lineaRef.length > 0 && `, ref. ${pct(cercano(p.lineaRef, dia.fecha).valor)}`}</>}</span>
            {dif != null && <span className={`shrink-0 rounded-sm px-2.5 py-0.5 font-medium ${dif >= 0 ? 'bg-tinte-sube text-sube' : 'bg-tinte-baja text-baja'}`}>{cifra(Math.abs(dif) * 100, 1)} pts {dif >= 0 ? 'más' : 'menos'}</span>}
          </div>
          {p.linea.length > 1 ? <LineaTarjeta serie={p.linea} referencia={p.lineaRef} tinta={tinta} cursor={cursor} alMover={alMover}
            etiqueta={`${c.nombre}, ${PERIODOS.find(([k]) => k === periodo)![1].toLowerCase()}: ${pct(p.r)}${p.ref != null ? `; ${referencia}, ${pct(p.ref)}` : ''}`} />
            : <p className="grid h-36 place-items-center text-suave">Sin historia suficiente para este periodo.</p>}
          <dl className="mt-1.5 grid grid-cols-4 gap-x-2 gap-y-1.5 border-t border-borde pt-2">
            {([['Último año', pct(ok.periodos['1a'].r)], ['Su referencia', pct(ok.periodos['1a'].ref)], ['Semana', pct(ok.semana)], ['3 años, anual', pct(ok.r3)],
              ['vs ref. 3 años', puntos(ok.vsRef3)], ['Volatilidad', pct(ok.vol3, 1, false)], ['Caída máx.', pct(ok.caida3)]] as const).map(([et, v]) => (
              <div key={et} className="min-w-0"><dt className="truncate text-xs text-suave">{et}</dt><dd className="cifra whitespace-nowrap text-lg">{v}</dd></div>
            ))}
          </dl>
        </div>
      )}
    </section>
  )
}

/** Seis fondos del seguimiento: primero los que se mueven (±2 puntos de nota en la semana), después los nuevos y los de mejor nota. */
function ListaSeguimiento({ seg }: { seg: Seguido[] | Error | null }) {
  const mov = (f: Seguido) => {
    const s = f.semana == null ? null : Math.round(f.semana)
    return s == null ? '—' : s > 0 ? `▲${s}` : s < 0 ? `▼${-s}` : '='
  }
  return (
    <Bloque titulo="Seguimiento" extra={<a href="#/seguimiento" className="text-sm font-medium underline">{Array.isArray(seg) && seg.length ? `Ver los ${seg.length}` : 'Ver lista'}</a>}>
      {seg instanceof Error ? <LeerFallo e={seg} /> : !seg ? <Cargando /> : !seg.length ? <p className="py-2 text-suave">No sigues ningún fondo. Desde el screener o una ficha, «s» lo añade.</p>
        : (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
            {seg.slice(0, 6).map((f) => (
              <li key={f.isin}>
                <a href={`#/fondo/${f.isin}`} className="group grid grid-cols-[auto_minmax(0,1fr)_2.25rem] items-center gap-3 py-1.5">
                  <AnilloNota nota={f.nota} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium group-hover:underline" title={f.nombre}>{f.nombre}</span>
                    <span className="block truncate text-xs text-suave">{f.categoria ?? 'Sin categoría'}{f.nuevo && <b className="font-medium text-texto"> · nuevo</b>}</span>
                  </span>
                  <span title="Cambio de nota en la semana" className={`text-right text-sm font-medium ${seMueve(f) ? tono(f.semana) : 'text-suave'}`}>{mov(f)}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
    </Bloque>
  )
}

/** Novedades de tus fondos sin entrar en cada ficha: cambios de gestor recientes y movimientos fuertes de su patrimonio.
 *  Siempre a la vista, aunque no haya ninguna, para que la pantalla no cambie de forma de una semana a otra. */
function Novedades({ nov, tinta }: { nov: Nov | Error | null; tinta: Map<number, string> }) {
  const [todas, setTodas] = useState(false) // de entrada, dos, para que Inicio quepa en una pantalla
  return (
    <Bloque titulo="Novedades de tus fondos" extra={nov && !(nov instanceof Error) && nov.lista.length > 2
      && <button onClick={() => setTodas(!todas)} aria-expanded={todas} className="text-sm font-medium underline">{todas ? 'Ver menos' : `Ver las ${nov.lista.length}`}</button>}>
      {nov instanceof Error ? <LeerFallo e={nov} /> : !nov ? <Cargando />
        : !nov.lista.length ? <p className="py-2 text-suave">Ninguna en {nov.dias} días: ni cambios de gestor, ni flujos fuertes, ni patrimonio bajo.</p>
        : <ListaNovedades lista={todas ? nov.lista : nov.lista.slice(0, 2)} conFondo tintas={new Map([...nov.enCarteras].map(([i, cs]) => [i, cs.map((c) => tinta.get(c.id)).filter((t): t is string => !!t)]))} />}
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
