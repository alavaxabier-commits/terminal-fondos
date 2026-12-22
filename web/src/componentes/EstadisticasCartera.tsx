import type { Composicion } from '../calculo/exposicion'
import { solapamiento } from '../calculo/exposicion'
import { cifra, pct } from '../calculo/formato'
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

/** Rentabilidad de cada año natural (los 10 últimos y este año) frente a la referencia, en una fila: por año, las dos barras,
 *  la cifra de la cartera (o del fondo), la de la referencia, la diferencia y, si se da, algo más (`pie`, el percentil en la ficha). */
export function AnoAno({ metricas: m, referencia, nombre = 'cartera', pie, anos: cuantos = 10, color: tinta = 'var(--color-acento)' }: {
  metricas: Metricas; referencia: Metricas | null; nombre?: string; pie?: (ano: string) => React.ReactNode; anos?: number; color?: string }) {
  const ref = referencia ?? {}
  const anos = Object.keys(m).filter((k) => /^\d{4}$/.test(k)).sort().slice(-cuantos)
  if (m.ytd) anos.push('ytd')
  if (!anos.length) return null
  const c = (a: string) => m[a]?.rentabilidad ?? null
  const r = (a: string) => ref[a]?.rentabilidad ?? null
  const todos = anos.flatMap((a) => [c(a), r(a)]).filter((v): v is number => v != null)
  const sube = Math.max(0, ...todos), baja = Math.max(0, ...todos.map((v) => -v)), alto = 72
  const cero = (sube / (sube + baja || 1)) * alto
  const barra = (v: number | null) => (v == null ? { display: 'none' } : { top: v >= 0 ? cero - (v / (sube + baja || 1)) * alto : cero, height: Math.max(1, (Math.abs(v) / (sube + baja || 1)) * alto) })
  const comparables = anos.filter((a) => c(a) != null && r(a) != null)
  const gana = comparables.filter((a) => c(a)! > r(a)!).length
  return (
    <Tarjeta titulo="Por año natural" extra={
      <span className="flex flex-wrap items-center gap-x-3 text-xs text-suave">
        <span><i aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 rounded-xs" style={{ background: tinta }} />{nombre}</span>
        <span><i aria-hidden="true" className="mr-1 inline-block h-2.5 w-2.5 rounded-xs bg-regla" />referencia</span>
        {comparables.length > 0 && <span>gana a la referencia en {gana} de {comparables.length}</span>}
      </span>}>
      <div className="@container"><ol className="grid grid-cols-4 gap-y-4 sm:grid-cols-[repeat(var(--n),minmax(0,1fr))]" style={{ '--n': anos.length } as React.CSSProperties}>
        {anos.map((a) => {
          const d = c(a) != null && r(a) != null ? c(a)! - r(a)! : null
          return (
            <li key={a} className="flex flex-col items-center gap-0.5 px-1 tabular"
              title={`${a === 'ytd' ? 'Este año' : a}: ${nombre} ${pct(c(a))}${r(a) != null ? `, referencia ${pct(r(a))}` : ''}`}>
              <div aria-hidden="true" className="relative w-full" style={{ height: alto }}>
                <span className="mueve absolute inset-x-0 h-px bg-gris" style={{ top: cero }} />
                <span className="mueve absolute left-[22%] w-[24%] rounded-xs" style={{ ...barra(c(a)), background: tinta }} />
                <span className="mueve absolute left-[52%] w-[24%] rounded-xs bg-regla" style={barra(r(a))} />
              </div>
              <span className="estrecha text-sm font-medium text-suave">{a === 'ytd' ? new Date().getFullYear() : a}</span>
              <span className={`cifra text-sm leading-tight whitespace-nowrap @4xl:text-lg ${color(c(a))}`}>{pct(c(a))}</span>
              {r(a) != null && <span className="whitespace-nowrap text-xs text-suave"><span className="sr-only">referencia </span>{pct(r(a))}</span>}
              {d != null && <span className={`text-xs font-semibold ${Math.abs(d) < 0.0005 ? 'text-suave' : color(d)}`}>{pct(d).replace(' %', ' pts')}</span>}
              {pie?.(a)}
            </li>
          )
        })}
      </ol></div>
    </Tarjeta>
  )
}

/** Correlaciones entre los fondos, con la pareja que más se parece. */
export function Juntos({ calc, fondos }: { calc: CalculoCartera; fondos: FondoE[] }) {
  if (!calc.correlacion) return null
  const { pareja } = lecturaRiesgo(calc, fondos.map((f) => f.peso))
  return (
    <Tarjeta titulo="Cómo se mueven juntos">
      {pareja && (
        <p className="mb-3">
          La pareja que más se parece: <strong>{corto(fondos[pareja.a].nombre)}</strong> y <strong>{corto(fondos[pareja.b].nombre)}</strong>, {cifra(pareja.c)}.
          <span className="text-suave"> {pareja.c >= 0.9 ? 'Son casi el mismo fondo.' : 'Ninguna pasa de 0,9.'}</span>
        </p>
      )}
      <MatrizCorrelacion nombres={fondos.map((f) => f.nombre)} matriz={calc.correlacion.matriz} />
      <p className="mt-2 text-xs text-suave">Rentabilidades semanales de {calc.correlacion.semanas} semanas; cerca de 0 o negativa, diversifican.</p>
    </Tarjeta>
  )
}

/** Número de un fondo en un círculo oscuro (el de la matriz de correlación y el de la tabla de fondos), como en el X-Ray. */
export function Numero({ n }: { n: number }) {
  return <span className="inline-grid size-5 shrink-0 place-items-center rounded-full bg-texto text-xs font-semibold leading-none text-fondo">{n}</span>
}

/** Cinco tramos, como el X-Ray de Morningstar: de 1 a 0,6 el más intenso; de −0,6 a −1 casi blanco. */
const TRAMOS = [[0.6, 55, '1,00 a 0,60'], [0.2, 36, '0,60 a 0,20'], [-0.2, 20, '0,20 a −0,20'], [-0.6, 9, '−0,20 a −0,60'], [-Infinity, 3, '−0,60 a −1,00']] as const
const tinte = (p: number) => `color-mix(in srgb, var(--color-acento) ${p}%, var(--color-panel))`
export const tramo = (v: number) => TRAMOS.findIndex(([desde]) => v >= desde)

/** Matriz de correlación al modo del X-Ray: rejilla completa, triángulo de abajo con la diagonal (1,00), cada celda con el
 *  color de su tramo y la leyenda de los cinco tramos debajo. */
export function MatrizCorrelacion({ nombres, matriz }: { nombres: string[]; matriz: (number | null)[][] }) {
  const celda = 'h-9 w-16 border border-borde text-center'
  return (
    <div className="overflow-x-auto">
      <table className="tabular border-collapse whitespace-nowrap text-sm">
        <thead>
          <tr>
            <th className="border border-borde" />
            {nombres.map((f, j) => <th key={j} className={`${celda} font-normal`} title={f}><Numero n={j + 1} /></th>)}
          </tr>
        </thead>
        <tbody>
          {nombres.map((f, i) => (
            <tr key={i}>
              <th scope="row" className="border border-borde px-2 text-left font-normal" title={f}>
                <span className="flex items-center gap-2"><Numero n={i + 1} /><span className="max-w-48 truncate">{corto(f)}</span></span>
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
      <div className="mt-3 grid max-w-xl grid-cols-5 gap-px text-xs text-suave">
        {TRAMOS.map(([, p, t]) => (
          <div key={t}><span className="block h-3 rounded-xs" style={{ background: tinte(p) }} /><span className="mt-1 block tabular">{t}</span></div>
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
