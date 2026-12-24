import { useMemo, useState } from 'react'
import { atribuir } from '../calculo/atribucion'
import type { FondoCartera, RefSerie } from '../calculo/cartera'
import { cifra, pct } from '../calculo/formato'
import type { Punto } from '../calculo/series'
import { Selector } from './EnCategoria'
import Tarjeta from './Tarjeta'

const ANOS = [1, 3, 5]
/** Tanto por uno → puntos con signo; lo que redondea a cero, sin él. */
const pts = (x: number) => { const t = cifra(Math.abs(x) * 100, 2); return `${/[1-9]/.test(t) ? (x > 0 ? '+' : '−') : ''}${t}` }
const tono = (x: number) => (Math.abs(x) < 0.00005 ? 'text-suave' : x > 0 ? 'text-sube' : 'text-baja')

/** De dónde sale la diferencia anual de la cartera con su referencia: reparto, fondos elegidos y rebalanceo. */
export default function Diferencia({ fondos, sim, refFija, nombreDe, coste }: {
  fondos: FondoCartera[]; sim: Punto[]; refFija: RefSerie | null; nombreDe: (isin: string) => string; coste: number | null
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
    ['Reparto', a.reparto, refFija ? 'los índices de tus fondos frente a la referencia' : 'sin contar: elige un índice o un plan como referencia'],
    ['Fondos elegidos', a.seleccion, 'cada fondo frente a su índice o categoría'],
    ['Rebalanceo', a.rebalanceo, 'dejar que los pesos se muevan'],
  ]
  const suyos = [...a.fondos].sort((x, y) => y.aporta - x.aporta)
  const tope = Math.max(...partes.map(([, x]) => Math.abs(x)), ...suyos.map((f) => Math.abs(f.aporta))) || 1
  const fila = (k: string, nombre: React.ReactNode, x: number) => (
    <tr key={k} className="border-b border-borde/60">
      <th scope="row" className="max-w-0 py-1 pr-3 text-left font-normal">{nombre}</th>
      <td className="w-1/4 py-1"><Barra x={x} tope={tope} /></td>
      <td className={`w-16 py-1 text-right font-semibold ${tono(x)}`}>{pts(x)}</td>
    </tr>
  )
  return (
    <Tarjeta titulo="De dónde sale la diferencia" extra={<span className="flex items-center gap-2 text-xs text-suave">puntos al año
      {por.length > 1 && <Selector opciones={por.map(([n]) => [String(n), n === 1 ? '1 año' : `${n} años`])} valor={String(anos)} cambiar={(v) => setElegido(Number(v))} etiqueta="Plazo de la diferencia" />}</span>}>
      <table className="w-full table-fixed text-sm tabular">
        <tbody>
          {partes.map(([n, x, que]) => fila(n, <>{n}<span className="block text-xs text-suave">{que}</span></>, x))}
          <tr className="border-b-2 border-regla">
            <th scope="row" className="py-1.5 text-left font-semibold">Diferencia</th>
            <td colSpan={2} className={`cifra py-1.5 text-right text-xl ${tono(a.total)}`}>{pts(a.total)}</td>
          </tr>
          {suyos.map((f) => fila(f.isin, <a href={`#/fondo/${f.isin}`} title={nombreDe(f.isin)} className="block truncate hover:text-acento">{nombreDe(f.isin)}</a>, f.aporta))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-suave">
        Debajo, lo que pone cada fondo frente a su índice o categoría{coste != null && `, con su TER ya restado (${pct(coste / 100, 2, false)} de media)`}. {a.semanas} semanas comunes: puede variar algo respecto a las demás cifras.
      </p>
    </Tarjeta>
  )
}

/** Barra desde el centro: a la derecha suma, a la izquierda resta. */
function Barra({ x, tope }: { x: number; tope: number }) {
  const ancho = `${(Math.abs(x) / tope) * 50}%`
  return (
    <span aria-hidden="true" className="relative block h-3">
      <span className="absolute inset-y-0 left-1/2 w-px bg-regla" />
      <span className={`mueve absolute inset-y-0 ${x > 0 ? 'bg-sube' : 'bg-baja'}`} style={{ width: ancho, [x > 0 ? 'left' : 'right']: '50%' }} />
    </span>
  )
}
