import { Fragment, useEffect, useState } from 'react'
import { cifra, delta, fecha, pct } from '../calculo/formato'
import { tintas } from '../calculo/jornada'
import { IGUAL, titular } from '../calculo/frase'
import type { Metricas } from '../calculo/metricas'
import type { Tarea } from '../calculo/vigilancia'
import { evolucion, type NotaSemanal } from '../calculo/senales'
import { aRevisar, pendientes, porRevisar, type PorRevisar as PorRevisarFondo } from '../calculo/pendientes'
import type { Estado } from '../App'
import CajaNota from '../componentes/CajaNota'
import Evolucion from '../componentes/Evolucion'
import { MiniTarjeta } from '../componentes/MiniTarjeta'
import Tarjeta from '../componentes/Tarjeta'
import { nuevaCartera, carteras as leerCarteras, notasDe, seguidos, type Cartera, fondosEnCarteras, datosNovedades, umbrales } from '../datos/consultas'
import { useResumenes, type ResumenCartera } from '../datos/resumenes'
import type { Revision } from '../datos/revision'
import { novedades, umbralesNovedades, type Novedad } from '../calculo/novedades'
import Fallo from '../componentes/Fallo'

type Seguido = { isin: string; nombre: string; categoria: string | null; nota: number | null; mes: number; nuevo: boolean; novedades: Novedad[] } // mes: puntos de nota ganados en un mes, redondeados

const tono = (v: number) => (v >= 0 ? 'text-sube' : 'text-baja')
const LeerFallo = ({ e }: { e: Error }) => <Fallo>No se ha podido leer: {e.message}</Fallo>
const Cargando = () => <p className="py-2 text-suave">Cargando…</p>

/** Lo que sale como mucho en cada lista de abajo, para que todo quepa en una pantalla de portátil. */
const MAX_REVISAR = 3, MAX_SEGUIDOS = 6

/** Las cifras de cada cartera, siempre en el mismo orden. `decimales`, para el Sharpe; `menosMejor`, para la volatilidad. */
type Cifra = { nombre: string; v: string; k: string; menosMejor?: boolean; sinPct?: boolean }
const GRUPOS: [string, Cifra[]][] = [
  ['Rentabilidad (%)', [{ nombre: 'Este año', v: 'ytd', k: 'rentabilidad' }, { nombre: '1 año', v: '1a', k: 'rentabilidad' }, { nombre: '3 años, anual', v: '3a', k: 'rentabilidad' }, { nombre: 'Última semana', v: '', k: 'semana' }]],
  ['Riesgo a 3 años', [{ nombre: 'Volatilidad (%)', v: '3a', k: 'volatilidad', menosMejor: true }, { nombre: 'Caída máxima (%)', v: '3a', k: 'max_caida' }, { nombre: 'Ratio de Sharpe', v: '3a', k: 'sharpe', sinPct: true }]],
]
const FILA = 'grid h-8 items-center border-b border-borde'

/** Inicio: las carteras modelo una al lado de otra, cada una frente a su referencia, con la misma escala, el mismo día señalado y las
 *  mismas filas; debajo, lo que hay que revisar, con su cambio, y el seguimiento. Cada cartera por dentro está en Carteras y los índices,
 *  en Mercado. Descargas y revisión llegan de App, que las lee una vez para la barra de estado. */
export default function Inicio({ estado: { descargas, revision, error: errorEstado } }: { estado: Estado }) {
  // Cada parte: null mientras carga, Error si falla su lectura (lo dice ella misma, no se queda «cargando»).
  const [carteras, setCarteras] = useState<Cartera[] | Error | null>(null)
  const [seg, setSeg] = useState<Seguido[] | Error | null>(null)
  const [error, setError] = useState('')
  const [cursor, setCursor] = useState<string | null>(null) // el día señalado, en todas a la vez

  useEffect(() => {
    leerCarteras().then(setCarteras).catch(setCarteras)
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

  const cs = Array.isArray(carteras) ? carteras : NINGUNA
  const { resumenes, referencia } = useResumenes(cs)
  const tinta = tintas(cs.map((c) => c.id))
  const listo = (c: Cartera) => { const r = resumenes.get(c.id); return r && !(r instanceof Error) ? r : null }
  const ultimoDato = cs.flatMap((c) => listo(c)?.ultimo ?? []).sort().at(-1)
  const revisar = revision && porRevisar(revision.carteras)
  const nueva = () => nuevaCartera().then((id) => (location.hash = `#/cartera/${id}`)).catch((e: Error) => setError(e.message))

  // una cartera sin fondos no gasta una columna: se dice arriba
  const vacias = cs.filter((c) => resumenes.get(c.id) === null)
  const conDatos = cs.filter((c) => !vacias.includes(c))
  const valores = conDatos.flatMap((c) => { const r = listo(c); return r ? [...r.linea, ...r.lineaRef] : [] }).map((p) => p.valor)
  const escala: [number, number] = [Math.min(0, ...valores), Math.max(0, ...valores)] // la misma en todas, para compararlas
  const juntas = conDatos.length <= 4 // con más, pasan a otra fila y cada una lleva sus rótulos

  return (
    <div className="space-y-4">
      {errorEstado && <p className="text-baja">No se ha podido leer el estado (descargas, base o revisión): {errorEstado}</p>}
      {error && <p className="text-baja">No se ha podido crear la cartera: {error}</p>}
      {descargas && <AlarmasDescargas tareas={descargas} />}

      <div>
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1>Carteras</h1>
          {cs.length > 0 && <p className="min-w-0 flex-1 text-suave max-sm:order-last max-sm:basis-full">{titular(conDatos.map((c) => ({ nombre: c.nombre, r: listo(c)?.m.ytd?.rentabilidad ?? null, ref: listo(c)?.ref?.ytd?.rentabilidad ?? null }))) || 'Calculando las carteras…'}
            {ultimoDato && `. Este año, hasta el ${diaCorto(ultimoDato)}, simuladas con sus pesos de hoy`}</p>}
          <button onClick={nueva} className="boton ml-auto">+ Nueva cartera</button>
        </div>
        {vacias.map((c) => <p key={c.id} className="mb-2 text-suave">{c.nombre}: sin fondos o sin datos suficientes. <a href={`#/cartera/${c.id}`} className="enlace">Añadir fondos</a></p>)}

        {!carteras ? <Cargando />
          : carteras instanceof Error ? <LeerFallo e={carteras} />
          : !cs.length ? <p className="py-2 text-suave">Aún no hay ninguna cartera modelo.</p>
          : !conDatos.length ? <p className="py-2 text-suave">Ninguna cartera tiene fondos todavía.</p>
          : (
            <div className={`grid grid-cols-[minmax(0,1fr)] gap-y-7 ${juntas ? 'xl:grid-cols-[10.5rem_repeat(var(--n),minmax(0,1fr))]' : 'md:grid-cols-2 xl:grid-cols-3'}`} style={{ '--n': conDatos.length } as React.CSSProperties}>
              {/* Los nombres de las filas, una vez para todas: cada cartera los lleva dentro, a la vista en pantallas estrechas y solo para el lector de pantalla aquí */}
              {juntas && <div aria-hidden="true" className="hidden flex-col xl:flex">
                <div className="flex flex-1 flex-col justify-end gap-1 pb-5 pl-2.5 text-sm text-suave">
                  <b className="font-semibold text-texto">Este año</b>
                  <span className="flex items-center gap-2"><i className="h-0.75 w-4 bg-texto" />Cartera</span>
                  <span className="flex items-center gap-2"><i className="h-0.5 w-4 bg-gris" />Referencia</span>
                </div>
                <div className={`${FILA} border-regla`} />
                {GRUPOS.map(([g, cifras]) => <Fragment key={g}>
                  <p className={`${FILA} bg-cabecera pl-2.5 font-semibold whitespace-nowrap`}>{g}</p>
                  {cifras.map((x) => <p key={x.nombre} className={`${FILA} pl-2.5`}>{x.nombre}</p>)}
                </Fragment>)}
              </div>}
              {conDatos.map((c) => {
                const rev = revision?.carteras.find((x) => x.cartera.id === c.id)
                return <Columna key={c.id} c={c} r={resumenes.get(c.id)} tinta={tinta.get(c.id)!} escala={escala} juntas={juntas} cursor={cursor} alMover={setCursor}
                  porRevisar={rev ? aRevisar(pendientes(rev)) : null} referencia={referencia(c)} />
              })}
            </div>
          )}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 lg:grid-cols-2">
        <PorRevisar lista={revisar} revision={revision} fallo={!!errorEstado} tinta={tinta} />
        <ListaSeguimiento seg={seg} />
      </div>
    </div>
  )
}

const NINGUNA: Cartera[] = []
const diaCorto = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })

/** Una cartera: su línea de este año frente a la referencia y sus cifras, con la diferencia. Se calcula por su cuenta: mientras tanto, o si
 *  falla, lo dice ella. */
function Columna({ c, r, tinta, referencia, porRevisar: n, escala, juntas, cursor, alMover }: {
  c: Cartera; r: ResumenCartera | null | Error | undefined; tinta: string; referencia: string; porRevisar: number | null
  escala: [number, number]; juntas: boolean; cursor: string | null; alMover: (fecha: string | null) => void
}) {
  const ok = r && !(r instanceof Error) ? r : null
  const ytd = ok?.m.ytd?.rentabilidad, ytdRef = ok?.ref?.ytd?.rentabilidad
  const valor = (m: Metricas | null | undefined, x: Cifra) => m?.[x.v]?.[x.k] ?? null
  const texto = (v: number | null, x: Cifra) => (x.sinPct ? cifra(v) : pct(v, 1, !x.menosMejor).replace(/\s*%/, ''))
  const rotulo = juntas ? 'xl:sr-only' : '', filo = juntas ? 'xl:border-l xl:border-borde' : ''
  return (
    <section aria-labelledby={`cartera-${c.id}`} className="flex min-w-0 flex-col">
      <div className={`flex flex-1 flex-col ${filo} ${juntas ? 'xl:pl-4.5' : ''}`}>
        <div className="flex min-h-8 items-center gap-x-2.5">
          <MiniTarjeta tinta={tinta} />
          <h2 id={`cartera-${c.id}`} className="min-w-0 truncate text-lg" title={c.nombre}><a href={`#/cartera/${c.id}`} className="hover:underline">{c.nombre}</a></h2>
          <p className="ml-auto flex shrink-0 gap-x-3 pr-1 text-sm">
            {ok && ok.sinPrecio > 0 && <span className="text-xs text-suave" title="Fondos que aún no han publicado el del último día: cuentan con el precio anterior">{ok.sinPrecio === 1 ? 'falta 1 precio' : `faltan ${ok.sinPrecio} precios`}</span>}
            {n ? <a href="#/revision" className="font-semibold text-aviso hover:underline">{n} a revisar</a> : null}
          </p>
        </div>
        {ok && ok.linea.length > 1
          ? <Evolucion serie={ok.linea} referencia={ok.lineaRef} finRef={ytdRef} tinta={tinta} escala={escala} cursor={cursor} alMover={alMover} className="h-36 sm:h-48 xl:h-58"
            etiqueta={`${c.nombre}, este año: ${pct(ytd)}${ytdRef != null ? `; ${referencia}, ${pct(ytdRef)}` : ''}`} />
          : <p className="grid h-36 place-items-center sm:h-48 text-suave xl:h-58">{ok ? 'Sin historia suficiente para este año.' : r instanceof Error ? 'Sin calcular' : 'Calculando…'}</p>}
      </div>
      {r instanceof Error ? <LeerFallo e={r} /> : (
        <table className={`w-full table-fixed text-right whitespace-nowrap tabular [&_td]:pr-2.5 [&_tr]:h-7 xl:[&_tr]:h-8 ${filo}`}>
          <thead><tr className="border-b border-regla text-xs text-suave sm:text-sm [&>th]:pr-2.5 [&>th]:font-medium">
            <th className={`w-[31%] ${juntas ? 'xl:w-2' : ''}`}><span className="sr-only">Cifra</span></th><th>Cartera</th><th className="truncate" title={`Referencia: ${referencia}`}>{referencia.replace(/ \(.*/, '')}</th><th>Dif.</th>
          </tr></thead>
          {GRUPOS.map(([g, cifras]) => (
            <tbody key={g}>
              <tr className="border-b border-borde bg-cabecera"><th colSpan={4} scope="rowgroup" className="pl-2.5 text-left font-semibold"><span className={rotulo}>{g}</span></th></tr>
              {cifras.map((x) => {
                const v = x.k === 'semana' ? ok?.semana ?? null : valor(ok?.m, x), ref = x.k === 'semana' ? null : valor(ok?.ref, x)
                const d = v != null && ref != null ? v - ref : null, igual = d != null && Math.abs(d) < (x.sinPct ? 0.005 : IGUAL)
                return (
                  <tr key={x.nombre} className={`border-b border-borde ${x.v === 'ytd' ? 'text-lg' : ''}`}>
                    <th scope="row" className="text-left text-base font-normal"><span className={rotulo}>{x.nombre}</span></th>
                    <td className="cifra">{!ok ? '…' : texto(v, x)}</td>
                    <td className="text-suave">{ok && ref != null ? texto(ref, x) : ''}</td>
                    <td className={`cifra ${d == null || igual ? 'text-suave' : (d > 0) !== !!x.menosMejor ? 'text-sube' : 'text-baja'}`}>{d == null ? '' : igual ? 'igual' : x.sinPct ? delta(d, 2) : delta(d * 100, 1)}</td>
                  </tr>
                )
              })}
            </tbody>
          ))}
        </table>
      )}
    </section>
  )
}

/** Los fondos de las carteras con algo pendiente, los mismos que cuenta la barra de estado: qué pasa y, si la hay, su mejor alternativa, para
 *  probarla en el simulador; el detalle, en Revisión. */
function PorRevisar({ lista, revision, fallo, tinta }: { lista: PorRevisarFondo[] | null; revision: Revision | null; fallo: boolean; tinta: Map<number, string> }) {
  const n = lista?.length ?? 0
  return (
    <Tarjeta titulo={n ? `Por revisar ${n}` : 'Por revisar'}
      extra={<a href="#/revision" className="enlace">{n > MAX_REVISAR ? `Ver los ${n}` : 'Abrir revisión'}</a>}>
      {!lista ? fallo ? <p className="py-2 text-suave">Sin leer.</p> : <Cargando />
        : !n ? <p className="py-1 text-suave">Nada: ni señales, ni fondos fuera de banda, ni novedades.</p>
        : (
          <ul className="divide-y divide-borde">
            {lista.slice(0, MAX_REVISAR).map((f) => {
              const x = revision?.carteras.find((c) => c.cartera.id === f.carteras[0].id)?.fondos.find((y) => y.fondo.isin === f.isin), alt = x?.alternativas[0]
              // la nota de un indexado y la de un activo no van en la misma escala
              const mas = alt && x.nota && (alt.gestion === 'indexada') === (x.fondo.gestion === 'indexada') ? Math.round(alt.nota - x.nota.nota) : null
              // que hay algo mejor ya lo dice la alternativa de al lado
              const otros = alt ? f.motivos.filter((m) => m.titulo !== 'Hay algo claramente mejor') : [], motivos = otros.length ? otros : f.motivos
              return (
              <li key={f.isin} className="grid grid-cols-[minmax(0,1fr)] gap-x-4 pb-2 not-first:pt-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="min-w-0">
                <p className="flex items-center gap-1.5">
                  {f.carteras.map((c) => <MiniTarjeta key={c.id} tinta={tinta.get(c.id)} nombre={c.nombre} />)}
                  <a href={`#/fondo/${f.isin}`} title={f.nombre} className="min-w-0 truncate leading-snug font-semibold hover:underline">{f.nombre}</a>
                </p>
                <p className="truncate text-sm leading-snug" title={f.motivos.map((m) => `${m.titulo}: ${m.texto}`).join(' ')}>
                  <span className="font-semibold text-aviso">{[...new Set(motivos.map((m) => m.titulo))].join(' y ')}</span>: {motivos.map((m) => m.corto).join(', ')}
                </p>
                </div>
                {alt && <div className="min-w-0">
                  <a href={`#/simular/${f.carteras[0].id}/${f.isin}/${alt.isin}`} title={`Probar ${alt.nombre} en ${f.carteras[0].nombre}`} className="enlace block truncate leading-snug">Probar {alt.nombre}</a>
                  <p className="truncate text-sm leading-snug text-suave">{mas != null && `${mas > 0 ? '+' : ''}${mas} de nota · `}{alt.myinvestor ? 'en MyInvestor' : 'no está en MyInvestor'}</p>
                </div>}
              </li>
              )
            })}
          </ul>
        )}
    </Tarjeta>
  )
}

/** Lo que se mueve en el seguimiento: los que tienen novedades (gestor, flujos, patrimonio) y los que cambian 2 puntos de nota o más en un mes. */
function ListaSeguimiento({ seg }: { seg: Seguido[] | Error | null }) {
  const mueven = Array.isArray(seg) ? seg.filter((f) => f.novedades.length || Math.abs(f.mes) >= 2) : []
  return (
    <Tarjeta titulo={mueven.length ? `Seguimiento ${mueven.length}` : 'Seguimiento'} extra={<><span className="flex-1 text-xs text-suave max-sm:order-last max-sm:basis-full">novedades y cambios de nota de 2 puntos o más en un mes</span><a href="#/seguimiento" className="enlace">{Array.isArray(seg) && seg.length ? `Ver los ${seg.length}` : 'Ver lista'}</a></>}>
      {seg instanceof Error ? <LeerFallo e={seg} /> : !seg ? <Cargando /> : !seg.length ? <p className="py-2 text-suave">No sigues ningún fondo. Desde el screener o una ficha, «s» lo añade.</p>
        : !mueven.length ? <p className="py-1 text-suave">Nada: ni novedades ni cambios de nota.</p>
        : (
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-6 sm:grid-cols-2">
            {mueven.slice(0, MAX_SEGUIDOS).map((f) => (
              <li key={f.isin}>
                <a href={`#/fondo/${f.isin}`} className="group flex items-center gap-2.5 py-1 hover:no-underline">
                  {f.nota == null ? <span className="grid h-9 w-9 shrink-0 place-items-center text-suave" title="Sin nota">—</span> : <CajaNota nota={f.nota} className="h-7 w-9 text-base" />}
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
    </Tarjeta>
  )
}

const hora = (ts: string) => `${fecha(ts)} ${new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`

/** En rojo, las alarmas y las tareas que no han pasado cuando tocaba (si todo va bien, solo lo dice la barra de estado). */
function AlarmasDescargas({ tareas }: { tareas: Tarea[] }) {
  const mal = tareas.filter((t) => t.alarmas.length || t.atrasada)
  if (!mal.length) return null
  return (
    <section role="alert" className="rounded-[6px] bg-tinte-baja px-4 py-2.5">
      <h2 className="mb-1">Alarmas de las descargas</h2>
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
