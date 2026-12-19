import { useEffect, useMemo, useState } from 'react'
import { calcularPlan, categoriasDe, seriePlan } from '../calculo/plan'
import type { RefSerie } from '../calculo/cartera'
import { cifra, fecha, hoy, pct } from '../calculo/formato'
import { rendimientos } from '../calculo/metricas'
import { base100 } from '../calculo/series'
import { AnoAno } from '../componentes/EstadisticasCartera'
import Grafico from '../componentes/Grafico'
import MonteCarlo from '../componentes/MonteCarlo'
import Tarjeta from '../componentes/Tarjeta'
import Cargando from '../componentes/Cargando'
import Fallo from '../componentes/Fallo'
import * as q from '../datos/consultas'

const campo = 'rounded-md border border-borde bg-panel px-2 py-1 text-texto outline-none focus:border-acento'
// [nombre, clave, formato]
const CIFRAS: [string, string, (v: number | undefined) => string][] = [
  ['Rentabilidad anual', 'rentabilidad', (v) => pct(v)],
  ['Volatilidad', 'volatilidad', (v) => pct(v, 1, false)],
  ['Caída máxima', 'max_caida', (v) => pct(v)],
  ['Sharpe', 'sharpe', (v) => cifra(v)],
]
const VENTANAS = [['3a', '3 años'], ['5a', '5 años'], ['10a', '10 años']] as const

/** Plan de cartera: el reparto por índices (huecos), simulado y con Montecarlo, antes de elegir fondos. Sin `id`, el primero. */
export default function Plan({ id }: { id?: number }) {
  const [planes, setPlanes] = useState<q.Plan[] | null>(null)
  const [borrador, setBorrador] = useState<q.Plan | null>(null)
  const [indices, setIndices] = useState<Awaited<ReturnType<typeof q.indicesReferencia>>>([])
  const [cats, setCats] = useState<Awaited<ReturnType<typeof q.categoriasReferencia>>>(new Map())
  const [series, setSeries] = useState<Map<string, RefSerie>>(new Map()) // 'indice:<id>' → serie
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function leer() {
    const ps = await q.planes()
    setPlanes(ps)
    const p = ps.find((x) => x.id === id)
    if (!id && ps.length) location.replace(`#/plan/${ps[0].id}`)
    setBorrador(p ?? null)
  }
  useEffect(() => {
    leer().catch((e: Error) => setError(e.message))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const falla = (e: Error) => setError(e.message)
    q.indicesReferencia().then(setIndices).catch(falla)
    q.categoriasReferencia().then(setCats).catch(falla)
  }, [])

  // las series de los índices que falten (y el €STR, para el Sharpe)
  const claves = ['indice:estr', ...(borrador?.huecos ?? []).map((h) => `indice:${h.indice_id}`)]
  const faltan = claves.filter((k) => !series.has(k))
  useEffect(() => {
    if (!faltan.length) return
    q.referenciaSeries(faltan).then((s) => setSeries((m) => new Map([...m, ...faltan.map((k) => [k, s.get(k) ?? { semanal: new Map(), meses: new Map() }] as const)])))
      .catch((e: Error) => setError(e.message))
  }, [faltan.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const huecos = borrador?.huecos ?? []
  const suma = huecos.reduce((s, h) => s + h.peso, 0)
  const listos = huecos.length > 0 && !faltan.length
  const ref = useMemo(() => (listos ? seriePlan(huecos.map((h) => [series.get(`indice:${h.indice_id}`)!, h.peso])) : null),
    [listos, JSON.stringify(huecos), series]) // eslint-disable-line react-hooks/exhaustive-deps
  const rf = useMemo(() => rendimientos(series.get('indice:estr')?.semanal ?? new Map()), [series])
  const calc = useMemo(() => (ref ? calcularPlan(ref, rf, hoy()) : null), [ref, rf])

  if (error) return <Fallo>{error}</Fallo>
  if (!planes) return <Cargando pagina />
  if (!planes.length) return (
    <article className="space-y-4">
      <h1>Planes</h1>
      <p className="text-suave">Un plan es el reparto que quieres (por ejemplo, 60 % renta variable global, 30 % renta fija euro y 10 % monetario), simulado con índices antes de elegir fondos.</p>
      <button onClick={() => q.nuevoPlan().then((n) => (location.hash = `#/plan/${n}`)).catch((e: Error) => setError(e.message))} className="boton-pri">Crear un plan</button>
    </article>
  )
  if (!borrador) return id ? <p className="text-suave">No existe ese plan.</p> : <Cargando pagina />

  const guardado = planes.find((p) => p.id === borrador.id)!
  const cambiado = JSON.stringify(guardado) !== JSON.stringify(borrador)
  const puedeGuardar = cambiado && !!borrador.nombre.trim() && huecos.length > 0 && huecos.every((h) => h.peso > 0) && Math.abs(suma - 100) < 0.01
  const editar = (x: Partial<q.Plan>) => setBorrador((b) => b && { ...b, ...x })
  const ponHuecos = (hs: q.Hueco[]) => editar({ huecos: hs })
  const nombreDe = (i: string) => indices.find((x) => x.id === i)?.nombre ?? i
  const libres = indices.filter((i) => !huecos.some((h) => h.indice_id === i.id))

  async function hacer(f: () => Promise<void>) {
    setOcupado(true)
    try { await f() } catch (e) { setError((e as Error).message) } finally { setOcupado(false) }
  }
  const guardar = () => hacer(async () => { await q.guardarPlan({ ...borrador, nombre: borrador.nombre.trim() }); await leer() })
  const borrar = () => hacer(async () => {
    if (!confirm(`¿Borrar el plan «${guardado.nombre}»? Las carteras que salen de él se quedan, sin plan.`)) return
    await q.borrarPlan(borrador.id)
    location.hash = '#/plan'
  })
  const crearCartera = () => hacer(async () => {
    const n = await q.crearCartera({ nombre: guardado.nombre, objetivo: `Plan «${guardado.nombre}»`, rebalanceo: 'anual', banda: 5, banda_tipo: 'puntos',
      revision: 'diaria', referencia: null, plan_id: guardado.id })
    location.hash = `#/cartera/${n}`
  })
  // el screener con las categorías del hueco (y el resto de filtros limpios, salvo «solo MyInvestor»)
  function buscar(indice: string) {
    try {
      const g = JSON.parse(sessionStorage.getItem('screener') ?? '{}')
      sessionStorage.setItem('screener', JSON.stringify({ ...g, filtros: { soloMyinvestor: g.filtros?.soloMyinvestor ?? true, categorias: categoriasDe(indice, cats, indices) }, sel: null, y: 0 }))
    } catch { /* sin almacenamiento: el screener abre como estaba */ }
    location.hash = '#/screener'
  }

  // el índice con menos historia marca desde cuándo se puede simular
  const inicio = (i: string) => series.get(`indice:${i}`)?.semanal.keys().next().value as string | undefined
  const limita = listos ? [...huecos].sort((a, b) => (inicio(b.indice_id) ?? '').localeCompare(inicio(a.indice_id) ?? ''))[0] : null
  const sinSerie = listos ? huecos.filter((h) => !series.get(`indice:${h.indice_id}`)!.semanal.size) : []

  return (
    <article className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="min-w-0 space-y-1.5">
          <h1>{guardado.nombre}</h1>
          <p className="text-sm text-suave">Plan · {guardado.huecos.length} {guardado.huecos.length === 1 ? 'hueco' : 'huecos'} · {guardado.horizonte} años</p>
          {planes.length > 1 && (
            <nav aria-label="Planes" className="flex flex-wrap gap-1.5">
              {planes.map((p) => <a key={p.id} href={`#/plan/${p.id}`} aria-current={p.id === borrador.id ? 'page' : undefined}
                className={`rounded-sm border px-2 py-0.5 text-xs ${p.id === borrador.id ? 'border-acento text-acento' : 'border-borde text-suave hover:text-texto'}`}>{p.nombre}</a>)}
            </nav>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={() => hacer(async () => { location.hash = `#/plan/${await q.nuevoPlan()}` })} disabled={ocupado} className="boton">Plan nuevo</button>
          <button onClick={crearCartera} disabled={ocupado || cambiado || !guardado.huecos.length} title={cambiado ? 'Guarda antes el plan' : undefined}
            className="boton">Crear cartera</button>
          {cambiado && <button onClick={() => setBorrador(guardado)} disabled={ocupado} className="boton">Deshacer</button>}
          <button onClick={guardar} disabled={!puedeGuardar || ocupado} className="boton-pri">Guardar</button>
          <button onClick={borrar} disabled={ocupado} className="boton hover:text-baja">Borrar</button>
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <aside className="space-y-5">
          <Tarjeta titulo="Datos">
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-sm">
              <label htmlFor="p-nombre" className="text-suave">Nombre</label>
              <input id="p-nombre" value={borrador.nombre} onChange={(e) => editar({ nombre: e.target.value })} className={`${campo} font-semibold`} />
              <label htmlFor="p-horizonte" className="text-suave">Horizonte</label>
              <span className="flex items-center gap-2"><input id="p-horizonte" type="number" min={1} max={50} value={borrador.horizonte}
                onChange={(e) => editar({ horizonte: Math.min(50, Math.max(1, Math.round(Number(e.target.value) || 1))) })} className={`${campo} w-20 text-right`} /> años</span>
              <label htmlFor="p-inicial" className="text-suave">Inicial</label>
              <span className="flex items-center gap-2"><input id="p-inicial" type="number" min={0} step={1000} value={borrador.inicial}
                onChange={(e) => editar({ inicial: Math.max(0, Number(e.target.value) || 0) })} className={`${campo} w-28 text-right`} /> €</span>
              <label htmlFor="p-aporte" className="text-suave">Aportación</label>
              <span className="flex items-center gap-2"><input id="p-aporte" type="number" min={0} step={50} value={borrador.aporte}
                onChange={(e) => editar({ aporte: Math.max(0, Number(e.target.value) || 0) })} className={`${campo} w-28 text-right`} /> € al mes</span>
              <label htmlFor="p-notas" className="self-start pt-1 text-suave">Notas</label>
              <textarea id="p-notas" rows={3} value={borrador.notas ?? ''} onChange={(e) => editar({ notas: e.target.value || null })}
                placeholder="Para qué es, qué riesgo aceptas…" className={campo} />
            </div>
          </Tarjeta>

          <Tarjeta titulo="Reparto" extra={<span className={`text-xs tabular ${Math.abs(suma - 100) < 0.01 ? 'text-sube' : 'text-baja'}`}>
            {Math.abs(suma - 100) < 0.01 ? 'suman 100 %' : `suman ${cifra(suma, 1)} %: ${suma > 100 ? 'sobran' : 'faltan'} ${cifra(Math.abs(100 - suma), 1)}`}</span>}>
            <ul className="space-y-2">
              {huecos.map((h, k) => (
                <li key={h.indice_id} className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm" title={nombreDe(h.indice_id)}>{nombreDe(h.indice_id)}</span>
                    <input type="number" min={0} max={100} step={5} value={h.peso} aria-label={`Peso de ${nombreDe(h.indice_id)}`}
                      onChange={(e) => ponHuecos(huecos.map((x, j) => (j === k ? { ...x, peso: Math.max(0, Number(e.target.value) || 0) } : x)))}
                      className={`${campo} w-16 text-right`} />
                    <span className="text-sm text-suave">%</span>
                    <button onClick={() => ponHuecos(huecos.filter((_, j) => j !== k))} aria-label={`Quitar ${nombreDe(h.indice_id)}`}
                      className="min-h-7 min-w-7 text-suave hover:text-baja">✕</button>
                  </div>
                  <span aria-hidden="true" className="block h-1 overflow-hidden rounded-xs bg-borde/55">
                    <span className="block h-full bg-acento" style={{ width: `${Math.min(h.peso, 100)}%` }} />
                  </span>
                  <button onClick={() => buscar(h.indice_id)} disabled={!categoriasDe(h.indice_id, cats, indices).length}
                    className="text-xs text-suave hover:text-acento disabled:opacity-50">Buscar fondos →</button>
                </li>
              ))}
            </ul>
            <select value="" onChange={(e) => e.target.value && ponHuecos([...huecos, { indice_id: e.target.value, peso: Math.max(0, 100 - suma) || 10 }])}
              aria-label="Añadir un hueco" className={`${campo} mt-3 w-full text-sm`}>
              <option value="">+ añadir un hueco (índice)…</option>
              {libres.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
            </select>
            {huecos.length > 0 && Math.abs(suma - 100) >= 0.01 && <p className="mt-2 text-xs text-suave">Para guardar, los pesos deben sumar 100 %. Mientras, se simula con los pesos en proporción.</p>}
          </Tarjeta>
        </aside>

        <div className="min-w-0 space-y-4">
          {!huecos.length ? <Tarjeta><p className="text-suave">Añade huecos al reparto para ver cómo habría ido el plan.</p></Tarjeta>
            : !listos ? <Cargando />
            : sinSerie.length ? <Tarjeta><p className="text-suave">Sin serie para {sinSerie.map((h) => nombreDe(h.indice_id)).join(', ')}.</p></Tarjeta>
            : !calc || calc.serie.length < 2 ? <Tarjeta><p className="text-suave">Los índices no tienen historia común suficiente.</p></Tarjeta>
            : (
              <>
                <Tarjeta titulo="Cómo habría ido">
                  <Grafico lineas={[{ nombre: borrador.nombre || 'Plan', serie: base100(calc.serie, calc.serie[0].fecha), color: 'acento' }]} alto="h-52 sm:h-56" />
                  <p className="text-xs text-suave">
                    Índices sin gastos, pesos constantes · base 100 el {fecha(calc.serie[0].fecha)}{limita && huecos.length > 1 && `, limitada por ${nombreDe(limita.indice_id)}`}.
                  </p>
                </Tarjeta>
                <Tarjeta titulo="Cifras">
                  <table className="w-full text-sm tabular">
                    <thead><tr className="text-left text-xs text-suave"><th className="py-1 font-normal" />{VENTANAS.map(([, t]) => <th key={t} className="py-1 text-right font-normal">{t}</th>)}</tr></thead>
                    <tbody>
                      {CIFRAS.map(([t, k, fmt]) => (
                        <tr key={k} className="border-t border-borde">
                          <th scope="row" className="py-1.5 text-left font-normal">{t}</th>
                          {VENTANAS.map(([v]) => <td key={v} className="py-1.5 text-right">{calc.metricas[v]?.[k] == null ? '—' : fmt(calc.metricas[v][k])}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Tarjeta>
                <AnoAno metricas={calc.metricas} referencia={null} nombre="plan" />
                <Tarjeta titulo="Montecarlo">
                  <MonteCarlo key={`${guardado.id}|${borrador.horizonte}|${borrador.inicial}|${borrador.aporte}`} sim={calc.serie}
                    de={{ anos: borrador.horizonte, inicial: borrador.inicial, aporte: borrador.aporte }} />
                </Tarjeta>
              </>
            )}
        </div>
      </div>
    </article>
  )
}
