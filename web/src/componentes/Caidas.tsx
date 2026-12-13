import { useMemo } from 'react'
import { pct } from '../calculo/formato'
import { CRISIS } from '../calculo/metricas'
import { caidas, type Punto } from '../calculo/series'
import { meses } from './EstadisticasCartera'
import Grafico from './Grafico'
import Tarjeta from './Tarjeta'

const BANDAS = CRISIS.map(([, , d, h]) => [d, h] as [string, string])

/** Caída desde el máximo anterior de cada línea (la primera, rellena), con las crisis sombreadas. Arriba, la caída de hoy
 *  (lectura del gráfico) y la peor caída y su recuperación, que vienen de las métricas (`ventana`: '10a'…), como en el resto de la web. */
export default function Caidas({ lineas, peor, recupera, ventana, pie }: {
  lineas: { nombre: string; serie: Punto[]; color: string }[]; peor: number | null | undefined; recupera: number | null | undefined; ventana: string | undefined
  pie?: React.ReactNode }) {
  const series = useMemo(() => lineas.map((l, i) => ({ ...l, serie: caidas(l.serie), relleno: i === 0 })), [lineas])
  if (!series[0]?.serie.length) return null
  const hoy = (i: number) => series[i]?.serie.at(-1)!.valor / 100
  const cifras: [string, string, string, string?][] = [
    ['Caída de hoy', pct(hoy(0)), series[1] ? `${series[1].nombre} ${pct(hoy(1))}` : 'desde su máximo', hoy(0) < -0.0005 ? 'text-baja' : ''],
    ['Peor caída', peor == null ? '—' : pct(peor), ventana ? `en ${parseInt(ventana)} ${ventana === '1a' ? 'año' : 'años'}` : 'sin historia suficiente', 'text-baja'],
    ['Recuperación de la peor', recupera == null ? '—' : meses(recupera), 'del máximo a volver a él'],
  ]
  return (
    <Tarjeta titulo="Caída desde máximo" extra={<span className="text-[12px] text-suave">en %, desde el máximo anterior · 0 = en máximos</span>}>
      <dl className="mb-3 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
        {cifras.map(([t, v, pie, clase = '']) => (
          <div key={t} className="border-t-2 border-regla pt-1.5">
            <dt className="text-[12px] text-suave">{t}</dt>
            <dd className={`cifra text-[24px] font-extrabold tabular ${clase}`}>{v}</dd>
            <dd className="text-[12px] text-suave">{pie}</dd>
          </div>
        ))}
      </dl>
      <Grafico lineas={series} alto="h-56 sm:h-72" bandas={BANDAS} />
      <p className="mt-1 text-[11px] text-suave">Sombreadas, las crisis: {CRISIS.map(([, n]) => n.toLowerCase()).join(', ')}.</p>
      {pie}
    </Tarjeta>
  )
}
