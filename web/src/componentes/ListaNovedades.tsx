import { cuandoNovedad, type Novedad } from '../calculo/novedades'

/** Las novedades de un fondo en lista: qué pasa y cuándo. */
export default function ListaNovedades({ lista, enlace }: { lista: Novedad[]; enlace?: (n: Novedad) => React.ReactNode }) {
  return (
    <ul>
      {lista.map((n) => (
        <li key={n.isin + n.tipo + (n.fecha ?? '')} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 border-b border-borde py-2.5 last:border-b-0 md:grid-cols-[9.5rem_minmax(0,1fr)_6rem_auto]">
          <span className="estrecha text-sm font-semibold text-aviso">{n.titulo}</span>
          <span className="max-md:col-span-2 max-md:order-last">{n.texto}</span>
          <span className="text-xs text-suave">{cuandoNovedad(n)}</span>
          {enlace && <span className="text-sm whitespace-nowrap">{enlace(n)}</span>}
        </li>
      ))}
    </ul>
  )
}
