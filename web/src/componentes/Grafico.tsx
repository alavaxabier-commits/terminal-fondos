import { echarts, estiloGrafico } from './echarts'
import { useEffect, useRef, useState } from 'react'
import { cifra, fecha, pct } from '../calculo/formato'
import type { Punto } from '../calculo/series'
import { token, useCambioTema } from './tema'

/** color: nombre de un token (acento, cartera1, serie2…), que se resuelve con el tema actual; «suave» es la referencia, en línea fina y gris.
 *  relleno: área bajo la línea. corto: el nombre que va al final de la línea con `alFinal`. */
type Linea = { nombre: string; serie: Punto[]; color: string; relleno?: boolean; corto?: string }
/** Lo que cabe a la derecha del gráfico. */
const recortado = (n: string) => (n.length > 20 ? `${n.slice(0, 19).trimEnd()}…` : n)
/** Colores grises: su valor al final va en gris suave. */
const GRISES = new Set(['gris', 'serie4', 'serie5'])

/** Líneas (en base 100, o la nota semanal) con zoom (rueda o pellizco) y lectura al pasar el ratón. Colores del tema actual
 *  (se repinta al cambiarlo). Como pide dataviz: rejilla de filete continuo, el último valor escrito al final de cada línea,
 *  leyenda solo con varias series y el mismo dato en tabla (botón «Tabla»), para no depender del ratón ni del color. */
/** bandas: tramos de fechas sombreados (p. ej. las crisis).
 *  alFinal: cifras en %, con el nombre corto de cada línea junto a su último valor en lugar de la leyenda, y sin el zoom de abajo (el comparador).
 *  sinSigno: con `alFinal`, las cifras no son subidas ni bajadas (volatilidad). */
export default function Grafico({ lineas, alto = 'h-72 sm:h-96', bandas, alFinal, sinSigno, decimales = 1 }: { lineas: Linea[]; alto?: string; bandas?: [string, string][]; alFinal?: boolean; sinSigno?: boolean; decimales?: number }) {
  const caja = useRef<HTMLDivElement>(null)
  const tema = useCambioTema()
  const [tabla, setTabla] = useState(false)
  const [ocultas, setOcultas] = useState<Set<string>>(new Set())
  const dibujado = useRef(false)

  useEffect(() => {
    if (!caja.current || tabla) return
    const g = echarts.init(caja.current, undefined, { renderer: 'canvas' })
    const ajusta = () => g.resize()
    addEventListener('resize', ajusta)
    return () => { removeEventListener('resize', ajusta); g.dispose() }
  }, [tabla])

  useEffect(() => {
    if (!caja.current) return
    const g = echarts.getInstanceByDom(caja.current)
    if (!g) return
    const [texto, suave, borde, panel, acento] = ['texto', 'suave', 'borde', 'panel', 'acento'].map(token)
    const e = estiloGrafico()
    const dibujar = !dibujado.current && !matchMedia('(prefers-reduced-motion: reduce)').matches
    if (lineas.some((l) => l.serie.length)) dibujado.current = true
    g.setOption(
      {
        backgroundColor: 'transparent',
        // Las líneas se dibujan una vez, al llegar los datos; ocultar una, cambiar de tema o de tamaño ya no repite el
        // dibujo entero (con notMerge, ECharts lo repetía cada vez). Sin animación si el sistema pide menos movimiento.
        animation: dibujar, animationDuration: 450, animationEasing: 'cubicOut',
        textStyle: e.texto,
        aria: { enabled: true },
        grid: alFinal ? { left: 4, right: caja.current.clientWidth < 600 ? 76 : 206, top: 12, bottom: 4, containLabel: true } : { left: 4, right: lineas.some((l) => l.serie.some((p) => Math.abs(p.valor) >= 1000)) ? 72 : 52, top: 12, bottom: 34, containLabel: true },
        // La leyenda va en HTML, encima (se parte en varias filas y no pisa el gráfico); aquí solo dice qué líneas se ven.
        legend: { show: false, selected: Object.fromEntries(lineas.map((l) => [l.nombre, !ocultas.has(l.nombre)])) },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'line', lineStyle: { color: suave, width: 1 } },
          ...e.tooltip,
          valueFormatter: (v: unknown) => (typeof v !== 'number' ? String(v) : alFinal ? pct(v / 100, decimales, !sinSigno) : v.toFixed(decimales)),
        },
        xAxis: { type: 'time', ...e.eje, axisLabel: { hideOverlap: true }, splitLine: { show: false } },
        yAxis: { type: 'value', scale: true, ...e.eje, axisLabel: { formatter: (v: number) => v.toLocaleString('es-ES') + (alFinal ? ' %' : '') } },
        dataZoom: alFinal ? [] : [{ type: 'inside' }, {
          type: 'slider', height: 18, bottom: 8, borderColor: borde, textStyle: { color: suave },
          // Colores del tema (ECharts trae un azul propio): tramo elegido en acento suave, asas y fondo con los tokens.
          fillerColor: `color-mix(in srgb, ${acento} 15%, transparent)`, handleStyle: { color: panel, borderColor: suave },
          moveHandleStyle: { color: borde }, dataBackground: { lineStyle: { color: suave }, areaStyle: { color: borde } },
          selectedDataBackground: { lineStyle: { color: acento }, areaStyle: { color: `color-mix(in srgb, ${acento} 25%, transparent)` } },
          emphasis: { handleStyle: { borderColor: acento }, moveHandleStyle: { color: acento } },
        }],
        series: lineas.map((l, i) => ({
          name: l.nombre,
          type: 'line',
          showSymbol: false,
          // la referencia, más fina: se distingue de la tuya sin depender del color
          lineStyle: l.color === 'suave' ? { width: 1.5, color: token('gris') } : { width: lineas.length <= 2 ? 2.25 : 2, color: token(l.color) },
          // Solo el último valor al final: el nombre ya está en la leyenda (con él, en el móvil el gráfico se quedaba en la mitad).
          endLabel: { show: lineas.length <= 5, color: GRISES.has(l.color) ? suave : texto, fontSize: 12,
            rich: { raya: { color: token(l.color), fontWeight: 700 }, valor: { fontWeight: 700, color: texto, fontSize: 13, width: 56 }, nombre: { color: suave, padding: [0, 0, 0, 8] } },
            formatter: (p: { value: [string, number] }) => alFinal ? `{raya|━} {valor|${pct(p.value[1] / 100, decimales, !sinSigno && Math.abs(p.value[1]) >= 0.05)}}${caja.current!.clientWidth < 600 ? '' : `{nombre|${recortado(l.corto ?? l.nombre)}}`}` : `${cifra(p.value[1], Math.abs(p.value[1]) >= 1000 ? 0 : decimales)}` },
          // Si dos líneas acaban cerca, sus valores se apartan en vertical en lugar de pisarse.
          labelLayout: { moveOverlap: 'shiftY' },
          itemStyle: { color: token(l.color) },
          ...(l.relleno && { areaStyle: { color: `${token(l.color)}24` } }),
          ...(i === 0 && bandas?.length && { markArea: { silent: true, itemStyle: { color: borde, opacity: 0.45 }, data: bandas.map(([a, b]) => [{ xAxis: a }, { xAxis: b }]) } }),
          data: l.serie.map((p) => [p.fecha, Number(p.valor.toFixed(4))]),
        })),
      },
      { notMerge: true },
    )
  }, [lineas, tema, tabla, ocultas, bandas, alFinal, sinSigno, decimales])

  const alternar = (n: string) => setOcultas((o) => { const x = new Set(o); if (!x.delete(n)) x.add(n); return x })
  return (
    <div className="relative">
      <div className={alFinal ? 'absolute right-0 bottom-0 z-1' : 'flex items-start gap-3'}>
        {lineas.length > 1 && !tabla && !alFinal && (
          <ul className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-1 text-xs">
            {lineas.map((l) => (
              <li key={l.nombre} className="min-w-0 max-w-full">
                <button type="button" onClick={() => alternar(l.nombre)} aria-pressed={!ocultas.has(l.nombre)} title={l.nombre}
                  className={`flex max-w-full items-center gap-1.5 text-left ${ocultas.has(l.nombre) ? 'text-suave line-through' : 'text-texto hover:text-acento'}`}>
                  <span aria-hidden className={`w-3.5 shrink-0 ${l.color === 'suave' ? 'h-0.5 bg-gris' : 'h-[3px]'}`} style={l.color === 'suave' ? undefined : { background: `var(--color-${l.color})` }} />
                  <span className="truncate">{l.nombre}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={() => setTabla((t) => !t)} aria-pressed={tabla}
          className={`toque ml-auto shrink-0 px-2.5 py-0.5 text-xs ${tabla ? 'bg-acento text-sobre-acento' : 'text-suave hover:text-texto'}`}>
          {tabla ? 'Gráfico' : 'Tabla'}
        </button>
      </div>
      {tabla ? <TablaLineas lineas={lineas} alto={alto} decimales={decimales} /> : <div ref={caja} className={`w-full ${alto}`} />}
    </div>
  )
}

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
