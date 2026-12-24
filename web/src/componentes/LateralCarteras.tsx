import { delta, pct } from '../calculo/formato'
import { IGUAL } from '../calculo/frase'
import { tintas } from '../calculo/jornada'
import { aRevisar, pendientes } from '../calculo/pendientes'
import type { Cartera } from '../datos/consultas'
import type { Revision } from '../datos/revision'
import { useResumenes } from '../datos/resumenes'
import { MiniTarjeta } from './MiniTarjeta'

/** Las carteras a la izquierda de sus pantallas, con cómo van este año, para pasar de una a otra; debajo, Planes y Revisión. En pantallas
 *  estrechas las sustituye la segunda fila de la cabecera. */
export default function LateralCarteras({ carteras, actual, ruta, revision, nueva }: { carteras: Cartera[]; actual: number | null; ruta: string; revision: Revision | null; nueva: () => void }) {
  const { resumenes, referencia } = useResumenes(carteras)
  const tinta = tintas(carteras.map((c) => c.id))
  const deCartera = new Map(revision?.carteras.map((x) => [x.cartera.id, aRevisar(pendientes(x))]))
  const total = revision ? aRevisar(revision.carteras.flatMap(pendientes)) : 0
  const enlace = (on: boolean) => `flex items-baseline justify-between rounded-[6px] py-1.5 pr-3 pl-8 hover:no-underline ${on ? 'bg-elegido font-semibold text-acento' : 'hover:bg-segmento'}`
  return (
    <nav aria-label="Carteras" className="sticky top-(--alto-cabecera,54px) max-h-[calc(100dvh-var(--alto-cabecera,54px)-2rem)] overflow-y-auto px-3 py-3.5 max-xl:hidden">
      <p className="flex justify-between px-3 pb-1.5 text-sm"><b className="font-semibold">Carteras</b><span className="text-suave">este año</span></p>
      <ul>
        {carteras.map((c) => {
          const r = resumenes.get(c.id), ok = r && !(r instanceof Error) ? r : null, on = c.id === actual, n = deCartera.get(c.id)
          const v = ok?.m.ytd?.rentabilidad, ref = ok?.ref?.ytd?.rentabilidad, d = v != null && ref != null ? v - ref : null
          return (
            <li key={c.id}>
              <a href={`#/cartera/${c.id}`} aria-current={on ? 'page' : undefined} className={`grid grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-[6px] px-3 py-2 text-sm text-suave hover:no-underline ${on ? 'bg-elegido' : 'hover:bg-segmento'}`}>
                <MiniTarjeta tinta={tinta.get(c.id)} />
                <b className="truncate text-base font-semibold text-texto" title={c.nombre}>{c.nombre}</b>
                <b className="cifra text-right text-base text-texto">{ok ? pct(v) : r === undefined ? '…' : '—'}</b>
                <span className="col-start-2 truncate" title={referencia(c)}>{r === null ? 'sin fondos' : r instanceof Error ? 'sin calcular' : referencia(c).replace(/ \(.*/, '')}</span>
                <span className="text-right">{d != null && <><b className={`cifra ${Math.abs(d) < IGUAL ? '' : d > 0 ? 'text-sube' : 'text-baja'}`}>{delta(d * 100, 1)}</b> pts</>}</span>
                {ok?.semana != null && <span className="col-start-2">Semana {pct(ok.semana)}</span>}
                {n ? <span className="col-start-3 text-right font-semibold text-aviso">{n} a revisar</span> : null}
              </a>
            </li>
          )
        })}
      </ul>
      <button onClick={nueva} className="enlace mt-1 py-1.5 pl-8">+ Nueva cartera</button>
      <div className="mx-3 my-2 border-t border-borde" />
      <a href="#/plan" aria-current={/^#\/plan\b/.test(ruta) ? 'page' : undefined} className={enlace(/^#\/plan\b/.test(ruta))}>Planes</a>
      <a href="#/revision" aria-current={ruta === '#/revision' ? 'page' : undefined} className={enlace(ruta === '#/revision')}>Revisión{total > 0 && <b className="cifra text-aviso">{total}<span className="sr-only"> a revisar</span></b>}</a>
    </nav>
  )
}
