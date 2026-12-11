import { useEffect, useRef, useState } from 'react'
import { cifra, colorPercentil, html } from '../calculo/formato'
import Percentil from './Percentil'
import { lectura, MENOS, NEUTRAS, sentido } from '../calculo/categoria'
import * as q from '../datos/consultas'
import { FILAS, GRUPOS } from '../pantallas/Ficha'
import { echarts } from './echarts'
import Tarjeta from './Tarjeta'
import { token, useCambioTema } from './tema'

const PLAZOS = [['1a', '1 año'], ['3a', '3 años'], ['5a', '5 años'], ['10a', '10 años']] as const
const CRUCES = [['rentabilidad', 'volatilidad', 'Rentab. / volatilidad'], ['rentabilidad', 'max_caida', 'Rentab. / caída'],
  ['captura_alcista', 'captura_bajista', 'Captura alcista / bajista']] as const
// La consistencia no depende del plazo: va con la ventana `hist`.
const CONSISTENCIA = { nombre: 'Consistencia', ayuda: 'Periodos de 3 años (uno por semana) en que bate a su referencia.', fmt: (v: number) => `${cifra(v, 0)} %` }
const clave = (plazo: string, k: string) => (k === 'consistencia' ? 'hist|consistencia' : `${plazo}|${k}`)
const info = (k: string) => {
  if (k === 'consistencia') return CONSISTENCIA
  const f = FILAS.find(([c]) => c === k)!
  return { nombre: f[1], ayuda: GRUPOS.flatMap(([, , cs]) => cs).find(([c]) => c === k)?.[1], fmt: f[2] }
}
const minus = (s: string) => (/^(Sharpe|Sortino)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1)) // los nombres propios, tal cual

type Cruce = { y: string; x: string }
type Props = { fondo: q.Fondo; m: Map<string, q.Metrica>; dist: q.Distribucion | null; lado?: React.ReactNode }

/** Pestaña Métricas de la ficha: dónde está el fondo entre los de su categoría (dispersión y su lectura) y, debajo, cada cifra
 *  en un mapa métrica × plazo; al pulsar una celda, su detalle frente a la categoría y el gráfico en ese plazo y métrica. */
export default function EnCategoria({ fondo, m, dist, lado }: Props) {
  const plazos = PLAZOS.filter(([v]) => [...m.keys()].some((k) => k.startsWith(`${v}|`)))
  const [plazo, setPlazo] = useState<string>(plazos.some(([v]) => v === '3a') ? '3a' : plazos[0]?.[0] ?? '3a')
  const [cruce, setCruce] = useState<Cruce>({ y: 'rentabilidad', x: 'volatilidad' })
  const [cat, setCat] = useState<{ plazo: string; fondos: q.FondoCategoria[] } | null>(null)
  const [mios, setMios] = useState<Map<string, string>>(new Map())
  const [fallo, setFallo] = useState(false)
  // la celda elegida: su detalle va a la derecha de la tabla (arriba en el móvil); de entrada, la rentabilidad a 3 años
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
    .filter((k) => PLAZOS.some(([v]) => m.has(clave(v, k)) || dist?.has(clave(v, k)))) })).filter((g) => g.claves.length)
  // Al abrir una celda, el gráfico se pone en su plazo y cruza su métrica con la volatilidad.
  const abrir = (v: string, k: string) => {
    const c = clave(v, k)
    setAbierta(c)
    if (abierta === c || !conCategoria) return
    if (k !== 'consistencia') setPlazo(v)
    setCruce(k === 'volatilidad' ? { y: 'rentabilidad', x: 'volatilidad' } : { y: k, x: 'volatilidad' })
  }
  const nTotal = dist?.get(clave(plazo, 'rentabilidad'))?.n

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-suave">{conCategoria ? <>Frente a {nTotal ? `los ${nTotal} fondos` : 'los fondos'} de {fondo.categoria} (una clase por fondo).</> : 'Fondo fuera del universo o sin categoría: solo sus cifras, sin compararlas.'}</p>
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-suave">Plazo</span>
          <Selector opciones={plazos.map(([v]) => [v, v.toUpperCase()])} valor={plazo} cambiar={setPlazo} etiqueta="Plazo de las métricas" />
        </div>
      </div>

      {conCategoria && (
        <Dispersion fondo={fondo} fondos={cat?.plazo === plazo ? cat.fondos : null} fallo={fallo} plazo={plazo} cruce={cruce} setCruce={setCruce} mios={mios} />
      )}

      {/* En pantallas anchas, lo que va con la tabla (`lado`) a su derecha; si no, debajo. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 xl:grid-cols-[52rem_minmax(0,1fr)]">
      <Tarjeta titulo="Cada cifra en su categoría">
        <p className="mb-2 text-[12px] text-suave">El sombreado es el percentil en su categoría: verde azulado, el mejor 25 % (▲); coral, el peor 25 % (▼).{conCategoria && ' Al pulsar una cifra, a la derecha, cómo se reparte su categoría, y el gráfico de arriba se pone en ese plazo y esa métrica.'}</p>
        <Mapa m={m} dist={dist} filas={filas} abierta={abierta} abrir={abrir} />
      </Tarjeta>
      {lado && <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-6 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)]">{lado}</div>}
      </div>
    </div>
  )
}

export function Selector({ opciones, valor, cambiar, etiqueta }: { opciones: (readonly [string, string])[]; valor: string; cambiar: (v: string) => void; etiqueta: string }) {
  return (
    <div role="group" aria-label={etiqueta} className="flex flex-wrap gap-0.5 rounded-sm bg-borde/50 p-0.5 text-[12px]">
      {opciones.map(([v, t]) => (
        <button key={v} onClick={() => cambiar(v)} aria-pressed={valor === v}
          className={`rounded-sm px-3 py-0.5 ${valor === v ? 'bg-panel text-texto ring-1 ring-borde' : 'text-suave hover:text-texto'}`}>{t}</button>
      ))}
    </div>
  )
}

type Filas = { grupo: string; ayuda: string; claves: string[] }[]
const FILA = 'grid grid-cols-[minmax(0,7.5rem)_repeat(4,minmax(0,1fr))] gap-[3px] sm:grid-cols-[13rem_repeat(4,minmax(0,9.5rem))]'

/** Métrica × plazo, con columnas estrechas para que cifra y percentil se lean juntos; al lado, el detalle de la celda elegida. */
function Mapa({ m, dist, filas, abierta, abrir }: { m: Map<string, q.Metrica>; dist: q.Distribucion | null; filas: Filas; abierta: string | null; abrir: (v: string, k: string) => void }) {
  const totales = PLAZOS.map(([v]) => {
    const ps = filas.flatMap((g) => g.claves.filter((k) => k !== 'consistencia').map((k) => m.get(clave(v, k))?.percentil)).filter((p): p is number => p != null).map(Number)
    return { alta: ps.filter((p) => p >= 75).length, baja: ps.filter((p) => p < 25).length }
  })
  const panel = useRef<HTMLElement>(null)
  const elegir = (v: string, k: string) => {
    abrir(v, k)
    if (matchMedia('(max-width: 1023px)').matches) panel.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const celda = (v: string, k: string, extra = '') => {
    const c = clave(v, k), x = m.get(c), { nombre, fmt } = info(k), t = PLAZOS.find(([w]) => w === v)?.[1] ?? 'histórica'
    if (!x) return <span key={v} className={`rayado grid min-h-10 place-items-center text-[11px] text-suave ${extra}`}>{dist?.has(c) ? 'sin historia' : '—'}</span>
    const p = x.percentil == null ? null : Number(x.percentil), tinte = p == null ? '' : p >= 75 ? 'bg-tinte-sube' : p < 25 ? 'bg-tinte-baja' : ''
    return (
      <button key={v} onClick={() => elegir(v, k)} aria-pressed={abierta === c} aria-controls="detalle-metrica"
        aria-label={`${nombre}, ${t}: ${fmt(Number(x.valor))}${p == null ? '' : `, percentil ${Math.round(p)}`}`}
        className={`flex min-h-10 flex-col items-end justify-center px-1.5 py-1 text-right sm:flex-row sm:items-baseline sm:justify-end sm:gap-2 sm:px-2.5 ${tinte || 'bg-panel'} ${abierta === c ? 'outline-2 -outline-offset-2 outline-texto' : 'hover:outline-2 hover:-outline-offset-2 hover:outline-gris'} ${extra}`}>
        <span className="estrecha text-[13px] font-bold whitespace-nowrap sm:text-[17px]">{fmt(Number(x.valor))}</span>
        <Percentil p={p} className={tinte ? 'text-[11px] text-texto!' : 'text-[11px]'} />
      </button>
    )
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,52rem)_22rem]">
    <div className="flex flex-col gap-[3px]">
      {/* La cabecera de los plazos baja con la tabla, justo bajo la cabecera de la web (--alto-cabecera, de App). */}
      <div className={`${FILA} sticky top-(--alto-cabecera,48px) z-[5] bg-fondo py-1.5`}>
        <span className="rotulo">Métrica</span>
        {PLAZOS.map(([v, t]) => <span key={v} className="rotulo text-center">{t}</span>)}
      </div>
      {filas.map((g) => (
        <section key={g.grupo} aria-label={g.grupo} className="flex flex-col gap-[3px]">
          <h3 className="mt-3 mb-1 flex items-baseline justify-between gap-3 border-b-2 border-regla pb-1">
            <span className="estrecha text-[15px] font-bold uppercase tracking-[0.02em]">{g.grupo}</span>
            <span className="hidden text-[12px] text-suave sm:inline">{g.ayuda}</span>
          </h3>
          {g.claves.map((k) => (
            <div key={k} className={FILA}>
              <span className="self-center pr-2 text-[13px] leading-tight" title={info(k).ayuda}>{info(k).nombre}{k === 'consistencia' && <span className="text-suave"> · histórica</span>}</span>
              {k === 'consistencia' ? celda('hist', k, 'col-span-4') : PLAZOS.map(([v]) => celda(v, k))}
            </div>
          ))}
        </section>
      ))}
      <div className={`${FILA} mt-2 border-t border-borde pt-1.5 text-[12px] text-suave`}>
        <span>Mejor 25 % · peor 25 %</span>
        {totales.map((t, i) => <span key={i} className="text-center tabular"><span className="text-sube">{t.alta}</span> · <span className="text-baja">{t.baja}</span></span>)}
      </div>
    </div>
    {abierta && <Detalle refPanel={panel} clave={abierta} m={m} dist={dist} />}
    </div>
  )
}

/** La celda elegida frente a su categoría: a la derecha de la tabla, fija al bajar; en el móvil, encima. */
function Detalle({ refPanel, clave: c, m, dist }: { refPanel: React.RefObject<HTMLElement | null>; clave: string; m: Map<string, q.Metrica>; dist: q.Distribucion | null }) {
  const x = m.get(c)
  if (!x) return null
  const [v, k] = c.split('|'), { nombre, ayuda, fmt } = info(k)
  const p = x.percentil == null ? null : Number(x.percentil), valor = Number(x.valor), d = dist?.get(c)
  const [a, b] = MENOS.has(k) ? [3, 1] : [1, 3]
  return (
    <aside ref={refPanel} id="detalle-metrica" aria-live="polite" className="order-first flex flex-col gap-3 border border-borde bg-panel p-4 lg:sticky lg:top-[calc(var(--alto-cabecera,48px)+1rem)] lg:order-none">
      <div>
        <p className="text-[12px] text-suave">{PLAZOS.find(([w]) => w === v)?.[1] ?? 'Histórica'}</p>
        <h3 className="estrecha text-[17px] font-bold uppercase tracking-[0.02em]">{nombre}</h3>
        {ayuda && <p className="text-[12px] text-suave">{ayuda}</p>}
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3">
          <span className="cifra text-[34px] leading-none">{fmt(valor)}</span>
          <span className={`text-[13px] font-semibold ${colorPercentil(p)}`}>{p != null ? `mejor que el ${Math.round(p)} % de su categoría` : NEUTRAS.has(k) ? 'sin mejor ni peor' : 'sin percentil'}</span>
        </div>
      </div>
      <div>
        <p className="text-[13px]">{d ? `En su categoría (${d.n} fondos), la mediana es ${fmt(d.cuantiles[2])} y la mitad central va de ${fmt(d.cuantiles[a])} a ${fmt(d.cuantiles[b])}.`
          : 'Sin datos de su categoría para comparar (fondo fuera del universo o sin categoría).'}</p>
      </div>
      {d && (
        <div>
          <Tira q={d.cuantiles} v={valor} k={k} />
          <div className="flex justify-between text-[11px] text-suave">
            <span>{NEUTRAS.has(k) ? 'menos' : `10 % peor · ${fmt(d.cuantiles[MENOS.has(k) ? 4 : 0])}`}</span><span>mediana {fmt(d.cuantiles[2])}</span>
            <span>{NEUTRAS.has(k) ? 'más' : `10 % mejor · ${fmt(d.cuantiles[MENOS.has(k) ? 0 : 4])}`}</span>
          </div>
        </div>
      )}
    </aside>
  )
}

/** El fondo frente a su categoría: a la derecha, mejor (en riesgo la escala va al revés); sin mejor ni peor, de menos a más. */
function Tira({ q: c, v, k }: { q: number[]; v: number; k: string }) {
  const inv = MENOS.has(k), neutra = NEUTRAS.has(k)
  let lo = Math.min(c[0], v), hi = Math.max(c[4], v)
  const pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad
  const pos = (x: number) => { const t = (x - lo) / (hi - lo); return (inv ? 1 - t : t) * 100 }
  const tramo = (a: number, b: number) => ({ left: `${Math.min(pos(a), pos(b))}%`, width: `${Math.abs(pos(b) - pos(a))}%` })
  return (
    <span aria-hidden="true" className="relative block h-5">
      <span className="mueve absolute top-[9px] h-0.5 bg-borde" style={tramo(c[0], c[4])} />
      <span className="mueve absolute top-[4px] h-3 bg-[color-mix(in_srgb,var(--color-gris)_38%,var(--color-panel))]" style={tramo(c[1], c[3])} />
      <span className="mueve absolute top-0 -ml-px h-5 w-0.5 bg-suave" style={{ left: `${pos(c[2])}%` }} />
      <span className={`mueve absolute top-[3px] -ml-[7px] h-3.5 w-3.5 rounded-full border-2 border-panel ${neutra ? 'bg-texto' : 'bg-acento'}`} style={{ left: `${pos(v)}%` }} />
    </span>
  )
}

function Dispersion({ fondo, fondos, fallo, plazo, cruce, setCruce, mios }: {
  fondo: q.Fondo; fondos: q.FondoCategoria[] | null; fallo: boolean; plazo: string; cruce: Cruce; setCruce: (c: Cruce) => void; mios: Map<string, string>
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
  const conMios = puntos.filter((p) => p.isin !== fondo.isin && mios.has(p.isin))
  const titulo = `Dónde está · ${PLAZOS.find(([v]) => v === plazo)?.[1]}`
  const grupo = soloMi ? 'los de MyInvestor' : 'su categoría'

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <Tarjeta titulo={titulo} extra={<Selector opciones={presets.some(([v]) => v === actual) ? presets : [...presets, [actual, `${iy.nombre} / ${ix.nombre}`]]}
        valor={actual} cambiar={(v) => { const [y, x] = v.split('|'); setCruce({ y, x }) }} etiqueta="Qué cruzar" />}>
        {fondos && !fallo && (
          <label className="mb-1 inline-flex cursor-pointer items-center gap-2 text-[13px]">
            <input type="checkbox" checked={soloMi} onChange={(e) => setSoloMi(e.target.checked)} disabled={!nMi} className="accent-acento" />
            Solo los que se pueden comprar en MyInvestor <span className="text-suave tabular">({nMi} de {fondos.length - 1})</span>
          </label>
        )}
        {fallo ? <p className="text-suave">No se han podido leer los fondos de su categoría.</p>
          : !fondos ? <div className="h-80 animate-pulse bg-borde/30 sm:h-96" />
          : puntos.length < 2 ? <p className="text-suave">No hay datos suficientes de su categoría para este cruce.</p>
          : <Grafico puntos={puntos} propio={fondo.isin} mios={mios} kx={cruce.x} ky={cruce.y} med={l ? [l.medX, l.medY] : null} />}
      </Tarjeta>
      <Tarjeta titulo="Lectura">
        {l ? <>
          <p className="text-[15px] leading-snug font-semibold">{(() => { const t = `${lado(cruce.y, l.ladoY, iy.nombre)} y ${lado(cruce.x, l.ladoX, ix.nombre)} que la mediana de ${grupo}.`; return t.charAt(0).toUpperCase() + t.slice(1) })()}</p>
          <p className="mt-2 text-[13px] text-suave">{l.ganaY} de los otros {l.n} fondos{soloMi ? ' de MyInvestor' : ''} tienen {gana(cruce.y)} {minus(iy.nombre)}; {l.ganaAmbos} de ellos, también {gana(cruce.x)} {minus(ix.nombre)}.</p>
        </> : fondos && !fallo ? <p className="text-[13px] text-suave">Este fondo no tiene las dos cifras a este plazo.</p> : null}
        <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 text-[13px]">
          <dt aria-hidden="true" className="h-3 w-3 rounded-full bg-acento" /><dd>Este fondo</dd>
          {conMios.length > 0 && <><dt aria-hidden="true" className="h-3 w-3 rounded-full border-2 border-acento" />
            <dd>De tus carteras o en seguimiento: {conMios.map((p) => p.nombre).join(', ')}</dd></>}
          <dt aria-hidden="true" className="h-3 w-3 rounded-full bg-gris" /><dd>{soloMi ? 'El resto de los de MyInvestor' : 'El resto de la categoría'}</dd>
          <dt aria-hidden="true" className="w-3 border-t border-dashed border-suave" /><dd>Medianas</dd>
        </dl>
        <p className="mt-3 text-[12px] text-suave">Al pasar por un punto, su nombre y cifras; al pulsarlo, su ficha.</p>
      </Tarjeta>
    </div>
  )
}

type P = { isin: string; nombre: string; x: number; y: number; myinvestor: boolean }
function Grafico({ puntos, propio, mios, kx, ky, med }: { puntos: P[]; propio: string; mios: Map<string, string>; kx: string; ky: string; med: [number, number] | null }) {
  const caja = useRef<HTMLDivElement>(null)
  const tema = useCambioTema()

  useEffect(() => {
    if (!caja.current) return
    const g = echarts.init(caja.current, undefined, { renderer: 'canvas' })
    const ajusta = () => g.resize()
    addEventListener('resize', ajusta)
    g.on('click', (e) => { const d = e.data as { isin?: string } | undefined; if (d?.isin && d.isin !== propio) location.hash = `#/fondo/${d.isin}` })
    return () => { removeEventListener('resize', ajusta); g.dispose() }
  }, [propio])

  useEffect(() => {
    const g = caja.current && echarts.getInstanceByDom(caja.current)
    if (!g) return
    const [texto, suave, borde, panel, acento, gris] = ['texto', 'suave', 'borde', 'panel', 'acento', 'gris'].map(token)
    const fuente = getComputedStyle(document.body).fontFamily
    const ix = info(kx), iy = info(ky)
    const nombreEje = (k: string, n: string) => `${n}${sentido(k) < 0 ? ' (menos es mejor)' : ''}`
    const eje = (k: string, nombre: string, hueco: number) => ({ type: 'value', name: nombreEje(k, nombre), nameLocation: 'middle', nameGap: hueco, scale: true,
      axisLabel: { formatter: (v: number) => info(k).fmt(v) }, axisLine: { lineStyle: { color: borde } }, splitLine: { lineStyle: { color: borde } } })
    const dato = (p: P) => ({ value: [p.x, p.y], isin: p.isin, nombre: p.nombre, myinvestor: p.myinvestor })
    const corto = (s: string) => (s.length > 30 ? s.slice(0, 29) + '…' : s)
    g.setOption({
      backgroundColor: 'transparent', animation: false,
      textStyle: { fontFamily: fuente, color: suave },
      grid: { left: 72, right: 24, top: 16, bottom: 48 },
      tooltip: { backgroundColor: panel, borderColor: borde, textStyle: { color: texto, fontFamily: fuente },
        formatter: (e: { data: { nombre: string; value: number[]; isin: string; myinvestor: boolean } }) => `${html(e.data.nombre)}${e.data.myinvestor ? ` <span style="color:${suave}">· MyInvestor</span>` : ''}${mios.has(e.data.isin) ? `<br><span style="color:${suave}">${html(mios.get(e.data.isin)!)}</span>` : ''}<br>${html(iy.nombre)} ${iy.fmt(e.data.value[1])} · ${html(minus(ix.nombre))} ${ix.fmt(e.data.value[0])}` },
      xAxis: eje(kx, ix.nombre, 30),
      yAxis: eje(ky, iy.nombre, 56),
      aria: { enabled: true },
      series: [
        { name: 'Categoría', type: 'scatter', symbolSize: 9, itemStyle: { color: gris, opacity: 0.75 }, emphasis: { scale: 1.4 }, cursor: 'pointer',
          data: puntos.filter((p) => p.isin !== propio && !mios.has(p.isin)).map(dato),
          markLine: med ? { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: suave, type: 'dashed', width: 1 }, data: [{ xAxis: med[0] }, { yAxis: med[1] }] } : undefined },
        { name: 'Tuyos', type: 'scatter', symbolSize: 11, itemStyle: { color: panel, borderColor: acento, borderWidth: 2 }, cursor: 'pointer',
          label: { show: true, position: 'right', color: acento, fontSize: 11, formatter: (e: { data: { nombre: string } }) => corto(e.data.nombre) },
          labelLayout: { hideOverlap: true }, data: puntos.filter((p) => p.isin !== propio && mios.has(p.isin)).map(dato) },
        { name: 'Este fondo', type: 'scatter', symbolSize: 15, z: 5, itemStyle: { color: acento, borderColor: panel, borderWidth: 2 },
          label: { show: true, position: 'right', color: texto, fontWeight: 'bold', fontSize: 12, formatter: 'este fondo' }, data: puntos.filter((p) => p.isin === propio).map(dato) },
      ],
    }, { notMerge: true })
  }, [puntos, propio, mios, kx, ky, med, tema])

  return <div ref={caja} className="h-80 w-full sm:h-96" />
}
