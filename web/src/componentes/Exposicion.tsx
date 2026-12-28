import { Fragment, useEffect, useMemo, useState } from 'react'
import {
  aportaciones, CAJA_RF, CAJA_RV, conIndice, exposicion, parecido, regionDe, solapamiento,
  type Cifra, type Exposicion as Expo, type Fila, type FilaIndice, type Fondo, type PosicionCartera, type Solape,
} from '../calculo/exposicion'
import { cifra, fecha, millones, pct } from '../calculo/formato'
import { fraseExposicion } from '../calculo/frase'
import * as q from '../datos/consultas'
import { Numero } from './EstadisticasCartera'
import { COLOR_ACTIVO } from './Reparto'
import Tarjeta from './Tarjeta'

type FondoX = Fondo & { fechaCartera: string | null; indice?: string | null } // indice: el id de su índice de referencia
type Marca = { nombre: string; x: Expo } // el índice con el que se compara cada barra

const p1 = (v: number, dec = 1) => pct(v / 100, dec, false)
/** Escala de un solo tono (dataviz: lo ordenado, de más a menos, en un color): petróleo (cantidad) mezclado con el panel. */
const tono = (fuerza: number, color = 'cantidad') => `color-mix(in srgb, var(--color-${color}) ${Math.round(fuerza)}%, var(--color-panel))`
const COLOR_GRUPO: Record<string, string> = { Cíclico: 'var(--color-serie2)', Sensible: 'var(--color-cantidad)', Defensivo: 'var(--color-serie3)' }
/** Grado de inversión en petróleo y alto rendimiento en violeta, más fuerte cuanto más lejos de la frontera. */
const COLOR_CALIDAD: Record<string, string> = {
  AAA: tono(100), AA: tono(85), A: tono(70), BBB: tono(50), BB: tono(60, 'serie2'), B: tono(80, 'serie2'), 'Inferior a B': tono(100, 'serie2'), 'Sin calificación': 'var(--color-gris)',
}

/** X-Ray de una cartera (o de uno de sus fondos): lo principal arriba y, a elegir, la parte de renta variable o la de renta fija.
 *  Las acciones se comparan con un índice: la referencia de la cartera (`referencia`) o, si no la hay, los de sus fondos. */
export default function Exposicion({ fondos, referencia }: { fondos: FondoX[]; referencia?: { id: string; peso: number }[] | null }) {
  const [elegido, setElegido] = useState('') // '' = toda la cartera
  const [parte, setParte] = useState<'rv' | 'rf' | null>(null)
  const vistos = useMemo(() => (elegido ? fondos.filter((f) => f.nombre === elegido).map((f) => ({ ...f, peso: 100 })) : fondos), [fondos, elegido])
  const x = useMemo(() => exposicion(vistos), [vistos])
  const comun = useMemo(() => solapamiento(fondos), [fondos])
  const pesos = (!elegido && referencia) || vistos.flatMap((f) => (f.indice ? [{ id: f.indice, peso: f.peso }] : []))
  const { marca, fallo } = useMarca(pesos, !elegido && referencia ? 'tu plan' : 'el índice de cada fondo')
  const acciones = useSectores(x.acciones)
  const conDatos = fondos.filter((f) => f.c?.activos?.neto)

  if (!conDatos.length)
    return (
      <Tarjeta titulo="Exposición">
        <p className="text-suave">Sin composición todavía: se descarga los domingos.</p>
      </Tarjeta>
    )

  const partes = ([['rv', 'Renta variable', x.rv], ['rf', 'Renta fija y liquidez', x.rf]] as const).filter(([, , v]) => v >= 5)
  const tab = partes.find(([k]) => k === parte)?.[0] ?? [...partes].sort((a, b) => b[2] - a[2])[0]?.[0]
  const posicionesDe = vistos.filter((f) => f.c?.fecha_posiciones)
  const antiguas = vistos.filter((f) => f.fechaCartera && f.fechaCartera < haceMeses(6))
  const ultimaCartera = vistos.map((f) => f.fechaCartera).filter(Boolean).sort().at(-1)
  const n = vistos.length === 1 ? vistos[0].c?.n_posiciones : undefined // un número de posiciones no se suma entre fondos
  const desglose = [[n?.Stock, 'acciones'], [n?.Bond, 'bonos']].filter(([v]) => v).map(([v, t]) => `${cifra(v as number, 0)} ${t}`).join(' · ')
  const frase = tab === 'rv' && fraseExposicion(x.regiones.flatMap((g) => g.filas), x.sectores.flatMap((g) => g.filas), elegido ? undefined : comun[0], fondos.length > 1 && !elegido)
  const repiten = comun.some((s) => s.pct >= COMPARTEN)
  const numero = (nombre: string) => fondos.findIndex((f) => f.nombre === nombre) + 1
  const calidadMedia = vistos.length === 1 ? vistos[0].ficha?.calidad_media : null // una letra media no se mezcla entre fondos
  const parcial = (de: number) => (de < 95 ? `del ${p1(de, 0)} de los bonos` : 'de los bonos')
  // siempre las cinco, en el mismo sitio: lo que Morningstar no da se dice en su tarjeta
  const listasRf: [string, React.ReactNode, string][] = [
    ['Sectores', <Lista filas={x.sectoresRf} />, '% de los bonos y la liquidez'],
    ['Calidad crediticia', <>
      <Lista filas={ordenCalidad(x.calidadNeta)} colores={COLOR_CALIDAD} />
      {x.calidadNeta.length > 0 && <p className="mt-2 text-xs text-suave">En petróleo, grado de inversión; en ocre, alto rendimiento.</p>}
      {x.calidadNeta.some(([, v]) => v < 0) && <p className="mt-2 text-xs text-suave">En negativo, posiciones cortas con derivados.</p>}
    </>, `${calidadMedia ? `media ${calidadMedia} · ` : ''}${x.calidadNeta.length ? `% ${parcial(x.calidadNetaDe)}` : ''}`.replace(/ · $/, '')],
    ['Vencimientos', <Lista filas={x.vencimientos} />, '% de los bonos y futuros'],
    ['Países', <Lista filas={x.paisesRf} />, '% de los bonos y futuros'],
    ['Estilo de los bonos', Object.keys(x.estiloRf).length ? <>
      <Caja valores={x.estiloRf} {...CAJA_RF} />
      {x.estiloRfEstimado.length > 0 && <p className="mt-2 text-xs text-suave">Morningstar no la da: estimada con la duración y la calidad{vistos.length > 1 && ` en ${x.estiloRfEstimado.join(', ')}`}.</p>}
    </> : <SinDato />, x.estiloRfDe ? `% ${parcial(x.estiloRfDe)}` : ''],
  ]
  return (
    <div className="space-y-2.5">
      <Tarjeta>
        <h2 className="sr-only">Tipo de activo</h2>
        {frase && <p className="mb-3 text-xl leading-snug text-pretty max-sm:text-lg">{frase[0]}<strong>{frase[1]}</strong>{frase[2]}</p>}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
          <Activos filas={x.activos} />
          {partes.length > 1 && (
            <div role="group" aria-label="Parte de la cartera" className="casillas">
              {partes.map(([k, t, v]) => (
                <button key={k} type="button" aria-pressed={k === tab} onClick={() => setParte(k)}
                  className="pestana">
                  {t} · <span className="tabular">{p1(v, 0)}</span>
                </button>
              ))}
            </div>
          )}
          {conDatos.length > 1 && (
            <select value={elegido} onChange={(e) => setElegido(e.target.value)} aria-label="Ver la exposición de"
              className="max-w-full border border-borde bg-panel px-3 py-1 text-sm text-texto">
              <option value="">Toda la cartera</option>
              {conDatos.map((f) => <option key={f.nombre} value={f.nombre}>{f.nombre}</option>)}
            </select>
          )}
          <p className="text-xs text-suave">
            Morningstar{ultimaCartera && <>, a {fecha(ultimaCartera)}</>}
            {n?.total && <> · {cifra(n.total, 0)} posiciones{desglose && ` (${desglose})`}</>}
            {x.cobertura < 99.5 && <span className="text-aviso"> · solo el {p1(x.cobertura, 0)} de la cartera tiene datos</span>}
            {x.cortos.length > 0 && <> · cifras netas: {x.cortos.join(', ')} {x.cortos.length > 1 ? 'tienen' : 'tiene'} posiciones cortas</>}
            {antiguas.length > 0 && <span className="text-aviso"> · cartera antigua: {antiguas.map((f) => `${f.nombre} (${fecha(f.fechaCartera)})`).join(', ')}</span>}
            {posicionesDe.length > 0 && <span className="text-aviso"> · posiciones de una cartera anterior: {posicionesDe.map((f) => `${f.nombre} (${fecha(f.c!.fecha_posiciones!)})`).join(', ')}</span>}
          </p>
        </div>
      </Tarjeta>

      {tab === 'rv' && <Acciones x={x} acciones={acciones} fondos={vistos} marca={marca} fallo={fallo} numero={numero} />}

      {tab === 'rf' && (
        <>
          <Tarjeta><h2 className="sr-only">Cifras medias de los bonos</h2><Cifras cifras={x.estadisticasRf.filter(([, v]) => v != null)} /></Tarjeta>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 md:grid-cols-2 lg:grid-cols-6">
            {listasRf.map(([t, lista, pie], i) => (
              <Tarjeta key={t} titulo={t} className={`md:max-lg:last:col-span-2 ${i < 3 ? 'lg:col-span-2' : 'lg:col-span-3'}`} extra={<span className="text-xs text-suave">{pie}</span>}>{lista}</Tarjeta>
            ))}
          </div>
        </>
      )}

      {tab === 'rf' && conDatos.length > 1 && <Aportes fondos={fondos} elegido={elegido} elegir={(n) => setElegido(n === elegido ? '' : n)} />}

      <div className={`grid grid-cols-[minmax(0,1fr)] gap-2.5 ${repiten ? 'md:grid-cols-2' : ''}`}>
        <Posiciones titulo={tab === 'rf' ? 'Mayores bonos y otras posiciones' : 'Mayores acciones'} filas={tab === 'rf' ? x.otras : acciones}
          columnas={repiten ? 1 : 2} incompletas={x.incompletas} numero={conDatos.length > 1 ? numero : undefined} />
        {conDatos.length > 1 && <Repetidos fondos={fondos} comun={comun} numero={numero} />}
      </div>
    </div>
  )
}

/** El índice con el que comparar, cuando llega: mientras tanto, o si no tiene acciones, no hay marca. */
function useMarca(pesos: { id: string; peso: number }[], varios: string): { marca: Marca | null; fallo: boolean } {
  const [leido, setLeido] = useState<{ clave: string; marca: Marca | null; fallo: boolean } | null>(null)
  const clave = JSON.stringify([pesos, varios])
  useEffect(() => {
    let vivo = true
    if (pesos.length) q.exposicionIndices(pesos).then(
      (r) => vivo && setLeido({ clave, marca: r && { nombre: r.nombre ?? varios, x: r.x }, fallo: false }),
      () => vivo && setLeido({ clave, marca: null, fallo: true }))
    return () => { vivo = false }
  }, [clave]) // eslint-disable-line react-hooks/exhaustive-deps
  return leido?.clave === clave ? leido : { marca: null, fallo: false }
}

/** A las acciones que vienen sin sector se lo ponen los demás fondos que las tienen; mientras llega, o si falla, salen sin él. */
function useSectores(acciones: PosicionCartera[]): PosicionCartera[] {
  const [sectores, setSectores] = useState<Record<string, string>>({})
  // shortcut: solo las 200 mayores, de sobra para las listas; más, si algún día se enseñan enteras
  const faltan = acciones.filter((p) => !p.sector && p.isin).slice(0, 200).map((p) => p.isin).join(',')
  useEffect(() => {
    if (!faltan) return
    let vivo = true
    q.sectoresAcciones(faltan.split(',')).then((s) => vivo && setSectores(s), () => {})
    return () => { vivo = false }
  }, [faltan])
  return useMemo(() => acciones.map((p) => (p.sector || !sectores[p.isin ?? ''] ? p : { ...p, sector: sectores[p.isin!] })), [acciones, sectores])
}

const SinDato = () => <p className="text-sm text-suave">Morningstar no lo publica.</p>
const ORDEN_CALIDAD = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'Inferior a B', 'Sin calificación']
const ordenCalidad = (filas: Fila[]) => [...filas].sort((a, b) => ORDEN_CALIDAD.indexOf(a[0]) - ORDEN_CALIDAD.indexOf(b[0]))

function haceMeses(n: number): string {
  const d = new Date()
  d.setMonth(d.getMonth() - n)
  return d.toISOString().slice(0, 10)
}

export const Titulo = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mt-3 mb-1 text-xs text-suave first:mt-0">{children}</h3>
)

const VISTAS = [['sectores', 'Sectores'], ['regiones', 'Regiones'], ['paises', 'Países'], ['estilo', 'Estilo y valoración']] as const
const CORTO: Record<string, string> = { 'Europa, África y Oriente Medio': 'Europa y África' }
type GrupoIndice = FilaIndice & { filas: FilaIndice[] }

/** Barra desde cero, con una raya donde está el índice. */
function Barra({ v, indice, max, color }: { v: number; indice?: number; max: number; color: string }) {
  return (
    <span aria-hidden="true" className="relative block h-3">
      <span className="mueve absolute inset-y-0 left-0" style={{ width: `${(Math.max(v, 0) / max) * 100}%`, background: color }} />
      {indice != null && <span className="mueve absolute -inset-y-1 w-0.5 bg-texto outline outline-panel" style={{ left: `calc(${(Math.max(indice, 0) / max) * 100}% - 1px)` }} />}
    </span>
  )
}

/** En qué se reparten las acciones, frente al índice. Se elige una fila y al lado sale qué fondos la ponen y con qué empresas. */
function Acciones({ x, acciones, fondos, marca, fallo, numero }: { x: Expo; acciones: PosicionCartera[]; fondos: Fondo[]; marca: Marca | null; fallo: boolean; numero: (n: string) => number }) {
  const [vista, setVista] = useState<(typeof VISTAS)[number][0]>('sectores')
  const [sel, setSel] = useState('')
  const deIndice = (filas: Fila[] | undefined, n: string) => filas?.find(([k]) => k === n)?.[1] ?? 0
  const grupos: GrupoIndice[] = vista === 'estilo' ? [] : vista === 'paises'
    ? [{ nombre: '', pct: 0, indice: 0, filas: x.paises.slice(0, 10).map(([nombre, pct]) => ({ nombre, pct, indice: deIndice(marca?.x.paises, nombre) })) }]
    : conIndice(x, marca?.x ?? null, vista)
  const filas = grupos.flatMap((g) => g.filas)
  const max = Math.max(1, ...filas.flatMap((f) => [f.pct, f.indice]))
  const fila = filas.find((f) => f.nombre === sel) ?? filas.reduce<FilaIndice | undefined>((m, f) => (!m || f.pct > m.pct ? f : m), undefined)
  const aporte = useMemo(() => (vista === 'estilo' || fondos.length < 2 ? null : aportaciones(fondos, vista)), [fondos, vista])
  const col = fila && aporte ? aporte.cols.indexOf(fila.nombre) : -1
  const ponen: Fila[] = aporte && col >= 0 ? aporte.filas.map((f): Fila => [f.nombre, f.valores?.[col] ?? 0]).filter(([, v]) => Math.abs(v) >= 0.05).sort((a, b) => b[1] - a[1]) : []
  const suya = (p: PosicionCartera) => (vista === 'sectores' ? p.sector : vista === 'regiones' ? regionDe(p.pais) : p.pais) === fila?.nombre
  const empresas = fila ? acciones.filter(suya).slice(0, 5) : []
  const detalle = fila && (
    <>
      <div className="flex items-baseline justify-between gap-3"><h3 className="text-lg font-bold">{fila.nombre}</h3><span className="cifra text-xl">{p1(fila.pct)}</span></div>
      {marca && <p className="text-sm text-suave">{marca.nombre}: {p1(fila.indice)} · {Math.abs(fila.pct - fila.indice) < 0.05 ? 'lo mismo' : `${cifra(Math.abs(fila.pct - fila.indice), 1)} puntos ${fila.pct > fila.indice ? 'más' : 'menos'}`}</p>}
      {ponen.length > 0 && <>
        <Titulo>Qué pone cada fondo, en puntos</Titulo>
        <ul className="text-sm">
          {ponen.map(([n, v]) => (
            <li key={n} className="grid grid-cols-[auto_minmax(0,1.6fr)_minmax(0,1fr)_2.5rem] items-center gap-2 border-t border-borde/60 py-1 first:border-t-0">
              <Numero n={numero(n)} /><span className="truncate" title={n}>{n}</span><Barra v={v} max={ponen[0][1]} color={tono(75)} />
              <span className={`tabular text-right font-semibold ${v < 0 ? 'text-baja' : ''}`}>{cifra(v, 1)}</span>
            </li>
          ))}
        </ul>
      </>}
      {empresas.length > 0 && <>
        <Titulo>Sus mayores empresas, en % {fondos.length > 1 ? 'de la cartera' : 'del fondo'}</Titulo>
        <ul className="text-sm">
          {empresas.map((p) => (
            <li key={p.isin || p.nombre} className="flex items-center gap-2 border-t border-borde/60 py-1 first:border-t-0">
              <span className="min-w-0 flex-1 truncate" title={p.nombre}>{p.nombre}</span>
              {fondos.length > 1 && <DeFondos de={p.de} numero={numero} />}
              <span className="tabular w-14 text-right font-semibold">{p1(p.peso, 2)}</span>
            </li>
          ))}
        </ul>
      </>}
      {!ponen.length && !empresas.length && <p className="mt-3 text-sm text-suave">{fila.pct ? 'Morningstar no dice qué empresas hay aquí.' : 'No tiene nada aquí.'}</p>}
    </>
  )
  const emergentes = (e: Expo) => p1(deIndice(e.mercados, 'Emergentes'))
  return (
    <Tarjeta>
      <h2 className="sr-only">En qué están las acciones</h2>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div role="group" aria-label="Desglose de las acciones" className="pestanas">
          {VISTAS.map(([k, t]) => <button key={k} type="button" aria-pressed={k === vista} onClick={() => setVista(k)} className="pestana">{t}</button>)}
        </div>
        <p className="flex items-center gap-1.5 text-xs text-suave">
          {marca && <><i aria-hidden="true" className="inline-block h-3.5 w-0.5 bg-texto" />{marca.nombre} · </>}
          {fallo && <span className="text-aviso">No se ha podido leer el índice · </span>}% de las acciones
        </p>
      </div>
      {vista === 'estilo' ? <EstiloYValoracion x={x} marca={marca} quien={fondos.length > 1 ? 'Cartera' : 'Fondo'} /> : !filas.length ? <SinDato /> : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-7 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <div className="space-y-2.5">
            {grupos.map((g) => (
              <section key={g.nombre}>
                {g.nombre && (
                  <h3 className="flex items-baseline justify-between gap-3 border-b-2 pb-0.5 text-sm" style={{ borderColor: vista === 'sectores' ? COLOR_GRUPO[g.nombre] : 'var(--color-borde)' }}>
                    <span className="font-semibold" title={g.nombre}>{CORTO[g.nombre] ?? g.nombre}</span>
                    <span>{marca && <span className="text-xs text-suave">índice {p1(g.indice, 0)} · </span>}<span className="cifra text-base">{p1(g.pct)}</span></span>
                  </h3>
                )}
                <ul className="text-sm">
                  {g.filas.map((f) => {
                    const on = f === fila
                    return (
                      <Fragment key={f.nombre}>
                        <li>
                          <button type="button" aria-pressed={on} onClick={(e) => { const fila = e.currentTarget; setSel(f.nombre); requestAnimationFrame(() => fila.scrollIntoView({ block: 'nearest' })) }}
                            className={`dedo -mx-2 grid h-7 w-[calc(100%+1rem)] grid-cols-[9.5rem_minmax(0,1fr)_3.5rem] items-center gap-2 rounded-celda px-2 text-left active:bg-segmento scroll-mt-28 scroll-mb-24 max-sm:grid-cols-[9.5rem_minmax(0,1fr)_3.25rem] ${on ? sel === f.nombre ? 'bg-tuyo font-semibold' : 'md:bg-tuyo md:font-semibold' : 'hover:bg-tuyo/60'}`}>
                            <span className={`truncate ${f.pct ? '' : 'text-suave'}`}>{f.nombre}</span>
                            <Barra v={f.pct} indice={marca ? f.indice : undefined} max={max} color={vista === 'sectores' ? COLOR_GRUPO[g.nombre] : tono(75)} />
                            <span className={`tabular text-right font-semibold ${f.pct < 0 ? 'text-baja' : f.pct ? '' : 'text-suave'}`}>{p1(f.pct)}{marca && <span className="sr-only">, en el índice {p1(f.indice)}</span>}</span>
                          </button>
                        </li>
                        {/* en el móvil, el detalle sale debajo de la fila, y solo al pulsarla: al final de la lista no se vería */}
                        {sel === f.nombre && <li className="mb-2 border-b border-borde px-0 pt-1.5 pb-3 md:hidden">{detalle}</li>}
                      </Fragment>
                    )
                  })}
                </ul>
              </section>
            ))}
            {vista === 'regiones' && x.mercados.length > 0 && <p className="text-sm text-suave">De todo ello, en mercados emergentes: <b className="tabular font-semibold text-texto">{emergentes(x)}</b>{marca && ` · índice ${emergentes(marca.x)}`}</p>}
          </div>
          <div className="min-w-0 border-l border-borde pl-7 max-md:hidden">{detalle}</div>
        </div>
      )}
    </Tarjeta>
  )
}

/** Los fondos que tienen una posición, con sus números. */
function DeFondos({ de, numero }: { de?: Set<string>; numero: (n: string) => number }) {
  return <span className="flex shrink-0 gap-0.5" title={[...(de ?? [])].join(', ')}>{[...(de ?? [])].map(numero).sort((a, b) => a - b).map((n) => <Numero key={n} n={n} />)}</span>
}

function EstiloYValoracion({ x, marca, quien }: { x: Expo; marca: Marca | null; quien: string }) {
  const suyo = (n: string) => marca?.x.estadisticasRv.find(([k]) => k === n)
  const conMarca = !!marca?.x.capitalizacion.length
  const tamanos = [...x.capitalizacion.map(([n]) => n), ...(marca?.x.capitalizacion ?? []).map(([n]) => n).filter((n) => !x.capitalizacion.some(([k]) => k === n))]
  const v = (filas: Fila[] | undefined, n: string) => filas?.find(([k]) => k === n)?.[1] ?? 0
  const max = Math.max(1, ...tamanos.flatMap((n) => [v(x.capitalizacion, n), v(marca?.x.capitalizacion, n)]))
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-5 md:grid-cols-2 lg:grid-cols-3">
      <section><Titulo>Estilo{marca && Object.keys(marca.x.estiloRv).length > 0 && ' · en pequeño, el índice'}</Titulo><Caja valores={x.estiloRv} indice={marca?.x.estiloRv} {...CAJA_RV} /></section>
      <section>
        <Titulo>Tamaño de las empresas</Titulo>
        {!tamanos.length && <SinDato />}
        <ul className="text-sm">
          {tamanos.map((n) => (
            <li key={n} className="grid h-8 grid-cols-[5rem_minmax(0,1fr)_3.5rem] items-center gap-2 border-t border-borde/60 first:border-t-0">
              <span>{n}</span><Barra v={v(x.capitalizacion, n)} indice={conMarca ? v(marca?.x.capitalizacion, n) : undefined} max={max} color={tono(75)} />
              <span className="tabular text-right font-semibold">{p1(v(x.capitalizacion, n))}{conMarca && <span className="sr-only">, en el índice {p1(v(marca?.x.capitalizacion, n))}</span>}</span>
            </li>
          ))}
        </ul>
        {x.capitalizacionMedia != null && <p className="mt-2 flex items-baseline justify-between gap-2 text-sm">Capitalización media <span className="cifra text-lg">{millones(x.capitalizacionMedia)}</span></p>}
      </section>
      <section className="md:max-lg:col-span-2">
        <table className="w-full text-sm">
          <thead><tr><th className="rotulo pb-1 text-left">Valoración</th><th className="rotulo pb-1 text-right">{marca ? quien : ''}</th>{marca && <th className="rotulo pb-1 text-right">Índice</th>}</tr></thead>
          <tbody>
            {x.estadisticasRv.map((c) => (
              <tr key={c[0]} className="h-8 border-t border-borde/60">
                <th scope="row" className="text-left font-normal">{c[0]}</th>
                <td className={`tabular text-right whitespace-nowrap ${c[1] == null ? 'text-suave' : 'font-semibold'}`}>{valor(c)}</td>
                {marca && <td className="tabular pl-3 text-right whitespace-nowrap text-suave">{valor(suyo(c[0]) ?? [c[0], null, ''])}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

/** Tipo de activo en una línea: cada parte con su cifra y la barra partida. Lo negativo (corto neto) no cabe en la barra: solo su cifra, en teja. */
function Activos({ filas }: { filas: Fila[] }) {
  const color = (n: string) => COLOR_ACTIVO[n] ?? 'var(--color-serie5)'
  return (
    <>
      <ul className="flex flex-wrap gap-x-5 gap-y-1">
        {filas.map(([n, v]) => (
          <li key={n} className="flex items-baseline gap-1.5 whitespace-nowrap" title={v < 0 ? 'Posición corta neta' : undefined}>
            <i aria-hidden="true" className="inline-block h-2.5 w-2.5" style={{ background: color(n) }} />{n} <span className={`cifra text-lg ${v < 0 ? 'text-baja' : ''}`}>{p1(v)}</span>
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="flex h-3.5 min-w-40 flex-1 gap-0.5">
        {filas.filter(([, v]) => v >= 0.05).map(([n, v]) => <span key={n} className="min-w-0.5" style={{ flex: `${v} 1 0`, background: color(n) }} />)}
      </div>
    </>
  )
}

/** Desglose en lista: nombre, barra (la mayor, entera) y cifra; lo negativo, sin barra y en teja. */
function Lista({ filas, colores }: { filas: Fila[]; colores?: Record<string, string> }) {
  const max = Math.max(...filas.map(([, v]) => v), 1)
  if (!filas.length) return <SinDato />
  return (
    <ul className="text-sm">
      {filas.map(([n, v]) => (
        <li key={n} className="grid grid-cols-[8rem_minmax(0,1fr)_3.5rem] items-center gap-2 border-t border-borde/60 py-1 first:border-t-0">
          <span className="truncate" title={n}>{n}</span>
          <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-borde/50"><span className="block h-2" style={{ width: `${(Math.max(v, 0) / max) * 100}%`, background: colores?.[n] ?? tono(75) }} /></span>
          <span className={`tabular text-right font-semibold ${v < 0 ? 'text-baja' : ''}`}>{p1(v)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Caja de estilo 3×3 como la de Morningstar: casillas 1–9 por filas, más intensas cuanto más pesan. */
function Caja({ valores, indice, filas, cols, fila, col }: { valores: Record<string, number>; indice?: Record<string, number>; filas: string[]; cols: string[]; fila?: string; col?: string }) {
  if (!Object.keys(valores).length) return <p className="text-suave">—</p>
  const celdas = filas.flatMap((f, i) => cols.map((c, j) => ({ f, c, v: valores[String(i * 3 + j + 1)] ?? 0 })))
  return (
    <figure>
      <div
        className="grid grid-cols-[auto_auto_repeat(3,minmax(3rem,1fr))] gap-1 text-center"
        role="img"
        aria-label={`${fila ?? 'Tamaño'} × ${col ?? 'estilo'}: ${celdas.filter((x) => x.v >= 0.5).map((x) => `${x.f} · ${x.c} ${p1(x.v, 0)}`).join(', ')}`}
      >
        {/* El título de cada eje junto a su eje: arriba el de las columnas, en vertical a la izquierda el de las filas. */}
        {col && <><span className="col-span-2" /><span className="rotulo col-span-3 border-b border-borde pb-0.5">{col}</span></>}
        <span className="col-span-2" />
        {cols.map((c) => <span key={`col-${c}`} className="pb-1 text-suave">{c}</span>)}
        {fila ? <span className="rotulo row-span-3 mr-1 rotate-180 border-l border-borde pl-0.5 [writing-mode:vertical-rl]">{fila}</span> : <span className="row-span-3" />}
        {filas.map((f, i) => [
          <span key={`fila-${f}`} className="self-center pr-2 text-left text-suave">{f}</span>,
          ...cols.map((c, j) => {
            const v = valores[String(i * 3 + j + 1)] ?? 0
            return (
              <span key={`${f}-${c}`} className="m-px rounded-celda py-2 tabular" style={{ background: `color-mix(in srgb, var(--color-cantidad) ${Math.min(v / 50, 1) * 42}%, color-mix(in srgb, var(--color-borde) 40%, transparent))` }} title={`${f} · ${c}: ${p1(v)}`}>
                {Math.round(v)}{indice && Object.keys(indice).length > 0 && <span className="block text-xs leading-tight text-suave">{Math.round(indice[String(i * 3 + j + 1)] ?? 0)}</span>}
              </span>
            )
          }),
        ])}
      </div>
    </figure>
  )
}

const valor = ([, v, u]: Cifra) => (v == null ? '—' : u === '%' ? p1(v, 2) : u === 'años' ? `${cifra(v, 2)} años` : cifra(v, 1))
function Cifras({ cifras }: { cifras: Cifra[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4 lg:flex lg:gap-x-14">
      {cifras.map((c) => (
        <div key={c[0]}>
          <dt className="rotulo">{c[0]}</dt>
          <dd className={`cifra tabular text-xl ${c[1] == null ? 'text-suave' : ''}`}>{valor(c)}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Las 10 mayores posiciones y cuánto suman; en una cartera, con los números de los fondos que las tienen. */
function Posiciones({ titulo, filas, columnas, incompletas, numero }: { titulo: string; filas: PosicionCartera[]; columnas: 1 | 2; incompletas: string[]; numero?: (n: string) => number }) {
  const top = filas.slice(0, 10)
  if (!filas.length) return null
  const suma = top.reduce((t, p) => t + p.peso, 0)
  return (
    <Tarjeta titulo={titulo} extra={<span className="text-sm text-suave">las {top.length} suman el <span className="cifra tabular text-lg text-texto">{p1(suma)}</span> de la cartera</span>}>
      <ol className={`grid grid-cols-[minmax(0,1fr)] gap-x-7 ${columnas === 2 ? 'sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-5' : ''}`}>
        {top.map((p, i) => (
          <li key={p.isin || p.nombre} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto_3.75rem] items-center sm:grid-cols-[1.5rem_minmax(0,1.4fr)_minmax(0,1fr)_auto_3.75rem] gap-1.5 border-b border-borde/60 py-1">
            <span className="tabular text-suave">{i + 1}</span>
            <span className="truncate font-medium" title={p.nombre}>{p.nombre}</span>
            <span className="truncate text-xs text-suave max-sm:hidden">{[p.sector, p.pais].filter(Boolean).join(' · ') || '—'}</span>
            {numero ? <DeFondos de={p.de} numero={numero} /> : <span />}
            <span className="cifra tabular whitespace-nowrap text-right">{p1(p.peso, 2)}</span>
          </li>
        ))}
      </ol>
      {incompletas.length > 0 && <p className="mt-2 text-xs text-suave">Morningstar solo da las mayores posiciones de: {incompletas.join(', ')}.</p>}
    </Tarjeta>
  )
}

/** Cartera: qué calidad de bonos pone cada fondo. Pulsar un fondo lo elige arriba y resalta su fila. */
function Aportes({ fondos, elegido, elegir }: { fondos: Fondo[]; elegido: string; elegir: (n: string) => void }) {
  const a = aportaciones(fondos, 'calidad')
  if (!a.cols.length) return null
  const max = Math.max(...a.filas.flatMap((r) => r.valores ?? []), 1)
  const rejilla = { gridTemplateColumns: `minmax(8rem,16rem) repeat(${a.cols.length}, minmax(3.25rem,1fr))` }
  return (
    <Tarjeta titulo="Qué calidad pone cada fondo">
      <p className="-mt-1 mb-3 text-sm text-suave">Puntos de los bonos de la cartera · la fila «Cartera» es la suma · pulsa un fondo para verlo solo</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead>
            <tr className="mb-[3px] grid gap-[3px]" style={rejilla}>
              <th className="rotulo sticky left-0 z-1 self-end bg-panel text-left font-normal">Fondo · peso</th>
              {a.cols.map((c) => <th key={c} className="hyphens-auto self-end px-1 text-center text-xs font-normal leading-tight text-suave">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {a.filas.map((r, i) => {
              const on = elegido === r.nombre
              return (
                <tr key={r.nombre} className={`mb-[3px] grid min-h-9 gap-[3px] ${elegido && !on ? 'opacity-40' : ''}`} style={rejilla}>
                  <th scope="row" className={`sticky left-0 z-1 bg-panel text-left font-normal ${on ? 'ring-1 ring-acento' : ''}`}>
                    <button type="button" onClick={() => elegir(r.nombre)} aria-pressed={on} className="flex h-full w-full items-center gap-2 px-1 text-left">
                      <Numero n={i + 1} />
                      <span className="min-w-0 flex-1 truncate font-medium" title={r.nombre}>{r.nombre}</span>
                      <span className="tabular shrink-0 text-xs text-suave max-sm:hidden">{p1(r.peso, 0)}</span>
                    </button>
                  </th>
                  {r.valores ? r.valores.map((x, i) => (
                    <td key={a.cols[i]} title={`${r.nombre} · ${a.cols[i]}: ${cifra(x, 1)} puntos`}
                      className={`cifra flex items-center justify-center ${x <= -0.05 ? 'border border-dashed border-baja text-baja' : Math.abs(x) < 0.05 ? 'text-suave' : ''}`}
                      style={x > 0 ? { background: tono(Math.min(x / max, 1) * 42) } : undefined}>
                      {Math.abs(x) < 0.05 ? '·' : cifra(x, 1)}
                    </td>
                  )) : (
                    <td className="flex items-center border border-dashed border-borde px-3 text-suave" style={{ gridColumn: `2 / span ${a.cols.length}` }}>{r.sin}</td>
                  )}
                </tr>
              )
            })}
            <tr className="grid gap-[3px] border-t border-borde" style={rejilla}>
              <th scope="row" className="sticky left-0 z-1 bg-panel px-1 py-1.5 text-left font-semibold">Cartera</th>
              {a.total.map((x, i) => <td key={a.cols[i]} className="cifra py-1 text-center text-acento">{cifra(x, 1)}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
      {a.filas.some((r) => r.valores?.some((x) => x <= -0.05)) && <p className="mt-2 text-xs text-suave">Las cifras son netas: lo marcado en teja es una posición corta.</p>}
    </Tarjeta>
  )
}

const PAREJAS = 5, COMPARTEN = 0.05 // % en común desde el que una pareja cuenta
/** Cartera: cuánto comparten los fondos de dos en dos (la suma del menor de los dos pesos en cada posición común), de más a menos;
 *  de la pareja elegida, qué empresas repiten y cuánto se parecen sus repartos. */
function Repetidos({ fondos, comun, numero }: { fondos: Fondo[]; comun: Solape[]; numero: (n: string) => number }) {
  const [abierta, setAbierta] = useState(0)
  const [todas, setTodas] = useState(false)
  const x = useMemo(() => new Map(fondos.map((f) => [f.nombre, exposicion([{ ...f, peso: 100 }])])), [fondos])
  if (!comun.length) return null
  const con = comun.filter((s) => s.pct >= COMPARTEN), vistas = todas ? con : con.slice(0, PAREJAS), resto = comun.length - con.length
  const tope = Math.max(20, con[0]?.pct ?? 0)
  const reparto = (n: string, k: 'regiones' | 'sectores') => x.get(n)!.rv >= 5 ? x.get(n)![k].flatMap((g) => g.filas) : []
  return (
    <Tarjeta titulo="¿Se repiten tus fondos?" extra={<span className="text-xs text-suave">% de posiciones en común</span>}>
      <ul>
        {vistas.map((s, i) => {
          const on = i === abierta, suyos = (k: 'regiones' | 'sectores') => [reparto(s.a, k), reparto(s.b, k)] as const
          const [ra, rb] = suyos('regiones'), [sa, sb] = suyos('sectores')
          return (
            <li key={`${s.a}|${s.b}`} className="border-t border-borde/60 first:border-t-0">
              <button type="button" aria-expanded={on} onClick={() => setAbierta(on ? -1 : i)}
                className={`dedo -mx-2 w-[calc(100%+1rem)] rounded-celda px-2 py-1.5 text-left text-sm active:bg-segmento ${on ? 'bg-tuyo' : 'hover:bg-tuyo/60'}`}>
                <span className="grid grid-cols-[auto_minmax(0,2fr)_minmax(0,1fr)_auto] items-center gap-2">
                  <span className="flex gap-0.5"><Numero n={numero(s.a)} /><Numero n={numero(s.b)} /></span>
                  <span className="sm:truncate" title={`${s.a} y ${s.b}`}>{corto(s.a)} y {corto(s.b)}</span>
                  <Barra v={s.pct} max={tope} color={tono(75)} />
                  <span className="cifra min-w-14 text-right">{s.completo ? '' : '≥ '}{p1(s.pct)}</span>
                </span>
                {on && (
                  <span className="mt-1 block text-xs text-suave">
                    Comparten {s.comunes.join(', ')}.{ra.length > 0 && rb.length > 0 && ` Se parecen un ${cifra(parecido(ra, rb), 0)} % por regiones${sa.length && sb.length ? ` y un ${cifra(parecido(sa, sb), 0)} % por sectores` : ''}.`}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
      {con.length > PAREJAS && <button type="button" onClick={() => setTodas(!todas)} className="boton mt-2">{todas ? 'Ver menos' : `Ver las ${con.length} parejas`}</button>}
      <p className="mt-2 text-xs text-suave">
        {!con.length ? 'Los fondos no comparten posiciones.' : <>{resto > 0 && `${resto === 1 ? 'La otra pareja no comparte' : `Las otras ${resto} parejas no comparten`} casi nada. `}La barra entera es el {cifra(tope, 0)} % en común.</>}
        {comun.some((s) => !s.completo) && ` ${vistas.some((s) => !s.completo) ? '«≥»: al menos, porque algún fondo solo publica' : 'Algún fondo solo publica'} sus mayores posiciones${vistas.some((s) => !s.completo) ? '' : ' y puede compartir más'}.`}
      </p>
    </Tarjeta>
  )
}
const corto = (n: string) => n.split(' ').slice(0, 3).join(' ')
