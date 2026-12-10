import { useEffect, useState } from 'react'
import { calcularCartera } from '../calculo/cartera'
import { cifra, fecha, hoy, pct } from '../calculo/formato'
import { tintas } from '../calculo/jornada'
import { rendimientos, simularCartera } from '../calculo/metricas'
import { haceAnos, muestra, variacion } from '../calculo/series'
import type { Tarea } from '../calculo/vigilancia'
import { evolucion, type NotaSemanal } from '../calculo/senales'
import { aRevisar, pendientes, textoBanda, type Pendiente } from '../calculo/pendientes'
import type { Estado } from '../App'
import Mini from '../componentes/Mini'
import { cartera as leerCartera, categoriasReferencia, nuevaCartera, carteras as leerCarteras, notasDe, referenciaSeries, refCartera, seguidos, type Cartera, fondosEnCarteras, datosNovedades, seguimiento, umbrales } from '../datos/consultas'
import { cargarFondo, serieEur } from '../datos/series'
import { novedades, umbralesNovedades, type Novedad } from '../calculo/novedades'
import ListaNovedades from '../componentes/ListaNovedades'
import Fallo from '../componentes/Fallo'

type ResumenCartera = {
  año: number | null; añoRef: number | null; linea: number[]
  ultimo: string // día del último valor simulado
  r1?: number; r3?: number; caida3?: number
  vsRef3: number | null // rentabilidad anual a 3 años menos la de la referencia combinada
  n: number // fondos
}
type Seguido = { isin: string; nombre: string; categoria: string | null; myinvestor: boolean; nota: number; semana: number | null; nuevo: boolean; divisa: string | null }

type Comun = { cats: Awaited<ReturnType<typeof categoriasReferencia>>; rf: Map<string, number> }

/** La cartera simulada con su rebalanceo, calculada como en su pantalla (mismas referencias, €STR y bandas), más la línea
 *  del último año y el reparto de hoy. */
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
  return {
    año: variacion(sim, `${+ultimo.slice(0, 4) - 1}-12-31`),
    añoRef: calc.referencia?.ytd?.rentabilidad ?? null, ultimo,
    r1: m['1a']?.rentabilidad, r3, caida3: m['3a']?.max_caida,
    vsRef3: r3 != null && ref3 != null ? r3 - ref3 : null,
    linea: muestra(sim, haceAnos(ultimo, 1)),
    n: lineas.length,
  }
}

/** En seguimiento, lo que merece mirarse: la nota 2 puntos arriba o abajo en la semana (los nuevos van detrás, marcados). */
const seMueve = (f: Seguido) => Math.abs(Math.round(f.semana ?? 0)) >= 2 // redondeada, como se ve
const tono = (v?: number | null) => (v == null ? 'text-suave' : v >= 0 ? 'text-sube' : 'text-baja')
const Seccion = ({ titulo, extra, children, className = '' }: { titulo: string; extra?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <section className={className}>
    <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b-2 border-regla pb-1">
      <h2 className="estrecha text-[22px] font-extrabold uppercase leading-tight">{titulo}</h2>{extra}
    </div>
    {children}
  </section>
)
const LeerFallo = ({ e }: { e: Error }) => <Fallo>No se ha podido leer: {e.message}</Fallo>

/** Inicio: el tablero de las carteras modelo (una fila por cartera) y el seguimiento; los índices están en Mercado.
 *  Descargas y revisión llegan de App, que las lee una vez para la barra de estado. */
export default function Inicio({ estado: { descargas, revision, error: errorEstado } }: { estado: Estado }) {
  // Cada sección: null mientras carga, Error si falla su lectura (lo dice ella misma, no se queda «cargando»).
  const [carteras, setCarteras] = useState<Cartera[] | Error | null>(null)
  const [resumenes, setResumenes] = useState<Map<number, ResumenCartera | null | Error>>(new Map())
  const [seg, setSeg] = useState<Seguido[] | Error | null>(null)
  const [nov, setNov] = useState<{ lista: Novedad[]; enCarteras: Map<string, { id: number }[]>; dias: number } | Error | null>(null)
  const [error, setError] = useState('')
  const falla = (e: Error) => setError(e.message)

  useEffect(() => {
    Promise.all([leerCarteras(), categoriasReferencia(), referenciaSeries(['indice:estr'])]).then(([cs, cats, estr]) => {
      setCarteras(cs)
      const comun = { cats, rf: rendimientos(estr.get('indice:estr')?.semanal ?? new Map()) }
      for (const c of cs) resumen(c, comun).catch((e: Error) => e).then((r) => setResumenes((m) => new Map(m).set(c.id, r)))
    }).catch(setCarteras)
    seguidos().then(async (fs) => {
      const porIsin = new Map<string, NotaSemanal[]>()
      for (const n of await notasDe(fs.map((f) => f.isin))) porIsin.set(n.isin, [...(porIsin.get(n.isin) ?? []), n])
      const semana = Date.now() - 7 * 864e5
      setSeg(fs.flatMap((f) => {
        const notas = porIsin.get(f.isin) ?? []
        const e = evolucion(notas)
        return e ? [{ isin: f.isin, nombre: f.fondo.nombre, categoria: f.fondo.categoria, myinvestor: f.myinvestor, nota: e.nota, semana: e.semana, nuevo: Date.parse(f.alta) >= semana, divisa: f.fondo.divisa }] : []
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

  // lo pendiente de cada cartera, contado como en la barra de estado, la cartera y Revisión
  const pendientesDe = (id: number): Pendiente[] | undefined => {
    if (!revision) return undefined
    const c = revision.carteras.find((x) => x.cartera.id === id)
    return c ? pendientes(c) : []
  }
  const ultimoDato = [...resumenes.values()].flatMap((r) => (r && !(r instanceof Error) ? [r.ultimo] : [])).sort().at(-1)
  const nueva = () => nuevaCartera().then((id) => (location.hash = `#/cartera/${id}`)).catch(falla)

  return (
    <div className="space-y-10">
      <h1 className="sr-only">Inicio</h1>
      {errorEstado && <p className="text-baja">No se ha podido leer el estado (descargas, base o revisión): {errorEstado}</p>}
      {error && <p className="text-baja">No se ha podido crear la cartera: {error}</p>}
      {descargas && <AlarmasDescargas tareas={descargas} />}

      <Seccion titulo={`${Array.isArray(carteras) && carteras.length === 1 ? 'Cartera modelo' : 'Carteras modelo'}${ultimoDato ? ` · a ${diaCorto(ultimoDato)}` : ''}`} extra={<button onClick={nueva} className="-my-1 py-1 text-suave hover:text-acento">+ nueva cartera</button>}>
        {!carteras ? <p className="py-3 text-suave">Cargando…</p>
          : carteras instanceof Error ? <LeerFallo e={carteras} />
          : !carteras.length ? <p className="py-3 text-suave">Aún no hay ninguna cartera modelo: «+ nueva cartera» crea una.</p>
          : <TablaCarteras carteras={carteras} resumenes={resumenes} pendientesDe={pendientesDe} />}
      </Seccion>

      <Novedades nov={nov} carteras={Array.isArray(carteras) ? carteras : []} />
      <ListaSeguimiento seg={seg} />
    </div>
  )
}

const diaCorto = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
const puntos = (v: number | null) => (v == null ? '—' : `${v > 0 ? '+' : ''}${cifra(v * 100, 1)} pts`)
const colorLinea = (l: number[]) => (l.length > 1 && l.at(-1)! < l[0] ? 'baja' : 'acento')
const nFondos = (n: number) => `${n} ${n === 1 ? 'fondo' : 'fondos'}`

/** Rebalanceo en pocas palabras: la banda si rebalancea por bandas; si no, el calendario. */
const textoRebalanceo = (c: Cartera) => c.rebalanceo === 'bandas' ? `Bandas ${textoBanda({ banda: c.banda || 5, tipo: c.banda_tipo })}`
  : c.rebalanceo === 'ninguno' ? 'Sin rebalanceo' : `${c.rebalanceo[0].toUpperCase()}${c.rebalanceo.slice(1)}`

/** Lo pendiente de una cartera en una línea: cuántos fondos y el primero (el detalle, en Revisión); si la revisión aún no ha llegado, nada. */
function Avisos({ ps }: { ps?: Pendiente[] }) {
  if (ps === undefined) return <span className="text-suave">…</span>
  if (!ps.length) return <span className="text-suave"><span className="text-sube" aria-hidden="true">● </span>sin avisos</span>
  const linea = (p: Pendiente) => `${p.nombre}: ${p.titulo.toLowerCase()}`
  return (
    <span className="block max-w-56">
      <a href="#/revision" title={ps.map((p) => `${linea(p)}. ${p.texto}`).join('\n')} className="text-aviso hover:underline">▲ {aRevisar(ps)} a revisar</a>
      <span className="block truncate text-[12px] text-suave">{linea(ps[0])}</span>
    </span>
  )
}

const Nombre = ({ c, tinta }: { c: Cartera; tinta?: string }) => (
  <span className="flex items-center gap-2">
    <i aria-hidden="true" className="inline-block h-3 w-3 shrink-0" style={{ background: tinta }} />
    <a href={`#/cartera/${c.id}`} className="estrecha text-[17px] font-bold uppercase leading-tight tracking-[0.02em] hover:text-acento">{c.nombre}</a>
  </span>
)

/** Las carteras modelo en una tabla, una fila por cartera con su tinta; en el móvil, un bloque por cartera con lo esencial.
 *  Cada fila se calcula por su cuenta: mientras tanto, o si falla, lo dice esa fila. */
function TablaCarteras({ carteras, resumenes, pendientesDe }: { carteras: Cartera[]; resumenes: Map<number, ResumenCartera | null | Error>; pendientesDe: (id: number) => Pendiente[] | undefined }) {
  const tinta = tintas(carteras.map((c) => c.id))
  const estado = (c: Cartera) => {
    const r = resumenes.get(c.id)
    return !resumenes.has(c.id) ? 'calculando…' : r instanceof Error ? <LeerFallo e={r} /> : !r ? <>Sin fondos o sin datos suficientes. <a href={`#/cartera/${c.id}`} className="text-acento hover:underline">Añadir fondos ›</a></> : null
  }
  const th = 'rotulo px-2.5 pt-2 pb-1.5 align-bottom whitespace-nowrap', thn = `${th} text-right`
  return (
    <>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-borde">
              <th scope="col" className={`${th} pl-1 text-left`}>Cartera</th>
              <th scope="col" className={`${th} text-left`}>Avisos</th>
              <th scope="col" className={thn}>En el año</th>
              <th scope="col" className={thn}>1 año</th>
              <th scope="col" className={thn} title="Rentabilidad anual">3 años</th>
              <th scope="col" className={thn} title="Rentabilidad anual a 3 años menos la de su referencia">vs ref.</th>
              <th scope="col" className={thn}>Caída máx.</th>
              <th scope="col" className={`${th} text-left`}>Último año</th>
            </tr>
          </thead>
          <tbody>
            {carteras.map((c) => {
              const r = resumenes.get(c.id), falta = estado(c)
              const td = 'px-2.5 py-3.5 text-right whitespace-nowrap tabular'
              return (
                <tr key={c.id} className="border-b border-borde hover:bg-borde/25">
                  <td className="py-3.5 pr-2.5 pl-1">
                    <Nombre c={c} tinta={tinta.get(c.id)} />
                    <p className="mt-0.5 pl-5 text-[12px] whitespace-nowrap text-suave">{textoRebalanceo(c)}{r && !(r instanceof Error) ? ` · ${nFondos(r.n)}` : ''}</p>
                  </td>
                  <td className="px-2.5 py-3.5 text-[13px]"><Avisos ps={pendientesDe(c.id)} /></td>
                  {falta || !r || r instanceof Error ? <td colSpan={6} className="px-2.5 py-3.5 text-suave">{falta}</td> : (<>
                    <td className={td}>
                      <span className={`cifra block text-[28px] leading-none font-extrabold ${tono(r.año)}`}>{pct(r.año)}</span>
                      <span className="block text-[12px] text-suave">{r.añoRef != null ? `ref. ${pct(r.añoRef)}` : 'sin referencia'}</span>
                    </td>
                    <td className={`${td} ${tono(r.r1)}`}>{pct(r.r1)}</td>
                    <td className={`${td} ${tono(r.r3)}`}>{pct(r.r3)}</td>
                    <td className={`${td} ${tono(r.vsRef3)}`}>{puntos(r.vsRef3)}</td>
                    <td className={`${td} text-baja`}>{pct(r.caida3)}</td>
                    <td className="px-2.5 py-3.5"><Mini valores={r.linea} color={tinta.get(c.id)} className="h-8.5 w-32" /></td>
                  </>)}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-col gap-3 sm:hidden">
        {carteras.map((c) => {
          const r = resumenes.get(c.id), falta = estado(c)
          return (
            <article key={c.id} className="flex flex-col gap-3 rounded-lg border border-borde bg-panel p-4">
              <Nombre c={c} tinta={tinta.get(c.id)} />
              {falta || !r || r instanceof Error ? <div className="text-suave">{falta}</div> : (<>
                <div><span className={`cifra text-[44px] leading-none font-extrabold tabular ${tono(r.año)}`}>{pct(r.año)}</span><span className="ml-2 text-suave">en el año{r.añoRef != null && ` · ref. ${pct(r.añoRef)}`}</span></div>
                <Mini valores={r.linea} color={tinta.get(c.id)} area className="h-14 w-full" />
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                  {([['1 año', pct(r.r1), tono(r.r1)], ['3 años', pct(r.r3), tono(r.r3)],
                    ['vs ref.', puntos(r.vsRef3), tono(r.vsRef3)], ['Caída máx.', pct(r.caida3), 'text-baja']] as const).map(([et, v, cls]) => (
                    <div key={et}><dt className="text-[12px] text-suave">{et}</dt><dd className={`tabular ${cls}`}>{v}</dd></div>
                  ))}
                </dl>
                <div className="text-[13px]"><Avisos ps={pendientesDe(c.id)} /></div>
                <a href={`#/cartera/${c.id}`} className="text-[13px] text-suave hover:text-acento">{nFondos(r.n)} · ver cartera ›</a>
              </>)}
            </article>
          )
        })}
      </div>
      <p className="mt-2 text-[12px] text-suave">Caída máxima a 3 años. La línea, el último año simulado con su rebalanceo.</p>
    </>
  )
}

/** Seis fondos del seguimiento: primero los que se mueven (±2 puntos de nota en la semana), después los nuevos y los de mejor nota. */
function ListaSeguimiento({ seg: dato }: { seg: Seguido[] | Error | null }) {
  const seg = dato instanceof Error ? null : dato
  const vistos = (seg ?? []).slice(0, 6)
  // Valor del último año, solo de los fondos que se ven. La línea es accesoria: si una serie falla, ese fondo va sin ella.
  const [lineas, setLineas] = useState<Map<string, number[]>>(new Map())
  useEffect(() => {
    for (const f of vistos) serieEur(f.isin, f.divisa).then((s) => s.length && setLineas((m) => new Map(m).set(f.isin, muestra(s, haceAnos(s.at(-1)!.fecha, 1))))).catch(() => {})
  }, [vistos.map((f) => f.isin).join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const nMueven = (seg ?? []).filter(seMueve).length
  return (
    <Seccion titulo="Seguimiento" extra={<a href="#/seguimiento" className="-my-1 py-1 text-suave hover:text-acento">{seg?.length ? `ver los ${seg.length}` : 'ver lista'}</a>}>
      {dato instanceof Error ? <LeerFallo e={dato} /> : !seg ? <p className="text-suave">Cargando…</p> : !seg.length ? <p className="text-suave">No sigues ningún fondo. Desde el screener o una ficha, «s» lo añade.</p>
        : (<>
        <p className="mb-1 text-[12px] text-suave">{nMueven ? `${nMueven === 1 ? 'Uno se mueve' : `${nMueven} se mueven`} ±2 puntos de nota en la semana; ` : 'Primero '}{nMueven ? 'después, ' : ''}los nuevos y los de mejor nota.</p>
        <ul className="grid gap-x-10 lg:grid-cols-2">
          {vistos.map((f) => (
            <li key={f.isin}>
              <a href={`#/fondo/${f.isin}`} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 border-b border-borde py-2 hover:text-acento">
                <span className="min-w-0">
                  <span className="block truncate">{f.nombre}</span>
                  <span className="block truncate text-[12px] text-suave">
                    {f.categoria ?? 'Sin categoría'}{f.nuevo && <> · <span className="text-acento">nuevo</span></>}
                    {f.myinvestor && <span className="ml-1.5 rounded-sm border border-acento/60 px-1 align-[1px] text-[11px] font-medium text-acento" title="Se puede comprar en MyInvestor">MI</span>}
                  </span>
                </span>
                <Mini valores={lineas.get(f.isin) ?? []} color={colorLinea(lineas.get(f.isin) ?? [])} className="h-6 w-16" />
                <span className="w-14 text-right">
                  <span className="cifra block text-2xl leading-none tabular text-texto">{Math.round(f.nota)}</span>
                  <span title="Cambio de nota en la semana" className={`block text-[12px] tabular ${seMueve(f) ? `font-medium ${tono(f.semana)}` : 'text-suave'}`}>
                    {f.semana == null ? '—' : `${Math.round(f.semana) > 0 ? '+' : ''}${Math.round(f.semana)}`}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </>)}
    </Seccion>
  )
}

const hora = (ts: string) => `${fecha(ts)} ${new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`

/** En naranja, las alarmas y las tareas que no han pasado cuando tocaba (si todo va bien, solo lo dice la barra de estado). */
function AlarmasDescargas({ tareas }: { tareas: Tarea[] }) {
  const mal = tareas.filter((t) => t.alarmas.length || t.atrasada)
  if (!mal.length) return null
  return (
    <section role="alert" className="rounded-lg border border-baja/60 p-3">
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

/** Novedades de tus fondos sin entrar en cada ficha: cambios de gestor recientes y movimientos fuertes de su patrimonio. */
function Novedades({ nov, carteras }: { nov: { lista: Novedad[]; enCarteras: Map<string, { id: number }[]>; dias: number } | Error | null; carteras: Cartera[] }) {
  const tinta = tintas(carteras.map((c) => c.id))
  if (!nov || (!(nov instanceof Error) && !nov.lista.length)) return null // sin novedades, ni título
  return (
    <Seccion titulo="Novedades de tus fondos">
      {nov instanceof Error ? <LeerFallo e={nov} /> : (
        <ListaNovedades lista={nov.lista} conFondo tintas={new Map([...nov.enCarteras].map(([i, cs]) => [i, cs.map((c) => tinta.get(c.id)).filter((t): t is string => !!t)]))}
          enlace={(n) => <a href={`#/fondo/${n.isin}`} className="text-acento hover:underline">ver ficha ›</a>} />
      )}
    </Seccion>
  )
}
