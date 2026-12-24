import { useEffect, useState } from 'react'
import {
  aportaciones, CAJA_RF, CAJA_RV, exposicion, GRUPOS_SECTOR, SECTORES, solapamiento,
  type Cifra, type Fila, type Fondo, type PosicionCartera, type Vista,
} from '../calculo/exposicion'
import { cifra, fecha, millones, pct } from '../calculo/formato'
import * as q from '../datos/consultas'
import { Numero } from './EstadisticasCartera'
import { COLOR_ACTIVO } from './Reparto'
import Tarjeta from './Tarjeta'

type FondoX = Fondo & { fechaCartera: string | null }

const p1 = (v: number, dec = 1) => pct(v / 100, dec, false)
/** Escala de un solo tono (dataviz: lo ordenado, de más a menos, en un color): azul (serie1) mezclado con el panel. */
const tono = (fuerza: number, serie = 'serie1') => `color-mix(in srgb, var(--color-${serie}) ${Math.round(fuerza)}%, var(--color-panel))`
const COLOR_GRUPO: Record<string, string> = { Cíclico: 'var(--color-serie2)', Sensible: 'var(--color-serie1)', Defensivo: 'var(--color-serie3)' }
/** Grado de inversión en azul y alto rendimiento en ocre, más fuerte cuanto más lejos de la frontera. */
const COLOR_CALIDAD: Record<string, string> = {
  AAA: tono(100), AA: tono(85), A: tono(70), BBB: tono(50), BB: tono(60, 'serie2'), B: tono(80, 'serie2'), 'Inferior a B': tono(100, 'serie2'), 'Sin calificación': 'var(--color-gris)',
}

/** X-Ray de una cartera (o de uno de sus fondos): radiografía arriba y, a elegir, la parte de renta variable o la de renta fija. */
export default function Exposicion({ fondos }: { fondos: FondoX[] }) {
  const [elegido, setElegido] = useState('') // '' = toda la cartera
  const [parte, setParte] = useState<'rv' | 'rf' | null>(null)
  const vistos = elegido ? fondos.filter((f) => f.nombre === elegido).map((f) => ({ ...f, peso: 100 })) : fondos
  const x = exposicion(vistos)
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
  const deParte = tab === 'rf' ? x.otras : x.acciones
  const calidadMedia = vistos.length === 1 ? vistos[0].ficha?.calidad_media : null // una letra media no se mezcla entre fondos
  const parcial = (de: number) => (de < 95 ? `del ${p1(de, 0)} de los bonos` : 'de los bonos')
  // siempre las cinco, en el mismo sitio: lo que Morningstar no da se dice en su tarjeta
  const listasRf: [string, React.ReactNode, string][] = [
    ['Sectores', <Lista filas={x.sectoresRf} />, '% de los bonos y la liquidez'],
    ['Calidad crediticia', <>
      <Lista filas={ordenCalidad(x.calidadNeta)} colores={COLOR_CALIDAD} />
      {x.calidadNeta.length > 0 && <p className="mt-2 text-xs text-suave">En azul, grado de inversión; en ocre, alto rendimiento.</p>}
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
    <div className="space-y-6">
      <Tarjeta>
        <h2 className="sr-only">Tipo de activo</h2>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
          <Activos filas={x.activos} />
          {partes.length > 1 && (
            <div role="group" aria-label="Parte de la cartera" className="flex flex-wrap casillas text-sm">
              {partes.map(([k, t, v]) => (
                <button key={k} type="button" aria-pressed={k === tab} onClick={() => setParte(k)}
                  className={`px-3 py-1 ${k === tab ? 'bg-acento text-sobre-acento' : 'text-suave hover:text-texto'}`}>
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

      {tab === 'rv' && (
        <div className="grid grid-flow-dense grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-6 md:grid-cols-2 @min-[58rem]:grid-cols-3">
          <Tarjeta titulo="Sectores" className="md:col-span-2" extra={DE_ACCIONES}><Perfil grupos={x.sectores} /></Tarjeta>
          <Tarjeta titulo="Estilo y tamaño" extra={DE_ACCIONES}>
            <Caja valores={x.estiloRv} {...CAJA_RV} />
            {x.capitalizacionMedia != null && <p className="mt-2 flex items-baseline justify-between gap-2 text-sm">Capitalización media <span className="cifra tabular text-lg">{millones(x.capitalizacionMedia)}</span></p>}
            {x.capitalizacion.length > 0 && <p className="tabular mt-1 text-xs text-suave">{x.capitalizacion.map(([t, v]) => `${t} ${p1(v)}`).join(' · ')}</p>}
          </Tarjeta>
          <Tarjeta titulo="Regiones" className="md:col-span-2" extra={DE_ACCIONES}>
            <Regiones zonas={x.zonas} paises={x.paises} emergentes={x.mercados.find(([n]) => n === 'Emergentes')?.[1]} />
          </Tarjeta>
          <Tarjeta titulo="Valoración"><Cifras cifras={x.estadisticasRv} /></Tarjeta>
        </div>
      )}

      {tab === 'rf' && (
        <>
          <Tarjeta><h2 className="sr-only">Cifras medias de los bonos</h2><Cifras cifras={x.estadisticasRf.filter(([, v]) => v != null)} grande /></Tarjeta>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-6 md:grid-cols-2 @min-[58rem]:grid-cols-6">
            {listasRf.map(([t, lista, pie], i) => (
              <Tarjeta key={t} titulo={t} className={`md:@max-[58rem]:last:col-span-2 ${i < 3 ? '@min-[58rem]:col-span-2' : '@min-[58rem]:col-span-3'}`} extra={<span className="text-xs text-suave">{pie}</span>}>{lista}</Tarjeta>
            ))}
          </div>
        </>
      )}

      {conDatos.length > 1 && <Aportes fondos={fondos} elegido={elegido} elegir={(n) => setElegido(n === elegido ? '' : n)} rv={tab === 'rv'} />}

      <div className={conDatos.length > 1 ? 'grid grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-6 md:grid-cols-2' : ''}>
        <Posiciones titulo={tab === 'rf' ? 'Mayores bonos y otras posiciones' : 'Mayores acciones'} filas={deParte} columnas={conDatos.length > 1 ? 1 : 2} incompletas={x.incompletas} />
        {conDatos.length > 1 && <MatrizSolapes fondos={fondos} />}
      </div>
    </div>
  )
}

const DE_ACCIONES = <span className="text-xs text-suave">% de las acciones</span>
const SinDato = () => <p className="text-sm text-suave">Morningstar no lo publica.</p>
const ORDEN_CALIDAD = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'Inferior a B', 'Sin calificación']
const ordenCalidad = (filas: Fila[]) => [...filas].sort((a, b) => ORDEN_CALIDAD.indexOf(a[0]) - ORDEN_CALIDAD.indexOf(b[0]))

function haceMeses(n: number): string {
  const d = new Date()
  d.setMonth(d.getMonth() - n)
  return d.toISOString().slice(0, 10)
}

export const Titulo = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mb-1.5 text-xs text-suave">{children}</h3>
)

type PropsRegiones = { zonas: { nombre: string; pct: number; filas: Fila[] }[]; paises: Fila[]; emergentes?: number }
/** Las zonas, colocadas como en un mapamundi: bloque, [zona, nombre corto, sitio en la rejilla]. */
const MAPA: [string, string, [string, string, string][]][] = [
  ['América', 'América', [['Norteamérica', 'Norteamérica', 'sm:col-span-2 sm:row-span-2'], ['Latinoamérica', 'Latinoamérica', 'sm:col-span-2']]],
  ['Europa, África y Oriente Medio', 'Europa y África', [['Reino Unido', 'Reino Unido', ''], ['Europa fuera del euro', 'Resto de Europa', ''], ['Zona euro', 'Zona euro', ''],
    ['Europa emergente', 'Europa emergente', ''], ['África', 'África', ''], ['Oriente Medio', 'Oriente Medio', '']]],
  ['Asia y Oceanía', 'Asia y Oceanía', [['Asia emergente', 'Asia emergente', ''], ['Japón', 'Japón', ''], ['Asia desarrollada', 'Asia desarrollada', 'sm:col-span-2'], ['Australasia', 'Australasia', 'sm:col-span-2']]],
]

/** Regiones: a la izquierda, las zonas en su sitio del mapa, más oscuras cuanto más pesan; a la derecha, los 10 mayores países. */
function Regiones({ zonas, paises, emergentes }: PropsRegiones) {
  if (!zonas.some((g) => g.filas.length)) return <SinDato />
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-4 @min-[58rem]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.75fr)_minmax(0,1.4fr)]">
        {MAPA.map(([bloque, titulo, casillas]) => {
          const g = zonas.find((z) => z.nombre === bloque)!
          return (
            <section key={bloque} className="flex min-w-0 flex-col">
              <h3 className="mb-1 flex items-baseline justify-between gap-2 text-sm"><span className="truncate" title={bloque}>{titulo}</span><span className="cifra tabular shrink-0 text-lg">{p1(g.pct)}</span></h3>
              <dl className="grid flex-1 auto-rows-[minmax(2.75rem,1fr)] sm:auto-rows-[minmax(3.25rem,1fr)] grid-cols-2 gap-1 text-center">
                {casillas.map(([zona, corto, sitio]) => {
                  const v = g.filas.find(([n]) => n === zona)?.[1] ?? 0
                  return (
                    <div key={zona} title={zona} className={`flex min-w-0 flex-col items-center justify-center px-1 ${sitio}`}
                      style={{ background: `color-mix(in srgb, var(--color-serie1) ${Math.min(Math.max(v, 0) / 50, 1) * 42}%, color-mix(in srgb, var(--color-borde) 40%, transparent))` }}>
                      <dt className={`max-w-full text-xs leading-tight ${v ? '' : 'text-suave'}`}>{corto}</dt>
                      <dd className={`tabular ${v ? 'font-semibold' : 'text-suave'} ${v < 0 ? 'text-baja' : ''}`}>{v ? p1(v) : '0'}</dd>
                    </div>
                  )
                })}
              </dl>
            </section>
          )
        })}
      </div>
      <div className="min-w-0">
        <h3 className="mb-1 flex justify-between border-b border-borde pb-1 text-sm">10 mayores países {emergentes != null && <span className="text-xs text-suave" title="Suma de todos los mercados emergentes, según Morningstar">emergentes {p1(emergentes)}</span>}</h3>
        <ol className="text-sm">
          {paises.map(([n, v]) => (
            <li key={n} className="grid grid-cols-[7rem_minmax(0,1fr)_3.5rem] items-center gap-2 py-0.5">
              <span className="truncate" title={n}>{n}</span>
              <span aria-hidden="true" className="h-2 bg-borde/50"><span className="block h-2" style={{ width: `${(Math.max(v, 0) / (paises[0][1] || 1)) * 100}%`, background: tono(75) }} /></span>
              <span className={`tabular text-right font-semibold ${v < 0 ? 'text-baja' : ''}`}>{p1(v)}</span>
            </li>
          ))}
        </ol>
      </div>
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
          <span aria-hidden="true" className="h-2 bg-borde/50"><span className="block h-2" style={{ width: `${(Math.max(v, 0) / max) * 100}%`, background: colores?.[n] ?? tono(75) }} /></span>
          <span className={`tabular text-right font-semibold ${v < 0 ? 'text-baja' : ''}`}>{p1(v)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Sectores como un perfil: una columna por sector, agrupadas en cíclico, sensible y defensivo, cada grupo de su color. Salen
 *  siempre los once, también a cero: en qué no invierte dice tanto como en qué sí (en el móvil, solo los que tiene). */
function Perfil({ grupos }: { grupos: { nombre: string; pct: number; filas: Fila[] }[] }) {
  const max = Math.max(...grupos.flatMap((g) => g.filas.map(([, v]) => v)), 1)
  if (!grupos.some((g) => g.filas.length)) return <p className="text-suave">—</p>
  const once = grupos.map((g) => {
    const ini = GRUPOS_SECTOR.find(([n]) => n === g.nombre)![1]
    const faltan = Object.entries(SECTORES).filter(([c, n]) => c.startsWith(ini) && !g.filas.some(([f]) => f === n))
    return { ...g, filas: [...g.filas, ...faltan.map(([, n]): Fila => [n, 0])] }
  })
  return (
    <>
      <ul className="sm:hidden">
        {grupos.map((g) => [
          <li key={g.nombre} className="mt-2 flex justify-between border-b-2 pb-1 first:mt-0" style={{ borderColor: COLOR_GRUPO[g.nombre] }}><span>{g.nombre}</span><span className="cifra tabular">{p1(g.pct)}</span></li>,
          ...g.filas.map(([n, v]) => (
            <li key={n} className="grid grid-cols-[9rem_minmax(0,1fr)_3.5rem] items-center gap-2 py-0.5 text-sm">
              <span className="truncate text-suave">{n}</span>
              <span className="h-2.5" style={{ width: `${(Math.max(v, 0) / max) * 100}%`, background: COLOR_GRUPO[g.nombre] }} />
              <span className="tabular text-right">{p1(v)}</span>
            </li>
          )),
        ])}
      </ul>
      <div className="hidden grid-cols-[4fr_4fr_3fr] gap-4 sm:grid">
        {once.map((g) => (
          <figure key={g.nombre} className="min-w-0" role="img" aria-label={`${g.nombre} ${p1(g.pct)}: ${g.filas.map(([n, v]) => `${n} ${p1(v)}`).join(', ')}`}>
            <figcaption className="mb-2 flex justify-between border-b-2 pb-1.5" style={{ borderColor: COLOR_GRUPO[g.nombre] }}><span>{g.nombre}</span><span className="tabular text-acento">{p1(g.pct)}</span></figcaption>
            <div className="flex h-32 items-end gap-2" aria-hidden="true">
              {g.filas.map(([n, v]) => (
                <div key={n} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1">
                  <span className={`whitespace-nowrap text-center ${v ? 'cifra' : 'text-xs text-suave'}`}>{v ? p1(v) : '0'}</span>
                  <span className="min-h-0.5" style={{ height: `${(Math.max(v, 0) / max) * 80}%`, background: COLOR_GRUPO[g.nombre] }} />
                </div>
              ))}
            </div>
            <div className="mt-1.5 flex gap-2" aria-hidden="true">
              {g.filas.map(([n]) => <span key={n} className="min-w-0 flex-1 hyphens-auto text-center text-xs leading-tight text-suave">{n}</span>)}
            </div>
          </figure>
        ))}
      </div>
    </>
  )
}

/** Caja de estilo 3×3 como la de Morningstar: casillas 1–9 por filas, más intensas cuanto más pesan. */
function Caja({ valores, filas, cols, fila, col }: { valores: Record<string, number>; filas: string[]; cols: string[]; fila?: string; col?: string }) {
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
              <span key={`${f}-${c}`} className="py-2 tabular" style={{ background: `color-mix(in srgb, var(--color-serie1) ${Math.min(v / 50, 1) * 42}%, color-mix(in srgb, var(--color-borde) 40%, transparent))` }} title={`${f} · ${c}: ${p1(v)}`}>
                {Math.round(v)}
              </span>
            )
          }),
        ])}
      </div>
    </figure>
  )
}

function Cifras({ cifras, grande }: { cifras: Cifra[]; grande?: boolean }) {
  const valor = ([, v, u]: Cifra) => (v == null ? '—' : u === '%' ? p1(v, 2) : u === 'años' ? `${cifra(v, 2)} años` : cifra(v, 1))
  if (grande)
    return (
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4 @min-[58rem]:flex @min-[58rem]:gap-x-14">
        {cifras.map((c) => (
          <div key={c[0]}>
            <dt className="rotulo">{c[0]}</dt>
            <dd className={`cifra tabular text-xl ${c[1] == null ? 'text-suave' : ''}`}>{valor(c)}</dd>
          </div>
        ))}
      </dl>
    )
  return (
    <ul className="text-sm">
      {cifras.map((c) => (
        <li key={c[0]} className="flex justify-between gap-4 border-t border-borde/60 py-2 first:border-t-0">
          <span>{c[0]}</span>
          <span className={`tabular ${c[1] == null ? 'text-suave' : 'font-semibold'}`}>{valor(c)}</span>
        </li>
      ))}
    </ul>
  )
}

/** Las 10 mayores posiciones y cuánto suman; en ocre, las que están en más de un fondo. A las acciones que vienen sin sector
 *  se lo ponen los demás fondos que las tienen; mientras llega, o si falla, salen sin él. */
function Posiciones({ titulo, filas, columnas, incompletas }: { titulo: string; filas: PosicionCartera[]; columnas: 1 | 2; incompletas: string[] }) {
  const [sectores, setSectores] = useState<Record<string, string>>({})
  const top = filas.slice(0, 10)
  const faltan = top.filter((p) => p.tipo === 'E' && !p.sector && p.isin).map((p) => p.isin).join(',')
  useEffect(() => {
    if (!faltan) return
    let vivo = true
    q.sectoresAcciones(faltan.split(',')).then((s) => vivo && setSectores(s), () => {})
    return () => { vivo = false }
  }, [faltan])
  if (!filas.length) return null
  const suma = top.reduce((t, p) => t + p.peso, 0)
  return (
    <Tarjeta titulo={titulo} extra={<span className="text-sm text-suave">las {top.length} suman el <span className="cifra tabular text-lg text-texto">{p1(suma)}</span> de la cartera</span>}>
      <ol className={`grid grid-cols-[minmax(0,1fr)] gap-x-7 ${columnas === 2 ? 'sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-5' : ''}`}>
        {top.map((p, i) => (
          <li key={p.isin || p.nombre} className="grid grid-cols-[1.5rem_minmax(0,1.4fr)_minmax(0,1fr)_auto] items-baseline gap-1.5 border-b border-borde/60 py-1">
            <span className="tabular text-suave">{i + 1}</span>
            <span className="truncate font-medium" title={p.nombre}>{p.nombre}</span>
            <span className="truncate text-xs text-suave">
              {p.fondos > 1 && <span className="text-aviso">en {p.fondos} fondos · </span>}
              {[p.sector ?? sectores[p.isin ?? ''], p.pais].filter(Boolean).join(' · ') || '—'}
            </span>
            <span className="cifra tabular">{p1(p.peso, 2)}</span>
          </li>
        ))}
      </ol>
      {incompletas.length > 0 && <p className="mt-2 text-xs text-suave">Morningstar solo da las mayores posiciones de: {incompletas.join(', ')}.</p>}
    </Tarjeta>
  )
}

const VISTAS: [Vista, string][] = [['regiones', 'Regiones'], ['sectores', 'Sectores'], ['calidad', 'Calidad de los bonos']]

/** Cartera: quién aporta qué. Mapa de calor fondo × región, sector o calidad; pulsar un fondo lo elige arriba y resalta su fila. */
function Aportes({ fondos, elegido, elegir, rv }: { fondos: Fondo[]; elegido: string; elegir: (n: string) => void; rv: boolean }) {
  const [vista, setVista] = useState<Vista | null>(null)
  const datos = VISTAS.map(([k, t]) => [k, t, aportaciones(fondos, k)] as const).filter(([, , a]) => a.cols.length > 0)
  if (!datos.length) return null
  const [v, , a] = datos.find(([k]) => k === vista) ?? datos.find(([k]) => k === (rv ? 'sectores' : 'calidad')) ?? datos[0]
  const max = Math.max(...a.filas.flatMap((r) => r.valores ?? []), 1)
  const rejilla = { gridTemplateColumns: `minmax(8rem,16rem) repeat(${a.cols.length}, minmax(3.25rem,1fr))` }
  return (
    <Tarjeta titulo="Quién aporta qué" extra={
      <div role="group" aria-label="Desglose" className="flex flex-wrap casillas text-sm">
        {datos.map(([k, t]) => (
          <button key={k} type="button" aria-pressed={k === v} onClick={() => setVista(k)}
            className={`px-3 py-1 ${k === v ? 'bg-acento text-sobre-acento' : 'text-suave hover:text-texto'}`}>{t}</button>
        ))}
      </div>
    }>
      <p className="-mt-1 mb-3 text-sm text-suave">
        Puntos de {v === 'calidad' ? 'los bonos' : 'la renta variable'} de la cartera que pone cada fondo · la fila «Cartera» es la suma · pulsa un fondo para verlo solo
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead>
            <tr className="mb-[3px] grid gap-[3px]" style={rejilla}>
              <th className="rotulo sticky left-0 self-end bg-panel text-left font-normal">Fondo · peso</th>
              {a.cols.map((c) => <th key={c} className="hyphens-auto self-end px-1 text-center text-xs font-normal leading-tight text-suave">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {a.filas.map((r, i) => {
              const on = elegido === r.nombre
              return (
                <tr key={r.nombre} className={`mb-[3px] grid min-h-9 gap-[3px] ${elegido && !on ? 'opacity-40' : ''}`} style={rejilla}>
                  <th scope="row" className={`sticky left-0 bg-panel text-left font-normal ${on ? 'ring-1 ring-acento' : ''}`}>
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
              <th scope="row" className="sticky left-0 bg-panel px-1 py-1.5 text-left font-semibold">Cartera</th>
              {a.total.map((x, i) => <td key={a.cols[i]} className="cifra py-1 text-center text-acento">{cifra(x, 1)}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
      {a.filas.some((r) => r.valores?.some((x) => x <= -0.05)) && <p className="mt-2 text-xs text-suave">Las cifras son netas: lo marcado en teja es una posición corta.</p>}
    </Tarjeta>
  )
}

/** Cartera: cuánto comparten dos fondos (suma del menor de los dos pesos en cada posición común), con la forma de la matriz
 *  de correlación: todos los fondos en los dos ejes y la diagonal. */
function MatrizSolapes({ fondos }: { fondos: { nombre: string; c: FondoX['c'] }[] }) {
  const s = solapamiento(fondos)
  const nombres = fondos.filter((f) => f.c?.posiciones?.length).map((f) => f.nombre)
  if (nombres.length < 2) return null
  const de = (a: string, b: string) => s.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))
  const mayor = s[0]
  const corto = (n: string) => n.split(' ').slice(0, 3).join(' ')
  const numero = (n: string) => fondos.findIndex((f) => f.nombre === n) + 1 // el de «Quién aporta qué»
  const conNombre = nombres.length <= 7
  return (
    <Tarjeta titulo="Posiciones en común" extra={<span className="text-xs text-suave">% · 100 es la misma cartera</span>}>
      <table className="tabular w-full table-fixed border-collapse text-sm">
        <thead>
          <tr>
            <th className={`border border-borde ${conNombre ? 'w-[36%]' : 'w-8'}`} />
            {nombres.map((n) => <th key={n} className="h-9 border border-borde font-normal" title={n}><Numero n={numero(n)} /></th>)}
          </tr>
        </thead>
        <tbody>
          {nombres.map((fila, i) => (
            <tr key={fila}>
              <th scope="row" className="border border-borde px-1 text-left font-normal" title={fila}>
                <span className="flex items-center gap-2"><Numero n={numero(fila)} /><span className={conNombre ? 'truncate' : 'sr-only'}>{corto(fila)}</span></span>
              </th>
              {nombres.map((col, j) => {
                const x = j < i ? de(fila, col) : undefined
                const v = i === j ? 100 : x?.pct ?? 0
                return (
                  <td key={col} className={`h-9 border border-borde text-center ${v < 0.05 ? 'text-suave' : ''}`}
                    style={v >= 0.05 ? { background: tono(Math.min(15 + v * 1.5, 45)) } : undefined}
                    title={x?.comunes.length ? `En común: ${x.comunes.join(', ')}` : undefined}>
                    {j > i ? '' : i === j ? '100' : `${x && !x.completo ? '≥ ' : ''}${v >= 0.05 ? cifra(v, 1) : '0'}`}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm">
        {mayor && mayor.pct >= 0.05
          ? <>Los que más comparten: <strong>{corto(mayor.a)}</strong> y <strong>{corto(mayor.b)}</strong>, el {p1(mayor.pct)}{mayor.comunes.length > 0 && <span className="text-suave"> ({mayor.comunes.join(', ')})</span>}.</>
          : 'Los fondos no comparten posiciones.'}
      </p>
      {s.some((x) => !x.completo) && <p className="mt-1 text-xs text-aviso">≥: algún fondo solo publica sus mayores posiciones; comparten «al menos» eso.</p>}
    </Tarjeta>
  )
}
