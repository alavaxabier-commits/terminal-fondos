import { useMemo, useState } from 'react'
import { extremos } from '../calculo/comparar'
import { pct } from '../calculo/formato'
import { volatilidadMovil } from '../calculo/metricas'
import { cifraDe, percentilDe } from '../calculo/screener'
import { caidas, movil, type Punto } from '../calculo/series'
import { FILAS, GRUPOS } from '../pantallas/Ficha'
import Grafico from './Grafico'
import { CabeceraFondos, fondoExtremo, Raya, type Comparado } from './TablaComparar'
import Tarjeta from './Tarjeta'

const MENOS = new Set(['volatilidad', 'volatilidad_mensual', 'tracking_error', 'captura_bajista']) // menos es mejor
const SIN_MEJOR = new Set(['beta', 'r2', 'tracking_error']) // ni más ni menos es mejor
/** Lo que se mide contra el índice: con un R² bajo, el índice no explica al fondo y estas cifras no dicen nada. */
const DEL_INDICE = new Set(['alfa', 'beta', 'tracking_error', 'ratio_informacion', 'captura_alcista', 'captura_bajista'])
const R2_MINIMO = 50
const FMT = Object.fromEntries(FILAS.map(([n, , f]) => [n, f])), ETIQUETA = Object.fromEntries(FILAS.map(([n, e]) => [n, e]))
const sinPct = (t: string) => t.replace(/\s%$/, '').replace(/^-(0,0+)$/, '$1') // sin «-0,0»
const VISTAS: [string, string][] = [['movil', 'Rentabilidad móvil'], ['volatilidad', 'Volatilidad móvil'], ['caida', 'Caídas']]
const PLAZOS = [1, 3, 5]
type Linea = { nombre: string; corto: string; color: string; serie: Punto[] }

/** Pestaña Métricas del comparador. `lineas`: el tramo del plazo elegido, en base 100; `series`: cada fondo con toda su historia. */
export default function CompararMetricas({ filas, lineas, series, rango }: { filas: Comparado[]; lineas: Linea[]; series: Linea[]; rango: number }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-6 @min-[58rem]:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]">
      <div className="flex min-w-0 flex-col gap-6">
        <Moviles lineas={lineas} series={series} rango={rango} />
        <Anos filas={filas} />
      </div>
      <Cifras filas={filas} rango={rango} />
    </div>
  )
}

function Moviles({ lineas, series, rango }: { lineas: Linea[]; series: Linea[]; rango: number }) {
  const [vista, setVista] = useState<string>('movil')
  const [anos, setAnos] = useState(1)
  const dibujo = useMemo(() => (vista === 'caida' ? lineas.map((l) => ({ ...l, serie: caidas(l.serie) }))
    : series.map((l) => ({ ...l, serie: vista === 'movil' ? movil(l.serie, anos) : volatilidadMovil(l.serie, anos) }))).filter((l) => l.serie.length), [vista, anos, lineas, series])
  const cuanto = anos === 1 ? 'el año anterior' : `los ${anos} años anteriores`
  return (
    <section className="flex min-w-0 flex-1 flex-col">
      <h2 className="sr-only">{VISTAS.find(([v]) => v === vista)![1]}</h2>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Qué enseña el gráfico" className="pestanas">
          {VISTAS.map(([v, t]) => <button key={v} type="button" onClick={() => setVista(v)} aria-pressed={vista === v} className="pestana">{t}</button>)}
        </div>
        {vista !== 'caida' && <div role="group" aria-label="Tramo de cada punto" className="pestanas">
          {PLAZOS.map((n) => <button key={n} type="button" onClick={() => setAnos(n)} aria-pressed={anos === n} className="pestana">{n === 1 ? '1 año' : `${n} años`}</button>)}
        </div>}
      </div>
      {dibujo.length ? <Grafico lineas={dibujo} alFinal sinSigno={vista === 'volatilidad'} alto="h-64 sm:h-80 @min-[58rem]:h-96" /> : <p className="flex-1 text-suave">Hace falta más de {anos === 1 ? 'un año' : `${anos} años`} de historia.</p>}
      <p className="mt-auto pt-1 text-xs text-suave">{vista === 'caida' ? `Cuánto ha estado por debajo de su máximo, en los últimos ${rango === 1 ? '12 meses' : `${rango} años`}.`
        : vista === 'movil' ? `En cada fecha, lo que había ganado en ${cuanto}${anos > 1 ? ', al año' : ''}.` : `En cada fecha, cuánto había oscilado en ${cuanto}, en % al año.`}
        {vista !== 'caida' && dibujo.length < series.length && dibujo.length > 0 && ` Sin historia para salir: ${series.filter((s) => !dibujo.some((d) => d.nombre === s.nombre)).map((s) => s.corto).join(', ')}.`}</p>
    </section>
  )
}

function Anos({ filas }: { filas: Comparado[] }) {
  const anos = [...new Set(filas.flatMap(({ f }) => Object.keys(f.cifras ?? {}).filter((k) => /^\d{4}\|rentabilidad$/.test(k)).map((k) => k.slice(0, 4))))].sort().slice(-8)
  const cols = [...anos.map((a) => [a, `${a}|rentabilidad`]), ['Este año', 'ytd|rentabilidad']]
  return (
    <Tarjeta titulo="Año a año" extra={<span className="text-xs text-suave">rentabilidad en %{filas.length > 1 && ' · en verde, el mejor; en rojo, el peor'}</span>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] table-fixed text-center text-sm whitespace-nowrap tabular">
          <colgroup><col className="w-[11rem] max-sm:w-[8.5rem]" /></colgroup>
          <thead><tr className="text-xs text-suave"><th><span className="sr-only">Fondo</span></th>{cols.map(([a]) => <th key={a} className="pb-1 font-normal">{a}</th>)}</tr></thead>
          <tbody>
            {filas.map(({ f, corto, color }) => (
              <tr key={f.isin} className="h-9 border-t border-borde/60">
                <th scope="row" className="sticky left-0 z-1 bg-panel pr-2 text-left font-semibold" title={f.nombre}><span className="flex items-center gap-2"><Raya color={color} /><span className="truncate">{corto}</span></span></th>
                {cols.map(([a, k]) => {
                  const v = cifraDe(f, k)
                  return <Celda key={a} v={v} texto={sinPct(pct(v))} e={fondoExtremo(v, extremos(filas.map((x) => cifraDe(x.f, k))))} p={percentilDe(f, k)} />
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Tarjeta>
  )
}

/** Cifra centrada, con el color de si es la mejor o la peor de los comparados. `gris`: no dice nada en este fondo. */
function Celda({ v, texto, e, p, gris }: { v: number | null; texto: string; e: ReturnType<typeof fondoExtremo>; p: number | null; gris?: boolean }) {
  return (
    <td className={`border-l-2 border-panel ${v == null || gris ? 'text-suave' : ''} ${gris ? 'italic' : ''} ${e.es > 0 ? 'font-bold' : ''}`} style={e.style}
      title={v != null && p != null ? `Percentil ${Math.round(p)} de su categoría (100 = mejor)` : undefined}>
      {v == null ? '—' : texto}{e.lector}
    </td>
  )
}

function Cifras({ filas, rango }: { filas: Comparado[]; rango: number }) {
  const r2 = (x: Comparado) => cifraDe(x.f, `${rango}a|r2`)
  const lejos = filas.filter((x) => (r2(x) ?? 100) < R2_MINIMO)
  return (
    <Tarjeta titulo={`Cifras a ${rango === 1 ? '1 año' : `${rango} años`}`}>
      <table className="w-full table-fixed text-center text-sm tabular max-sm:text-xs">
        <CabeceraFondos filas={filas} />
        {GRUPOS.map(([grupo, ayuda, ms]) => (
          <tbody key={grupo}>
            <tr><th scope="rowgroup" colSpan={filas.length + 1} title={ayuda} className="pt-2.5 pb-1 text-left text-xs font-normal text-suave">{grupo}</th></tr>
            {ms.map(([n, explica]) => {
              const k = `${rango}a|${n}`, gris = (x: Comparado) => DEL_INDICE.has(n) && lejos.includes(x)
              const es = SIN_MEJOR.has(n) ? { mejor: null, peor: null } : extremos(filas.map((x) => (gris(x) ? null : cifraDe(x.f, k))), MENOS.has(n))
              return (
                <tr key={n} className="h-7 border-t border-borde/60">
                  <th scope="row" className="text-left leading-tight font-normal" title={explica}>{ETIQUETA[n].replace('Rentabilidad a', 'A')}</th>
                  {filas.map((x) => { const v = cifraDe(x.f, k); return <Celda key={x.f.isin} v={v} texto={v == null ? '' : sinPct(FMT[n](v))} e={fondoExtremo(gris(x) ? null : v, es)} p={percentilDe(x.f, k)} gris={gris(x)} /> })}
                </tr>
              )
            })}
          </tbody>
        ))}
      </table>
      {lejos.length > 0 && <p className="mt-2 text-xs text-suave">En cursiva y gris: {lejos.map((x) => x.corto).join(', ')} se {lejos.length > 1 ? 'mueven' : 'mueve'} tan poco con su índice (R² menor de {R2_MINIMO}) que esas cifras no dicen nada.</p>}
    </Tarjeta>
  )
}
