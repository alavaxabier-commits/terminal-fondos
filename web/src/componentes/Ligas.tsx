import { useState } from 'react'
import { cifra, pct } from '../calculo/formato'
import { cifraDe, type Liga, type Puntuado } from '../calculo/screener'
import CajaNota from './CajaNota'
import { MiniTarjeta } from './TarjetaCartera'

/** Categorías que se ven de entrada; las demás, al pedirlas. */
export const LIGAS_VISTAS = 12

/** Vista «Por categoría» del Screener: los tres mejores de cada una y, si no está entre ellos, el mejor de los tuyos. */
export default function Ligas({ ligas, sel, abrir, abrirCategoria, carteras, tinta, monetarios }: {
  ligas: Liga[]; sel: string | null; abrir: (isin: string) => void; abrirCategoria: (c: string) => void
  carteras: Map<string, { id: number; nombre: string }[]>; tinta: Map<number, string>; monetarios: boolean
}) {
  const [todas, setTodas] = useState(false)
  const rent = monetarios ? '3m|rentabilidad' : '3a|rentabilidad'
  const fila = (f: Puntuado) => (
    <button key={f.isin} data-isin={f.isin} onClick={() => abrir(f.isin)} aria-current={sel === f.isin || undefined}
      className={`grid h-8 w-full grid-cols-[2.25rem_minmax(0,1fr)_3.5rem_2.75rem] items-center gap-2 border-t border-borde/60 px-3 text-right text-sm tabular ${sel === f.isin ? 'bg-segmento' : 'hover:bg-borde/30'}`}>
      {f.nota == null ? <span className="text-suave">—</span> : <CajaNota nota={f.nota} className="h-6 w-9 text-base" />}
      <span className="truncate text-left font-semibold" title={f.nombre}>
        {carteras.get(f.isin)?.map((c) => <MiniTarjeta key={c.id} nombre={c.nombre} tinta={tinta.get(c.id)} className="mr-1.5 align-[-1px]" />)}{f.nombre}
      </span>
      <span>{pct(cifraDe(f, rent), monetarios ? 2 : 1)}</span>
      <span className="text-suave">{f.ter == null ? '—' : cifra(f.ter)}</span>
    </button>
  )
  if (!ligas.length) return <p className="panel p-4 text-sm text-suave">Ninguna categoría tiene 5 fondos o más con estos filtros: míralos en la lista.</p>
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 md:grid-cols-2">
        {ligas.slice(0, todas ? undefined : LIGAS_VISTAS).map((l) => (
          <section key={l.categoria} className="panel pt-2">
            <div className="flex items-baseline justify-between gap-2 px-3 pb-1.5">
              <h2 className="truncate text-sm" title={l.categoria}>{l.categoria}</h2>
              <button onClick={() => abrirCategoria(l.categoria)} aria-label={`Ver los ${l.n} de ${l.categoria} en la lista`} className="shrink-0 text-xs text-suave underline hover:text-texto">ver los {l.n}</button>
            </div>
            {l.top.map(fila)}
            {l.tuyo ? fila(l.tuyo) : <p className="flex h-8 items-center border-t border-borde/60 px-3 text-xs text-suave">{l.tuya ? 'El tuyo está entre los tres primeros' : 'Ninguno en tus carteras'}</p>}
          </section>
        ))}
      </div>
      {!todas && ligas.length > LIGAS_VISTAS && <button onClick={() => setTodas(true)} className="boton text-sm">Ver las {ligas.length} categorías</button>}
      <p className="text-xs text-suave">Nota, rentabilidad {monetarios ? 'a 3 meses' : 'anual a 3 años'} y TER, en %. Solo categorías con 5 fondos o más; primero, las que tienes.</p>
    </>
  )
}
