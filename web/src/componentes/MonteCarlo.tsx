import { useEffect, useMemo, useRef, useState } from 'react'
import { anualDe, conRentabilidad, montecarlo, rendMensuales } from '../calculo/cartera'
import { cifra, pct } from '../calculo/formato'
import type { Punto } from '../calculo/series'
import { echarts, estiloGrafico } from './echarts'
import { Selector } from './EnCategoria'
import Tarjeta from './Tarjeta'
import { token, useCambioTema } from './tema'

const HORIZONTES = [5, 10, 20]
const PLAZOS = [1, 3, 5, 10, 20]
const MIN_MESES = 36
const PRUDENTE = 5 // % al año del segundo supuesto, o dos puntos menos de lo que ha rendido si es menos
const CADA = [[1, 'mes'], [3, 'trimestre'], [6, 'semestre'], [12, 'año']] as const
const anual = (v: number) => cifra(v, Number.isInteger(v) ? 0 : 1)
const euros = (v: number) => `${cifra(v, 0)} €`
const control = 'border border-gris bg-panel px-2 py-1 text-texto outline-none focus:border-foco'
type Futuro = ReturnType<typeof montecarlo>

/** Campo numérico: guarda lo escrito tal cual, para poder teclear «-» o borrar; vacío cuenta como 0. Al salir, enseña el valor que vale. */
export function Campo({ etiqueta, unidad, valor, cambiar, min, max = Infinity, ancho = 'w-16', ayuda }: { etiqueta: string; unidad?: string; valor: number; cambiar: (v: number) => void; min?: number; max?: number; ancho?: string; ayuda?: string }) {
  const [texto, setTexto] = useState(String(valor))
  return (
    <label className="flex items-center gap-1.5 text-sm" title={ayuda}>
      <span>{etiqueta}</span>
      <input type="number" min={min} max={isFinite(max) ? max : undefined} step="any" inputMode="decimal" value={texto} className={`${control} ${ancho} text-right`}
        onChange={(e) => { setTexto(e.target.value); cambiar(Math.min(max, Math.max(min ?? -50, Number(e.target.value) || 0))) }} onBlur={() => setTexto(String(valor))} />
      {unidad && <span className="text-suave">{unidad}</span>}
    </label>
  )
}

/** Futuros posibles de una cartera o un plan, con un capital inicial y aportaciones, armados con tramos de un año de su
 *  propia historia: si rinde lo mismo que en ella (o lo que se escriba) y, para no fiarse de unos años buenos, si rinde menos.
 *  `de`: los valores de un plan, que se escriben y se guardan en su pantalla: aquí no se vuelven a pedir. `lateral`: lo que va a su derecha. */
export default function MonteCarlo({ sim, de, lateral }: { sim: Punto[]; de?: { anos: number; inicial: number; aporte: number }; lateral?: React.ReactNode }) {
  const [suyo, setSuyo] = useState({ anos: 10, inicial: 10000, aporte: 0 })
  const { anos, inicial, aporte } = de ?? suyo
  const pon = (x: Partial<typeof suyo>) => setSuyo((s) => ({ ...s, ...x }))
  const [cada, setCada] = useState(1)
  const [subida, setSubida] = useState(0) // % al año que sube la aportación (p. ej. con la inflación)
  const rends = useMemo(() => rendMensuales(sim), [sim])
  const historia = rends.length ? Math.round(anualDe(rends) * 1000) / 10 : 0
  const [rinde, setRinde] = useState<number | null>(null) // null: lo de su historia
  const [prudente, setPrudente] = useState<number | null>(null)
  const alto = rinde ?? historia, bajo = prudente ?? Math.min(PRUDENTE, Math.round((historia - 2) * 10) / 10)
  const conDe = (xs: number[]) => [...new Set([...xs, ...(de ? [de.anos] : [])])].sort((a, b) => a - b)
  const horizontes = conDe(HORIZONTES), plazos = conDe(PLAZOS)
  const meses = plazos.at(-1)! * 12 // siempre hasta el plazo más largo: así el gráfico y la tabla salen de los mismos futuros
  const [r, r2] = useMemo(() => {
    if (rends.length < MIN_MESES) return [null, null]
    const aportes = Array.from({ length: meses }, (_, m) => (m % cada === 0 ? aporte * (1 + subida / 100) ** Math.floor(m / 12) : 0))
    return [alto, bajo].map((x) => montecarlo(conRentabilidad(rends, x / 100), meses, { inicial, aportes }))
  }, [rends, meses, inicial, aporte, cada, subida, alto, bajo])

  const supuestos = (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {aporte > 0 && <Campo etiqueta={de ? 'La aportación sube' : 'Sube'} unidad="% al año" valor={subida} cambiar={setSubida} min={0} ayuda="Aumenta la aportación cada 12 meses (p. ej. con la inflación)" />}
      <Campo key={`h${historia}`} etiqueta="Rinde" unidad="% al año" valor={alto} cambiar={setRinde} ayuda={`Su historia: ${anual(historia)} % al año`} />
      <Campo key={`p${historia}`} etiqueta="o, si va peor," unidad="%" valor={bajo} cambiar={setPrudente} />
    </span>
  )
  const cuerpo = !r || !r2 ? <p className="text-suave">Hacen falta al menos {MIN_MESES} meses de historia para simular (hay {rends.length}).</p> : (() => {
    const m = anos * 12, puesto = r.aportado[m]
    const cifras = [['Normal', r.bandas[m][2]], ['Malo · 1 de cada 20', r.bandas[m][0]], [`Normal, si rinde el ${anual(bajo)} %`, r2.bandas[m][2]], [`Malo, si rinde el ${anual(bajo)} %`, r2.bandas[m][0]]] as const
    let v = 1, techo = 1, caida = 0
    for (const x of rends) { v *= 1 + x; techo = Math.max(techo, v); caida = Math.min(caida, v / techo - 1) }
    return (
      <>
        {!de && <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Campo etiqueta="Inicial" unidad="€" valor={inicial} cambiar={(v) => pon({ inicial: v })} min={0} ancho="w-24" />
          <span className="flex items-center gap-1.5 text-sm">
            <Campo etiqueta="Aportación" unidad="€ cada" valor={aporte} cambiar={(v) => pon({ aporte: v })} min={0} ancho="w-20" ayuda="Cada aportación entra al empezar su mes" />
            <select value={cada} onChange={(e) => setCada(+e.target.value)} aria-label="Cada cuánto se aporta" className={control}>
              {CADA.map(([n, t]) => <option key={n} value={n}>{t}</option>)}
            </select>
          </span>
          {supuestos}
        </div>}
        {!de && <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          {cifras.map(([t, x], i) => (
            <div key={t} className="border-t border-borde pt-1.5">
              <dt className={`text-xs ${i > 1 ? 'text-aviso' : 'text-suave'}`}>{t}</dt>
              <dd className="cifra tabular text-xl">{euros(x)}{puesto > 0 && <span className="ml-1.5 text-sm font-normal text-suave">{pct(x / puesto - 1, 0)}</span>}</dd>
            </div>
          ))}
        </dl>}
        <Abanico bajito={!!de} r={r} r2={r2} meses={m} desde={sim.at(-1)!.fecha} bajo={bajo} />
        {de ? <p className="mt-1 text-xs text-suave">Banda oscura: la mitad de los futuros; clara: nueve de cada diez. {puesto !== inicial && `Con ${euros(puesto)} aportados en total. `}Hechos con sus {rends.length} meses de historia, sin descontar la inflación.</p> : <p className="mt-1 text-xs text-suave">
          2.000 futuros en euros{puesto !== inicial && `, con ${euros(puesto)} aportados en total`}, hechos con tramos de 12 meses de sus {rends.length} meses de historia, que rindió el {anual(historia)} % al
          año y no cayó más del {pct(-caida, 0, false)} (cierres de mes). Banda oscura: la mitad de los futuros; clara: nueve de cada diez. Sin descontar la inflación.
        </p>}
      </>
    )
  })()

  return (
    <div className={`grid grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-6 ${lateral || de ? '@min-[58rem]:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]' : ''}`}>
      <Tarjeta titulo="Cuánto puede valer" className="flex flex-col" extra={r && (de ? supuestos : <Selector etiqueta="Horizonte de la simulación" opciones={horizontes.map((n) => [String(n), `${n} años`])} valor={String(anos)} cambiar={(v) => pon({ anos: +v })} />)}>
        {cuerpo}
      </Tarjeta>
      <div className={`grid min-w-0 gap-2.5 ${de ? '' : 'content-start'}`}>
        {lateral}
        {r && r2 && (
          <Tarjeta titulo="Riesgo de ir perdiendo" extra={<span className="text-xs text-suave">tener menos de lo aportado</span>}>
            <table className="w-full text-right text-sm tabular">
              <thead><tr className="text-xs text-suave">
                <th scope="col" className="pb-1.5 text-left font-normal">Al cabo de</th>
                <th scope="col" className="font-normal">si rinde el {anual(alto)} %</th><th scope="col" className="font-normal text-aviso">si rinde el {anual(bajo)} %</th>
              </tr></thead>
              <tbody>
                {plazos.map((n) => (
                  <tr key={n} className="border-t border-borde">
                    <th scope="row" className="py-1 text-left font-semibold">{n} {n === 1 ? 'año' : 'años'}</th>
                    {[r, r2].map((x, i) => <td key={i}>{x.perdida[n * 12] < 0.005 ? 'casi 0' : pct(x.perdida[n * 12], 0, false)}</td>)}
                  </tr>
                ))}
                {de && ([[`Normal a ${anos} años`, 2], ['Malo, 1 de cada 20', 0]] as const).map(([t, k]) => (
                  <tr key={t} className="border-t border-borde" title={`A ${anos} años`}>
                    <th scope="row" className="py-1 text-left font-semibold">{t}</th>
                    {[r, r2].map((x, i) => <td key={i} className="font-bold">{euros(x.bandas[anos * 12][k])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </Tarjeta>
        )}
      </div>
    </div>
  )
}

/** Los futuros como un abanico: la mitad central y nueve de cada diez, el normal en línea gruesa y, de puntos, el normal si rinde menos. */
function Abanico({ r, r2, meses, desde, bajo, bajito }: { bajito: boolean; r: Futuro; r2: Futuro; meses: number; desde: string; bajo: number }) {
  const caja = useRef<HTMLDivElement>(null)
  const tema = useCambioTema()
  const [estrecho, setEstrecho] = useState(false)
  useEffect(() => {
    const g = echarts.init(caja.current!, undefined, { renderer: 'canvas' })
    const o = new ResizeObserver(() => { g.resize(); setEstrecho(caja.current!.clientWidth < 520) }) // también crece con la columna de al lado
    o.observe(caja.current!)
    return () => { o.disconnect(); g.dispose() }
  }, [])
  useEffect(() => {
    const g = echarts.getInstanceByDom(caja.current!)
    if (!g) return
    const [texto, suave, acento, aviso] = ['texto', 'suave', 'acento', 'aviso'].map(token)
    const e = estiloGrafico()
    const inicio = new Date(desde + 'T00:00:00Z')
    const fechas = Array.from({ length: meses + 1 }, (_, m) => new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() + m, 1)).toISOString().slice(0, 10))
    const datos = (de: (m: number) => number) => fechas.map((f, m) => [f, Math.round(de(m))])
    const p = (k: number) => (m: number) => r.bandas[m][k]
    const oculta = { type: 'line', showSymbol: false, silent: true, lineStyle: { width: 0 } }
    const banda = (id: string, a: number, b: number, alfa: string) => [
      { ...oculta, stack: id, data: datos(p(a)) },
      { ...oculta, stack: id, areaStyle: { color: `${acento}${alfa}` }, data: datos((m) => p(b)(m) - p(a)(m)) },
    ]
    const linea = (nombre: string, color: string, estilo: object, de: (m: number) => number, fuerte = false) => ({
      name: nombre, type: 'line', showSymbol: false, silent: true, lineStyle: { color, ...estilo }, itemStyle: { color },
      endLabel: { show: true, color, fontSize: 12, fontWeight: fuerte ? 700 : 400, formatter: (x: { value: [string, number] }) => `${euros(x.value[1])}${estrecho ? '' : ` ${nombre}`}` },
      labelLayout: { moveOverlap: 'shiftY' }, data: datos(de),
    })
    const peor = `Normal al ${anual(bajo)} %`
    g.setOption({
      backgroundColor: 'transparent', animation: false, textStyle: e.texto, aria: { enabled: true, label: { description: `Futuros de la cartera a ${meses / 12} años: normal ${euros(r.bandas[meses][2])}, malo ${euros(r.bandas[meses][0])}, muy bueno ${euros(r.bandas[meses][4])}; normal si rinde el ${anual(bajo)} %, ${euros(r2.bandas[meses][2])}` } },
      grid: { left: 12, right: estrecho ? 68 : 156, top: 12, bottom: 8, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: suave, width: 1 } }, ...e.tooltip,
        formatter: (xs: { dataIndex: number }[]) => {
          const m = xs[0].dataIndex
          return [`${fechas[m].slice(5, 7)}/${fechas[m].slice(0, 4)}`, ...([['Muy bueno', r.bandas[m][4]], ['Normal', r.bandas[m][2]], ['Malo', r.bandas[m][0]], [peor, r2.bandas[m][2]], ['Aportado', r.aportado[m]]] as const).map(([t, v]) => `${t}: <b>${euros(v)}</b>`)].join('<br>')
        } },
      xAxis: { type: 'time', ...e.eje, axisLabel: { hideOverlap: true, formatter: '{yyyy}' }, minInterval: 365 * 864e5, splitLine: { show: false } },
      yAxis: { type: 'value', scale: true, ...e.eje, axisLabel: { formatter: (v: number) => v.toLocaleString('es-ES') } },
      series: [
        ...banda('ancha', 0, 4, '1f'), ...banda('media', 1, 3, '33'),
        { ...oculta, lineStyle: { width: 1, color: suave }, data: datos((m) => r.aportado[m]) },
        linea('Muy bueno', suave, { width: 0 }, p(4)),
        linea('Normal', texto, { width: 2.5 }, p(2), true),
        linea('Malo', suave, { width: 0 }, p(0)),
        linea(peor, aviso, { width: 2, type: 'dashed' }, (m) => r2.bandas[m][2], true),
      ],
    }, { notMerge: true })
  }, [r, r2, meses, desde, bajo, tema, estrecho])
  return <div className={`relative mt-2 flex-1 ${bajito ? 'min-h-56' : 'min-h-64 sm:min-h-72'}`}><div ref={caja} className="absolute inset-0" /></div>
}
