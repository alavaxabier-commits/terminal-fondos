import Icono from './Icono'
import { useEffect, useState } from 'react'
import { avisosNovedades, avisosSenales, corte, porDebajo, type Aviso, type TipoSenal } from '../calculo/avisos'
import { cifra, delta, hoy, millones, pct } from '../calculo/formato'
import { UMBRALES_NOVEDADES, type Novedad } from '../calculo/novedades'
import * as q from '../datos/consultas'
import type { Revision } from '../datos/revision'
import Fallo from './Fallo'

// Lo que admite cada umbral (la nota solo se guarda 13 meses: «Empeora» no puede mirar más atrás).
const LIMITES: Record<string, [number, number]> = {
  nota_baja_percentil: [1, 99], empeora_puntos: [1, 100], empeora_meses: [1, 12], mejor_puntos: [1, 100], caro_puntos_ter: [0.01, 5],
  redundante_correlacion: [0.01, 1], indice_r2: [1, 100], indice_ter: [0, 10], novedad_dias: [1, 365], novedad_patrimonio_meur: [1, 10000],
  novedad_salidas_pct: [1, 100], novedad_entradas_pct: [1, 1000],
}
/** Cada frase, con las claves de sus umbrales entre llaves; cómo se escribe su cifra y su escala mínima. */
const SENALES: { t: TipoSenal; nombre: string; frase: string; cifra: (v: number) => string; escala: [number, number] }[] = [
  { t: 'nota', nombre: 'Nota baja', frase: 'percentil por debajo de {nota_baja_percentil}', cifra: (v) => `p${cifra(v, 0)}`, escala: [0, 100] },
  { t: 'empeora', nombre: 'Empeora', frase: 'pierde {empeora_puntos} puntos en {empeora_meses} meses', cifra: (v) => delta(v, 0), escala: [-20, 10] },
  { t: 'mejor', nombre: 'Hay algo mejor', frase: 'otro con {mejor_puntos} puntos más y TER no mayor', cifra: (v) => delta(v, 0), escala: [0, 20] },
  { t: 'caro', nombre: 'Caro', frase: '{caro_puntos_ter} puntos de TER sobre la mediana', cifra: (v) => delta(v, 2), escala: [-1, 1] },
  { t: 'redundante', nombre: 'Redundante', frase: 'correlación desde {redundante_correlacion} con otro fondo', cifra: (v) => cifra(v), escala: [0, 1] },
  { t: 'copia', nombre: 'Copia al índice', frase: 'R² ≥ {indice_r2} y TER ≥ {indice_ter} %, sin batirlo', cifra: (v) => `R² ${cifra(v, 0)}`, escala: [0, 100] },
]
const NOVEDADES: { t: Novedad['tipo']; nombre: string; frase: string }[] = [
  { t: 'gestor', nombre: 'Cambio de gestor', frase: 'en los últimos {novedad_dias} días' },
  { t: 'patrimonio', nombre: 'Patrimonio bajo', frase: 'menos de {novedad_patrimonio_meur} M€' },
  { t: 'salidas', nombre: 'Salidas fuertes', frase: '{novedad_salidas_pct} % del patrimonio en 3 meses' },
  { t: 'entradas', nombre: 'Entradas fuertes', frase: '{novedad_entradas_pct} % del patrimonio en 3 meses' },
]
const CASILLAS: [string, string, string][] = [
  ['solo_myinvestor', 'Alternativas solo de MyInvestor', 'Alternativas y «algo claramente mejor» solo entre fondos que se pueden comprar en MyInvestor (1 sí, 0 no)'],
  ['misma_divisa', 'Solo de la misma divisa', 'Alternativas y «algo claramente mejor» solo entre fondos de la misma divisa (1 sí, 0 no)'],
]
const texto = (v: number) => String(v).replace('.', ',')
const leer = (clave: string, t: string): number | null => {
  const v = Number(t.trim().replace(',', '.')), [a, b] = LIMITES[clave]
  return t.trim() !== '' && v >= a && v <= b ? v : null
}

/** Los umbrales de las señales y las novedades, cada uno en su frase, con los fondos de las carteras que avisan hoy. Las cifras
 *  siguen a lo que se escribe; al salir del campo se guarda y se vuelve a revisar. Al pulsar una señal, dónde cae cada fondo. */
export default function Avisos({ revision, releer }: { revision: Revision | null; releer: () => Promise<void> }) {
  const [filas, setFilas] = useState<Awaited<ReturnType<typeof q.umbrales>> | null>(null)
  const [borrador, setBorrador] = useState<Record<string, string>>({})
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null)
  const [error, setError] = useState('')
  const [abierto, setAbierto] = useState<TipoSenal | null>(null)
  useEffect(() => { q.umbrales().then(setFilas).catch((e: Error) => setError(e.message)) }, [])

  if (error) return <section className="panel p-4"><h2 className="text-lg">Avisos</h2><Fallo>No se han podido leer los umbrales: {error}</Fallo></section>
  if (!filas) return <section className="panel p-4"><h2 className="text-lg">Avisos</h2><p className="py-2 text-suave">Cargando…</p></section>

  const guardados: Record<string, number> = { solo_myinvestor: 0, misma_divisa: 1, indice_r2: 95, indice_ter: 1, ...UMBRALES_NOVEDADES, ...Object.fromEntries(filas.map((f) => [f.clave, f.valor])) }
  const u = { ...guardados }
  for (const [k, t] of Object.entries(borrador)) u[k] = leer(k, t) ?? u[k]
  const soltar = (k: string) => setBorrador((b) => Object.fromEntries(Object.entries(b).filter(([x]) => x !== k)))

  const guardar = async (clave: string, valor: number, descripcion: string) => {
    setAviso({ texto: 'Guardando…' })
    try {
      await q.guardarUmbral(clave, valor, filas.find((f) => f.clave === clave)?.descripcion ?? descripcion)
    } catch (e) { return setAviso({ texto: `No se ha guardado: ${(e as Error).message}`, mal: true }) }
    setFilas((fs) => [...fs!.filter((f) => f.clave !== clave), { clave, valor, descripcion }])
    soltar(clave)
    setAviso({ texto: 'Guardado' })
    releer().catch((e: Error) => setAviso({ texto: `Guardado, pero no se han podido revisar las carteras: ${e.message}`, mal: true }))
  }
  const alSalir = (clave: string, etiqueta: string) => {
    if (!(clave in borrador)) return
    const v = leer(clave, borrador[clave]), [a, b] = LIMITES[clave]
    if (v == null) return setAviso({ texto: `${etiqueta}: escribe un número entre ${texto(a)} y ${texto(b)}`, mal: true })
    if (v === guardados[clave]) { soltar(clave); setAviso(null) } else guardar(clave, v, etiqueta)
  }
  const campo = (clave: string, etiqueta: string) => (
    <input key={clave} value={borrador[clave] ?? texto(guardados[clave])} inputMode="decimal" aria-label={etiqueta} aria-invalid={clave in borrador && leer(clave, borrador[clave]) == null}
      onChange={(e) => { const t = e.target.value; setBorrador((b) => ({ ...b, [clave]: t })) }} onBlur={() => alSalir(clave, etiqueta)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { soltar(clave); setAviso(null) } }}
      className="w-11 border border-gris bg-panel px-1.5 py-0.5 text-right font-semibold outline-none focus:border-foco aria-invalid:border-baja" />
  )
  const frase = (nombre: string, f: string) => f.split(/[{}]/).map((x, i) => (i % 2 ? campo(x, `${nombre}: ${f.replace(/\{(\w+)\}/g, (_, k) => (k === x ? '…' : texto(u[k])))}`) : x))

  const senales = revision && avisosSenales(revision.carteras.flatMap((c) => c.fondos), u)
  const nov = revision?.datosNovedades
  const ns = nov && avisosNovedades(nov, u, hoy())
  const cerca: Record<Novedad['tipo'], () => string> = {
    gestor: () => nov!.find((f) => f.cambios.length)?.nombre ?? 'ninguno',
    patrimonio: () => { const f = nov!.filter((x) => x.patrimonio != null).sort((a, b) => a.patrimonio! - b.patrimonio!)[0]; return f ? `${millones(f.patrimonio)}, ${f.nombre}` : 'sin datos' },
    salidas: () => { const f = conFlujo[0]; return f ? `${pct(f.flujoPct3m, 0)}, ${f.nombre}` : 'sin 3 meses de datos' },
    entradas: () => { const f = conFlujo.at(-1); return f ? `${pct(f.flujoPct3m, 0)}, ${f.nombre}` : 'sin 3 meses de datos' },
  }
  const conFlujo = (nov ?? []).filter((f) => f.flujoPct3m != null).sort((a, b) => a.flujoPct3m! - b.flujoPct3m!)
  const total = revision && new Set(revision.carteras.flatMap((c) => c.fondos.map((f) => f.fondo.isin))).size

  const fila = (nombre: React.ReactNode, f: React.ReactNode, n: number | null | undefined, cercano: string) => (
    <div className="grid min-h-9 grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-x-3 py-0.5 md:grid-cols-[8.25rem_minmax(0,1fr)_2rem_10rem] min-[1400px]:grid-cols-[9rem_minmax(0,1fr)_2.5rem_13rem]">
      <div className="whitespace-nowrap font-semibold">{nombre}</div>
      <div className="text-sm max-md:order-3 max-md:col-span-2">{f}</div>
      <div className={`text-right ${n ? 'font-bold text-aviso' : 'text-suave'}`}>{n == null ? '—' : n ? `▲ ${n}` : 0}</div>
      <div className="truncate text-sm text-suave max-md:order-4 max-md:col-span-2" title={cercano}>{cercano}</div>
    </div>
  )
  return (
    <section className="panel min-w-0 px-4.5 py-3 max-sm:px-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-lg">Avisos</h2>
        <span className="text-xs text-suave">{total == null ? 'revisando tus carteras…' : `cuántos de tus ${total} fondos avisan hoy; pulsa uno para verlos`}</span>
        <span role="status" className={`ml-auto text-xs ${aviso?.mal ? 'text-baja' : 'text-suave'}`}>{aviso?.texto ?? 'Se guarda al salir del campo'}</span>
      </div>
      <div className="mt-1 divide-y divide-borde border-b border-borde tabular">
        <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)_2.5rem] gap-x-3 text-xs text-suave md:grid-cols-[8.25rem_minmax(0,1fr)_2rem_10rem] min-[1400px]:grid-cols-[9rem_minmax(0,1fr)_2.5rem_13rem]">
          <span className="md:col-span-2">Avisa si</span><span className="text-right">Hoy</span><span className="max-md:hidden">El que más se acerca</span>
        </div>
        {SENALES.map((s) => {
          const a = senales?.[s.t], p = a?.puntos[0]
          return (
            <div key={s.t}>
              {fila(<button onClick={() => setAbierto(abierto === s.t ? null : s.t)} aria-expanded={abierto === s.t} disabled={!a?.puntos.length}
                className="dedo flex min-h-7 items-center gap-1.5 text-left enabled:hover:[&>span:last-child]:underline">
                <Icono n={abierto === s.t ? 'abajo' : 'derecha'} className="size-3.5 text-suave" /><span>{s.nombre}</span></button>,
              frase(s.nombre, s.frase), a?.n, p ? `${s.cifra(p.v)}, ${p.nombre}` : a ? 'ninguno que mirar' : '')}
              {abierto === s.t && a && <Reparto a={a} t={s.t} corte={corte(s.t, u)} cifra={s.cifra} escala={s.escala} />}
            </div>
          )
        })}
        <p className="pt-2.5 pb-0.5 text-xs text-suave">Novedades, también en Inicio y en la ficha</p>
        {NOVEDADES.map((s) => <div key={s.t}>{fila(s.nombre, frase(s.nombre, s.frase),
          !ns || ((s.t === 'salidas' || s.t === 'entradas') && !conFlujo.length) ? null : ns[s.t], nov ? cerca[s.t]() : '')}</div>)}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 pt-2.5 text-sm">
        {CASILLAS.map(([k, t, d]) => (
          <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={!!u[k]} onChange={(e) => guardar(k, e.target.checked ? 1 : 0, d)} className="accent-acento" />{t}</label>
        ))}
      </div>
    </section>
  )
}

/** Un punto por fondo en la escala de su cifra; en la zona teja, avisa. Al pasar por un punto (o tocarlo), qué fondo es. */
function Reparto({ a, t, corte: c, cifra: f, escala }: { a: Aviso; t: TipoSenal; corte: number; cifra: (v: number) => string; escala: [number, number] }) {
  const [cual, setCual] = useState<string | null>(null)
  const vs = a.puntos.map((p) => p.v), lo = Math.min(escala[0], ...vs, c), hi = Math.max(escala[1], ...vs, c)
  const x = (v: number) => ((v - lo) / (hi - lo)) * 100
  // los que caen casi en el mismo sitio, uno encima de otro
  const pila = new Map<number, number>()
  const puntos = a.puntos.map((p) => { const k = Math.round(x(p.v) / 2.2), n = pila.get(k) ?? 0; pila.set(k, n + 1); return { ...p, n } })
  const alto = Math.max(3, ...pila.values()) * 13 + 8
  const p = a.puntos.find((y) => y.isin === cual) ?? a.puntos[0]
  return (
    <div className="aparece pb-2.5 md:pl-4">
      <div className="mx-2 text-sm"><strong>{f(p.v)}</strong> {p.nombre}{p.avisa && <span className="text-aviso"> · avisa</span>}</div>
      <div className="relative mx-2 mt-1 border-b border-gris" style={{ height: alto }}>
        <div className="mueve absolute inset-y-0 bg-tinte-baja" style={porDebajo(t) ? { left: 0, width: `${x(c)}%` } : { left: `${x(c)}%`, width: `${100 - x(c)}%` }} />
        <div className="mueve absolute inset-y-0 w-0.5 bg-baja" style={{ left: `calc(${x(c)}% - 1px)` }} />
        {puntos.map((y) => (
          <button key={y.isin} aria-label={`${y.nombre}: ${f(y.v)}${y.avisa ? ', avisa' : ''}`} onMouseEnter={() => setCual(y.isin)} onFocus={() => setCual(y.isin)} onClick={() => setCual(y.isin)}
            className={`absolute h-3 w-3 -translate-x-1/2 rounded-full border border-panel ${y.avisa ? 'bg-baja' : 'bg-texto'} ${y.isin === p.isin ? 'ring-2 ring-foco' : ''}`}
            style={{ left: `${x(y.v)}%`, bottom: 3 + y.n * 13 }} />
        ))}
      </div>
      <div className="relative mx-2 mt-0.5 flex justify-between text-xs text-suave tabular">
        <span>{f(lo)}</span><span>{f(hi)}</span>
        {x(c) > 12 && x(c) < 88 && <span className="absolute -translate-x-1/2 font-semibold text-baja" style={{ left: `${x(c)}%` }}>{f(c)}</span>}
      </div>
      {(t === 'nota' || t === 'empeora' || t === 'mejor') && <p className="mx-2 mt-1 text-xs text-suave">Sin puntos los indexados que siguen a su índice: ahí se mira la diferencia con él, no la nota.{t === 'mejor' && ' Tampoco los que no tienen ninguno mejor.'}</p>}
      {t === 'copia' && <p className="mx-2 mt-1 text-xs text-suave">Solo los activos que cobran desde ese TER y no baten a su índice.</p>}
    </div>
  )
}
