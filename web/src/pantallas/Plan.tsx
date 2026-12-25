import { useEffect, useMemo, useState } from 'react'
import { calcularPlan, categoriasDe, mixtoParecido, seriePlan } from '../calculo/plan'
import type { RefSerie } from '../calculo/cartera'
import { cifra, delta, fecha, hoy } from '../calculo/formato'
import { caidaEn, CRISIS, rendimientos, riesgo } from '../calculo/metricas'
import { base100, inicioComun } from '../calculo/series'
import Grafico from '../componentes/Grafico'
import { tono } from '../componentes/Mejoras'
import MonteCarlo, { Campo } from '../componentes/MonteCarlo'
import TablaCambio from '../componentes/TablaCambio'
import Cargando from '../componentes/Cargando'
import Fallo from '../componentes/Fallo'
import { leerBorrador, ponerBorrador } from '../datos/borrador'
import * as q from '../datos/consultas'

const campo = 'border border-gris bg-panel px-3 py-1.5 text-texto outline-none focus:border-foco'
const GUARDADO = 'guardado' // en «frente a», el plan como está guardado
const COVID = CRISIS.find(([k]) => k === 'covid')!
const mes = (f: string, month: 'short' | 'long' = 'short') => new Date(f + 'T00:00:00Z').toLocaleDateString('es-ES', { month, year: 'numeric', timeZone: 'UTC' })
const corto = (n: string) => n.replace('EUR cubierto', 'cub.').replace('Aggregate', 'Agg.')
/** Tinte de una rentabilidad anual: más fuerte cuanto más lejos de cero. */
const anual = (v: number | undefined) => (v ? tono(v, 0.14) : undefined)

/** El plan guardado, para saber si un borrador es suyo: con pesos iguales, el orden de los huecos puede cambiar. */
const basePlan = (p: q.Plan) => ({ ...p, huecos: p.huecos.map((h) => `${h.indice_id} ${h.peso}`).sort() })

/** Plan de cartera: el reparto por índices (huecos) antes de elegir fondos; al lado, cómo habría ido frente a un mixto o al plan
 *  guardado, y debajo, el Montecarlo. Sin `id`, el primero. */
export default function Plan({ id }: { id?: number }) {
  const [planes, setPlanes] = useState<q.Plan[] | null>(null)
  const [borrador, setBorrador] = useState<q.Plan | null>(null)
  const [indices, setIndices] = useState<Awaited<ReturnType<typeof q.indicesReferencia>>>([])
  const [cats, setCats] = useState<Awaited<ReturnType<typeof q.categoriasReferencia>>>(new Map())
  const [series, setSeries] = useState<Map<string, RefSerie>>(new Map()) // 'indice:<id>' → serie
  const [carteras, setCarteras] = useState<q.Cartera[]>([])
  const [frente, setFrente] = useState('') // lo elegido en «frente a»; vacío, el mixto más parecido
  const [vuelta, setVuelta] = useState(0) // al deshacer, los campos numéricos vuelven a leer su valor
  const [error, setError] = useState('')
  const [fallo, setFallo] = useState('') // algo no ha salido, pero lo escrito sigue en pantalla
  const [ocupado, setOcupado] = useState(false)

  async function leer() {
    const ps = await q.planes()
    setPlanes(ps)
    const p = ps.find((x) => x.id === id)
    if (!id && ps.length) location.replace(`#/plan/${ps[0].id}`)
    setBorrador((p && leerBorrador<q.Plan>(`plan-${p.id}`, basePlan(p))) ?? p ?? null)
  }
  useEffect(() => {
    leer().catch((e: Error) => setError(e.message))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const falla = (e: Error) => setError(e.message)
    q.indicesReferencia().then(setIndices).catch(falla)
    q.categoriasReferencia().then(setCats).catch(falla)
    q.carteras().then(setCarteras).catch(() => {}) // qué carteras salen del plan es accesorio
  }, [])

  const huecos = borrador?.huecos ?? []
  const guardado = planes?.find((p) => p.id === borrador?.id)
  const cambiado = JSON.stringify(guardado) !== JSON.stringify(borrador)
  useEffect(() => {
    if (guardado) ponerBorrador(`plan-${guardado.id}`, basePlan(guardado), cambiado ? borrador : null)
  }, [guardado, borrador, cambiado])
  const mixtos = indices.filter((i) => i.id.startsWith('mixto-'))

  // las series de los índices que falten (y el €STR, para el Sharpe, y los mixtos con los que se compara)
  const claves = [...new Set(['estr', ...mixtos.map((m) => m.id), ...[...huecos, ...(guardado?.huecos ?? [])].map((h) => h.indice_id)])].map((i) => `indice:${i}`)
  const faltan = claves.filter((k) => !series.has(k))
  useEffect(() => {
    if (!faltan.length) return
    q.referenciaSeries(faltan).then((s) => setSeries((m) => new Map([...m, ...faltan.map((k) => [k, s.get(k) ?? { semanal: new Map(), meses: new Map() }] as const)])))
      .catch((e: Error) => setFallo(`No se han podido leer los índices: ${e.message}. Lo que has escrito sigue aquí.`))
  }, [faltan.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const suma = huecos.reduce((s, h) => s + h.peso, 0)
  const listos = huecos.length > 0 && ['estr', ...huecos.map((h) => h.indice_id)].every((i) => series.has(`indice:${i}`))
  const rf = useMemo(() => rendimientos(series.get('indice:estr')?.semanal ?? new Map()), [series])
  const calcular = (hs: q.Hueco[]) => {
    const ss = hs.map((h) => series.get(`indice:${h.indice_id}`))
    const ref = ss.every((s) => s) ? seriePlan(hs.map((h, k) => [ss[k]!, h.peso])) : null
    return ref && { ...calcularPlan(ref, rf, hoy()), covid: caidaEn(ref.semanal, COVID[2], COVID[3])?.[0] }
  }
  const calc = useMemo(() => (listos ? calcular(huecos) : null), [listos, JSON.stringify(huecos), series]) // eslint-disable-line react-hooks/exhaustive-deps
  const antes = useMemo(() => calcular(guardado?.huecos ?? []), [guardado, series]) // eslint-disable-line react-hooks/exhaustive-deps
  const deMixtos = useMemo(() => new Map(mixtos.map((m) => [m.id, calcular([{ indice_id: m.id, peso: 100 }])])), [indices, series]) // eslint-disable-line react-hooks/exhaustive-deps
  const partes = useMemo(() => (listos && suma > 0 ? riesgo(huecos.map((h) => rendimientos(series.get(`indice:${h.indice_id}`)!.semanal)), huecos.map((h) => h.peso))?.partes : null),
    [listos, JSON.stringify(huecos), series]) // eslint-disable-line react-hooks/exhaustive-deps

  const contra = frente || mixtoParecido((antes ?? calc)?.metricas['3a']?.volatilidad, new Map([...deMixtos].map(([i, c]) => [i, c?.metricas['3a']?.volatilidad])))
  const otro = contra === GUARDADO ? antes : deMixtos.get(contra) ?? null
  const nombreOtro = contra === GUARDADO ? 'guardado' : (mixtos.find((m) => m.id === contra)?.nombre ?? '').match(/\d+\/\d+/)?.[0] ?? 'mixto'
  const lineas = useMemo(() => {
    if (!calc) return []
    const desde = inicioComun(otro ? [otro.serie, calc.serie] : [calc.serie], '')
    const de = (nombre: string, serie: typeof calc.serie, color: string) => ({ nombre, corto: nombre, color, serie: base100(serie, desde).map((p) => ({ ...p, valor: p.valor - 100 })) })
    return [...(otro ? [de(nombreOtro, otro.serie, 'suave')] : []), de('plan', calc.serie, 'acento')]
  }, [calc, otro, nombreOtro])

  if (error) return <Fallo>{error}</Fallo>
  if (!planes) return <Cargando pagina />
  if (!planes.length) return (
    <article className="space-y-4">
      <h1>Planes</h1>
      <p className="text-suave">Un plan es el reparto que quieres (por ejemplo, 60 % renta variable global, 30 % renta fija euro y 10 % monetario), simulado con índices antes de elegir fondos.</p>
      <button onClick={() => q.nuevoPlan().then((n) => (location.hash = `#/plan/${n}`)).catch((e: Error) => setError(e.message))} className="boton-pri">Crear un plan</button>
    </article>
  )
  if (!borrador || !guardado) return id ? <p className="text-suave">No existe ese plan.</p> : <Cargando pagina />

  const puedeGuardar = cambiado && !!borrador.nombre.trim() && huecos.length > 0 && huecos.every((h) => h.peso > 0) && Math.abs(suma - 100) < 0.01
  const editar = (x: Partial<q.Plan>) => setBorrador((b) => b && { ...b, ...x })
  const ponHuecos = (hs: q.Hueco[]) => editar({ huecos: hs })
  const nombreDe = (i: string) => indices.find((x) => x.id === i)?.nombre ?? i
  const libres = indices.filter((i) => !huecos.some((h) => h.indice_id === i.id))

  async function hacer(que: string, f: () => Promise<void>) {
    setOcupado(true)
    setFallo('')
    try { await f() } catch (e) { setFallo(`No se ha podido ${que}: ${(e as Error).message}. Lo que has escrito sigue aquí.`) } finally { setOcupado(false) }
  }
  const guardar = () => hacer('guardar', async () => { await q.guardarPlan({ ...borrador, nombre: borrador.nombre.trim() }); await leer() })
  const borrar = () => hacer('borrar el plan', async () => {
    if (!confirm(`¿Borrar el plan «${guardado!.nombre}»? Las carteras que salen de él se quedan, sin plan.`)) return
    await q.borrarPlan(borrador.id)
    location.hash = '#/plan'
  })
  const crearCartera = () => hacer('crear la cartera', async () => {
    const n = await q.crearCartera({ nombre: guardado!.nombre, objetivo: `Plan «${guardado!.nombre}»`, rebalanceo: 'anual', banda: 5, banda_tipo: 'puntos',
      revision: 'diaria', referencia: null, plan_id: guardado!.id })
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

  const suma100 = Math.abs(suma - 100) < 0.01
  const suyas = carteras.filter((c) => c.plan_id === guardado.id)
  const corta = calc && limita && calc.serie[0].fecha > COVID[2]
  const anosPlan = calc && otro ? [...Object.keys(calc.metricas).filter((k) => /^\d{4}$/.test(k)).sort().slice(-8), 'ytd'] : []

  return (
    <article className="space-y-2.5">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1>{guardado.nombre}{' '}
          <span className="text-sm font-normal text-suave">· plan {cambiado ? 'sin guardar' : 'sin cambios'} · {!suyas.length ? 'ninguna cartera sale de él'
            : <>de él {suyas.length === 1 ? 'sale' : 'salen'} {suyas.map((c, i) => <span key={c.id}>{i > 0 && ', '}<a href={`#/cartera/${c.id}`} className="underline">{c.nombre}</a></span>)}</>}</span></h1>
        <div className="flex flex-wrap gap-2 text-sm">
          <button onClick={() => hacer('crear el plan', async () => { location.hash = `#/plan/${await q.nuevoPlan()}` })} disabled={ocupado || cambiado} title={cambiado ? 'Guarda o deshaz antes los cambios' : undefined} className="boton">Plan nuevo</button>
          <button onClick={borrar} disabled={ocupado} className="boton hover:text-baja">Borrar</button>
          <button onClick={crearCartera} disabled={ocupado || cambiado || !guardado.huecos.length} title={cambiado ? 'Guarda antes el plan' : undefined} className="boton">Crear cartera</button>
          {cambiado && <button onClick={() => { setBorrador(guardado); setFallo(''); setVuelta((v) => v + 1) }} disabled={ocupado} className="boton">Deshacer</button>}
          <button onClick={guardar} disabled={!puedeGuardar || ocupado} className="boton-pri">Guardar</button>
        </div>
      </header>
      {planes.length > 1 && (
        <nav aria-label="Planes" className="flex flex-wrap gap-1.5">
          {planes.map((p) => <a key={p.id} href={`#/plan/${p.id}`} aria-current={p.id === borrador.id ? 'page' : undefined}
            className={`border px-2 py-0.5 text-xs ${p.id === borrador.id ? 'border-acento text-acento' : 'border-borde text-suave hover:text-texto'}`}>{p.nombre}</a>)}
        </nav>
      )}
      {fallo && <p role="alert" className="text-sm text-baja">{fallo}</p>}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)]">
        <section className="panel min-w-0 px-4.5 py-4 max-sm:px-3">
          <div className="mb-1 flex flex-wrap items-baseline gap-x-3"><h2 className="text-lg">Reparto</h2><span className="text-xs text-suave max-sm:hidden">La raya ámbar, su peso</span></div>
          {huecos.length > 0 && (
            <table className="w-full table-fixed text-right text-sm tabular">
              <colgroup><col /><col className="w-18" /><col className="w-9" /><col className="w-24 max-sm:hidden" /><col className="w-10" /><col className="w-20 max-sm:hidden" /><col className="w-13" /></colgroup>
              <thead className="text-xs text-suave [&_th]:font-normal"><tr className="h-6">
                <th><span className="sr-only">Índice</span></th><th className="pr-1">Peso, %</th><th />
                <th colSpan={2} className="max-sm:hidden" title="Parte de la volatilidad del plan que pone cada índice, a 3 años">Riesgo que pone, %</th><th className="sm:hidden">Riesgo</th>
                <th className="max-sm:hidden" title="Desde cuándo hay datos del índice">Hay datos</th><th><span className="sr-only">Buscar fondos</span></th></tr></thead>
              <tbody>
                {huecos.map((h, k) => {
                  const nombre = nombreDe(h.indice_id), parte = partes?.[k], de = inicio(h.indice_id)
                  return (
                    <tr key={h.indice_id} className="h-10 border-t border-borde/60">
                      <th scope="row" className="truncate text-left font-normal" title={nombre}>{corto(nombre)}</th>
                      <td><input type="number" min={0} max={100} step={5} value={h.peso} aria-label={`Peso de ${nombre}, %`}
                        onChange={(e) => ponHuecos(huecos.map((x, j) => (j === k ? { ...x, peso: Math.max(0, Number(e.target.value) || 0) } : x)))}
                        className="h-7 w-16 border border-gris bg-panel px-1 text-right font-bold outline-none focus:border-foco" /></td>
                      <td className="text-center"><button onClick={() => ponHuecos(huecos.filter((_, j) => j !== k))} aria-label={`Quitar ${nombre}`} title="Quitar" className="dedo min-h-8 w-full text-suave hover:text-baja">×</button></td>
                      <td className="max-sm:hidden"><span aria-hidden="true" className="relative ml-2 block h-3 bg-segmento">
                        <span className="mueve absolute inset-y-0 left-0 bg-acento" style={{ width: `${Math.min(100, Math.max(0, (parte ?? 0) * 100))}%` }} />
                        <span className="absolute -inset-y-0.5 w-0.5 bg-aviso" style={{ left: `${Math.min(99, suma ? (h.peso / suma) * 100 : 0)}%` }} /></span></td>
                      <td>{parte == null ? '—' : cifra(Math.max(0, parte * 100), 0)}</td>
                      <td className={`max-sm:hidden ${corta && h === limita ? 'font-bold text-aviso' : 'text-suave'}`}>{de ? mes(de) : '—'}</td>
                      <td><button onClick={() => buscar(h.indice_id)} disabled={!categoriasDe(h.indice_id, cats, indices).length} aria-label={`Buscar fondos de ${nombre}`}
                        className="dedo min-h-8 underline disabled:text-suave disabled:no-underline">fondos</button></td>
                    </tr>
                  )
                })}
                <tr className="h-7 border-t border-borde/60 text-suave"><td className="text-left">Suma</td>
                  <td className={`pr-1 ${suma100 ? '' : 'font-bold text-baja'}`}>{cifra(suma, Number.isInteger(suma) ? 0 : 1)}</td><td /><td className="max-sm:hidden" /><td /><td className="max-sm:hidden" /><td /></tr>
              </tbody>
            </table>
          )}
          {huecos.length > 0 && !suma100 && <p role="status" className="text-xs text-aviso">{suma < 100 ? 'Faltan' : 'Sobran'} {cifra(Math.abs(100 - suma), 1)} puntos para poder guardarlo. Mientras, se simula repartido en proporción.</p>}
          <select value="" onChange={(e) => e.target.value && ponHuecos([...huecos, { indice_id: e.target.value, peso: Math.max(0, 100 - suma) || 10 }])}
            aria-label="Añadir un índice" className={`${campo} mt-2 w-full text-sm`}>
            <option value="">+ añadir un índice…</option>
            {libres.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
          </select>
          <div key={vuelta} className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Campo etiqueta="Inicial" unidad="€" valor={borrador.inicial} cambiar={(v) => editar({ inicial: v })} min={0} ancho="w-20" />
            <Campo etiqueta="Aportación" unidad="€ al mes" valor={borrador.aporte} cambiar={(v) => editar({ aporte: v })} min={0} ancho="w-16" ayuda="Cada aportación entra al empezar su mes" />
            <Campo etiqueta="Horizonte" unidad="años" valor={borrador.horizonte} cambiar={(v) => editar({ horizonte: Math.round(v) })} min={1} max={50} ancho="w-14" />
          </div>
          <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-sm">
            <label htmlFor="p-nombre">Nombre</label>
            <input id="p-nombre" value={borrador.nombre} onChange={(e) => editar({ nombre: e.target.value })} className={campo} />
            <label htmlFor="p-notas" className="self-start pt-1.5">Notas</label>
            <textarea id="p-notas" rows={2} value={borrador.notas ?? ''} onChange={(e) => editar({ notas: e.target.value || null })} placeholder="Para qué es, qué riesgo aceptas…" className={`${campo} xl:min-h-24`} />
          </div>
          {corta && <p className="mt-3 text-xs text-suave"><b className="text-aviso">▲ Poca historia, y sin la caída de la covid:</b> {corto(nombreDe(limita.indice_id))} empieza en {mes(calc.serie[0].fecha, 'long')}. El riesgo real puede ser mayor.</p>}
        </section>

        <section className="panel min-w-0 px-4.5 py-4 max-sm:px-3">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><h2 className="text-lg">Cómo habría ido</h2>
            <label className="flex items-center gap-2 text-xs text-suave">frente a
              <select value={contra} onChange={(e) => setFrente(e.target.value)} className="max-w-52 border border-gris bg-panel px-2 py-1 text-sm text-texto outline-none focus:border-foco">
                {mixtos.map((m) => <option key={m.id} value={m.id}>{m.nombre.replace(/ \(.*/, '')}</option>)}
                {guardado.huecos.length > 0 && <option value={GUARDADO}>el plan guardado</option>}
              </select></label></div>
          {!huecos.length ? <p className="text-sm text-suave">Añade índices al reparto para ver cómo habría ido el plan.</p>
            : !listos ? <Cargando alto="h-[28rem]" />
            : sinSerie.length ? <p className="text-sm text-suave">Sin serie para {sinSerie.map((h) => nombreDe(h.indice_id)).join(', ')}.</p>
            : !(suma > 0) ? <p className="text-sm text-suave">Pon algún peso en el reparto.</p>
            : !calc || calc.serie.length < 2 ? <p className="text-sm text-suave">Los índices no tienen historia común suficiente.</p>
            : (
              <>
                <TablaCambio a={otro?.metricas ?? {}} b={calc.metricas} plazosDe={calc.metricas} titulos={[nombreOtro, 'plan', 'diferencia']} />
                {otro && (
                  <div role="group" aria-label="Año a año" tabIndex={0} className="mt-2 overflow-x-auto">
                    <table className="w-full table-fixed text-center text-sm tabular" style={{ minWidth: `${9.5 + (anosPlan.length + 1) * 2.9}rem` }}>
                      <colgroup><col className="w-[9.5rem]" /></colgroup>
                      <thead className="text-xs text-suave [&_th]:font-normal"><tr className="h-5.5"><th className="sticky left-0 z-1 bg-panel text-left">Año a año, %</th>
                        {anosPlan.map((y) => <th key={y} title={y === 'ytd' ? 'Este año, hasta hoy' : undefined}>{y === 'ytd' ? `${hoy().slice(0, 4)}*` : y}</th>)}<th title={`Mayor caída · ${COVID[1]}`}>Covid</th></tr></thead>
                      <tbody>{([['plan', calc], [nombreOtro, otro]] as const).map(([t, x]) => (
                        <tr key={t} className="h-8 border-t border-borde/60"><th scope="row" className="sticky left-0 z-1 bg-panel text-left font-normal">{t}</th>
                          {[...anosPlan.map((y) => x.metricas[y]?.rentabilidad), x.covid].map((v, i) => <td key={i} className={`border-l-2 border-panel ${v == null ? 'text-suave' : 'font-bold'}`} title={v == null ? 'Sin datos de entonces' : undefined} style={anual(v ?? undefined)}>{v == null ? '—' : delta(v * 100, 1)}</td>)}</tr>
                      ))}</tbody>
                    </table>
                  </div>
                )}
                <h3 className="mt-3 text-xs font-normal text-suave">Ganado desde el {fecha(lineas[0]?.serie[0]?.fecha)}, % · índices sin gastos y con pesos constantes</h3>
                <Grafico lineas={lineas} alFinal alto="h-44" />
              </>
            )}
        </section>
      </div>
      {calc && calc.serie.length > 1 && <MonteCarlo sim={calc.serie} de={{ anos: borrador.horizonte, inicial: borrador.inicial, aporte: borrador.aporte }} />}
    </article>
  )
}
