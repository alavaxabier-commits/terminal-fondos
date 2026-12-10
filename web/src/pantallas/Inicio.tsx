import { useEffect, useState } from 'react'
import { calcularCartera } from '../calculo/cartera'
import { cifra, fecha, hoy, pct } from '../calculo/formato'
import { tintas } from '../calculo/jornada'
import { rendimientos, simularCartera } from '../calculo/metricas'
import { haceAnos, haceDias, muestra, variacion } from '../calculo/series'
import type { Tarea } from '../calculo/vigilancia'
import { evolucion, type NotaSemanal } from '../calculo/senales'
import { pendientes, textoBanda } from '../calculo/pendientes'
import type { Estado } from '../App'
import Mini from '../componentes/Mini'
import { cartera as leerCartera, categoriasReferencia, nuevaCartera, carteras as leerCarteras, notasDe, referenciaSeries, refCartera, seguidos, type Cartera, fondosEnCarteras, datosNovedades, seguimiento, umbrales } from '../datos/consultas'
import { cargarFondo } from '../datos/series'
import { cuandoNovedad, novedades, umbralesNovedades, type Novedad } from '../calculo/novedades'
import Fallo from '../componentes/Fallo'

type ResumenCartera = {
  año: number | null; añoRef: number | null
  linea: number[]; lineaRef: number[] // último año, la cartera simulada y su referencia, en base 1
  ultimoAno: number | null; ultimoAnoRef: number | null // variación del último año (la leyenda de la línea)
  semana: number | null
  ultimo: string // día del último valor simulado
  r3?: number; vol3?: number; caida3?: number
  vsRef3: number | null // rentabilidad anual a 3 años menos la de la referencia combinada
  n: number // fondos
}
type Seguido = { isin: string; nombre: string; nota: number; semana: number | null; nuevo: boolean }
type Nov = { lista: Novedad[]; enCarteras: Map<string, { id: number }[]>; dias: number }

type Comun = { cats: Awaited<ReturnType<typeof categoriasReferencia>>; rf: Map<string, number> }

const base1 = (v: number[]) => v.map((x) => x / v[0])

/** La cartera simulada con su rebalanceo, calculada como en su pantalla (mismas referencias, €STR y bandas), más la línea
 *  del último año frente a su referencia. */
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
  const ultimo = sim.at(-1)!.fecha, desde = haceAnos(ultimo, 1)
  const r3 = m['3a']?.rentabilidad, ref3 = calc.referencia?.['3a']?.rentabilidad
  // la referencia solo se dibuja si llega al principio del año (desde la semana anterior, porque es semanal)
  const ultimoAnoRef = variacion(calc.referenciaSerie, desde)
  return {
    año: variacion(sim, `${+ultimo.slice(0, 4) - 1}-12-31`),
    añoRef: calc.referencia?.ytd?.rentabilidad ?? null, ultimo,
    linea: base1(muestra(sim, desde)), ultimoAno: variacion(sim, desde),
    lineaRef: ultimoAnoRef == null ? [] : base1(calc.referenciaSerie.filter((p) => p.fecha >= haceDias(desde, 7)).map((p) => p.valor)), ultimoAnoRef,
    semana: variacion(sim, haceDias(ultimo, 7)),
    r3, vol3: m['3a']?.volatilidad, caida3: m['3a']?.max_caida,
    vsRef3: r3 != null && ref3 != null ? r3 - ref3 : null,
    n: lineas.length,
  }
}

/** En seguimiento, lo que merece mirarse: la nota 2 puntos arriba o abajo en la semana (los nuevos van detrás, marcados). */
const seMueve = (f: Seguido) => Math.abs(Math.round(f.semana ?? 0)) >= 2 // redondeada, como se ve
const tono = (v?: number | null) => (v == null ? 'text-suave' : v >= 0 ? 'text-sube' : 'text-baja')
/** Columna con regla arriba: título y, a la derecha, su enlace. */
const Columna = ({ titulo, extra, children }: { titulo: string; extra?: React.ReactNode; children: React.ReactNode }) => (
  <section className="min-w-0 border-t-2 border-regla pt-2">
    <div className="mb-1 flex items-baseline justify-between gap-3">
      <h2 className="estrecha text-[15px] font-bold uppercase tracking-[0.02em]">{titulo}</h2>{extra}
    </div>
    {children}
  </section>
)
const LeerFallo = ({ e }: { e: Error }) => <Fallo>No se ha podido leer: {e.message}</Fallo>
const Cargando = () => <p className="py-2 text-suave">Cargando…</p>
const Cuadro = ({ tinta }: { tinta?: string }) => <i aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0" style={{ background: tinta }} />

/** Inicio: una fila con las carteras modelo, una columna cada una, y otra con lo que hay que revisar, el seguimiento y las
 *  novedades; los índices están en Mercado. Descargas y revisión llegan de App, que las lee una vez para la barra de estado. */
export default function Inicio({ estado: { descargas, revision, error: errorEstado } }: { estado: Estado }) {
  // Cada parte: null mientras carga, Error si falla su lectura (lo dice ella misma, no se queda «cargando»).
  const [carteras, setCarteras] = useState<Cartera[] | Error | null>(null)
  const [resumenes, setResumenes] = useState<Map<number, ResumenCartera | null | Error>>(new Map())
  const [seg, setSeg] = useState<Seguido[] | Error | null>(null)
  const [nov, setNov] = useState<Nov | Error | null>(null)
  const [error, setError] = useState('')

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
        const e = evolucion(porIsin.get(f.isin) ?? [])
        return e ? [{ isin: f.isin, nombre: f.fondo.nombre, nota: e.nota, semana: e.semana, nuevo: Date.parse(f.alta) >= semana }] : []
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
  const nueva = () => nuevaCartera().then((id) => (location.hash = `#/cartera/${id}`)).catch((e: Error) => setError(e.message))

  return (
    <div className="space-y-8">
      <h1 className="sr-only">Inicio</h1>
      {errorEstado && <p className="text-baja">No se ha podido leer el estado (descargas, base o revisión): {errorEstado}</p>}
      {error && <p className="text-baja">No se ha podido crear la cartera: {error}</p>}
      {descargas && <AlarmasDescargas tareas={descargas} />}

      {!carteras ? <Cargando />
        : carteras instanceof Error ? <LeerFallo e={carteras} />
        : !carteras.length ? <p className="text-suave">Aún no hay ninguna cartera modelo. <button onClick={nueva} className="text-acento hover:underline">+ nueva cartera</button></p>
        : (
          <div className="grid gap-x-8 gap-y-6 md:grid-cols-[repeat(auto-fit,minmax(20rem,1fr))]">
            {carteras.map((c) => <ColumnaCartera key={c.id} c={c} r={resumenes.get(c.id)} cargada={resumenes.has(c.id)} tinta={tinta.get(c.id)} />)}
          </div>
        )}

      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_minmax(0,3fr)]">
        <ARevisar revision={revision} fallo={!!errorEstado} carteras={cs} tinta={tinta} />
        <ListaSeguimiento seg={seg} />
        <Novedades nov={nov} tinta={tinta} />
      </div>

      <p className="text-[12px] text-suave">
        {ultimoDato && `Datos del ${diaCorto(ultimoDato)}. `}A trazos, la referencia de cada cartera. Volatilidad y caída máxima a 3 años; vs ref., rentabilidad anual a 3 años menos la de su referencia. ▲ ▼, cambio de nota en la semana (en color, ±2 puntos o más).
      </p>
    </div>
  )
}

const diaCorto = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })
const puntos = (v: number | null) => (v == null ? '—' : `${v > 0 ? '+' : ''}${cifra(v * 100, 1)} pts`)
const nFondos = (n: number) => `${n} ${n === 1 ? 'fondo' : 'fondos'}`

/** Rebalanceo en pocas palabras: la banda si rebalancea por bandas; si no, el calendario. */
const textoRebalanceo = (c: Cartera) => c.rebalanceo === 'bandas' ? `Bandas ${textoBanda({ banda: c.banda || 5, tipo: c.banda_tipo })}`
  : c.rebalanceo === 'ninguno' ? 'Sin rebalanceo' : `${c.rebalanceo[0].toUpperCase()}${c.rebalanceo.slice(1)}`

/** Una cartera en su columna: la cifra del año frente a su referencia, la línea del último año y cinco cifras.
 *  Se calcula por su cuenta: mientras tanto, o si falla, lo dice ella. */
function ColumnaCartera({ c, r, cargada, tinta }: { c: Cartera; r: ResumenCartera | null | Error | undefined; cargada: boolean; tinta?: string }) {
  const ok = r && !(r instanceof Error) ? r : null
  return (
    <section className="min-w-0 border-t-2 border-regla pt-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <a href={`#/cartera/${c.id}`} className="estrecha flex items-center gap-2 text-[17px] font-bold uppercase leading-tight tracking-[0.02em] hover:text-acento"><Cuadro tinta={tinta} />{c.nombre}</a>
        <span className="text-[12px] text-suave">{textoRebalanceo(c)}{ok ? ` · ${nFondos(ok.n)}` : ''}</span>
      </div>
      {!ok ? (
        <div className="py-3 text-suave">{!cargada ? 'Calculando…' : r instanceof Error ? <LeerFallo e={r} />
          : <>Sin fondos o sin datos suficientes. <a href={`#/cartera/${c.id}`} className="text-acento hover:underline">Añadir fondos ›</a></>}</div>
      ) : (<>
        <div className="mt-2 flex items-end gap-3">
          <span className={`cifra text-[44px] leading-none ${tono(ok.año)}`}>{pct(ok.año)}</span>
          <span className="text-[13px] leading-snug text-suave">en el año<br />{ok.añoRef != null ? `ref. ${pct(ok.añoRef)}` : 'sin referencia'}</span>
        </div>
        <Mini valores={ok.linea} referencia={ok.lineaRef} color={tinta} className="mt-3 h-16 w-full" />
        <p className="mt-0.5 text-[12px] text-suave">Último año: cartera {pct(ok.ultimoAno)}{ok.ultimoAnoRef != null && `, referencia ${pct(ok.ultimoAnoRef)}`}</p>
        <dl className="mt-2.5 grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2 border-t border-borde pt-2">
          {([['Semana', pct(ok.semana), tono(ok.semana)], ['3 años, anual', pct(ok.r3), ''], ['Volatilidad', pct(ok.vol3, 1, false), ''],
            ['vs ref. 3 años', puntos(ok.vsRef3), tono(ok.vsRef3)], ['Caída máx.', pct(ok.caida3), '']] as const).map(([et, v, cls]) => (
            <div key={et}><dt className="text-[12px] text-suave">{et}</dt><dd className={`tabular ${cls}`}>{v}</dd></div>
          ))}
        </dl>
      </>)}
    </section>
  )
}

/** Lo pendiente de todas las carteras (señales, fuera de banda y novedades), una línea por fondo y cartera, contado como en
 *  la barra de estado; el motivo, en Revisión (y en el title). */
function ARevisar({ revision, fallo, carteras, tinta }: { revision: Estado['revision']; fallo: boolean; carteras: Cartera[]; tinta: Map<number, string> }) {
  const nombre = new Map(carteras.map((c) => [c.id, c.nombre]))
  const filas = (revision?.carteras ?? []).flatMap((rc) => {
    const ps = pendientes(rc), total = rc.fondos.reduce((s, f) => s + f.peso, 0) || 1
    return [...new Set(ps.map((p) => p.isin))].map((isin) => {
      const de = ps.filter((p) => p.isin === isin), peso = rc.fondos.find((f) => f.fondo.isin === isin)?.peso
      return { clave: `${rc.cartera.id}-${isin}`, cartera: rc.cartera.id, nombre: de[0].nombre, enlace: de[0].enlace, peso: peso != null ? peso / total : null,
        titulos: [...new Set(de.map((p) => p.titulo))].join(' · '), textos: de.map((p) => `${p.titulo}: ${p.texto}`).join('\n') }
    })
  })
  return (
    <Columna titulo="A revisar" extra={<a href="#/revision" className="text-[13px] text-suave hover:text-acento">Revisión ›</a>}>
      {!revision ? (fallo ? <p className="py-2 text-suave">Sin leer (ver el aviso de arriba).</p> : <Cargando />)
        : !filas.length ? <p className="py-2 text-suave">Nada que revisar.</p>
        : filas.map((f) => (
          <a key={f.clave} href={f.enlace} title={f.textos} className="block border-b border-borde py-2 hover:text-acento">
            <span className="block truncate font-semibold">{f.nombre}</span>
            <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-suave">
              <span className="font-semibold text-aviso">▲ {f.titulos}</span>·<Cuadro tinta={tinta.get(f.cartera)} />{nombre.get(f.cartera)}{f.peso != null && `, ${pct(f.peso, 0, false)}`}
            </span>
          </a>
        ))}
    </Columna>
  )
}

/** Seis fondos del seguimiento: primero los que se mueven (±2 puntos de nota en la semana), después los nuevos y los de mejor nota. */
function ListaSeguimiento({ seg }: { seg: Seguido[] | Error | null }) {
  const mov = (f: Seguido) => {
    const s = f.semana == null ? null : Math.round(f.semana)
    return s == null ? '—' : s > 0 ? `▲${s}` : s < 0 ? `▼${-s}` : '='
  }
  return (
    <Columna titulo="Seguimiento" extra={<a href="#/seguimiento" className="text-[13px] text-suave hover:text-acento">{Array.isArray(seg) && seg.length ? `ver los ${seg.length} ›` : 'ver lista ›'}</a>}>
      {seg instanceof Error ? <LeerFallo e={seg} /> : !seg ? <Cargando /> : !seg.length ? <p className="py-2 text-suave">No sigues ningún fondo. Desde el screener o una ficha, «s» lo añade.</p>
        : (
          <ul>
            {seg.slice(0, 6).map((f) => (
              <li key={f.isin}>
                <a href={`#/fondo/${f.isin}`} className="grid grid-cols-[minmax(0,1fr)_2.25rem_2rem] items-baseline gap-2.5 border-b border-borde py-1.5 hover:text-acento">
                  <span className="truncate">{f.nombre}{f.nuevo && <span className="text-[12px] text-acento"> · nuevo</span>}</span>
                  <span className="cifra text-right text-[16px] text-texto">{Math.round(f.nota)}</span>
                  <span title="Cambio de nota en la semana" className={`text-right text-[12px] ${seMueve(f) ? `font-medium ${tono(f.semana)}` : 'text-suave'}`}>{mov(f)}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
    </Columna>
  )
}

/** Novedades de tus fondos sin entrar en cada ficha: cambios de gestor recientes y movimientos fuertes de su patrimonio.
 *  Siempre a la vista, aunque no haya ninguna, para que la pantalla no cambie de forma de una semana a otra. */
function Novedades({ nov, tinta }: { nov: Nov | Error | null; tinta: Map<number, string> }) {
  return (
    <Columna titulo="Novedades">
      {nov instanceof Error ? <LeerFallo e={nov} /> : !nov ? <Cargando />
        : !nov.lista.length ? (<>
          <p className="pt-2 text-suave">Ninguna en {nov.dias} días.</p>
          <p className="text-[12px] text-suave">Cambios de gestor, flujos fuertes y patrimonio bajo de tus fondos.</p>
        </>)
        : nov.lista.map((n) => (
          <a key={n.isin + n.tipo + (n.fecha ?? '')} href={`#/fondo/${n.isin}`} className="block border-b border-borde py-2 hover:text-acento">
            <span className="flex items-center gap-1.5 font-semibold">{nov.enCarteras.get(n.isin)?.map((c) => <Cuadro key={c.id} tinta={tinta.get(c.id)} />)}<span className="truncate">{n.nombre}</span></span>
            <span className="block text-[13px]"><span className="font-semibold text-aviso">{n.titulo}</span><span className="text-suave"> · {cuandoNovedad(n)}</span></span>
            <span className="block text-[13px] text-suave">{n.texto}</span>
          </a>
        ))}
    </Columna>
  )
}

const hora = (ts: string) => `${fecha(ts)} ${new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`

/** En naranja, las alarmas y las tareas que no han pasado cuando tocaba (si todo va bien, solo lo dice la barra de estado). */
function AlarmasDescargas({ tareas }: { tareas: Tarea[] }) {
  const mal = tareas.filter((t) => t.alarmas.length || t.atrasada)
  if (!mal.length) return null
  return (
    <section role="alert" className="border border-baja/60 p-3">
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
