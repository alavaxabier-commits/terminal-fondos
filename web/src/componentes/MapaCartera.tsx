import { useRef, useState } from 'react'
import { rendMensuales, repartoMeses, type CalculoCartera } from '../calculo/cartera'
import { cifra, fecha, pct } from '../calculo/formato'
import { CRISIS } from '../calculo/metricas'
import type { Punto } from '../calculo/series'
import { FILAS, GRUPOS } from '../pantallas/Ficha'
import Caidas from './Caidas'
import Dispersion from './Dispersion'
import { Selector } from './EnCategoria'
import { corto, meses } from './EstadisticasCartera'
import Moviles from './Moviles'
import Tarjeta from './Tarjeta'

const PLAZOS = [['1a', '1 año'], ['3a', '3 años'], ['5a', '5 años'], ['10a', '10 años']] as const
// Como en nucleo/metricas.py: dónde menos es mejor y qué no tiene mejor ni peor.
const MENOS = new Set(['volatilidad', 'volatilidad_mensual', 'tracking_error', 'captura_bajista'])
const NEUTRAS = new Set(['beta', 'acumulada', 'r2'])
const etiqueta = (k: string) => FILAS.find(([x]) => x === k)!

/** Mejor (1), parecida (0) o peor (−1) que la referencia: parecida si la diferencia no llega al 5 % de la cifra de la referencia. */
export function frente(k: string, c: number, r: number | null | undefined): 1 | 0 | -1 | null {
  if (r == null || NEUTRAS.has(k)) return null
  const d = MENOS.has(k) ? r - c : c - r
  return Math.abs(d) < Math.abs(r) * 0.05 ? 0 : d > 0 ? 1 : -1
}
// Frente a la referencia: celda verde azulado y ▲ si es mejor, coral y ▼ si es peor (encima, texto normal, como en la ficha).
const marcaRef = (f: 1 | 0 | -1 | null) => (f == null || f === 0 ? ['text-suave', '', 'bg-panel'] : f > 0 ? ['font-semibold', '▲ ', 'bg-tinte-sube'] : ['font-semibold', '▼ ', 'bg-tinte-baja'])

type FondoMapa = { isin: string; nombre: string; peso: number; metricas: Map<string, number> | undefined }

type Linea = { nombre: string; serie: Punto[]; color: string }

/** Pestaña Métricas de la cartera, como la de la ficha pero frente a su referencia y a sus propios fondos: con un plazo, la
 *  dispersión rentabilidad/volatilidad y su lectura; cada cifra en un mapa métrica × plazo (al pulsar una, debajo, la cartera,
 *  la referencia y sus fondos en una misma escala); rentabilidad móvil y caídas; las crisis, también fondo a fondo, y los meses
 *  buenos y malos. `lineas`: la cartera y su referencia (las series enteras), `sim`: el valor simulado. */
export default function MetricasCartera({ calc, fondos, lineas, sim, textoRef }: { calc: CalculoCartera; fondos: FondoMapa[]; lineas: Linea[]; sim: Punto[]; textoRef: string }) {
  const m = calc.metricas
  const plazos = PLAZOS.filter(([v]) => m[v])
  const [plazo, setPlazo] = useState<string>(plazos.some(([v]) => v === '3a') ? '3a' : plazos[0]?.[0] ?? '1a')
  if (!plazos.length) return <p className="text-suave">Sin historia suficiente para las métricas (hace falta al menos un año).</p>
  const v = ['10a', '5a', '3a', '1a'].find((x) => m[x]?.max_caida != null)
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-suave">Frente a su referencia ({textoRef}) y a sus {fondos.length} fondos. Simulada del {fecha(calc.desde)} al {fecha(calc.hasta)}.</p>
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-suave">Plazo</span>
          <Selector opciones={plazos.map(([x]) => [x, x.toUpperCase()])} valor={plazo} cambiar={setPlazo} etiqueta="Plazo de las métricas" />
        </div>
      </div>
      <Riesgo calc={calc} fondos={fondos} plazo={plazo} />
      {/* En pantallas anchas, a la derecha de la tabla lo que cabe estrecho; si no, debajo. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 xl:grid-cols-[52rem_minmax(0,1fr)]">
        <Tarjeta titulo="Cada cifra frente a la referencia">
          <Mapa calc={calc} fondos={fondos} elegirPlazo={setPlazo} />
        </Tarjeta>
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-6 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)]">
          <Tarjeta titulo="Rentabilidad móvil"><Moviles lineas={lineas} /></Tarjeta>
          {sim.length > 1 && <Caidas lineas={lineas} peor={v ? m[v].max_caida : null} recupera={m['10a']?.recuperacion_semanas} ventana={v} />}
          <Meses sim={sim} />
        </div>
      </div>
      <CrisisFondos calc={calc} fondos={fondos} />
    </div>
  )
}

// Lo que puede ir en cada eje de la dispersión: nombre del eje, cómo se lee y qué fondo sale mejor y peor (`alto`: más es mejor).
const EJES = {
  rentabilidad: { eje: { nombre: 'Rentabilidad anual', corto: 'rentabilidad', pct: true }, fmt: (v: number) => pct(v), mejor: 'El más rentable', peor: 'el menos', alto: true },
  volatilidad: { eje: { nombre: 'Volatilidad (menos es mejor)', corto: 'volatilidad', pct: true }, fmt: (v: number) => pct(v, 1, false), mejor: 'El más estable', peor: 'el que más se mueve', alto: false },
  max_caida: { eje: { nombre: 'Caída máxima (más cerca de 0, mejor)', corto: 'caída máxima', pct: true }, fmt: (v: number) => pct(v), mejor: 'El que menos cayó', peor: 'el que más', alto: true },
  sharpe: { eje: { nombre: 'Sharpe', corto: 'Sharpe', pct: false }, fmt: (v: number) => cifra(v), mejor: 'El de mejor Sharpe', peor: 'el de peor', alto: true },
}
type Clave = keyof typeof EJES
const CRUCES: [Clave, Clave, string][] = [['rentabilidad', 'volatilidad', 'Rentab. / volatilidad'], ['rentabilidad', 'max_caida', 'Rentab. / caída'], ['sharpe', 'max_caida', 'Sharpe / caída']]

/** Dispersión del plazo con la cartera, la referencia y los fondos (rentabilidad, Sharpe, volatilidad y caída, cruzadas de
 *  dos en dos, como en la ficha) y su lectura al lado. */
function Riesgo({ calc, fondos, plazo }: { calc: CalculoCartera; fondos: FondoMapa[]; plazo: string }) {
  const [cruce, setCruce] = useState(0)
  const [ky, kx] = CRUCES[cruce], ex = EJES[kx], ey = EJES[ky]
  const c = calc.metricas[plazo], r = calc.referencia?.[plazo]
  const deFondos = fondos.map((f) => ({ ...f, y: f.metricas?.get(`${plazo}|${ky}`), x: f.metricas?.get(`${plazo}|${kx}`) }))
    .filter((f): f is FondoMapa & { x: number; y: number } => f.x != null && f.y != null)
  const a = (v: number, e: { eje: { pct: boolean } }) => (e.eje.pct ? v * 100 : v)
  // la cartera y la referencia primero: si los nombres se pisan, se quedan los suyos
  const puntos = [
    ...(c?.[kx] != null && c[ky] != null ? [{ nombre: 'Cartera', x: a(c[kx], ex), y: a(c[ky], ey), color: 'acento' }] : []),
    ...(r?.[kx] != null && r[ky] != null ? [{ nombre: 'Referencia', x: a(r[kx], ex), y: a(r[ky], ey), color: 'texto' }] : []),
    ...deFondos.map((f) => ({ nombre: corto(f.nombre), x: a(f.x, ex), y: a(f.y, ey), color: 'gris' })),
  ]
  // la media de los fondos con sus pesos: lo que daría la cartera si sus fondos se movieran a la vez
  const vols = fondos.map((f) => f.metricas?.get(`${plazo}|volatilidad`)), total = fondos.reduce((s, f) => s + f.peso, 0) || 1
  const volMedia = vols.every((v) => v != null) && fondos.length ? fondos.reduce((s, f, i) => s + (f.peso * vols[i]!) / total, 0) : null
  const extremos = (k: 'x' | 'y', e: (typeof EJES)[Clave]) => {
    const o = [...deFondos].sort((p, q) => (e.alto ? q[k] - p[k] : p[k] - q[k]))
    return o.length > 1 && <li key={k}>{e.mejor}, {corto(o[0].nombre)} ({e.fmt(o[0][k])}); {e.peor}, {corto(o.at(-1)!.nombre)} ({e.fmt(o.at(-1)![k])}).</li>
  }
  return (
    <Tarjeta titulo={`Rentabilidad y riesgo · ${PLAZOS.find(([x]) => x === plazo)?.[1]}`}
      extra={<Selector opciones={CRUCES.map(([, , t], i) => [String(i), t])} valor={String(cruce)} cambiar={(v) => setCruce(Number(v))} etiqueta="Qué se cruza en el gráfico" />}>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {puntos.length ? <Dispersion puntos={puntos} x={ex.eje} y={ey.eje} /> : <p className="text-suave">Sin cifras a este plazo.</p>}
        <ul className="space-y-2 text-[13px]">
          {c?.[ky] != null && c[kx] != null && (
            <li><strong>La cartera</strong>: {ey.eje.corto} {ey.fmt(c[ky])} y {ex.eje.corto} {ex.fmt(c[kx])}
              {r?.[ky] != null && r[kx] != null && <>; la referencia, {ey.fmt(r[ky])} y {ex.fmt(r[kx])}</>}.</li>
          )}
          {volMedia != null && c?.volatilidad != null && (
            <li>La volatilidad media de sus fondos, con sus pesos, es {pct(volMedia, 1, false)}: diversificar quita
              {' '}<strong>{cifra((volMedia - c.volatilidad) * 100, 1)} puntos</strong>.</li>
          )}
          {extremos('y', ey)}
          {extremos('x', ex)}
          {deFondos.length < fondos.length && <li className="text-suave">Los fondos sin historia a este plazo no salen.</li>}
        </ul>
      </div>
    </Tarjeta>
  )
}

/** Métrica × plazo con la cifra de la cartera y la de su referencia (el color dice si es mejor o peor); al lado, la cifra
 *  elegida con la cartera, la referencia y cada fondo; al pulsar una, el plazo de arriba pasa a ser el suyo. */
function Mapa({ calc, fondos, elegirPlazo }: { calc: CalculoCartera; fondos: FondoMapa[]; elegirPlazo: (v: string) => void }) {
  const m = calc.metricas, ref = calc.referencia ?? {}
  const filas = GRUPOS.map(([grupo, ayuda, claves]) => ({ grupo, ayuda, claves: claves.filter(([k]) => FILAS.some(([x]) => x === k) && PLAZOS.some(([v]) => m[v]?.[k] != null)) }))
    .filter((g) => g.claves.length)
  const [sel, setSel] = useState(m['3a']?.volatilidad != null ? '3a|volatilidad' : `${PLAZOS.find(([v]) => m[v])?.[0] ?? '1a'}|rentabilidad`)
  const panel = useRef<HTMLElement>(null)
  const elegir = (k: string) => {
    setSel(k)
    if (sel !== k) elegirPlazo(k.split('|')[0])
    if (matchMedia('(max-width: 1023px)').matches) panel.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const totales = PLAZOS.map(([v]) => {
    const fs = filas.flatMap((g) => g.claves.map(([k]) => (m[v]?.[k] == null ? null : frente(k, m[v][k], ref[v]?.[k])))).filter((x) => x != null)
    return { mejor: fs.filter((x) => x > 0).length, peor: fs.filter((x) => x < 0).length, hay: !!m[v] }
  })
  const fila = 'grid grid-cols-[minmax(0,7.5rem)_repeat(4,minmax(0,1fr))] gap-[3px] sm:grid-cols-[13rem_repeat(4,minmax(0,9.5rem))]'
  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-suave">
        <li><i aria-hidden="true" className="mr-1.5 inline-block h-3 w-3 bg-tinte-sube align-[-2px]" />▲ mejor que la referencia</li>
        <li><i aria-hidden="true" className="mr-1.5 inline-block h-3 w-3 bg-panel ring-1 ring-borde align-[-2px]" />parecida (menos de un 5 % de diferencia)</li>
        <li><i aria-hidden="true" className="mr-1.5 inline-block h-3 w-3 bg-tinte-baja align-[-2px]" />▼ peor</li>
        <li>· pulsa una cifra: al lado, la cartera, la referencia y sus fondos</li>
      </ul>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,52rem)_22rem]">
      <div className="flex flex-col gap-[3px]">
          <div className={`${fila} sticky top-(--alto-cabecera,48px) z-[5] bg-fondo py-1.5`}>
            <span className="rotulo">Métrica</span>
            {PLAZOS.map(([v, t]) => <span key={v} className="rotulo text-center">{t}</span>)}
          </div>
          {filas.map((g) => (
            <section key={g.grupo} aria-label={g.grupo} className="flex flex-col gap-[3px]">
              <h3 className="mt-3 mb-1 flex items-baseline justify-between gap-3 border-b-2 border-regla pb-1">
                <span className="estrecha text-[15px] font-bold uppercase tracking-[0.02em]">{g.grupo}</span>
                <span className="hidden text-[12px] text-suave sm:inline">{g.ayuda}</span>
              </h3>
              {g.claves.map(([k]) => (
                <div key={k} className={fila}>
                  <span className="self-center pr-2 text-[13px] leading-tight">{etiqueta(k)[1]}</span>
                  {PLAZOS.map(([v, t]) => {
                    const c = m[v]?.[k], r = ref[v]?.[k], clave = `${v}|${k}`, fmt = etiqueta(k)[2]
                    if (c == null) return <span key={v} className="rayado grid min-h-11 place-items-center text-[11px] text-suave">{m[v] ? '—' : 'sin historia común'}</span>
                    return (
                      <button key={v} onClick={() => elegir(clave)} aria-pressed={sel === clave} aria-controls="detalle-cartera"
                        aria-label={`${etiqueta(k)[1]}, ${t}: cartera ${fmt(c)}${r == null ? '' : `, referencia ${fmt(r)}`}`}
                        className={`flex min-h-11 flex-col items-end justify-center px-1.5 py-1 text-right sm:flex-row sm:items-baseline sm:justify-end sm:gap-2 sm:px-2 ${marcaRef(frente(k, c, r))[2]} ${sel === clave ? 'outline-2 -outline-offset-2 outline-texto' : 'hover:outline-2 hover:-outline-offset-2 hover:outline-gris'}`}>
                        <span className="estrecha text-[13px] font-bold whitespace-nowrap sm:text-[17px]">{fmt(c)}</span>
                        {r != null && <span className={`text-[11px] whitespace-nowrap ${marcaRef(frente(k, c, r))[0]}`}><span aria-hidden="true">{marcaRef(frente(k, c, r))[1]}</span>ref. {fmt(r)}</span>}
                      </button>
                    )
                  })}
                </div>
              ))}
            </section>
          ))}
          <div className={`${fila} mt-2 border-t border-borde pt-1.5 text-[12px] text-suave`}>
            <span>Mejor · peor que la ref.</span>
            {totales.map((t, i) => <span key={i} className="text-center tabular">{t.hay ? <><span className="text-sube">{t.mejor}</span> · <span className="text-baja">{t.peor}</span></> : '—'}</span>)}
          </div>
      </div>
      <Detalle refPanel={panel} clave={sel} calc={calc} fondos={fondos} />
      </div>
    </div>
  )
}

/** La cifra elegida: la cartera, la referencia y sus fondos en una misma escala; a la derecha de la tabla, fija al bajar; en el móvil, encima. */
function Detalle({ refPanel, clave, calc, fondos }: { refPanel: React.RefObject<HTMLElement | null>; clave: string; calc: CalculoCartera; fondos: FondoMapa[] }) {
  const [v, k] = clave.split('|'), c = calc.metricas[v]?.[k]
  if (c == null) return null
  const [, nombre, fmt] = etiqueta(k), r = calc.referencia?.[v]?.[k], f = frente(k, c, r), inv = MENOS.has(k), neutra = NEUTRAS.has(k)
  const total = fondos.reduce((s, x) => s + x.peso, 0) || 1
  const deFondos = fondos.map((x, i) => ({ ...x, n: i + 1, v: x.metricas?.get(clave) })).filter((x): x is FondoMapa & { n: number; v: number } => x.v != null)
  const todos = [c, ...(r == null ? [] : [r]), ...deFondos.map((x) => x.v)]
  let lo = Math.min(...todos), hi = Math.max(...todos)
  const pad = (hi - lo) * 0.05 || Math.abs(hi) * 0.05 || 1; lo -= pad; hi += pad
  const pos = (x: number) => { const t = (x - lo) / (hi - lo); return `${((inv ? 1 - t : t) * 100).toFixed(2)}%` }
  // fondos casi en el mismo sitio: se escalonan hacia arriba para que se lean (como mucho dos pisos; la lista de abajo da las cifras)
  const nivel = new Map<number, number>()
  let ult: number | null = null, n = 0
  for (const x of [...deFondos].sort((a, b) => a.v - b.v)) { n = ult != null && Math.abs(x.v - ult) / (hi - lo) < 0.05 ? Math.min(n + 1, 2) : 0; nivel.set(x.n, n); ult = x.v }
  const orden = [...deFondos].sort((a, b) => (inv ? a.v - b.v : b.v - a.v))
  return (
    <aside ref={refPanel} id="detalle-cartera" aria-live="polite" className="order-first flex flex-col gap-3 border border-borde bg-panel p-4 lg:sticky lg:top-[calc(var(--alto-cabecera,48px)+1rem)] lg:order-none">
      <div>
      <p className="text-[12px] text-suave">{PLAZOS.find(([x]) => x === v)?.[1]}</p>
      <h3 className="estrecha text-[17px] font-bold uppercase tracking-[0.02em]">{nombre}</h3>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3">
        <span className="cifra text-[34px] leading-none">{fmt(c)}</span>
        <span className={`text-[13px] font-semibold ${f == null ? 'text-suave' : f > 0 ? 'text-sube' : f < 0 ? 'text-baja' : 'text-suave'}`}>
          {r == null ? 'sin referencia' : `${f == null ? 'frente a' : f > 0 ? 'mejor que' : f < 0 ? 'peor que' : 'parecida a'} la referencia (${fmt(r)})`}
        </span>
      </div>
      <div aria-hidden="true" className="relative mx-1.5 mt-8 h-14">
        <span className="absolute inset-x-0 top-[38px] h-0.5 bg-borde" />
        {deFondos.map((x) => (
          <span key={x.isin}>
            <span className="mueve absolute top-[18px] h-5 w-px bg-gris" style={{ left: pos(x.v) }} />
            <span className="mueve absolute -ml-[9px] grid h-[18px] w-[18px] place-items-center rounded-full border-[1.5px] border-gris bg-panel text-[10px] font-bold text-suave" style={{ left: pos(x.v), top: -nivel.get(x.n)! * 14 }}>{x.n}</span>
          </span>
        ))}
        {r != null && <span className="mueve absolute top-[26px] -ml-px h-[26px] w-0.5 bg-texto" style={{ left: pos(r) }} />}
        <span className="mueve absolute top-[31px] -ml-2 h-4 w-4 rounded-full bg-acento shadow-[0_0_0_2px_var(--color-panel)]" style={{ left: pos(c) }} />
      </div>
      <div className="flex justify-between gap-2 text-[11px] text-suave">
        <span>{neutra ? 'menos' : 'peor'}</span><span>{neutra ? 'más' : 'mejor'}</span>
      </div>
      <p className="text-[11px] text-suave">● cartera · ┃ referencia · números: sus fondos</p>
      </div>
      <div>
      <ol className="text-[13px]">
        {orden.map((x) => (
          <li key={x.isin} className="grid grid-cols-[1.4rem_minmax(0,1fr)_auto_auto] items-baseline gap-2 border-t border-borde/60 py-1">
            <span className="grid h-[18px] w-[18px] place-items-center rounded-full border-[1.5px] border-gris text-[10px] font-bold text-suave">{x.n}</span>
            <a href={`#/fondo/${x.isin}`} className="truncate hover:text-acento">{x.nombre}</a>
            <span className="text-[12px] text-suave tabular">{Math.round((x.peso / total) * 100)} %</span>
            <span className="text-right font-semibold tabular">{fmt(x.v)}</span>
          </li>
        ))}
      </ol>
      {orden.length > 1 && !neutra && (
        <p className="mt-3 text-[13px]">
          El fondo que mejor sale es {corto(orden[0].nombre)} ({fmt(orden[0].v)}); el que peor, {corto(orden.at(-1)!.nombre)} ({fmt(orden.at(-1)!.v)}).
          {deFondos.length < fondos.length && ' Los fondos sin historia a este plazo no salen.'}
        </p>
      )}
      </div>
    </aside>
  )
}

/** Caída de la cartera, de su referencia y de cada fondo en las crisis recientes, con lo que tardó en recuperarse cada uno. */
function CrisisFondos({ calc, fondos }: { calc: CalculoCartera; fondos: FondoMapa[] }) {
  const crisis = CRISIS.filter(([k]) => calc.crisis[k]?.cartera)
  if (!crisis.length) return null
  const deFondo = new Map(calc.fondos.map((f) => [f.isin, f.crisis]))
  const celda = (x: [number, number] | null | undefined, clase = '', key?: string) => (x
    ? <td key={key} className={`pl-4 text-right whitespace-nowrap ${clase}`}>{pct(x[0])}<span className="block text-[11px] text-suave">{meses(x[1])}</span></td>
    : <td key={key} className="pl-4 text-right text-suave">—</td>)
  return (
    <Tarjeta titulo="En las crisis" extra={<span className="text-[12px] text-suave">caída desde el máximo del tramo y tiempo hasta volver a él</span>}>
      <div className="overflow-x-auto">
        <table className="w-full tabular text-[13px]">
          <thead>
            <tr className="text-left align-bottom text-[11px] text-suave">
              <th className="pb-1 font-normal" />
              <th className="pb-1 pl-4 text-right font-semibold text-texto">Cartera</th>
              <th className="pb-1 pl-4 text-right font-normal">Referencia</th>
              {fondos.map((f) => <th key={f.isin} title={f.nombre} className="max-w-28 pb-1 pl-4 text-right font-normal">{corto(f.nombre)}</th>)}
            </tr>
          </thead>
          <tbody>
            {crisis.map(([k, n]) => (
              <tr key={k} className="border-t border-borde/60 align-top">
                <td className="py-1.5 pr-2 whitespace-nowrap">{n}</td>
                {celda(calc.crisis[k].cartera, 'font-semibold')}
                {celda(calc.crisis[k].referencia)}
                {fondos.map((f) => celda(deFondo.get(f.isin)?.[k], '', f.isin))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-suave">«—»: sin historia en ese tramo. La cartera se simula desde que todos sus fondos tienen valores.</p>
    </Tarjeta>
  )
}

/** Meses buenos y malos: cuántos meses de la cartera cayeron en cada tramo de 1 punto. */
function Meses({ sim }: { sim: Punto[] }) {
  const rends = rendMensuales(sim)
  if (rends.length < 12) return null
  const tramos = repartoMeses(rends), alto = Math.max(...tramos.map((t) => t.n))
  const positivos = rends.filter((r) => r > 0).length
  return (
    <Tarjeta titulo="Meses buenos y malos" extra={<span className="text-[12px] text-suave">{rends.length} meses</span>}>
      <p className="mb-3 text-[13px]">{positivos} de {rends.length} meses en positivo ({pct(positivos / rends.length, 0, false)}). Mejor mes {pct(Math.max(...rends))}; peor, {pct(Math.min(...rends))}.</p>
      <div className="grid grid-cols-12 items-end gap-1" role="img" aria-label={`Reparto de los meses: ${tramos.map((t) => `${t.n} entre ${t.desde} y ${t.desde + 1} %`).join(', ')}`}>
        {tramos.map((t) => (
          <div key={t.desde} className="flex flex-col items-center gap-0.5">
            <span className="text-[11px] text-suave tabular">{t.n || ''}</span>
            <span className={`mueve w-full ${t.desde < 0 ? 'bg-baja' : 'bg-sube'}`} style={{ height: `${(t.n / (alto || 1)) * 96}px` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-12 gap-1 border-t border-regla pt-1 text-center text-[11px] text-suave tabular">
        {tramos.map((t, i) => <span key={t.desde}>{i === 0 ? `< ${t.desde + 1}` : i === tramos.length - 1 ? `> ${t.desde}` : t.desde > 0 ? `+${t.desde}` : t.desde}</span>)}
      </div>
      <p className="mt-1 text-[11px] text-suave">Rentabilidad de cada mes natural, en tramos de 1 punto (%); coral, meses en negativo.</p>
    </Tarjeta>
  )
}
