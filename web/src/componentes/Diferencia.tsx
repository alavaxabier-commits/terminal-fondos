import { useMemo, useState } from 'react'
import { atribuir } from '../calculo/atribucion'
import type { FondoCartera, RefSerie } from '../calculo/cartera'
import { cifra, pct } from '../calculo/formato'
import type { Punto } from '../calculo/series'
import Tarjeta from './Tarjeta'

const ANOS = [1, 3, 5]
/** Tanto por uno → puntos con signo; lo que redondea a cero, sin él. */
const pts = (x: number) => { const t = cifra(Math.abs(x) * 100, 2); return `${/[1-9]/.test(t) ? (x > 0 ? '+' : '−') : ''}${t}` }
const tono = (x: number) => (Math.abs(x) < 0.00005 ? 'text-suave' : x > 0 ? 'text-sube' : 'text-baja')

/** De dónde sale la diferencia anual de la cartera con su referencia: reparto, fondos elegidos y rebalanceo. */
export default function Diferencia({ fondos, sim, refFija, textoRef, nombreDe, coste }: {
  fondos: FondoCartera[]; sim: Punto[]; refFija: RefSerie | null; textoRef: string; nombreDe: (isin: string) => string; coste: number | null
}) {
  const por = useMemo(() => ANOS.flatMap((n) => { const a = atribuir(fondos, sim, refFija, n); return a ? [[n, a] as const] : [] }), [fondos, sim, refFija])
  const [elegido, setElegido] = useState(3)
  const [anos, a] = por.find(([n]) => n === elegido) ?? por.at(-1) ?? [0, null]
  if (!a) {
    const sin = fondos.filter((f) => !f.ref)
    return (
      <Tarjeta titulo="De dónde sale la diferencia">
        <p className="text-suave">{sin.length ? `Sin índice con que comparar: ${sin.map((f) => nombreDe(f.isin)).join(', ')}.` : 'Hace falta al menos un año de historia común entre los fondos y sus índices.'}</p>
      </Tarjeta>
    )
  }
  const partes: [string, number, string][] = [
    ['Reparto', a.reparto, refFija ? 'los índices de tus fondos, con tus pesos, frente a la referencia' : 'sin contar: la referencia es la de cada fondo con sus pesos. Elige un índice o un plan para verlo'],
    ['Fondos elegidos', a.seleccion, 'cada fondo frente a su índice o a la media de su categoría'],
    ['Rebalanceo', a.rebalanceo, 'dejar que los pesos se muevan entre rebalanceos'],
  ]
  return (
    <Tarjeta titulo="De dónde sale la diferencia" extra={por.length > 1 && (
      <div role="group" aria-label="Plazo de la diferencia" className="pestanas">
        {por.map(([n]) => <button key={n} onClick={() => setElegido(n)} aria-pressed={anos === n} className="pestana">{n} {n === 1 ? 'año' : 'años'}</button>)}
      </div>
    )}>
      <p className="mb-3 text-sm text-suave">Referencia: {textoRef}. En puntos al año.</p>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-5 lg:grid-cols-2">
        <table className="w-full self-start tabular">
          <tbody>
            {partes.map(([n, x, que]) => (
              <tr key={n} className="border-b border-borde align-top">
                <th scope="row" className="py-2 pr-4 text-left font-medium">{n}<span className="block text-xs font-normal text-suave">{que}</span></th>
                <td className={`py-2 text-right font-semibold ${tono(x)}`}>{pts(x)}</td>
              </tr>
            ))}
            <tr>
              <th scope="row" className="py-2 text-left font-semibold">Diferencia</th>
              <td className={`cifra py-2 text-right text-xl ${tono(a.total)}`}>{pts(a.total)}</td>
            </tr>
          </tbody>
        </table>
        <table className="w-full self-start text-sm tabular">
          <thead><tr className="border-b border-borde text-xs text-suave">
            <th scope="col" className="pb-1.5 text-left font-normal">Lo que pone cada fondo frente a su referencia</th><th scope="col" className="pb-1.5 text-right font-normal">Puntos</th>
          </tr></thead>
          <tbody>
            {[...a.fondos].sort((x, y) => y.aporta - x.aporta).map((f) => (
              <tr key={f.isin} className="border-b border-borde/60">
                <td className="py-1.5 pr-4"><a href={`#/fondo/${f.isin}`} className="hover:text-acento">{nombreDe(f.isin)}</a></td>
                <td className={`py-1.5 text-right ${tono(f.aporta)}`}>{pts(f.aporta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-suave">
        {coste != null && `El TER medio de tus fondos, ${pct(coste / 100, 2, false)}, ya está restado en «Fondos elegidos»; los índices no llevan gastos, las medias de categoría sí. `}
        Con {a.semanas} semanas comunes, sin la última; puede variar algo respecto a las tablas de arriba.
      </p>
    </Tarjeta>
  )
}
