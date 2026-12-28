import type { Fila } from '../calculo/exposicion'
import { pct } from '../calculo/formato'

/** Color de cada tipo de activo (el resto, gris), en la ficha y la cartera (Inicio usa tonos neutros). */
export const COLOR_ACTIVO: Record<string, string> = { Acciones: 'var(--color-cantidad)', Bonos: 'color-mix(in srgb, var(--color-cantidad) 45%, var(--color-panel))', Liquidez: 'var(--color-gris)' }
const color = (n: string) => COLOR_ACTIVO[n] ?? 'var(--color-serie3)'

/** Tipo de activo en una barra partida (dataviz: un total en ≤ 6 partes, de un vistazo, mejor que un donut) y su lista con las cifras.
 *  Lo negativo (liquidez de los fondos con derivados) no cabe en la barra, pero sí en la lista: sin ello, no suma 100. */
export default function Reparto({ activos, cobertura = 100 }: { activos: Fila[]; cobertura?: number }) {
  const visibles = activos.filter(([, v]) => Math.abs(v) > 0.5), positivos = visibles.filter(([, v]) => v > 0)
  if (!positivos.length) return <p className="text-suave">Sin composición todavía: se descarga los domingos.</p>
  const total = positivos.reduce((t, [, v]) => t + v, 0)
  return (
    <div className="w-full min-w-0">
      <div className="flex h-5 gap-0.5 overflow-hidden" aria-hidden="true">
        {positivos.map(([n, v]) => <span key={n} className="min-w-1" style={{ flex: v / total, background: color(n) }} />)}
      </div>
      <ul className="mt-2 text-sm">
        {visibles.map(([n, v]) => (
          <li key={n} className="flex items-center gap-2 py-0.5" title={v < 0 ? 'En negativo: algún fondo invierte más de lo que tiene, con derivados o dinero prestado' : undefined}>
            <i aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0" style={{ background: color(n) }} />
            <span className="flex-1">{n}</span><span className="cifra tabular">{pct(v / 100, 0, false)}</span>
          </li>
        ))}
      </ul>
      {cobertura < 99 && <p className="mt-1 text-xs text-suave">Con composición: {Math.round(cobertura)} % de la cartera</p>}
    </div>
  )
}
