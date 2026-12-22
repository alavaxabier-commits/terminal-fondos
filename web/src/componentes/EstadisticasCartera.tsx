import type { Composicion } from '../calculo/exposicion'
import { solapamiento } from '../calculo/exposicion'
import { cifra, hoy, pct } from '../calculo/formato'
import { lecturaRiesgo, type CalculoCartera } from '../calculo/cartera'
import type { Metricas } from '../calculo/metricas'
import { Titulo } from './Exposicion'
import Tarjeta from './Tarjeta'

export type FondoE = { isin: string; nombre: string; peso: number; ter: number | null; c: Composicion | null }

const color = (v: number | null | undefined) => (v == null ? '' : v > 0 ? 'text-sube' : v < 0 ? 'text-baja' : '')
export const meses = (semanas: number) => (semanas < 0 ? 'sin recuperar' : semanas < 9 ? `${semanas} sem.` : `${Math.round(semanas / 4.345)} meses`)
export const corto = (nombre: string) => nombre.split(' ').slice(0, 3).join(' ')

/** Coste anual ponderado (TER en %), o null si falta el de algún fondo. */
export function costeCartera(fondos: { peso: number; ter: number | null }[]) {
  const total = fondos.reduce((s, f) => s + f.peso, 0) || 1
  return fondos.length && fondos.every((f) => f.ter != null) ? fondos.reduce((s, f) => s + (f.peso * f.ter!) / total, 0) : null
}

/** Rentabilidad de cada año natural (los 10 últimos y este año) en columnas; `pie`, el percentil en la ficha. */
export function AnoAno({ metricas: m, referencia, pie, anos: cuantos = 10, color: tinta = 'var(--color-acento)' }: {
  metricas: Metricas; referencia: Metricas | null; pie?: (ano: string) => React.ReactNode; anos?: number; color?: string }) {
  const anos = Object.keys(m).filter((k) => /^\d{4}$/.test(k)).sort().slice(-cuantos)
  if (m.ytd) anos.push('ytd')
  if (!anos.length) return null
  const datos = anos.map((a) => ({ k: a, etiqueta: a === 'ytd' ? hoy().slice(0, 4) : a, v: m[a]?.rentabilidad ?? null, ref: referencia?.[a]?.rentabilidad ?? null, aMedias: a === 'ytd' }))
  const comparables = datos.filter((d) => d.v != null && d.ref != null)
  return (
    <Tarjeta titulo="Año a año" extra={<span className="text-xs text-suave">
      % de cada año{comparables.length > 0 && <>; la raya es la referencia: le gana en {comparables.filter((d) => d.v! > d.ref!).length} de {comparables.length}</>}</span>}>
      <Columnas datos={datos} tinta={tinta} pie={pie} />
    </Tarjeta>
  )
}

/** Cada año de una cartera junto al de su referencia: dos barras finas con su cifra y, debajo, la diferencia. Como mucho siete años:
 *  es lo que cabe con las cifras a la vista. Este año, que va a medias, solo con el filo. */
export function Parejas({ metricas: m, referencia, nombreRef, color: tinta }: { metricas: Metricas; referencia: Metricas | null; nombreRef: string; color: string }) {
  const datos = [...Object.keys(m).filter((k) => /^\d{4}$/.test(k)).sort(), ...(m.ytd ? ['ytd'] : [])].slice(-7)
    .map((k) => ({ k, ano: k === 'ytd' ? hoy().slice(0, 4) : k, v: m[k]?.rentabilidad ?? null, ref: referencia?.[k]?.rentabilidad ?? null }))
  const comparables = datos.filter((d) => d.v != null && d.ref != null)
  const todos = datos.flatMap((d) => [d.v, d.ref]).filter((v): v is number => v != null)
  if (!todos.length) return null
  const mx = Math.max(0, ...todos), mn = Math.min(0, ...todos), ALTO = 110, y = (v: number) => 18 + ((mx - v) / (mx - mn || 1)) * ALTO
  const sinPct = (v: number) => pct(v).replace(/\s*%/, '')
  const barra = (v: number, lado: string, relleno: React.CSSProperties) => (
    <span aria-hidden="true" className={`mueve absolute w-[calc(50%-1px)] max-w-6 ${lado}`} style={{ top: y(Math.max(v, 0)), height: Math.max(1, Math.abs(y(v) - y(0))), ...relleno }} />
  )
  const cifraDe = (v: number, clase: string) => <span className={`absolute text-xs leading-4 whitespace-nowrap ${clase}`} style={{ top: v >= 0 ? y(v) - 17 : y(v) + 1 }}>{sinPct(v)}</span>
  return (
    <Tarjeta titulo="Año a año" extra={<span className="flex flex-wrap items-center gap-x-3 text-xs text-suave">
      {comparables.length > 0 && <span>gana en {comparables.filter((d) => d.v! > d.ref!).length} de {comparables.length}</span>}
      <span className="flex items-center gap-1.5"><i aria-hidden="true" className="h-2.5 w-2.5" style={{ background: tinta }} />cartera, %</span>
      {comparables.length > 0 && <span className="flex items-center gap-1.5"><i aria-hidden="true" className="h-2.5 w-2.5 bg-gris" />{nombreRef}</span>}
    </span>}>
      <ol className="@container flex">
        {datos.map(({ k, ano, v, ref }) => {
          const d = v != null && ref != null ? v - ref : null
          return (
            <li key={k} className="min-w-0 flex-1 text-center text-xs tabular" title={`${ano}${k === 'ytd' ? ', hasta hoy' : ''}: ${pct(v)}${ref != null ? `, referencia ${pct(ref)}` : ''}`}>
              <div className="relative" style={{ height: ALTO + (mn < 0 ? 36 : 20) }}>
                <span aria-hidden="true" className="absolute inset-x-0 h-px bg-borde" style={{ top: y(0) }} />
                {v != null && barra(v, ref == null ? 'left-1/2 -translate-x-1/2' : 'right-[calc(50%+1px)]', k === 'ytd' ? { boxShadow: `inset 0 0 0 2px ${tinta}` } : { background: tinta })}
                {ref != null && barra(ref, 'left-[calc(50%+1px)]', { background: 'var(--color-gris)' })}
                {v != null && cifraDe(v, `font-extrabold ${ref == null ? 'inset-x-0' : 'right-[calc(50%+2px)]'}`)}
                {ref != null && <span className="sr-only">, referencia </span>}
                {ref != null && cifraDe(ref, 'left-[calc(50%+2px)] @max-sm:sr-only')}
              </div>
              <span className="block text-suave">{ano}{k === 'ytd' && <span className="hidden @lg:inline">, hasta hoy</span>}</span>
              {d != null && <span className={`block ${Math.abs(d) < 0.0005 ? 'text-suave' : color(d)}`}><span className="sr-only">frente a la referencia, </span>{sinPct(d)}<span className="hidden @lg:inline"> pts</span></span>}
            </li>
          )
        })}
      </ol>
    </Tarjeta>
  )
}

/** Los 12 últimos meses de una cartera frente a su referencia. */
export function MesAMes({ meses, color: tinta }: { meses: CalculoCartera['meses']; color: string }) {
  return (
    <Tarjeta titulo="Mes a mes" extra={<span className="text-xs text-suave">% de cada mes{meses.some((m) => m.referencia != null) && '; la raya es la referencia'}</span>}>
      <Columnas tinta={tinta} datos={meses.map((m, i) => ({ k: m.mes, etiqueta: new Date(`${m.mes}-15`).toLocaleDateString('es-ES', { month: 'short' }), v: m.cartera, ref: m.referencia, aMedias: i === meses.length - 1 }))} />
    </Tarjeta>
  )
}

/** Una columna por periodo, con la referencia en una raya, y debajo su cifra en una casilla más fuerte cuanto más gana o pierde y la
 *  diferencia con la referencia. El periodo que va a medias, solo con el filo. */
export function Columnas({ datos, tinta, pie, alto = 132 }: {
  datos: { k: string; etiqueta: string; v: number | null; ref: number | null; aMedias: boolean }[]; tinta: string; pie?: (k: string) => React.ReactNode; alto?: number }) {
  const todos = datos.flatMap((d) => [d.v, d.ref]).filter((v): v is number => v != null)
  const mx = Math.max(0, ...todos), mn = Math.min(0, ...todos), y = (v: number) => ((mx - v) / (mx - mn || 1)) * alto
  const tope = Math.max(...datos.map((d) => Math.abs(d.v ?? 0))) || 1
  return (
    <div className="@container"><ol className="grid grid-cols-6 gap-x-1.5 gap-y-4 @lg:grid-cols-[repeat(var(--n),minmax(0,1fr))]" style={{ '--n': datos.length } as React.CSSProperties}>
      {datos.map(({ k, etiqueta, v, ref, aMedias }) => {
        const d = v != null && ref != null ? v - ref : null
        return (
          <li key={k} className="flex min-w-0 flex-col items-center tabular" title={`${etiqueta}: ${pct(v)}${ref != null ? `, referencia ${pct(ref)}` : ''}`}>
            <div aria-hidden="true" className="relative w-full" style={{ height: alto }}>
              <span className="mueve absolute -inset-x-1 h-px bg-texto" style={{ top: y(0) }} />
              {v != null && <span className="mueve absolute inset-x-0" style={{ top: y(Math.max(v, 0)), height: Math.max(1, Math.abs(y(v) - y(0))), ...(aMedias ? { boxShadow: `inset 0 0 0 2px ${tinta}` } : { background: tinta }) }} />}
              {ref != null && <span className="mueve absolute -inset-x-0.5 h-1 border-y border-panel bg-gris" style={{ top: y(ref) - 2 }} />}
            </div>
            <span className="mt-1.5 text-xs text-suave">{etiqueta}</span>
            <span className="mt-0.5 w-full py-1 text-center text-xs font-extrabold whitespace-nowrap"
              style={v == null ? undefined : { background: `color-mix(in srgb, var(--color-${v >= 0 ? 'sube' : 'baja'}) ${Math.round(12 + (32 * Math.abs(v)) / tope)}%, var(--color-panel))` }}>
              {v == null ? '—' : pct(v).replace(/\s*%/, '')}</span>
            {d != null && <span className={`mt-0.5 text-xs whitespace-nowrap ${Math.abs(d) < 0.0005 ? 'text-suave' : color(d)}`}><span className="sr-only">frente a la referencia, </span>{pct(d).replace(/\s*%/, '')}</span>}
            {pie?.(k)}
          </li>
        )
      })}
    </ol>
    {todos.length > 0 && datos.some((d) => d.v != null && d.ref != null) && <p className="mt-2 text-xs text-suave">Debajo de cada casilla, los puntos de más o de menos que la referencia.</p>}
    </div>
  )
}

/** Correlaciones entre los fondos, con la pareja que más se parece. */
export function Juntos({ calc, fondos }: { calc: CalculoCartera; fondos: FondoE[] }) {
  if (!calc.correlacion) return null
  const { pareja } = lecturaRiesgo(calc, fondos.map((f) => f.peso))
  return (
    <Tarjeta titulo="Cómo se mueven juntos">
      <MatrizCorrelacion compacta nombres={fondos.map((f) => f.nombre)} matriz={calc.correlacion.matriz} />
      {pareja && (
        <p className="mt-2 text-sm">
          La pareja que más se parece: <strong>{corto(fondos[pareja.a].nombre)}</strong> y <strong>{corto(fondos[pareja.b].nombre)}</strong>, {cifra(pareja.c)}.
          <span className="text-suave"> {pareja.c >= 0.9 ? 'Son casi el mismo fondo.' : 'Ninguna pasa de 0,9.'}</span>
        </p>
      )}
      <p className="mt-1 text-xs text-suave">Rentabilidades semanales de {calc.correlacion.semanas} semanas; cerca de 0 o negativa, diversifican.</p>
    </Tarjeta>
  )
}

/** Número de un fondo en un círculo oscuro (el de la matriz de correlación y el de la tabla de fondos), como en el X-Ray. */
export function Numero({ n }: { n: number }) {
  return <span className="inline-grid size-5 shrink-0 place-items-center rounded-full bg-texto text-xs font-semibold leading-none text-fondo">{n}</span>
}

/** Cinco tramos, como el X-Ray de Morningstar: de 1 a 0,6 el más intenso; de −0,6 a −1 casi blanco. */
const TRAMOS = [[0.6, 45, '1 a 0,6'], [0.2, 32, '0,6 a 0,2'], [-0.2, 20, '0,2 a −0,2'], [-0.6, 9, '−0,2 a −0,6'], [-Infinity, 3, '−0,6 a −1']] as const
const tinte = (p: number) => `color-mix(in srgb, var(--color-acento) ${p}%, var(--color-panel))`
export const tramo = (v: number) => TRAMOS.findIndex(([desde]) => v >= desde)

/** Matriz de correlación al modo del X-Ray: rejilla completa, triángulo de abajo con la diagonal (1,00), cada celda con el
 *  color de su tramo y la leyenda de los cinco tramos debajo. */
export function MatrizCorrelacion({ nombres, matriz, compacta }: { nombres: string[]; matriz: (number | null)[][]; compacta?: boolean }) {
  const celda = `border border-borde text-center ${compacta ? 'h-8' : 'h-9 w-16'}`
  const conNombre = !compacta || nombres.length <= 7 // `compacta` llena su panel sin desplazarse: con muchos fondos, solo el número, que la tabla de al lado explica
  return (
    <div className="overflow-x-auto">
      <table className={`tabular border-collapse whitespace-nowrap ${compacta ? 'w-full max-w-2xl table-fixed text-xs' : 'text-sm'}`}>
        <thead>
          <tr>
            <th className={`border border-borde ${!compacta ? '' : conNombre ? 'w-[40%]' : 'w-8'}`} />
            {nombres.map((f, j) => <th key={j} className={`${celda} font-normal`} title={f}><Numero n={j + 1} /></th>)}
          </tr>
        </thead>
        <tbody>
          {nombres.map((f, i) => (
            <tr key={i}>
              <th scope="row" className={`border border-borde text-left font-normal ${compacta ? 'px-1' : 'px-2'}`} title={f}>
                <span className={`flex items-center ${compacta ? 'gap-1' : 'gap-2'}`}><Numero n={i + 1} /><span className={conNombre ? 'max-w-48 truncate' : 'sr-only'}>{corto(f)}</span></span>
              </th>
              {nombres.map((g, j) => {
                const v = i === j ? 1 : j < i ? matriz[i][j] : null
                return (
                  <td key={j} className={celda} title={j < i ? `${f} · ${g}` : undefined}
                    style={v != null ? { background: tinte(TRAMOS[tramo(v)][1]) } : undefined}>
                    {v == null ? '' : cifra(v)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 grid max-w-xl grid-cols-5 gap-px text-xs text-suave">
        {TRAMOS.map(([, p, t]) => (
          <div key={t}><span className="block h-2" style={{ background: tinte(p) }} /><span className="mt-0.5 block tabular">{t}</span></div>
        ))}
      </div>
    </div>
  )
}

/** Pares de fondos que comparten posiciones, de más a menos. */
export function Solapes({ fondos, titulo = true }: { fondos: { nombre: string; c: Composicion | null }[]; titulo?: boolean }) {
  const solapes = solapamiento(fondos).filter((s) => s.pct >= 1)
  return (
    <div>
      {titulo && <Titulo>Posiciones en común</Titulo>}
      {!solapes.length ? (
        <p className="text-suave">Los fondos no comparten posiciones (o no hay composición todavía).</p>
      ) : (
        <ul className="space-y-1">
          {solapes.map((s) => (
            <li key={`${s.a}|${s.b}`}>
              <span className="tabular">{pct(s.pct / 100, 1, false)}</span> · {corto(s.a)} y {corto(s.b)}
              <span className="text-suave"> · {s.comunes.join(', ')}{!s.completo && ' · al menos (falta alguna posición)'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
