// Aparte de Grafico.tsx para que Relieve (Inicio) no arrastre ECharts al paquete principal.
import { cifra, fecha } from '../calculo/formato'
import type { Punto } from '../calculo/series'

/** color: nombre de un token (acento, cartera1, serie2…), que se resuelve con el tema actual; «suave» es la referencia, en línea fina y gris.
 *  relleno: área bajo la línea. corto: el nombre que va al final de la línea con `alFinal`. */
export type Linea = { nombre: string; serie: Punto[]; color: string; relleno?: boolean; corto?: string }

/** El gráfico en tabla: el último valor de cada mes (o cada punto, si son pocos), del más reciente al más antiguo. */
export function TablaLineas({ lineas, alto, decimales }: { lineas: Linea[]; alto: string; decimales: number }) {
  const porMes = new Map<string, Map<string, number>>()
  for (const l of lineas) for (const p of l.serie) {
    const k = lineas[0].serie.length > 60 ? p.fecha.slice(0, 7) : p.fecha
    if (!porMes.has(k)) porMes.set(k, new Map())
    porMes.get(k)!.set(l.nombre, p.valor)
  }
  const filas = [...porMes.keys()].sort().reverse()
  return (
    <div className={`overflow-auto ${alto}`}>
      <table className="w-full text-right tabular text-sm">
        <thead className="sticky top-0 bg-panel text-xs text-suave">
          <tr className="border-b border-borde"><th className="py-1 text-left font-normal">{filas[0]?.length === 7 ? 'Mes' : 'Fecha'}</th>{lineas.map((l) => <th key={l.nombre} className="pl-4 font-normal">{l.nombre}</th>)}</tr>
        </thead>
        <tbody>
          {filas.map((k) => (
            <tr key={k} className="border-b border-borde/60">
              <td className="py-1 text-left text-suave">{k.length === 7 ? `${k.slice(5)}/${k.slice(0, 4)}` : fecha(k)}</td>
              {lineas.map((l) => { const v = porMes.get(k)!.get(l.nombre); return <td key={l.nombre} className="pl-4">{v == null ? '—' : cifra(v, decimales)}</td> })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
