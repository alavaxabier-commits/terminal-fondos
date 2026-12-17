import { echarts, estiloGrafico } from './echarts'
import { useEffect, useRef, useState } from 'react'
import { cifra, html } from '../calculo/formato'
import { token, useCambioTema } from './tema'

/** `fijo`: lleva el nombre en el gráfico (la cartera y la referencia); los demás, un número que se lee en la lista de al lado. */
type Punto = { nombre: string; x: number; y: number; color: string; fijo?: boolean }
/** `positivo`: el eje no baja de 0 (la volatilidad no puede ser negativa). */
export type Eje = { nombre: string; corto: string; pct: boolean; positivo?: boolean }
const VOL: Eje = { nombre: 'Volatilidad (menos es mejor)', corto: 'volatilidad', pct: true, positivo: true }
const RENT: Eje = { nombre: 'Rentabilidad anual', corto: 'rentabilidad', pct: true }

/** Un punto por fondo: por defecto, volatilidad (x) frente a rentabilidad anualizada (y), en %. Colores: tokens del tema. */
export default function Dispersion({ puntos, x = VOL, y = RENT }: { puntos: Punto[]; x?: Eje; y?: Eje }) {
  const caja = useRef<HTMLDivElement>(null)
  const tema = useCambioTema()
  const dibujado = useRef(false)
  const [activo, setActivo] = useState<number | null>(null)
  // Número de cada punto sin nombre fijo: 1, 2, 3… en el orden en que llegan.
  const numeros: (number | null)[] = []
  puntos.reduce((n, p) => (numeros.push(p.fijo ? null : n), p.fijo ? n : n + 1), 1)

  useEffect(() => {
    if (!caja.current) return
    const g = echarts.init(caja.current, undefined, { renderer: 'canvas' })
    const ajusta = () => g.resize()
    addEventListener('resize', ajusta)
    g.on('mouseover', (p) => setActivo(p.seriesIndex ?? null))
    g.on('mouseout', () => setActivo(null))
    return () => { removeEventListener('resize', ajusta); g.dispose() }
  }, [])

  useEffect(() => {
    const g = caja.current && echarts.getInstanceByDom(caja.current)
    if (!g) return
    const [texto, panel] = ['texto', 'panel'].map(token)
    const e = estiloGrafico()
    const eje = ({ nombre, pct, positivo }: Eje, hueco: number) => ({ type: 'value', name: nombre, nameLocation: 'middle', nameGap: hueco, scale: true, boundaryGap: ['8%', '8%'],
      ...(positivo && { min: (v: { min: number; max: number }) => Math.max(0, Math.floor(v.min - (v.max - v.min) * 0.08)) }),
      axisLabel: { formatter: (v: number) => `${cifra(v, Number.isInteger(v) ? 0 : pct ? 1 : 2)}${pct ? ' %' : ''}` }, ...e.eje })
    // Los puntos entran una vez; al cambiar de tema no se repite. Sin animación si el sistema pide menos movimiento.
    const dibujar = !dibujado.current && !matchMedia('(prefers-reduced-motion: reduce)').matches
    if (puntos.length) dibujado.current = true
    g.setOption({
      backgroundColor: 'transparent',
      animation: dibujar, animationDuration: 350, animationEasing: 'cubicOut',
      textStyle: e.texto,
      grid: { left: 64, right: 24, top: 28, bottom: 44 },
      tooltip: { ...e.tooltip,
        formatter: (p: { seriesName: string; value: number[] }) => `${html(p.seriesName)}<br>${y.corto} ${cifra(p.value[1], y.pct ? 1 : 2)}${y.pct ? ' %' : ''} · ${x.corto} ${cifra(p.value[0], x.pct ? 1 : 2)}${x.pct ? ' %' : ''}` },
      xAxis: eje(x, 28),
      yAxis: eje(y, 48),
      aria: { enabled: true },
      // Nombre o número junto a cada punto (dataviz: con más de 3 colores en una dispersión, el color solo no basta) y anillo del fondo del panel.
      // Los nombres largos se pisaban; el número ocupa poco y siempre se ve.
      series: puntos.map((p, i) => ({ name: p.nombre, type: 'scatter', symbolSize: 11, itemStyle: { color: token(p.color), borderColor: panel, borderWidth: 2 },
        emphasis: { scale: 1.6 },
        label: p.fijo ? { show: true, position: 'top', color: texto, fontSize: 12, formatter: () => p.nombre }
          : { show: true, position: 'right', distance: 3, color: texto, fontSize: 11, formatter: () => String(numeros[i]) },
        // Que el nombre no se salga por los lados (un punto junto al borde lo cortaba).
        labelLayout: (l: { labelRect: { x: number; width: number } }) => ({ hideOverlap: !!p.fijo,
          dx: Math.max(0, 4 - l.labelRect.x) + Math.min(0, g.getWidth() - 4 - l.labelRect.x - l.labelRect.width) }), data: [[p.x, p.y]] })),
    }, { notMerge: true })
  }, [puntos, tema, x, y])

  const resalta = (i: number | null) => {
    const g = caja.current && echarts.getInstanceByDom(caja.current)
    g?.dispatchAction({ type: 'downplay' })
    if (i != null) g?.dispatchAction({ type: 'highlight', seriesIndex: i })
    setActivo(i)
  }
  const fmt = (v: number, e: Eje) => `${cifra(v, e.pct ? 1 : 2)}${e.pct ? ' %' : ''}`
  // La lista va al lado (abajo en el móvil) dentro de la misma altura: la tarjeta no crece; si no cabe, se desplaza.
  return (
    <div className="flex h-64 w-full flex-col gap-2 sm:h-72 sm:flex-row sm:gap-4">
      <div ref={caja} className="min-h-0 min-w-0 flex-1" />
      {numeros.some((n) => n != null) && (
        <ol className="max-h-20 shrink-0 overflow-y-auto text-xs sm:max-h-none sm:w-48 sm:py-6" onMouseLeave={() => resalta(null)}>
          {puntos.map((p, i) => numeros[i] != null && (
            <li key={i} onMouseEnter={() => resalta(i)} title={`${p.nombre} · ${y.corto} ${fmt(p.y, y)} · ${x.corto} ${fmt(p.x, x)}`}
              className={`flex items-baseline gap-1.5 rounded px-1 py-0.5 ${activo === i ? 'bg-fondo text-texto' : 'text-suave'}`}>
              <span className="w-4 shrink-0 text-right tabular-nums">{numeros[i]}</span>
              <span className="size-2 shrink-0 self-center rounded-full" style={{ background: `var(--color-${p.color})` }} />
              <span className="min-w-0 truncate">{p.nombre}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
