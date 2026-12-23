import { useEffect, useRef, useState } from 'react'
import { cifra, html } from '../calculo/formato'
import Percentil from './Percentil'
import { lectura, MENOS, NEUTRAS, sentido } from '../calculo/categoria'
import * as q from '../datos/consultas'
import { FILAS, GRUPOS } from '../pantallas/Ficha'
import { echarts, estiloGrafico } from './echarts'
import Tarjeta from './Tarjeta'
import { token, useCambioTema } from './tema'

const PLAZOS = [['1a', '1 año'], ['3a', '3 años'], ['5a', '5 años'], ['10a', '10 años']] as const
const CRUCES = [['rentabilidad', 'volatilidad', 'Volatilidad'], ['rentabilidad', 'max_caida', 'Caída'], ['captura_alcista', 'captura_bajista', 'Capturas']] as const
/** Repiten otra fila: la acumulada, la anual; las mensuales, las semanales (siguen en el comparador). */
const REPETIDAS = new Set(['acumulada', 'volatilidad_mensual', 'sharpe_mensual'])
// La consistencia no depende del plazo: va con la ventana `hist`.
const CONSISTENCIA = { nombre: 'Consistencia', ayuda: 'Periodos de 3 años (uno por semana) en que bate a su referencia.', fmt: (v: number) => `${cifra(v, 0)} %` }
const clave = (plazo: string, k: string) => (k === 'consistencia' ? 'hist|consistencia' : `${plazo}|${k}`)
const info = (k: string) => {
  if (k === 'consistencia') return CONSISTENCIA
  const f = FILAS.find(([c]) => c === k)!
  return { nombre: f[1], ayuda: GRUPOS.flatMap(([, , cs]) => cs).find(([c]) => c === k)?.[1], fmt: f[2] }
}
/** Sin mejor ni peor: en un fondo activo, separarse del índice (tracking error) tampoco es malo; en un indexado, sí. */
const neutra = (k: string, indexado: boolean) => NEUTRAS.has(k) || (k === 'tracking_error' && !indexado)
const minus = (s: string) => (/^(Sharpe|Sortino)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1)) // los nombres propios, tal cual

type Cruce = { y: string; x: string }
type Props = { fondo: q.Fondo; m: Map<string, q.Metrica>; dist: q.Distribucion | null; color: string }

/** Pestaña Métricas de la ficha: cada cifra en un mapa métrica × plazo y, al lado, dónde está el fondo entre los de su categoría;
 *  al pulsar una celda, el gráfico va a ese plazo y métrica, con su detalle debajo. `color`: el token del fondo. */
export default function EnCategoria({ fondo, m, dist, color }: Props) {
  const plazos = PLAZOS.filter(([v]) => [...m.keys()].some((k) => k.startsWith(`${v}|`)))
  const [plazo, setPlazo] = useState<string>(plazos.some(([v]) => v === '3a') ? '3a' : plazos[0]?.[0] ?? '3a')
  const [cruce, setCruce] = useState<Cruce>({ y: 'rentabilidad', x: 'volatilidad' })
  const [cat, setCat] = useState<{ plazo: string; fondos: q.FondoCategoria[] } | null>(null)
  const [mios, setMios] = useState<Map<string, string>>(new Map())
  const [fallo, setFallo] = useState(false)
  // la celda elegida; de entrada, la rentabilidad a 3 años
  const [abierta, setAbierta] = useState<string | null>(() => ['3a', '1a', '5a', '10a'].map((v) => `${v}|rentabilidad`).find((k) => m.has(k)) ?? null)
  const conCategoria = fondo.en_universo && !!fondo.categoria && dist != null

  useEffect(() => {
    if (!conCategoria) return
    let vivo = true
    q.metricasCategoria(fondo.categoria!, plazo, fondo.isin).then((fondos) => vivo && setCat({ plazo, fondos }), () => vivo && setFallo(true))
    return () => { vivo = false }
  }, [conCategoria, fondo.categoria, fondo.isin, plazo])
  useEffect(() => {
    if (!conCategoria) return
    Promise.all([q.fondosEnCarteras(), q.seguimiento()]).then(([c, s]) => {
      const out = new Map<string, string>()
      for (const x of s) out.set(x.isin, 'en seguimiento')
      for (const [isin, cs] of c) out.set(isin, cs.map((x) => x.nombre).join(', '))
      setMios(out)
    }, () => {})
  }, [conCategoria])

  if (!plazos.length) return <p className="text-suave">Aún no hay métricas de este fondo: hacen falta al menos 1 año de valores.</p>

  const filas = GRUPOS.map(([grupo, ayuda, claves]) => ({ grupo, ayuda, claves: [...claves.map(([k]) => k), ...(grupo === 'Frente a su referencia' ? ['consistencia'] : [])]
    .filter((k) => !REPETIDAS.has(k) && PLAZOS.some(([v]) => m.has(clave(v, k)) || dist?.has(clave(v, k)))) })).filter((g) => g.claves.length)
  // Al abrir una celda, el gráfico se pone en su plazo y cruza su métrica con la volatilidad.
  const abrir = (v: string, k: string) => {
    const c = clave(v, k)
    setAbierta(c)
    if (abierta === c || !conCategoria) return
    if (k !== 'consistencia') setPlazo(v)
    setCruce(k === 'volatilidad' ? { y: 'rentabilidad', x: 'volatilidad' } : { y: k, x: 'volatilidad' })
  }
  const indexado = fondo.gestion === 'indexada'
  const nTotal = dist?.get(clave(plazo, 'rentabilidad'))?.n

  return (
    <div className={`grid grid-cols-[minmax(0,1fr)] gap-2.5 ${conCategoria ? 'lg:grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)]' : ''}`}>
      <Tarjeta titulo={conCategoria ? 'Cada cifra en su categoría' : 'Cifras por plazo'} extra={<span className="text-xs text-suave" title={conCategoria ? `${fondo.categoria}: una clase por fondo` : undefined}>
        {conCategoria ? `${nTotal ? `${nTotal} fondos · ` : ''}▲ mejor 25 % · ▼ peor 25 % · suave, el resto` : 'fuera del universo o sin categoría: sin comparar'}</span>}>
        <Mapa indexado={indexado} m={m} dist={dist} filas={filas} abierta={conCategoria ? abierta : null} abrir={abrir} />
      </Tarjeta>
      {conCategoria && (
        <Dispersion fondo={fondo} fondos={cat?.plazo === plazo ? cat.fondos : null} fallo={fallo} plazo={plazo} plazos={plazos} setPlazo={setPlazo} cruce={cruce} setCruce={setCruce} mios={mios} color={color}>
          {abierta && <Detalle indexado={indexado} clave={abierta} m={m} dist={dist} />}
        </Dispersion>
      )}
    </div>
  )
}

export function Selector({ opciones, valor, cambiar, etiqueta }: { opciones: (readonly [string, string])[]; valor: string; cambiar: (v: string) => void; etiqueta: string }) {
  return (
    <div role="group" aria-label={etiqueta} className="flex flex-wrap casillas text-xs">
      {opciones.map(([v, t]) => (
        <button key={v} onClick={() => cambiar(v)} aria-pressed={valor === v}
          className={`px-3 py-0.5 ${valor === v ? 'bg-acento text-sobre-acento' : 'text-suave hover:text-texto'}`}>{t}</button>
      ))}
    </div>
  )
}

type Filas = { grupo: string; ayuda: string; claves: string[] }[]
const FILA = 'grid grid-cols-4 gap-x-[3px] sm:grid-cols-[11.5rem_repeat(4,minmax(0,1fr))]'

/** Métrica × plazo, sombreada por el percentil en la categoría; al pulsar una cifra, su detalle va bajo el gráfico de al lado. */
function Mapa({ indexado, m, dist, filas, abierta, abrir }: { indexado: boolean; m: Map<string, q.Metrica>; dist: q.Distribucion | null; filas: Filas; abierta: string | null; abrir: (v: string, k: string) => void }) {
  const elegir = (v: string, k: string) => {
    abrir(v, k)
    if (matchMedia('(max-width: 1023px)').matches) document.getElementById('detalle-metrica')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const celda = (v: string, k: string, extra = '') => {
    const c = clave(v, k), x = m.get(c), { nombre, fmt } = info(k), t = PLAZOS.find(([w]) => w === v)?.[1] ?? 'histórica'
    if (!x) return <span key={v} className={`rayado grid min-h-7 place-items-center text-xs text-suave ${extra}`}>{dist?.has(c) ? 'sin historia' : '—'}</span>
    const p = x.percentil == null || neutra(k, indexado) ? null : Number(x.percentil), tinte = p == null ? '' : p >= 75 ? 'bg-tinte-sube' : p < 25 ? 'bg-tinte-baja' : p >= 50 ? 'bg-tinte-sube/40' : 'bg-tinte-baja/45'
    return (
      <button key={v} onClick={() => elegir(v, k)} aria-pressed={abierta === c} aria-controls="detalle-metrica"
        aria-label={`${nombre}, ${t}: ${fmt(Number(x.valor))}${p == null ? '' : `, percentil ${Math.round(p)}`}`}
        className={`flex min-h-10 flex-col items-end justify-center px-1.5 text-right sm:min-h-7 sm:flex-row sm:items-center sm:justify-end ${tinte || 'bg-panel'} ${abierta === c ? 'outline-2 -outline-offset-2 outline-texto' : 'hover:outline-2 hover:-outline-offset-2 hover:outline-gris'} ${extra}`}>
        <span className="estrecha text-sm font-semibold whitespace-nowrap">{fmt(Number(x.valor))}</span>
        <span className="sm:w-14"><Percentil p={p} /></span>
      </button>
    )
  }
  return (
    <div className="flex flex-col gap-0.5">
      {/* La cabecera de los plazos baja con la tabla, justo bajo la cabecera de la web (--alto-cabecera, de App). */}
      <div className={`${FILA} sticky top-(--alto-cabecera,48px) z-[5] bg-panel pb-1 text-xs text-suave`}>
        <span className="max-sm:hidden" />
        {PLAZOS.map(([v, t]) => <span key={v} className="px-1.5 text-right">{t}</span>)}
      </div>
      {filas.map((g, i) => (
        <section key={g.grupo} aria-label={g.grupo} className={`flex flex-col gap-0.5 ${i ? 'mt-1.5' : ''}`}>
          {g.claves.map((k) => (
            <div key={k} className={FILA}>
              <span className="self-center pr-2 text-sm leading-tight max-sm:col-span-full max-sm:mt-1" title={info(k).ayuda}>{info(k).nombre}{k === 'consistencia' && <span className="text-suave"> · histórica</span>}</span>
              {k === 'consistencia' ? celda('hist', k, 'col-span-4') : PLAZOS.map(([v]) => celda(v, k))}
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}

/** La cifra elegida frente a su categoría: qué mide y dónde queda entre el 10 % peor y el 10 % mejor. */
function Detalle({ indexado, clave: c, m, dist }: { indexado: boolean; clave: string; m: Map<string, q.Metrica>; dist: q.Distribucion | null }) {
  const x = m.get(c)
  if (!x) return null
  const [v, k] = c.split('|'), { nombre, ayuda, fmt } = info(k), valor = Number(x.valor), d = dist?.get(c)
  const t = PLAZOS.find(([w]) => w === v)?.[1] ?? 'histórica'
  return (
    <div id="detalle-metrica" aria-live="polite" className="mt-3 border-t border-borde pt-2.5">
      <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-5 gap-y-1 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <div>
          <p className="text-xs text-suave">{nombre}, {t}</p>
          <p className="cifra text-xl leading-tight">{fmt(valor)}</p>
        </div>
        {d ? (
          <div>
            <Tira q={d.cuantiles} v={valor} inv={MENOS.has(k) && !neutra(k, indexado)} />
            <div className="flex justify-between gap-2 text-xs text-suave">
              <span>{neutra(k, indexado) ? 'menos' : <><span className="max-sm:hidden">10 % </span>peor {fmt(d.cuantiles[MENOS.has(k) ? 4 : 0])}</>}</span><span>mediana {fmt(d.cuantiles[2])}</span>
              <span>{neutra(k, indexado) ? 'más' : <><span className="max-sm:hidden">10 % </span>mejor {fmt(d.cuantiles[MENOS.has(k) ? 0 : 4])}</>}</span>
            </div>
          </div>
        ) : <p className="text-xs text-suave">Sin datos de su categoría para comparar.</p>}
      </div>
      {ayuda && <p className="mt-1 text-xs text-suave">{ayuda}</p>}
    </div>
  )
}

/** El fondo frente a su categoría: a la derecha, mejor (en riesgo la escala va al revés); sin mejor ni peor, de menos a más. */
function Tira({ q: c, v, inv }: { q: number[]; v: number; inv: boolean }) {
  let lo = Math.min(c[0], v), hi = Math.max(c[4], v)
  const pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad
  const pos = (x: number) => { const t = (x - lo) / (hi - lo); return (inv ? 1 - t : t) * 100 }
  const tramo = (a: number, b: number) => ({ left: `${Math.min(pos(a), pos(b))}%`, width: `${Math.abs(pos(b) - pos(a))}%` })
  return (
    <span aria-hidden="true" className="relative block h-5">
      <span className="mueve absolute top-[9px] h-0.5 bg-borde" style={tramo(c[0], c[4])} />
      <span className="mueve absolute top-[4px] h-3 bg-[color-mix(in_srgb,var(--color-gris)_38%,var(--color-panel))]" style={tramo(c[1], c[3])} />
      <span className="mueve absolute top-0 -ml-px h-5 w-0.5 bg-suave" style={{ left: `${pos(c[2])}%` }} />
      <span className={`mueve absolute top-[3px] -ml-[7px] h-3.5 w-3.5 rounded-full border-2 border-panel bg-texto`} style={{ left: `${pos(v)}%` }} />
    </span>
  )
}

function Dispersion({ fondo, fondos, fallo, plazo, plazos, setPlazo, cruce, setCruce, mios, color, children }: {
  fondo: q.Fondo; fondos: q.FondoCategoria[] | null; fallo: boolean; plazo: string; plazos: readonly (readonly [string, string])[]; setPlazo: (v: string) => void
  cruce: Cruce; setCruce: (c: Cruce) => void; mios: Map<string, string>; color: string; children: React.ReactNode
}) {
  const ix = info(cruce.x), iy = info(cruce.y)
  const [soloMi, setSoloMi] = useState(false)
  const nMi = (fondos ?? []).filter((f) => f.myinvestor && f.isin !== fondo.isin).length
  // El fondo que se mira se ve siempre, aunque no se venda en MyInvestor.
  const puntos = (fondos ?? []).filter((f) => !soloMi || f.myinvestor || f.isin === fondo.isin).flatMap((f) => {
    const x = f.valores.get(clave(plazo, cruce.x)), y = f.valores.get(clave(plazo, cruce.y))
    return x == null || y == null ? [] : [{ isin: f.isin, nombre: f.nombre, x, y, myinvestor: f.myinvestor }]
  })
  const l = lectura(puntos, fondo.isin, cruce.x, cruce.y)
  const presets = CRUCES.map(([y, x, t]) => [`${y}|${x}`, t] as const)
  const actual = `${cruce.y}|${cruce.x}`
  // «más volatilidad» se entiende mejor que «peor volatilidad»: donde menos es mejor se dice más o menos.
  const lado = (k: string, s: number, nombre: string) => sentido(k) === 0 ? `${minus(nombre)} ${s >= 0 ? 'más alta' : 'más baja'}`
    : sentido(k) < 0 ? `${s >= 0 ? 'menos' : 'más'} ${minus(nombre)}` : `${s >= 0 ? 'mejor' : 'peor'} ${minus(nombre)}`
  const gana = (k: string) => (sentido(k) === 0 ? 'más alta la' : sentido(k) < 0 ? 'menos' : 'mejor')
  const grupo = soloMi ? 'los de MyInvestor' : 'su categoría'

  return (
    <Tarjeta titulo="Dónde está" className="flex flex-col" extra={
      <div className="flex flex-wrap items-center gap-2">
        <Selector opciones={plazos.map(([v]) => [v, v.toUpperCase()])} valor={plazo} cambiar={setPlazo} etiqueta="Plazo" />
        <Selector opciones={presets.some(([v]) => v === actual) ? presets : [...presets, [actual, iy.nombre]]}
          valor={actual} cambiar={(v) => { const [y, x] = v.split('|'); setCruce({ y, x }) }} etiqueta="Qué cruzar" />
      </div>}>
      {l ? (
        <p className="text-sm"><strong>{(() => { const t = `${lado(cruce.y, l.ladoY, iy.nombre)} y ${lado(cruce.x, l.ladoX, ix.nombre)} que la mediana de ${grupo}.`; return t.charAt(0).toUpperCase() + t.slice(1) })()}</strong>{' '}
          <span className="text-suave">{l.ganaY} de los otros {l.n} tienen {gana(cruce.y)} {minus(iy.nombre)}; {l.ganaAmbos}, también {gana(cruce.x)} {minus(ix.nombre)}.</span></p>
      ) : fondos && !fallo ? <p className="text-sm text-suave">Este fondo no tiene las dos cifras a este plazo.</p> : null}
      {fallo ? <p className="text-suave">No se han podido leer los fondos de su categoría.</p>
        : !fondos ? <div className="h-72 animate-pulse bg-borde/30 lg:h-auto lg:min-h-72 lg:flex-1" />
        : puntos.length < 2 ? <p className="text-suave">No hay datos suficientes de su categoría para este cruce.</p>
        : <Grafico puntos={puntos} propio={fondo.isin} mios={mios} kx={cruce.x} ky={cruce.y} indexado={fondo.gestion === 'indexada'} med={l ? [l.medX, l.medY] : null} color={color} />}
      {fondos && !fallo && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={soloMi} onChange={(e) => setSoloMi(e.target.checked)} disabled={!nMi} className="accent-acento" />
            Solo los de MyInvestor <span className="text-suave tabular">({nMi} de {fondos.length - 1})</span>
          </label>
          <span className="text-suave">Líneas discontinuas: medianas</span>
        </div>
      )}
      {children}
    </Tarjeta>
  )
}

type P = { isin: string; nombre: string; x: number; y: number; myinvestor: boolean }
function Grafico({ puntos, propio, mios, kx, ky, indexado, med, color }: { puntos: P[]; propio: string; mios: Map<string, string>; kx: string; ky: string; indexado: boolean; med: [number, number] | null; color: string }) {
  const caja = useRef<HTMLDivElement>(null)
  const tema = useCambioTema()

  useEffect(() => {
    if (!caja.current) return
    const g = echarts.init(caja.current, undefined, { renderer: 'canvas' })
    // Llena el hueco que deja su tarjeta, que cambia de alto con el texto de encima y de debajo.
    const ajusta = new ResizeObserver(() => g.resize())
    ajusta.observe(caja.current)
    g.on('click', (e) => { const d = e.data as { isin?: string } | undefined; if (d?.isin && d.isin !== propio) location.hash = `#/fondo/${d.isin}` })
    return () => { ajusta.disconnect(); g.dispose() }
  }, [propio])

  useEffect(() => {
    const g = caja.current && echarts.getInstanceByDom(caja.current)
    if (!g) return
    const [texto, suave, panel, acento, gris] = ['texto', 'suave', 'panel', 'acento', 'gris'].map(token), propia = token(color)
    const e = estiloGrafico()
    const ix = info(kx), iy = info(ky)
    const nombreEje = (k: string, n: string) => `${n}${sentido(k) < 0 && !neutra(k, indexado) ? ' (menos es mejor)' : ''}`
    const eje = (k: string, nombre: string, hueco: number) => ({ type: 'value', name: nombreEje(k, nombre), nameLocation: 'middle', nameGap: hueco, scale: true,
      axisLabel: { formatter: (v: number) => info(k).fmt(v) }, ...e.eje })
    // En la mitad derecha, el nombre va a la izquierda del punto: si no, se corta en el borde.
    const xs = puntos.map((p) => p.x), medio = (Math.min(...xs) + Math.max(...xs)) / 2
    const nombreA = (x: number) => (x > medio ? 'left' : 'right')
    const dato = (p: P) => ({ label: { position: nombreA(p.x) }, value: [p.x, p.y], isin: p.isin, nombre: p.nombre, myinvestor: p.myinvestor })
    const corto = (s: string) => (s.length > 30 ? s.slice(0, 29) + '…' : s)
    g.setOption({
      backgroundColor: 'transparent', animation: false,
      textStyle: e.texto,
      grid: { left: 72, right: 24, top: 12, bottom: 44 },
      tooltip: { ...e.tooltip,
        formatter: (e: { data: { nombre: string; value: number[]; isin: string; myinvestor: boolean } }) => `${html(e.data.nombre)}${e.data.myinvestor ? ` <span style="color:${suave}">· MyInvestor</span>` : ''}${mios.has(e.data.isin) ? `<br><span style="color:${suave}">${html(mios.get(e.data.isin)!)}</span>` : ''}<br>${html(iy.nombre)} ${iy.fmt(e.data.value[1])} · ${html(minus(ix.nombre))} ${ix.fmt(e.data.value[0])}` },
      xAxis: eje(kx, ix.nombre, 30),
      yAxis: eje(ky, iy.nombre, 56),
      aria: { enabled: true },
      series: [
        { name: 'Categoría', type: 'scatter', symbolSize: 9, itemStyle: { color: gris, opacity: 0.75 }, emphasis: { scale: 1.4 }, cursor: 'pointer',
          data: puntos.filter((p) => p.isin !== propio && !mios.has(p.isin)).map(dato),
          // Sin `precision`, ECharts redondea a 2 decimales: una volatilidad de 0,126 se dibujaba en 0,13.
          markLine: med ? { silent: true, symbol: 'none', precision: 6, label: { show: false }, lineStyle: { color: suave, type: 'dashed', width: 1 }, data: [{ xAxis: med[0] }, { yAxis: med[1] }] } : undefined },
        { name: 'Tuyos', type: 'scatter', symbolSize: 11, itemStyle: { color: panel, borderColor: acento, borderWidth: 2 }, cursor: 'pointer',
          label: { show: true, position: 'right', color: acento, fontSize: 12, formatter: (e: { data: { nombre: string } }) => corto(e.data.nombre) },
          labelLayout: { hideOverlap: true }, data: puntos.filter((p) => p.isin !== propio && mios.has(p.isin)).map(dato) },
        { name: 'Este fondo', type: 'scatter', symbolSize: 15, z: 5, itemStyle: { color: propia, borderColor: panel, borderWidth: 2 },
          label: { show: true, position: 'right', color: texto, fontWeight: 'bold', fontSize: 12, formatter: 'este fondo' }, data: puntos.filter((p) => p.isin === propio).map(dato) },
      ],
    }, { notMerge: true })
  }, [puntos, propio, mios, kx, ky, indexado, med, color, tema])

  return <div ref={caja} className="h-72 w-full lg:h-0 lg:min-h-72 lg:flex-1" />
}
