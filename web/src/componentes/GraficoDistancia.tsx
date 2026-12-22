import { echarts, estiloGrafico } from './echarts'
import { useEffect, useRef } from 'react'
import { cifra } from '../calculo/formato'
import { token, useCambioTema } from './tema'

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const dia = (f: string) => `${+f.slice(8, 10)} ${MESES[+f.slice(5, 7) - 1]} ${f.slice(0, 4)}`

/** Fondo frente a su referencia en base 100 (semanal), la referencia a trazos; `color`, el token de la línea del fondo. Llena la caja que lo contiene, que tiene que
 *  tener posición (su alto lo pone la fila de la ficha). Al pasar el ratón, la fecha, las dos cifras y la distancia. */
export default function GraficoDistancia({ fechas, fondo, ref, nombreRef, color = 'acento' }: { fechas: string[]; fondo: number[]; ref: number[]; nombreRef: string; color?: string }) {
  const caja = useRef<HTMLDivElement>(null)
  const tema = useCambioTema()

  useEffect(() => {
    const el = caja.current!
    const g = echarts.init(el, undefined, { renderer: 'canvas' })
    const mira = new ResizeObserver(() => g.resize()) // el alto cambia con la fila (al cambiar de fondo o al cargar las fuentes)
    mira.observe(el)
    return () => { mira.disconnect(); g.dispose() }
  }, [])

  useEffect(() => {
    const g = caja.current && echarts.getInstanceByDom(caja.current)
    if (!g) return
    const [suave, gris, tinta, sube, baja] = ['suave', 'gris', color, 'sube', 'baja'].map(token)
    const e = estiloGrafico()
    const conRef = ref.length === fondo.length
    // en el eje, el año donde empieza; a un año, también los trimestres
    const corto = fechas.length < 70
    const marca = (i: number) => {
      if (i === 0) return ''
      const [a, b] = [fechas[i - 1], fechas[i]]
      if (a.slice(0, 4) !== b.slice(0, 4)) return b.slice(0, 4)
      return corto && a.slice(5, 7) !== b.slice(5, 7) && +b.slice(5, 7) % 3 === 1 ? MESES[+b.slice(5, 7) - 1] : ''
    }
    g.setOption({
      backgroundColor: 'transparent', animation: false,
      textStyle: e.texto,
      aria: { enabled: true, label: { description: `${nombreRef ? `Fondo frente a ${nombreRef}` : 'Fondo'} en base 100, del ${dia(fechas[0])} al ${dia(fechas.at(-1)!)}` } },
      grid: { left: 36, right: 8, top: 8, bottom: 22 },
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: suave, width: 1 } },
        ...e.tooltip,
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0].dataIndex, d = conRef ? fondo[i] - ref[i] : null
          return `<b>${dia(fechas[i])}</b><br>Fondo ${cifra(fondo[i], 1)}${conRef ? ` · ${nombreRef} ${cifra(ref[i], 1)}` : ''}`
            + (d == null ? '' : `<br><span style="color:${d >= 0 ? sube : baja}">${d >= 0 ? '+' : ''}${cifra(d, 1)} puntos</span>`)
        },
      },
      xAxis: {
        type: 'category', data: fechas, boundaryGap: false, axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { interval: (i: number) => !!marca(i), formatter: (_: string, i: number) => marca(i), fontSize: 12 },
      },
      yAxis: { type: 'value', scale: true, splitNumber: 4, ...e.eje, axisLabel: { fontSize: 12 } },
      series: [
        ...(conRef ? [
          { name: nombreRef, type: 'line', data: ref, symbol: 'none', lineStyle: { width: 1.75, type: [5, 4], color: gris }, itemStyle: { color: gris } },
        ] : []),
        { name: 'Fondo', type: 'line', data: fondo, symbol: 'none', lineStyle: { width: 3, color: tinta }, itemStyle: { color: tinta },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: `${tinta}3d` }, { offset: 1, color: `${tinta}00` }]) } },
      ],
    }, { notMerge: true })
  }, [fechas, fondo, ref, nombreRef, color, tema])

  return <div ref={caja} className="absolute inset-0" />
}
