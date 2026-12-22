import { useMemo } from 'react'
import { rendMensuales, repartoMeses, type CalculoCartera } from '../calculo/cartera'
import { cifra, fecha, pct } from '../calculo/formato'
import { CRISIS } from '../calculo/metricas'
import { caidas, type Punto } from '../calculo/series'
import { BANDAS } from './Caidas'
import { Columnas, meses } from './EstadisticasCartera'
import Grafico from './Grafico'
import Moviles from './Moviles'
import Tarjeta from './Tarjeta'

const PLAZOS = [['1a', '1 año'], ['3a', '3 años'], ['5a', '5 años'], ['10a', '10 años']] as const
type Fila = [clave: string, nombre: string, formato: (v: number) => string]
const sinSigno = (v: number) => pct(v, 1, false)
/** Con su referencia al lado; las de abajo ya son frente a ella. */
const CIFRAS: Fila[] = [['rentabilidad', 'Rentabilidad anual', (v) => pct(v)], ['volatilidad', 'Volatilidad', sinSigno], ['max_caida', 'Caída máxima', (v) => pct(v)],
  ['sharpe', 'Sharpe', (v) => cifra(v)], ['sortino', 'Sortino', (v) => cifra(v)]]
const FRENTE: Fila[] = [['alfa', 'Alfa', (v) => pct(v)], ['beta', 'Beta', (v) => cifra(v)], ['r2', 'R²', (v) => cifra(v, 0)],
  ['tracking_error', 'Tracking error', sinSigno], ['ratio_informacion', 'Ratio de información', (v) => cifra(v)]]

/** Mejor (1), parecida (0) o peor (−1) que la referencia: parecida si la diferencia no llega al 5 % de la cifra de la referencia. */
function frente(k: string, c: number, r: number) {
  const d = k === 'volatilidad' ? r - c : c - r
  return Math.abs(d) < Math.abs(r) * 0.05 ? 0 : Math.sign(d)
}

type Linea = { nombre: string; serie: Punto[]; color: string }

/** Pestaña Métricas de la cartera: de dónde sale la diferencia (`diferencia`) y sus cifras por plazo; las caídas, con las
 *  crisis al lado; la rentabilidad móvil y los meses. `lineas`: la cartera y su referencia; `sim`: el valor simulado. */
export default function MetricasCartera({ calc, lineas, sim, tinta, diferencia }: { calc: CalculoCartera; lineas: Linea[]; sim: Punto[]; tinta: string; diferencia: React.ReactNode }) {
  const plazos = PLAZOS.filter(([v]) => calc.metricas[v])
  if (!plazos.length) return <p className="text-suave">Sin historia suficiente para las métricas (hace falta al menos un año).</p>
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        {diferencia}
        <Cifras calc={calc} plazos={plazos} />
      </div>
      <CaidasCrisis calc={calc} lineas={lineas} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 lg:grid-cols-2">
        <Moviles lineas={lineas} inicial={1} alto="h-56" />
        <Meses calc={calc} sim={sim} tinta={tinta} />
      </div>
    </div>
  )
}

/** Cada cifra por plazo con la de la referencia al lado (en el móvil, debajo). */
function Cifras({ calc, plazos }: { calc: CalculoCartera; plazos: readonly (readonly [string, string])[] }) {
  const m = calc.metricas, ref = calc.referencia ?? {}, hayRef = plazos.some(([v]) => ref[v])
  const caja = 'flex flex-col items-end sm:flex-row sm:justify-end sm:gap-1.5', deRef = 'text-xs text-suave sm:w-16 sm:text-sm'
  const fila = ([k, nombre, fmt]: Fila, i: number, conRef: boolean) => (
    <tr key={k} className={i === 0 && !conRef ? 'border-t-2 border-regla' : 'border-t border-borde/60'}>
      <th scope="row" className="py-1.5 pr-2 text-left font-normal">{nombre}</th>
      {plazos.map(([v]) => {
        const c = m[v]?.[k], r = conRef ? ref[v]?.[k] : null, f = c != null && r != null ? frente(k, c, r) : 0
        return (
          <td key={v} className="py-1.5 pl-2 text-right whitespace-nowrap">
            <div className={caja}>
              <span className="font-semibold">{c == null ? '—' : fmt(c)}
                <span className={`inline-block w-4 text-xs ${f > 0 ? 'text-sube' : 'text-baja'}`}>{f !== 0 && <><span aria-hidden="true">{f > 0 ? '▲' : '▼'}</span><span className="sr-only">{f > 0 ? ', mejor que la referencia' : ', peor que la referencia'}</span></>}</span>
              </span>
              {hayRef && <span className={`${deRef} pr-4 sm:pr-0`}>{r != null && fmt(r)}</span>}
            </div>
          </td>
        )
      })}
    </tr>
  )
  return (
    <Tarjeta titulo="La cartera en cifras" extra={<span className="text-xs text-suave">{hayRef && '▲ mejor que su referencia · '}simulada desde el {fecha(calc.desde)}</span>}>
      <table className="w-full tabular text-sm">
        <thead>
          <tr className="text-xs text-suave">
            <th />
            {plazos.map(([v, t]) => (
              <th key={v} scope="col" className="pb-1 pl-2 font-normal"><div className={caja}><span className="pr-4">{t}</span>{hayRef && <span className="hidden text-right sm:block sm:w-16">Ref.</span>}</div></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CIFRAS.map((f, i) => fila(f, i, true))}
          {hayRef && FRENTE.map((f, i) => fila(f, i, false))}
        </tbody>
      </table>
    </Tarjeta>
  )
}

/** Caída desde el máximo anterior de la cartera y su referencia y, al lado, cuánto cayeron en cada crisis y lo que tardaron en recuperarse. */
function CaidasCrisis({ calc, lineas }: { calc: CalculoCartera; lineas: Linea[] }) {
  const series = useMemo(() => lineas.map((l, i) => ({ ...l, serie: caidas(l.serie), relleno: i === 0 })), [lineas])
  const crisis = CRISIS.filter(([k]) => calc.crisis[k]?.cartera)
  const hoy = series.map((l) => l.serie.at(-1)?.valor)
  if (!series[0]?.serie.length) return null
  const celda = (x: [number, number] | null | undefined, clase: string) => (
    <td className={`py-1.5 pl-3 text-right whitespace-nowrap ${clase}`}>{x ? pct(x[0]) : '—'}{x && <span className="block text-xs font-normal text-suave">{meses(x[1])}</span>}</td>
  )
  return (
    <Tarjeta titulo="Caída desde máximo" extra={<span className="text-xs text-suave">en %{crisis.length > 0 && ' · sombreadas, las crisis'}</span>}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <Grafico lineas={series} alto="h-56" bandas={BANDAS} />
        <div>
          <table className="w-full tabular text-sm">
            <thead><tr className="text-xs text-suave">
              <th scope="col" className="pb-1 text-left font-normal">En las crisis</th><th scope="col" className="pb-1 pl-3 text-right font-normal">Cartera</th>
              {series[1] && <th scope="col" className="pb-1 pl-3 text-right font-normal">Ref.</th>}
            </tr></thead>
            <tbody>
              {crisis.map(([k, n]) => (
                <tr key={k} className="border-t border-borde/60">
                  <th scope="row" className="py-1.5 text-left font-normal">{n}</th>
                  {celda(calc.crisis[k].cartera, 'font-semibold')}
                  {series[1] && celda(calc.crisis[k].referencia, 'text-suave')}
                </tr>
              ))}
              <tr className="border-t border-borde/60">
                <th scope="row" className="py-1.5 text-left font-normal">Hoy</th>
                {hoy.map((v, i) => <td key={i} className={`py-1.5 pl-3 text-right ${i ? 'text-suave' : 'font-semibold'}`}>{v == null ? '—' : pct(v / 100)}</td>)}
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-suave">Caída desde el máximo y tiempo hasta recuperarlo{!crisis.length && '; sin historia en ninguna crisis'}.</p>
        </div>
      </div>
    </Tarjeta>
  )
}

/** Los 12 últimos meses frente a la referencia y cuántos meses de toda la historia cayeron en cada tramo de 1 punto. */
function Meses({ calc, sim, tinta }: { calc: CalculoCartera; sim: Punto[]; tinta: string }) {
  const rends = rendMensuales(sim)
  const tramos = repartoMeses(rends), alto = Math.max(1, ...tramos.map((t) => t.n))
  const positivos = rends.filter((r) => r > 0).length
  return (
    <Tarjeta titulo="Mes a mes" extra={<span className="text-xs text-suave">% de los últimos 12 meses</span>}>
      <Columnas tinta={tinta} alto={0} datos={calc.meses.map((m, i) => ({ k: m.mes, etiqueta: new Date(`${m.mes}-15`).toLocaleDateString('es-ES', { month: 'short' }), v: m.cartera, ref: m.referencia, aMedias: i === calc.meses.length - 1 }))} />
      {rends.length >= 12 && <>
        <p className="mt-4 mb-2 text-sm">{positivos} de {rends.length} meses en positivo ({pct(positivos / rends.length, 0, false)}). Mejor mes, {pct(Math.max(...rends))}; peor, {pct(Math.min(...rends))}.</p>
        <div className="grid grid-cols-12 items-end gap-1" role="img" aria-label={`Reparto de los meses: ${tramos.map((t) => `${t.n} entre ${t.desde} y ${t.desde + 1} %`).join(', ')}`}>
          {tramos.map((t) => (
            <div key={t.desde} className="flex flex-col items-center gap-0.5">
              <span className="text-xs text-suave tabular">{t.n || ''}</span>
              <span className={`mueve w-full ${t.desde < 0 ? 'bg-baja' : 'bg-sube'}`} style={{ height: `${(t.n / alto) * 64}px` }} />
            </div>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-12 gap-1 border-t border-regla pt-1 text-center text-xs text-suave tabular">
          {tramos.map((t, i) => <span key={t.desde}>{i === 0 ? `< ${t.desde + 1}` : i === tramos.length - 1 ? `> ${t.desde}` : t.desde > 0 ? `+${t.desde}` : t.desde}</span>)}
        </div>
        <p className="mt-1 text-xs text-suave">Número de meses en cada tramo de 1 punto (%).</p>
      </>}
    </Tarjeta>
  )
}
