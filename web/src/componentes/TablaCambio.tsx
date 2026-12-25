import { cifra, delta } from '../calculo/formato'
import type { Metricas } from '../calculo/metricas'
import { tono } from './Mejoras'

const VENTANAS = [['1a', '1 año'], ['3a', '3 años'], ['5a', '5 años'], ['10a', '10 años']] as const
// [nombre, clave, escala, decimales, 1 si más es mejor / -1 si menos es mejor, cambio con el color más fuerte]
const CIFRAS: [string, string, number, number, 1 | -1, number][] = [
  ['Rentabilidad, % anual', 'rentabilidad', 100, 1, 1, 2], ['Volatilidad, %', 'volatilidad', 100, 1, -1, 2],
  ['Mayor caída, %', 'max_caida', 100, 1, 1, 3], ['Sharpe', 'sharpe', 1, 2, 1, 0.15],
]

/** De x a y, con signo; null si falta uno o no se nota con esos decimales. */
export function cambio(x: number | null | undefined, y: number | null | undefined, dec: number) {
  const t = x == null || y == null || !isFinite(y - x) ? '' : delta(y - x, dec)
  return /[1-9]/.test(t) ? { t, d: y! - x! } : null
}

/** Las cifras de dos lados (a y b) por plazo y lo que va de a a b, teñido según mejore o empeore. Los plazos, los de `plazosDe`. */
export default function TablaCambio({ a, b, plazosDe, titulos }: { a: Metricas; b: Metricas; plazosDe: Metricas; titulos: [string, string, string] }) {
  const tiene = VENTANAS.filter(([v]) => plazosDe[v] && v !== '1a')
  const cols = tiene.length ? tiene : VENTANAS.filter(([v]) => plazosDe[v])
  return (
    <div role="group" aria-label="Cambio por plazo" tabIndex={0} className="overflow-x-auto">
      <table className="w-full table-fixed text-center text-sm tabular" style={{ minWidth: `${9.5 + cols.length * 11}rem` }}>
        <colgroup><col className="w-[9.5rem]" /></colgroup>
        <thead className="text-xs text-suave [&_th]:font-normal">
          <tr className="h-5.5"><th className="sticky left-0 z-1 bg-panel" />{cols.map(([v, t]) => <th key={v} colSpan={3} scope="colgroup"><b className="text-texto">{t}</b></th>)}</tr>
          <tr className="h-5.5"><th className="sticky left-0 z-1 bg-panel" />{cols.map(([v]) => titulos.map((t) => <th key={v + t}>{t}</th>))}</tr>
        </thead>
        <tbody>{CIFRAS.map(([n, k, por, dec, signo, tope]) => (
          <tr key={k} className="h-8 border-t border-borde/60"><th scope="row" className="sticky left-0 z-1 bg-panel text-left font-normal">{n}</th>
            {cols.map(([v]) => {
              const x = a[v]?.[k], y = b[v]?.[k], d = cambio(x == null ? null : x * por, y == null ? null : y * por, dec)
              return [<td key={v + 'a'} className="border-l-2 border-panel text-suave">{cifra(x == null ? null : x * por, dec)}</td>, <td key={v + 'b'} className="font-bold">{cifra(y == null ? null : y * por, dec)}</td>,
                <td key={v + 'c'} className={d ? 'font-bold' : 'text-suave'} style={d ? tono(d.d * signo, tope) : undefined}>{d?.t ?? (x == null || y == null ? '—' : '=')}</td>]
            })}</tr>
        ))}</tbody>
      </table>
    </div>
  )
}
