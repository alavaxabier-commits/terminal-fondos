import Icono from './Icono'
import { extremos } from '../calculo/comparar'
import { cifra, pct, tinte, tintePercentil } from '../calculo/formato'
import { grupoPesos, NOMBRE_BLOQUE, PESOS_TIPO_DEFECTO, queMide, BLOQUES } from '../calculo/nota'
import { COLUMNAS, cubierta, EN_SU_MONEDA, indexada, mejora, mismaDivisa, percentilDe, tipoActivo, valorDe, type Puntuado } from '../calculo/screener'
import CajaNota from './CajaNota'
import { cifrasMonetario, textoCifra } from './FrenteALoTuyo'
import { COLS } from './TablaFondos'
import { MiniTarjeta } from './TarjetaCartera'

export type Comparado = { f: Puntuado; corto: string; columna: string; color: string; mi: boolean; carteras: { id: number; nombre: string; tinta?: string }[] }

/** Lo que hace falta para poner algo en columna: un fondo o, en Carteras, una cartera (con su clave en `isin`). */
export type EnColumna = { f: Pick<Puntuado, 'isin' | 'nombre' | 'cifras'>; corto: string; columna: string; color: string }

export const Raya = ({ color }: { color: string }) => <span aria-hidden="true" className="inline-block h-1 w-3.5 shrink-0" style={{ background: `var(--color-${color})` }} />
/** Si un valor es el mejor (1) o el peor (−1) de los comparados, con su fondo y su texto para el lector de pantalla. */
export function fondoExtremo(v: number | null, { mejor, peor }: ReturnType<typeof extremos>): { es: 1 | 0 | -1; style?: React.CSSProperties; lector?: React.ReactNode } {
  const es = v == null ? 0 : v === mejor ? 1 : v === peor ? -1 : 0
  return es ? { es, style: tinte(es), lector: <span className="sr-only">, {es > 0 ? 'el mejor' : 'el peor'}</span> } : { es }
}

/** Cabecera de las tablas con una columna por fondo: su color y su nombre corto. */
export const CabeceraFondos = ({ filas }: { filas: EnColumna[] }) => (
  <>
    <colgroup><col className="w-[36%]" /></colgroup>
    <thead>
      <tr className="align-bottom text-xs text-suave">
        <th><span className="sr-only">Dato</span></th>
        {filas.map(({ f, columna, color }) => <th key={f.isin} className="px-0.5 pb-1 leading-tight font-normal" title={f.nombre}><span className="block leading-none"><Raya color={color} /></span><span className={columna.includes(' ') ? 'line-clamp-2' : 'block truncate'}>{columna}</span></th>)}
      </tr>
    </thead>
  </>
)

/** De dónde sale el percentil que se lee al pasar el ratón. */
const CLAVE: Record<string, string> = { ter: 'hoy|ter', ytd: 'ytd|rentabilidad', m1: '1m|rentabilidad', m3: '3m|rentabilidad', m12: '1a|rentabilidad', mneg: '12m|meses_negativos' }

/** La diferencia de dos cifras de una columna, con signo y en su unidad (puntos en las que van en %). */
function diferencia(k: string, d: number): string {
  const enPct = k !== 'ter' && k !== 'mneg' && !k.endsWith('sharpe'), dec = k === 'mneg' ? 0 : !enPct || 'mc'.includes(k[0]) ? 2 : 1
  const v = Number((enPct ? d * 100 : d).toFixed(dec)) || 0 // sin «-0,0»
  return pct(v / 100, dec, v !== 0).replace(/\s%$/, '')
}

/** Los fondos que se comparan, uno por línea: en azul el mejor de cada cifra y en teja el peor, si se llevan más de un 5 %. Al pulsar
 *  uno (`base`), los demás enseñan su diferencia con él, con el color de si lo mejoran o lo empeoran. La nota no se colorea: va en
 *  la escala de la categoría de cada uno. */
export default function TablaComparar({ filas, ventana, base, medir, quitar, pie }: {
  filas: Comparado[]; ventana: string; base: string | null; medir: (isin: string) => void; quitar: (isin: string) => void; pie: React.ReactNode
}) {
  const cols = filas.every((x) => tipoActivo(x.f.categoria) === 'monetario') ? cifrasMonetario(filas.map((x) => x.f)) : ['nota', `${ventana}|rentabilidad`, 'ytd', `${ventana}|volatilidad`, `${ventana}|max_caida`, `${ventana}|sharpe`, 'ter']
  const vara = filas.find((x) => x.f.isin === base)?.f
  const mezcla = filas.some((x) => !mismaDivisa(x.f, filas[0].f)) // lo que rinden en monedas distintas no tiene mejor ni peor
  const deCol = Object.fromEntries(cols.map((k) => [k, EN_SU_MONEDA.includes(k) && mezcla ? { mejor: null, peor: null } : extremos(filas.map((x) => valorDe(k)(x.f)), COLUMNAS[k]?.[1])]))
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full min-w-[42rem] table-fixed text-right text-sm whitespace-nowrap tabular">
        <colgroup><col className="max-sm:w-[11rem]" /><col className="w-[13rem] max-lg:hidden" />{cols.map((k) => <col key={k} className={k === 'nota' ? 'w-[3.6rem]' : vara ? 'w-[7rem] max-sm:w-[6.5rem]' : 'w-[5.6rem] max-sm:w-[4.4rem]'} />)}<col className="w-10" /></colgroup>
        <thead className="rotulo [&_th]:py-1.5">
          <tr>
            <th className="sticky left-0 z-1 bg-panel pl-3 text-left font-normal">{vara ? 'Diferencia con el elegido' : 'Fondo'}</th>
            <th className="text-left font-normal max-lg:hidden">Categoría</th>
            {cols.map((k) => <th key={k} className="pr-3 font-normal" title={k === 'nota' ? 'La de esta semana, con los pesos por defecto de su tipo. No cambia con el plazo' : k === 'ytd' ? 'Rentabilidad en lo que va de año, %' : COLS[k].titulo}>{k === 'ytd' ? 'Este año' : COLS[k].texto}</th>)}
            <th><span className="sr-only">Quitar</span></th>
          </tr>
        </thead>
        <tbody>
          {filas.map(({ f, color, mi, carteras }) => {
            const es = f === vara, fondo = es ? 'bg-segmento' : 'bg-panel group-hover:bg-tuyo'
            return (
              <tr key={f.isin} data-isin={f.isin} onClick={() => medir(f.isin)} className={`group h-9 cursor-pointer border-t border-borde/60 ${es ? 'bg-segmento' : 'hover:bg-tuyo'}`}>
                <td className={`sticky left-0 z-1 pl-3 text-left ${fondo} ${es ? 'shadow-[inset_4px_0_0_var(--color-acento)]' : ''}`}>
                  <span className="flex items-center gap-2 pr-2">
                    <Raya color={color} />
                    {carteras.map((c) => <MiniTarjeta key={c.id} nombre={c.nombre} tinta={c.tinta} />)}
                    <a href={`#/fondo/${f.isin}`} onClick={(e) => e.stopPropagation()} title={`${f.nombre} · ${f.categoria ?? 'sin categoría'}${mi ? ' · en MyInvestor' : ' · no está en MyInvestor'}`} className={`truncate hover:underline ${es ? 'font-extrabold' : 'font-semibold'}`}>{f.nombre}</a>
                    {(f.divisa !== 'EUR' || cubierta(f.nombre)) && <span className="shrink-0 rounded-celda bg-borde/60 px-1 text-xs text-suave max-sm:hidden">{f.divisa}{cubierta(f.nombre) && ' cub.'}</span>}
                    {!mi && <span className="shrink-0 text-xs text-suave max-sm:hidden">fuera de MyInvestor</span>}
                    {filas.length > 1 && <button type="button" aria-pressed={es} onClick={(e) => { e.stopPropagation(); medir(f.isin) }}
                      className={`shrink-0 text-xs text-suave underline ${es ? 'max-sm:sr-only' : 'sr-only sm:group-hover:not-sr-only focus-visible:not-sr-only'}`}>{es ? 'volver' : 'medir contra él'}</button>}
                  </span>
                </td>
                <td className="truncate pr-2 text-left text-xs text-suave max-lg:hidden" title={f.categoria ?? undefined}>{f.categoria ?? '—'}</td>
                {cols.map((k) => {
                  const v = valorDe(k)(f), p = percentilDe(f, CLAVE[k] ?? k)
                  if (k === 'nota') return <td key={k} className="pr-3">{v == null ? <span className="text-suave" title="Sin 3 años de historia, sin referencia o fuera del universo">—</span> : <CajaNota nota={v} className="h-6.5 w-9 align-middle text-base" />}</td>
                  const c = v == null ? 0 : vara ? (es ? 0 : mejora(f, vara, k) ?? 0) : fondoExtremo(v, deCol[k]).es
                  const suyo = vara && !es && v != null ? valorDe(k)(vara) : null
                  return (
                    <td key={k} title={v != null && p != null ? `Percentil ${Math.round(p)} de su categoría (100 = mejor)` : undefined}
                      className={`pr-3 ${v == null ? 'text-suave' : ''} ${es || (!vara && c > 0) ? 'font-bold' : ''}`} style={tinte(c)}>
                      {v == null ? '—' : suyo == null ? textoCifra(k, v) : <>{diferencia(k, v - suyo)}<span className="ml-2 inline-block w-10 text-xs text-suave">{textoCifra(k, v)}</span></>}
                      {!!c && <span className="sr-only">, {vara ? (c > 0 ? 'mejor que el elegido' : 'peor que el elegido') : c > 0 ? 'el mejor' : 'el peor'}</span>}
                    </td>
                  )
                })}
                <td><button type="button" onClick={(e) => { e.stopPropagation(); quitar(f.isin) }} aria-label={`Quitar ${f.nombre}`} className="dedo min-h-8 min-w-8 text-suave hover:text-baja"><Icono n="cerrar" /></button></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="sticky left-0 border-t border-borde/60">{pie}</div>
    </div>
  )
}

/** De qué está hecha la nota: los bloques que pesan en ella, uno por fila, y una columna por fondo. */
export function BloquesNota({ filas }: { filas: Comparado[] }) {
  const grupo = (f: Puntuado) => grupoPesos(f.categoria, indexada(f))
  const valor = (f: Puntuado, k: (typeof BLOQUES)[number]) => (PESOS_TIPO_DEFECTO[grupo(f)][k] > 0 ? f.bloques[k] ?? null : null)
  const vistos = BLOQUES.filter((k) => filas.some(({ f }) => valor(f, k) != null))
  if (!vistos.length) return <p className="text-suave">Ninguno tiene nota: menos de 3 años de historia, sin referencia o fuera del universo.</p>
  return (
    <>
    <table className="w-full table-fixed text-center text-sm tabular">
      <CabeceraFondos filas={filas} />
      <tbody>
        {vistos.map((k) => (
          <tr key={k} className="h-10 border-t border-borde/60">
            <th scope="row" className="text-left leading-tight font-normal" title={queMide(grupo(filas.find(({ f }) => valor(f, k) != null)!.f))[k]}>{NOMBRE_BLOQUE[k]}</th>
            {filas.map(({ f }) => { const v = valor(f, k); return <td key={f.isin} className={`${v == null ? 'text-suave' : 'font-semibold'}`} style={tintePercentil(v)}>{v == null ? '—' : cifra(v, 0)}</td> })}
          </tr>
        ))}
        <tr className="h-11 border-t border-borde/60">
          <th scope="row" className="text-left font-bold">Nota</th>
          {filas.map(({ f }) => <td key={f.isin}>{f.nota == null ? '—' : <CajaNota nota={f.nota} className="h-6.5 w-9 align-middle text-base" />}</td>)}
        </tr>
      </tbody>
    </table>
    {vistos.some((k) => filas.some(({ f }) => f.nota != null && valor(f, k) == null)) && <p className="mt-1 text-xs text-suave">«—»: no cuenta en la nota de ese fondo.</p>}
    </>
  )
}
