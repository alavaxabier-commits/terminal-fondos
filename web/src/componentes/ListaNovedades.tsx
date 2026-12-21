import { cuandoNovedad, type Novedad } from '../calculo/novedades'
import { MiniTarjeta } from './TarjetaCartera'

/** Novedades en lista: qué pasa, con qué fondo (con la tinta de sus carteras, si se pasa) y cuándo. */
export default function ListaNovedades({ lista, conFondo = false, tintas, enlace }: {
  lista: Novedad[]; conFondo?: boolean; tintas?: Map<string, string[]>; enlace?: (n: Novedad) => React.ReactNode
}) {
  if (conFondo) return (
    <ul className="divide-y divide-borde">
      {lista.map((n) => (
        <li key={n.isin + n.tipo + (n.fecha ?? '')} className="py-2 text-sm first:pt-0.5 last:pb-0">
          <p><span className="font-semibold text-aviso">{n.titulo}</span><span className="text-suave">, {cuandoNovedad(n)}</span></p>
          <a href={`#/fondo/${n.isin}`} className="flex min-w-0 items-baseline gap-1.5 text-base font-medium hover:underline">
            {tintas?.get(n.isin)?.map((t) => <MiniTarjeta key={t} tinta={t} className="translate-y-px" />)}
            <span className="truncate">{n.nombre}</span>
          </a>
          <p>{n.texto}</p>
        </li>
      ))}
    </ul>
  )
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
