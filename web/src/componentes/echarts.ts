// Solo las piezas de ECharts que usan Grafico y EnCategoria: el paquete entero pesa casi 1 MB. Si un gráfico usa otra, se registra aquí.
import { LineChart, ScatterChart } from 'echarts/charts'
import { AriaComponent, DataZoomComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, TooltipComponent } from 'echarts/components'
import * as echarts from 'echarts/core'
import { LabelLayout } from 'echarts/features'
import { CanvasRenderer } from 'echarts/renderers'
import { token } from './tema'

echarts.use([LineChart, ScatterChart, AriaComponent, DataZoomComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, TooltipComponent, LabelLayout, CanvasRenderer])
export { echarts }

/** Lo común de todos los gráficos, con los colores del tema actual: texto en gris a 12 px, rejilla tenue, ejes sin línea ni
 *  marcas y la lectura al pasar el ratón con el aspecto de un panel que flota (como los desplegables), colgada de la página para que la `hoja` no la recorte. */
export function estiloGrafico() {
  const [texto, suave, borde, panel] = ['texto', 'suave', 'borde', 'panel'].map(token)
  const fuente = getComputedStyle(document.body).fontFamily
  return {
    texto: { fontFamily: fuente, color: suave, fontSize: 12 },
    tooltip: { appendTo: 'body', backgroundColor: panel, borderColor: borde, borderWidth: 1, borderRadius: 10, padding: [8, 12], textStyle: { color: texto, fontFamily: fuente, fontSize: 12 },
      extraCssText: 'box-shadow:0 12px 32px -12px rgb(0 0 0 / 0.28),0 2px 6px -2px rgb(0 0 0 / 0.12);' },
    eje: { axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: borde, opacity: 0.7 } } },
  }
}
