import { useState } from 'react'
import {
  aportaciones, CAJA_RF, CAJA_RV, exposicion, solapamiento,
  type Cifra, type Fila, type Fondo, type PosicionCartera, type Vista,
} from '../calculo/exposicion'
import { cifra, fecha, pct } from '../calculo/formato'
import { Numero } from './EstadisticasCartera'
import { COLOR_ACTIVO } from './Reparto'
import Tarjeta from './Tarjeta'

type FondoX = Fondo & { fechaCartera: string | null }

const p1 = (v: number, dec = 1) => pct(v / 100, dec, false)
/** Escala de un solo tono (dataviz: lo ordenado, de más a menos, en un color): acento mezclado con el panel. */
const tono = (fuerza: number) => `color-mix(in srgb, var(--color-acento) ${Math.round(fuerza)}%, var(--color-panel))`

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
  return (
    <div className="space-y-2.5">
      <Tarjeta titulo="Exposición" extra={conDatos.length > 1 && (
        <select value={elegido} onChange={(e) => setElegido(e.target.value)} aria-label="Ver la exposición de"
          className="max-w-full border border-borde bg-panel px-3 py-1 text-texto">
          <option value="">Toda la cartera</option>
          {conDatos.map((f) => <option key={f.nombre} value={f.nombre}>{f.nombre}</option>)}
        </select>
      )}>
        <Barra grande etiqueta="Tipo de activo" filas={x.activos.map(([n, v]) => ({ n, v, color: COLOR_ACTIVO[n] ?? 'var(--color-serie5)' }))} />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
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
          <p className="text-xs text-suave">
            {elegido ? `Cartera de ${elegido} según Morningstar` : fondos.length === 1 ? 'Cartera del fondo según Morningstar' : 'Cartera de cada fondo según Morningstar, ponderada por su peso'}
            {ultimaCartera && <> · a {fecha(ultimaCartera)}</>}
            {n?.total && <> · {cifra(n.total, 0)} posiciones{desglose && ` (${desglose})`}</>}
            {x.cobertura < 99.5 && <span className="text-aviso"> · solo el {p1(x.cobertura, 0)} de la cartera tiene datos</span>}
            {x.cortos.length > 0 && <> · cifras netas: {x.cortos.join(', ')} {x.cortos.length > 1 ? 'tienen' : 'tiene'} posiciones cortas</>}
            {antiguas.length > 0 && <span className="text-aviso"> · cartera antigua: {antiguas.map((f) => `${f.nombre} (${fecha(f.fechaCartera)})`).join(', ')}</span>}
            {posicionesDe.length > 0 && <span className="text-aviso"> · posiciones de una cartera anterior: {posicionesDe.map((f) => `${f.nombre} (${fecha(f.c!.fecha_posiciones!)})`).join(', ')}</span>}
          </p>
        </div>
      </Tarjeta>

      {tab === 'rv' && (
        <div className="grid grid-flow-dense grid-cols-[minmax(0,1fr)] gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          <Tarjeta titulo="Sectores de la renta variable" className="md:col-span-2"><Perfil grupos={x.sectores} /></Tarjeta>
          <Tarjeta titulo="Estilo" extra={<span className="text-xs text-suave">% de la renta variable</span>}><Caja valores={x.estiloRv} {...CAJA_RV} fila="Tamaño" col="Estilo" /></Tarjeta>
          <Tarjeta titulo="Regiones de la renta variable" className="md:col-span-2">
            <Regiones grupos={x.regiones} />
            {x.paises.length > 0 && (
              <p className="tabular mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-suave">
                <span className="rotulo self-center">Países</span>
                {x.paises.filter(([n]) => !x.regiones.some((g) => g.filas.some(([r]) => r === n))).map(([n, v]) => <span key={n} className="whitespace-nowrap"><span className="text-texto">{n}</span> {p1(v)}</span>)}
                {x.mercados.filter(([n]) => n === 'Emergentes').map(([n, v]) => <span key={n} className="whitespace-nowrap" title="Suma de todos los mercados emergentes, según Morningstar"><span className="text-texto">{n}</span> {p1(v)}</span>)}
              </p>
            )}
          </Tarjeta>
          <Tarjeta titulo="Tamaño y valoración">
            <Barra etiqueta="Capitalización" filas={x.capitalizacion.map(([n, v], i) => ({ n, v, color: tono(90 - i * 18) }))} />
            <div className="mt-3"><Cifras titulo="" cifras={x.estadisticasRv} /></div>
          </Tarjeta>
        </div>
      )}

      {tab === 'rf' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 lg:grid-cols-2">
            <Tarjeta titulo="Sectores de la renta fija">
              <Barra grande etiqueta="Renta fija por sector" filas={x.sectoresRf.map(([n, v]) => ({ n, v, color: COLOR_SECTOR_RF[n] ?? 'var(--color-serie4)' }))} />
            </Tarjeta>
            <Tarjeta titulo="Calidad crediticia de los bonos" extra={x.calidad.length > 0 && <span className="text-xs text-suave">de más a menos calidad{x.calidadDe < 95 && ` · del ${p1(x.calidadDe, 0)} de los bonos`}</span>}>
              {x.calidad.length > 0
                ? <Barra grande etiqueta="Calidad crediticia" filas={ordenCalidad(x.calidad).map(([n, v], i) => ({ n, v, color: n === 'Sin calificación' ? 'var(--color-borde)' : tono(90 - i * 13) }))} />
                : <p className="text-sm text-suave">Sin dato fiable: Morningstar no la da o, por los derivados del fondo, la da con porcentajes negativos.</p>}
            </Tarjeta>
          </div>
          <div className={Object.keys(x.estiloRf).length ? DOS : ''}>
            <Tarjeta titulo="Cifras medias de los bonos"><Cifras titulo="" cifras={x.estadisticasRf.filter(([, v]) => v != null)} grande /></Tarjeta>
            {Object.keys(x.estiloRf).length > 0 && <Tarjeta titulo="Estilo de renta fija"><Caja valores={x.estiloRf} {...CAJA_RF} /></Tarjeta>}
          </div>
        </div>
      )}

      {conDatos.length > 1 && <Aportes fondos={fondos} elegido={elegido} elegir={(n) => setElegido(n === elegido ? '' : n)} rv={tab === 'rv'} />}

      <div className={conDatos.length > 1 ? 'grid grid-cols-[minmax(0,1fr)] gap-2.5 md:grid-cols-2' : ''}>
        {tab === 'rf'
          ? <Posiciones titulo="Mayores bonos y otras posiciones" filas={x.otras} total={x.rf} columnas={conDatos.length > 1 ? 1 : 2} incompletas={x.incompletas} />
          : <Posiciones titulo="Mayores acciones" filas={x.acciones} total={x.rv} columnas={conDatos.length > 1 ? 1 : 2} incompletas={x.incompletas} />}
        {conDatos.length > 1 && <MatrizSolapes fondos={fondos} />}
      </div>
    </div>
  )
}

const DOS = 'grid grid-cols-[minmax(0,1fr)] gap-2.5 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]'
const SERIE_REGION = ['serie1', 'serie2', 'serie3'] // tokens: América, Europa…, Asia
const COLOR_SECTOR_RF: Record<string, string> = { Corporativo: 'var(--color-serie1)', Gubernamental: 'var(--color-serie2)', Titulizado: 'var(--color-serie3)', Liquidez: 'var(--color-gris)' }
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

/**
 * Regiones: una barra con el peso de cada bloque (América, Europa…, Asia) y debajo una columna por bloque; la barrita de
 * cada región es su parte dentro del bloque, para que las pequeñas se lean igual que las grandes.
 */
function Regiones({ grupos }: { grupos: { nombre: string; pct: number; filas: Fila[] }[] }) {
  const con = grupos.map((g, i) => ({ ...g, color: `var(--color-${SERIE_REGION[i]})` })).filter((g) => g.pct >= 0.05)
  if (!con.length) return <p className="text-suave">—</p>
  return (
    <div role="img" aria-label={`Regiones: ${con.map((g) => `${g.nombre} ${p1(g.pct)} (${g.filas.map(([n, v]) => `${n} ${p1(v)}`).join(', ')})`).join('; ')}`}>
      <div className="flex h-4 gap-0.5" aria-hidden="true">
        {con.map((g) => <span key={g.nombre} className="min-w-0.5" style={{ flex: `${g.pct} 1 0`, background: g.color }} />)}
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-3 sm:grid-cols-3" aria-hidden="true">
        {con.map((g) => (
          <div key={g.nombre} className="min-w-0">
            <h3 className="mb-1 flex items-center gap-2 border-b border-borde pb-1 text-sm">
              <i className="inline-block h-2.5 w-2.5 shrink-0" style={{ background: g.color }} />
              <span className="truncate">{g.nombre}</span>
              <span className="cifra tabular ml-auto shrink-0 whitespace-nowrap text-lg">{p1(g.pct)}</span>
            </h3>
            {g.filas.filter(([, v]) => v >= 0.05).map(([n, v]) => (
              <div key={n} className="py-1">
                <div className="flex justify-between gap-2"><span className="truncate">{n}</span><span className="tabular">{p1(v)}</span></div>
                <div className="h-1 bg-borde/50"><div className="h-1 min-w-0.5" style={{ width: `${(v / g.pct) * 100}%`, background: g.color }} /></div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Barra partida (un total en partes, de un vistazo). Nombre y cifra encima de cada tramo que tiene sitio; los estrechos,
 * en la leyenda de debajo. Lo negativo (posiciones cortas netas) no cabe en una barra: va aparte, marcado.
 */
function Barra({ filas, etiqueta, grande }: { filas: { n: string; v: number; color: string }[]; etiqueta: string; grande?: boolean }) {
  const pos = filas.filter((f) => f.v >= 0.05)
  const neg = filas.filter((f) => f.v <= -0.05)
  const total = pos.reduce((t, f) => t + f.v, 0)
  if (!total) return <p className="text-suave">—</p>
  const ancho = (v: number) => v / total >= 0.12
  const movil = (v: number) => v / total >= 0.2 // en el móvil hace falta más tramo para que quepa la cifra
  const estrechos = pos.filter((f) => !movil(f.v))
  return (
    <div className="flex items-end gap-3 max-sm:flex-col max-sm:items-stretch">
      <div className="min-w-0 flex-1" role="img" aria-label={`${etiqueta}: ${filas.map((f) => `${f.n} ${p1(f.v)}`).join(', ')}`}>
        <div className="flex gap-0.5" aria-hidden="true">
          {pos.map((f) => (
            <div key={f.n} className="min-w-0 overflow-hidden whitespace-nowrap pb-1" style={{ flex: `${f.v} 1 0` }}>
              {ancho(f.v) && <div className={movil(f.v) ? '' : 'max-sm:hidden'}>
                <span className="block truncate text-sm text-suave">{f.n}</span>
                <span className={`tabular block whitespace-nowrap ${grande ? 'cifra text-xl leading-tight' : 'text-base'}`}>{p1(f.v)}</span>
              </div>}
            </div>
          ))}
        </div>
        <div className={`flex gap-0.5 ${grande ? 'h-4' : 'h-2.5'}`} aria-hidden="true">
          {pos.map((f) => <span key={f.n} className="min-w-0.5" style={{ flex: `${f.v} 1 0`, background: f.color }} />)}
        </div>
        {estrechos.length > 0 && (
          <p className={`tabular mt-1.5 flex flex-wrap gap-x-4 text-sm text-suave ${estrechos.every((f) => ancho(f.v)) ? 'sm:hidden' : ''}`} aria-hidden="true">
            {estrechos.map((f) => (
              <span key={f.n} className={`flex items-center gap-1.5 ${ancho(f.v) ? 'sm:hidden' : ''}`}>
                <i className="inline-block h-2.5 w-2.5" style={{ background: f.color }} /><span className="text-texto">{f.n}</span> {p1(f.v)}
              </span>
            ))}
          </p>
        )}
      </div>
      {neg.map((f) => (
        <div key={f.n} className="shrink-0 border border-dashed border-baja px-3 py-1.5 text-sm" title="Posición corta neta">
          <span className="block">{f.n}</span><span className="tabular text-baja">{p1(f.v)} neto corto</span>
        </div>
      ))}
    </div>
  )
}

/** Sectores como un perfil: una columna por sector, agrupadas en cíclico, sensible y defensivo; el mayor, en acento. */
function Perfil({ grupos }: { grupos: { nombre: string; pct: number; filas: Fila[] }[] }) {
  const max = Math.max(...grupos.flatMap((g) => g.filas.map(([, v]) => v)), 1)
  return (
    <>
      <ul className="sm:hidden">
        {grupos.map((g) => [
          <li key={g.nombre} className="mt-2 flex justify-between border-b border-borde pb-1 first:mt-0"><span>{g.nombre}</span><span className="cifra tabular">{p1(g.pct)}</span></li>,
          ...g.filas.map(([n, v]) => (
            <li key={n} className="grid grid-cols-[9rem_minmax(0,1fr)_3.5rem] items-center gap-2 py-0.5 text-sm">
              <span className="truncate text-suave">{n}</span>
              <span className="h-2.5" style={{ width: `${(Math.max(v, 0) / max) * 100}%`, background: v === max ? 'var(--color-acento)' : tono(45) }} />
              <span className="tabular text-right">{p1(v)}</span>
            </li>
          )),
        ])}
      </ul>
      <div className="hidden grid-cols-[4fr_4fr_3fr] gap-4 sm:grid">
        {grupos.map((g) => (
          <figure key={g.nombre} className="min-w-0" role="img" aria-label={`${g.nombre} ${p1(g.pct)}: ${g.filas.map(([n, v]) => `${n} ${p1(v)}`).join(', ')}`}>
            <figcaption className="mb-2 flex justify-between border-b border-borde pb-1.5"><span>{g.nombre}</span><span className="tabular text-acento">{p1(g.pct)}</span></figcaption>
            <div className="flex h-36 items-end gap-2" aria-hidden="true">
              {g.filas.map(([n, v]) => (
                <div key={n} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1">
                  <span className="cifra whitespace-nowrap text-center">{p1(v)}</span>
                  <span style={{ height: `${(Math.max(v, 0) / max) * 80}%`, background: v === max ? 'var(--color-acento)' : tono(45) }} />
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
function Caja({ valores, filas, cols, fila, col }: { valores: Record<string, number>; filas: string[]; cols: string[]; fila: string; col: string }) {
  if (!Object.keys(valores).length) return <p className="text-suave">—</p>
  const celdas = filas.flatMap((f, i) => cols.map((c, j) => ({ f, c, v: valores[String(i * 3 + j + 1)] ?? 0 })))
  return (
    <figure>
      <div
        className="grid grid-cols-[auto_auto_repeat(3,minmax(3rem,1fr))] gap-1 text-center"
        role="img"
        aria-label={`${fila} × ${col}: ${celdas.filter((x) => x.v >= 0.5).map((x) => `${x.f} · ${x.c} ${p1(x.v, 0)}`).join(', ')}`}
      >
        {/* El título de cada eje junto a su eje: arriba el de las columnas, en vertical a la izquierda el de las filas. */}
        <span className="col-span-2" />
        <span className="rotulo col-span-3 border-b border-borde pb-0.5">{col}</span>
        <span className="col-span-2" />
        {cols.map((c) => <span key={`col-${c}`} className="pb-1 text-suave">{c}</span>)}
        <span className="rotulo row-span-3 mr-1 rotate-180 border-l border-borde pl-0.5 [writing-mode:vertical-rl]">{fila}</span>
        {filas.map((f, i) => [
          <span key={`fila-${f}`} className="self-center pr-2 text-left text-suave">{f}</span>,
          ...cols.map((c, j) => {
            const v = valores[String(i * 3 + j + 1)] ?? 0
            return (
              <span key={`${f}-${c}`} className="py-3 tabular" style={{ background: `color-mix(in srgb, var(--color-acento) ${Math.min(v / 50, 1) * 42}%, color-mix(in srgb, var(--color-borde) 40%, transparent))` }} title={`${f} · ${c}: ${p1(v)}`}>
                {Math.round(v)}
              </span>
            )
          }),
        ])}
      </div>
    </figure>
  )
}

function Cifras({ titulo, cifras, grande }: { titulo: string; cifras: Cifra[]; grande?: boolean }) {
  const valor = ([, v, u]: Cifra) => (v == null ? '—' : u === '%' ? p1(v, 2) : u === 'años' ? `${cifra(v, 2)} años` : cifra(v, 1))
  if (grande)
    return (
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        {cifras.map((c) => (
          <div key={c[0]} className="border-t border-borde pt-2">
            <dt className="rotulo">{c[0]}</dt>
            <dd className={`cifra tabular mt-1 text-xl ${c[1] == null ? 'text-suave' : ''}`}>{valor(c)}</dd>
          </div>
        ))}
      </dl>
    )
  return (
    <div>
      {titulo && <h3 className="rotulo mb-2">{titulo}</h3>}
      <ul className="space-y-0.5">
        {cifras.map((c) => (
          <li key={c[0]} className="flex justify-between gap-4 border-b border-borde/60 py-1">
            <span>{c[0]}</span>
            <span className={`tabular ${c[1] == null ? 'text-suave' : ''}`}>{valor(c)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Mayores posiciones: cuánto suman las 10 mayores frente al resto de la parte (barra partida) y la lista; en ocre, las que están en más de un fondo. */
function Posiciones({ titulo, filas, total, columnas, incompletas }: { titulo: string; filas: PosicionCartera[]; total: number; columnas: 1 | 2; incompletas: string[] }) {
  if (!filas.length) return null
  const top = filas.slice(0, 10)
  const suma = top.reduce((t, p) => t + p.peso, 0)
  const fuera = Math.max(total - suma, 0)
  return (
    <Tarjeta titulo={titulo} extra={<span className="text-sm text-suave">las {top.length} suman el <span className="cifra tabular text-lg text-texto">{p1(suma)}</span> de la cartera</span>}>
      <div className="flex h-2.5 gap-0.5" role="img" aria-label={`Las ${top.length} mayores suman ${p1(suma)}; el resto, ${p1(fuera)}`}>
        {top.map((p, i) => <span key={p.isin || p.nombre} className="min-w-0.5" style={{ flex: `${p.peso} 1 0`, background: tono(80 - i * 4) }} />)}
        {fuera >= 0.05 && <span className="bg-borde/70" style={{ flex: `${fuera} 1 0` }} />}
      </div>
      <ol className={`mt-2 grid grid-cols-[minmax(0,1fr)] gap-x-7 ${columnas === 2 ? 'sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-5' : ''}`}>
        {top.map((p, i) => (
          <li key={p.isin || p.nombre} className="grid grid-cols-[1.5rem_minmax(0,1.4fr)_minmax(0,1fr)_auto] items-baseline gap-1.5 border-b border-borde/60 py-1">
            <span className="tabular text-suave">{i + 1}</span>
            <span className="truncate font-medium" title={p.nombre}>{p.nombre}</span>
            <span className="truncate text-xs text-suave">
              {p.fondos > 1 && <span className="text-aviso">en {p.fondos} fondos · </span>}
              {[p.sector, p.pais].filter(Boolean).join(' · ') || '—'}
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
