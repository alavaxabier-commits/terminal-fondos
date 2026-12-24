import { useMemo } from 'react'
import { pct } from '../calculo/formato'
import { CRISIS } from '../calculo/metricas'
import { caidas, type Punto } from '../calculo/series'
import { meses } from './EstadisticasCartera'
import Grafico from './Grafico'
import Tarjeta from './Tarjeta'

const BANDAS = CRISIS.map(([, , d, h]) => [d, h] as [string, string])
type Caida = [number, number] | null | undefined
export type EnCrisis = Record<string, { propia: Caida; referencia: Caida }>

/** Caída desde el máximo anterior de cada línea (la primera, rellena), con las crisis sombreadas, y cuánto cayeron en cada una
 *  y lo que tardaron en recuperarse: al lado o, con `debajo`, bajo el gráfico. `nombre`: la columna de la primera línea. */
export default function Caidas({ lineas, crisis, nombre, debajo = false }: {
  lineas: { nombre: string; serie: Punto[]; color: string }[]; crisis: EnCrisis; nombre: string; debajo?: boolean }) {
  const series = useMemo(() => lineas.map((l, i) => ({ ...l, serie: caidas(l.serie), relleno: i === 0 })), [lineas])
  const filas = CRISIS.filter(([k]) => crisis[k]?.propia)
  const hoy = series.map((l) => l.serie.at(-1)?.valor)
  if (!series[0]?.serie.length) return null
  const celda = (x: Caida, clase: string) => (
    <td className={`py-1.5 pl-3 text-right whitespace-nowrap ${clase}`}>{x ? pct(x[0]) : '—'}{x && <span className={`text-xs font-normal text-suave ${debajo ? 'max-sm:block sm:inline-block sm:w-22' : 'block'}`}>{meses(x[1])}</span>}</td>
  )
  return (
    <Tarjeta titulo="Caída desde máximo" extra={<span className="text-xs text-suave">en %{filas.length > 0 && ' · sombreadas, las crisis'}</span>}>
      <div className={`grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-3 ${debajo ? '' : '@min-[58rem]:grid-cols-[minmax(0,1fr)_21rem]'}`}>
        <Grafico lineas={series} alto={debajo ? 'h-48' : 'h-56'} bandas={BANDAS} />
        <div>
          <table className="w-full tabular text-sm">
            <thead><tr className="text-xs text-suave">
              <th scope="col" className="pb-1 text-left font-normal">En las crisis</th><th scope="col" className="pb-1 pl-3 text-right font-normal">{nombre}</th>
              {series[1] && <th scope="col" className="pb-1 pl-3 text-right font-normal">Ref.</th>}
            </tr></thead>
            <tbody>
              {filas.map(([k, n]) => (
                <tr key={k} className="border-t border-borde/60">
                  <th scope="row" className="py-1.5 text-left font-normal">{n}</th>
                  {celda(crisis[k].propia, 'font-semibold')}
                  {series[1] && celda(crisis[k].referencia, 'text-suave')}
                </tr>
              ))}
              <tr className="border-t border-borde/60">
                <th scope="row" className="py-1.5 text-left font-normal">Hoy</th>
                {hoy.map((v, i) => <td key={i} className={`py-1.5 pl-3 text-right ${debajo ? 'sm:pr-22' : ''} ${i ? 'text-suave' : 'font-semibold'}`}>{v == null ? '—' : pct(v / 100)}</td>)}
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-suave">Caída desde el máximo dentro de cada crisis y tiempo hasta recuperarlo{!filas.length && '; sin historia en ninguna crisis'}.</p>
        </div>
      </div>
    </Tarjeta>
  )
}
