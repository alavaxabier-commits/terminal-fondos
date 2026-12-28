import { barraPercentil, colorPercentil, flechaPercentil } from '../calculo/formato'

/** Percentil en la categoría (100 = mejor) con el lenguaje de toda la web: «▲ pNN» sobre tinte azul en el mejor cuarto, «▼ pNN» sobre tinte teja en el peor,
 *  neutro en medio; con `barra`, delante una barra fina del color de su zona. `className` cambia el tamaño o el sitio del texto. */
export default function Percentil({ p, barra = false, className = 'text-xs' }: { p: number | null | undefined; barra?: boolean; className?: string }) {
  if (p == null) return null
  const texto = <span className={`tabular whitespace-nowrap ${className}`}><span className={`inline-block ${colorPercentil(p)} ${p >= 75 ? 'rounded-celda bg-tinte-sube px-1.5 font-semibold' : p < 25 ? 'rounded-celda bg-tinte-baja px-1.5 font-semibold' : ''}`}><span aria-hidden="true">{flechaPercentil(p)}</span><span className="sr-only">percentil </span>p{Math.round(p)}</span></span>
  if (!barra) return texto
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="relative h-1 flex-1 overflow-hidden rounded-full bg-borde">
        <span className={`mueve absolute inset-y-0 left-0 ${barraPercentil(p)}`} style={{ width: `${p}%` }} />
      </span>
      {texto}
    </span>
  )
}
