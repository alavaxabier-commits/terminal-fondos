import { cifra, pct } from '../calculo/formato'
import { cubierta, frenteALoTuyo, mejora, otraDivisa, tipoActivo, valorDe, type MetricaRango, type Puntuado } from '../calculo/screener'
import { COLS, fmtMetrica, type Jornada } from './TablaFondos'
import CajaNota from './CajaNota'
import { MiniTarjeta } from './TarjetaCartera'

const CIFRAS = ['nota', 'ter', '3a|rentabilidad', '5a|rentabilidad', '3a|volatilidad', '3a|max_caida', '3a|sharpe']
/** Las de los monetarios; si alguno tiene riesgo de divisa, también lo que puso el cambio. */
export const cifrasMonetario = (fs: Puntuado[]) => (fs.some(otraDivisa) ? ['ter', 'm1', 'm3', 'c3', 'm12', 'c12', 'mneg'] : ['ter', 'm1', 'm3', 'm12', 'mneg'])
/** La cifra de una columna, sin «%». */
export const textoCifra = (k: string, v: number) => (k === 'nota' || k === 'mneg' ? cifra(v, 0) : k === 'ter' ? cifra(v) : k === 'ytd' ? pct(v) : k.includes('|') ? fmtMetrica[k.split('|')[1] as MetricaRango](v) : pct(v, 2, k[0] === 'c')).replace(/\s%$/, '')

/** Vista «Frente a lo tuyo» de Seguimiento: cada fondo tuyo y, debajo, los que sigues de su categoría, con el color de si lo mejoran
 *  o lo empeoran; al final, los de categorías donde no tienes nada. */
export default function FrenteALoTuyo({ seguidos, tuyos, sel, elegir, jornada }: { seguidos: Puntuado[]; tuyos: Puntuado[]; sel: string | null; elegir: (isin: string) => void; jornada: Jornada }) {
  const { pares, sueltos } = frenteALoTuyo(seguidos, tuyos)
  const tabla = (titulo: string, filas: Puntuado[], tuyo: Puntuado | null) => {
    const cols = filas.every((f) => tipoActivo(f.categoria) === 'monetario') ? cifrasMonetario(filas) : CIFRAS
    return (
      <div key={tuyo?.isin ?? titulo} className="panel overflow-x-auto">
        <table className="w-full min-w-[46rem] table-fixed text-right text-sm whitespace-nowrap tabular">
          <colgroup><col />{cols.map((k) => <col key={k} className="w-[4.2rem]" />)}<col className="w-[4.6rem]" /></colgroup>
          <thead className="rotulo [&_th]:py-1.5">
            <tr>
              <th className="truncate pl-3 text-left font-semibold text-texto">{titulo}</th>
              {cols.map((k) => <th key={k} className="pr-2 font-normal" title={COLS[k].titulo}>{COLS[k].texto}</th>)}
              <th className="pr-3 font-normal" title="En cuántas de estas cifras mejora al tuyo más de un 5 %">{tuyo && 'Mejor en'}</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const suyo = f === tuyo, comp = cols.map((k) => (tuyo && !suyo ? mejora(f, tuyo, k) : null))
              return (
                <tr key={f.isin} data-isin={f.isin} aria-current={sel === f.isin || undefined} onClick={() => elegir(f.isin)}
                  className={`h-8 scroll-mt-20 scroll-mb-10 cursor-pointer border-t border-borde/60 ${sel === f.isin ? 'bg-segmento/70' : suyo ? 'bg-tuyo hover:bg-borde/50' : 'hover:bg-borde/30'}`}>
                  <td className={`text-left ${tuyo && !suyo ? 'pl-7.5' : 'pl-3'} ${sel === f.isin ? 'shadow-[inset_4px_0_0_var(--color-acento)]' : ''}`}>
                    <span className="flex items-center">
                      {suyo && jornada.carteras.get(f.isin)?.map((c) => <MiniTarjeta key={c.id} nombre={c.nombre} tinta={jornada.tinta.get(c.id)} className="mr-1.5" />)}
                      <a href={`#/fondo/${f.isin}`} onClick={(e) => e.stopPropagation()} title={`${f.nombre} · ${f.categoria ?? 'sin categoría'}`} className={`truncate hover:underline ${suyo ? 'font-extrabold' : 'font-semibold'}`}>{f.nombre}</a>
                      {(f.divisa !== 'EUR' || cubierta(f.nombre)) && <span className="ml-1.5 shrink-0 bg-borde/60 px-1 text-xs text-suave">{f.divisa}{cubierta(f.nombre) && ' cub.'}</span>}
                    </span>
                  </td>
                  {cols.map((k, i) => {
                    const v = valorDe(k)(f), c = comp[i]
                    return (
                      <td key={k} className={`border-l border-panel pr-2 ${v == null ? 'text-suave' : ''} ${suyo ? 'font-semibold' : ''}`} style={c ? { background: `color-mix(in srgb, var(--color-${c > 0 ? 'sube' : 'baja'}) 22%, transparent)` } : undefined}>
                        {v == null ? '—' : k === 'nota' ? <CajaNota nota={v} className="h-6.5 w-9 align-middle text-base" /> : textoCifra(k, v)}
                        {!!c && <span className="sr-only">, {c > 0 ? 'mejor' : 'peor'} que el tuyo</span>}
                      </td>
                    )
                  })}
                  <td className="pr-3">{tuyo && !suyo && <>{comp.filter((c) => c === 1).length}<span className="text-xs text-suave"> de {comp.filter((c) => c != null).length}</span></>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }
  return (
    <div className="space-y-2.5">
      {pares.map(({ tuyo, otros }) => tabla(tuyo.categoria!, [tuyo, ...otros], tuyo))}
      {sueltos.length > 0 && tabla(pares.length ? 'De categorías donde no tienes nada' : 'Ninguno es de una categoría donde tengas algo', sueltos, null)}
      {pares.length > 0 && <p className="text-xs text-suave">Arriba, el tuyo. En azul, lo que lo mejora más de un 5 %; en teja, lo que lo empeora. Son cifras pasadas: no dicen cuál irá mejor.</p>}
    </div>
  )
}
