import { useEffect, useMemo, useState } from 'react'
import { calcularCartera, cambiosCartera, estadoRecibida, type RefSerie } from '../calculo/cartera'
import { frentePlan } from '../calculo/plan'
import { cifra, fecha, hoy, pct } from '../calculo/formato'
import { rendimientos, simularCartera, type Bandas } from '../calculo/metricas'
import { divisas, exposicion } from '../calculo/exposicion'
import { base100, haceAnos, lineasCartera } from '../calculo/series'
import Buscador from '../componentes/Buscador'
import Reparto from '../componentes/Reparto'
import { MiniTarjeta } from '../componentes/TarjetaCartera'
import { SIN_CARTERA, tintas, tokenDe } from '../calculo/jornada'
import { AnoAno, costeCartera, Juntos } from '../componentes/EstadisticasCartera'
import { conjunto, FranjaConjunto, TablaFondos } from '../componentes/FondosCartera'
import MetricasCartera from '../componentes/MapaCartera'
import { textoBanda } from '../calculo/pendientes'
import Exposicion from '../componentes/Exposicion'
import Franja from '../componentes/Franja'
import Grafico from '../componentes/Grafico'
import MonteCarlo from '../componentes/MonteCarlo'
import Tarjeta from '../componentes/Tarjeta'
import { escribiendo } from '../componentes/teclas'
import * as q from '../datos/consultas'
import { revisar, type FondoRevisado } from '../datos/revision'
import { cargarFondo, type DatosFondo } from '../datos/series'
import Cargando from '../componentes/Cargando'
import Fallo from '../componentes/Fallo'
import Informe from '../componentes/Informe'

type Linea = { fondo: q.Fondo; peso: number }
type Borrador = q.CarteraEditable & { fondos: Linea[]; motivo: string }

const PESTANAS = ['resumen', 'fondos', 'métricas', 'exposición', 'futuro', 'cambios'] as const
type Pestana = (typeof PESTANAS)[number]
const RANGOS = [['1A', 1], ['3A', 3], ['5A', 5], ['10A', 10], ['Todo', 0]] as const
const campo = 'rounded-sm border border-gris bg-panel px-3 py-1.5 text-texto outline-none focus:border-foco'
const tono = (v: number | null | undefined) => (v == null ? 'text-suave' : v >= 0 ? 'text-sube' : 'text-baja')

const REVISION = { diaria: 'cada día', mensual: 'cada mes', trimestral: 'cada trimestre', semestral: 'cada semestre', anual: 'cada año' }
const textoBandas = (b: Bandas) => `por bandas de ${textoBanda(b)}, revisadas ${REVISION[b.revision]}`

/** Una cartera: fondos y pesos, valor simulado, estadísticas y X-Ray. Las modelo se editan aquí y todo se recalcula al momento;
 *  la real (`recibida`) llega de Finanzas y solo se mira. */
export default function Cartera({ id, finanzas }: { id: number; finanzas: string | null }) {
  const [guardada, setGuardada] = useState<{ cartera: q.Cartera; fondos: Linea[] } | null | undefined>(undefined)
  const [cats, setCats] = useState<Awaited<ReturnType<typeof q.categoriasReferencia>> | null>(null)
  const [rf, setRf] = useState<Map<string, number>>(new Map())
  const [datos, setDatos] = useState<Map<string, DatosFondo>>(new Map())
  const [historial, setHistorial] = useState<q.Cambio[]>([])
  const [borrador, setBorrador] = useState<Borrador | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [revision, setRevision] = useState<Map<string, FondoRevisado>>(new Map())
  const [avisoDiv, setAvisoDiv] = useState<string | null>(null)
  const [pestana, setPestana] = useState<Pestana>('resumen')
  const [rango, setRango] = useState(0)
  const [indices, setIndices] = useState<{ id: string; nombre: string; cubierto: string | null }[]>([])
  const [planes, setPlanes] = useState<q.Plan[]>([])
  const [refFija, setRefFija] = useState<RefSerie | null>(null)

  async function leer() {
    const [c, cs, estr, h] = await Promise.all([q.cartera(id), q.categoriasReferencia(), q.referenciaSeries(['indice:estr']), q.cambios(id)])
    setCats(cs)
    setRf(rendimientos(estr.get('indice:estr')?.semanal ?? new Map()))
    setHistorial(h)
    setGuardada(c)
    setRefFija(c ? await q.refCartera(c.cartera) : null)
    if (c?.fondos.length) q.baseDiversificacion(id).then((b) => setAvisoDiv(q.avisoDiversificacion(b, c.fondos.map((f) => f.fondo.isin)))).catch((e: Error) => setError(e.message))
    // señales de sus fondos: el punto junto a cada uno; el detalle, en Revisión
    revisar([id]).then((r) => {
      setRevision(new Map(r.carteras[0]?.fondos.map((f) => [f.fondo.isin, f])))
    }).catch((e: Error) => setError(e.message))
    if (c && !c.fondos.length && !c.cartera.recibida) { setBorrador({ ...c.cartera, fondos: [], motivo: '' }); setPestana('fondos') } // cartera nueva: directa a editar
  }
  const [informe, setInforme] = useState(false)
  const [tinta, setTinta] = useState(SIN_CARTERA) // el color de la cartera, el mismo que en Inicio
  useEffect(() => {
    leer().catch((e: Error) => setError(e.message))
    q.indicesReferencia().then(setIndices).catch((e: Error) => setError(e.message))
    q.planes().then(setPlanes).catch((e: Error) => setError(e.message))
    q.carteras().then((cs) => setTinta(tintas(cs.map((c) => c.id)).get(id) ?? SIN_CARTERA)).catch((e: Error) => setError(e.message))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const cartera = borrador ?? (guardada ? { ...guardada.cartera, fondos: guardada.fondos } : null)
  const lineas = cartera?.fondos ?? []

  // Carga lo que falte de cada fondo (también los que se añaden al editar)
  const faltan = lineas.filter((l) => !datos.has(l.fondo.isin)).map((l) => l.fondo)
  useEffect(() => {
    if (!cats || !faltan.length) return
    let vigente = true
    Promise.all(faltan.map(async (f) => [f.isin, await cargarFondo(f, cats)] as const))
      .then((nuevos) => vigente && setDatos((d) => new Map([...d, ...nuevos])))
      .catch((e: Error) => setError(e.message))
    return () => { vigente = false }
  }, [cats, faltan.map((f) => f.isin).join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const listos = lineas.length > 0 && lineas.every((l) => datos.has(l.fondo.isin))
  const conPeso = lineas.filter((l) => l.peso > 0)
  const fondosCalc = useMemo(
    () => (listos ? conPeso.map((l) => ({ isin: l.fondo.isin, peso: l.peso, ...datos.get(l.fondo.isin)!, vol3: datos.get(l.fondo.isin)!.metricas.get('3a|volatilidad') ?? null })) : []),
    [listos, datos, JSON.stringify(conPeso.map((l) => [l.fondo.isin, l.peso]))], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const reb = cartera?.rebalanceo ?? 'anual'
  const bandas = useMemo<Bandas>(() => ({ banda: cartera?.banda || 5, tipo: cartera?.banda_tipo ?? 'puntos', revision: cartera?.revision ?? 'diaria' }),
    [cartera?.banda, cartera?.banda_tipo, cartera?.revision])
  const simulacion = useMemo(() => simularCartera(fondosCalc, reb, bandas), [fondosCalc, reb, bandas])
  const sim = simulacion.valor
  const calc = useMemo(() => (fondosCalc.length ? calcularCartera(fondosCalc, reb, rf, hoy(), bandas, refFija) : null), [fondosCalc, reb, rf, bandas, refFija])
  // Al editar, la cartera guardada calculada igual, para enseñar cuánto cambia cada cifra.
  const fondosGuardados = useMemo(() => (borrador && guardada
    ? guardada.fondos.filter((l) => l.peso > 0 && datos.has(l.fondo.isin))
      .map((l) => ({ isin: l.fondo.isin, peso: l.peso, ...datos.get(l.fondo.isin)!, vol3: datos.get(l.fondo.isin)!.metricas.get('3a|volatilidad') ?? null }))
    : []), [borrador != null, guardada, datos]) // eslint-disable-line react-hooks/exhaustive-deps
  const calcGuardado = useMemo(() => {
    if (!guardada || !fondosGuardados.length || fondosGuardados.length !== guardada.fondos.filter((l) => l.peso > 0).length) return null
    const g = guardada.cartera
    return calcularCartera(fondosGuardados, g.rebalanceo, rf, hoy(), { banda: g.banda || 5, tipo: g.banda_tipo, revision: g.revision }, refFija)
  }, [fondosGuardados, guardada, rf, refFija])
  const grafica = useMemo(() => {
    if (sim.length < 2) return []
    const desde = rango ? haceAnos(sim.at(-1)!.fecha, rango) : sim[0].fecha
    return lineasCartera(cartera?.nombre ?? 'Cartera', base100(sim, desde < sim[0].fecha ? sim[0].fecha : desde), calc?.referenciaSerie ?? [], tokenDe(tinta))
      .map((l, i) => ({ ...l, relleno: i === 0 }))
  }, [sim, rango, calc, cartera?.nombre, tinta])

  const movilesCartera = useMemo(() => [{ nombre: cartera?.nombre ?? 'Cartera', serie: sim, color: tokenDe(tinta) },
    ...(calc?.referenciaSerie.length ? [{ nombre: 'Referencia', serie: calc.referenciaSerie, color: 'suave' }] : [])], [sim, calc, cartera?.nombre, tinta])

  // ← y → cambian de pestaña, como en la ficha
  const pestanas = PESTANAS.filter((p) => p !== 'cambios' || historial.length > 0)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (escribiendo(e) || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
      const i = pestanas.indexOf(pestana) + (e.key === 'ArrowRight' ? 1 : -1)
      if (pestanas[i]) setPestana(pestanas[i])
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  })

  if (error) return <Fallo>No se ha podido leer o guardar la cartera: {error}</Fallo>
  if (guardada === undefined) return <Cargando pagina />
  if (!guardada || !cartera) return <p className="text-suave">No existe esa cartera.</p>

  const suma = lineas.reduce((s, l) => s + l.peso, 0)
  const sinDatos = conPeso.filter((l) => datos.get(l.fondo.isin)?.serie.length === 0)
  const limita = [...fondosCalc].filter((f) => f.serie.length).sort((a, b) => b.serie[0].fecha.localeCompare(a.serie[0].fecha))[0]
  const nombreDe = (isin: string) => lineas.find((l) => l.fondo.isin === isin)?.fondo.nombre ?? guardada.fondos.find((l) => l.fondo.isin === isin)?.fondo.nombre ?? isin
  const editar = (cambio: Partial<Borrador>) => setBorrador((b) => (b ? { ...b, ...cambio } : b))
  const puedeGuardar = borrador && borrador.nombre.trim() && borrador.banda > 0 && borrador.banda <= 100 && lineas.length > 0 && Math.abs(suma - 100) < 0.01 && lineas.every((l) => l.peso > 0)

  async function hacer(accion: () => Promise<void>) {
    setOcupado(true)
    try { await accion() } catch (e) { setError((e as Error).message) } finally { setOcupado(false) }
  }

  async function guardar() {
    if (!borrador) return
    const cambios = cambiosCartera(new Map(guardada!.fondos.map((l) => [l.fondo.isin, l.peso])), new Map(borrador.fondos.map((l) => [l.fondo.isin, l.peso])),
      borrador.motivo, nombreDe)
    await q.guardarCartera(id, { nombre: borrador.nombre.trim(), objetivo: borrador.objetivo?.trim() || null, rebalanceo: borrador.rebalanceo, banda: borrador.banda, banda_tipo: borrador.banda_tipo, revision: borrador.revision, referencia: guardada!.cartera.referencia },
      borrador.fondos.map((l) => ({ isin: l.fondo.isin, peso: l.peso })), cambios)
    setBorrador(null)
    await leer()
  }

  async function duplicar() {
    const { id: _, nombre, ...resto } = guardada!.cartera
    const nuevo = await q.crearCartera({ ...resto, nombre: `${nombre} (copia)` },
      guardada!.fondos.map((l) => ({ isin: l.fondo.isin, peso: l.peso })))
    location.hash = `#/cartera/${nuevo}`
  }

  // Se guarda al momento, sin pasar por «Editar»: es una forma de mirar la cartera, no un cambio de fondos.
  async function cambiarReferencia(ref: string | null) {
    await q.elegirReferencia(id, ref)
    setRefFija(await q.refCartera({ referencia: ref, plan_id: guardada!.cartera.plan_id }))
    setGuardada((g) => g && { ...g, cartera: { ...g.cartera, referencia: ref } })
  }

  // como la referencia: se guarda al momento
  async function cambiarPlan(plan_id: number | null) {
    await q.enlazarPlan(id, plan_id)
    setRefFija(await q.refCartera({ referencia: guardada!.cartera.referencia, plan_id }))
    setGuardada((g) => g && { ...g, cartera: { ...g.cartera, plan_id } })
  }

  // cartera nueva sin guardar: se borra, no queda vacía en la lista
  async function descartar() {
    await q.borrarCartera(id)
    location.hash = '#/'
  }

  async function archivar() {
    if (!confirm(`¿Archivar «${guardada!.cartera.nombre}»? Deja de verse y de actualizarse a diario.`)) return
    await q.archivarCartera(id)
    location.hash = '#/'
  }

  const ter = (f: q.Fondo) => (f.ter == null ? null : Number(f.ter))
  const editarPesos = borrador ? {
    peso: (k: number, v: number) => editar({ fondos: lineas.map((l, j) => (j === k ? { ...l, peso: v } : l)) }),
    quitar: (k: number) => editar({ fondos: lineas.filter((_, j) => j !== k) }),
  } : undefined
  const fondosE = conPeso.map((l) => ({ isin: l.fondo.isin, nombre: l.fondo.nombre, peso: l.peso, ter: ter(l.fondo), c: datos.get(l.fondo.isin)?.comp ?? null }))
  const coste = costeCartera(fondosE)
  const expo = listos ? exposicion(fondosE.map((f) => ({ peso: f.peso, nombre: f.nombre, c: f.c }))) : null
  const m = calc?.metricas
  const ref = calc?.referencia ?? {}
  // rentabilidad acumulada del periodo del gráfico: la cartera (0) y su referencia (1), de las mismas series
  const acum = (i: number) => { const t = grafica[i]?.serie; return t && t.length > 1 ? t.at(-1)!.valor / t[0].valor - 1 : null }
  const real = guardada.cartera.recibida ? estadoRecibida(guardada.cartera.recibida, new Date()) : null
  const pesoHoy = new Map(real ? [] : calc?.fondos.map((f) => [f.isin, f.pesoHoy])) // el peso recibido ya es el de hoy
  const hayCalculo = listos && !sinDatos.length
  const porPeso = [...lineas].sort((x, y) => y.peso - x.peso).map((l) => ({ isin: l.fondo.isin as string | null, nombre: l.fondo.nombre, peso: l.peso, otros: 0 }))
  const principales = porPeso.length > 10
    ? [...porPeso.slice(0, 9), { isin: null, nombre: '', peso: porPeso.slice(9).reduce((t, l) => t + l.peso, 0), otros: porPeso.length - 9 }]
    : porPeso
  const sinCalculo = !lineas.length ? <p className="text-suave">La cartera no tiene fondos todavía: añádelos con «Editar».</p>
    : !listos ? <p className="text-suave">Cargando precios…</p>
    : sinDatos.length ? <p className="text-suave">Sin precios todavía: {sinDatos.map((l) => l.fondo.nombre).join(', ')}. Se cargan en la próxima descarga (los fondos de una cartera se descargan cada día).</p>
    : <p className="text-suave">Sin historia común suficiente entre los fondos para calcular la cartera.</p>
  const rangos = RANGOS.filter(([, n]) => !n || (sim.length > 1 && haceAnos(sim.at(-1)!.fecha, n) >= sim[0].fecha))

  const refActual = guardada.cartera.referencia
  const plan = planes.find((p) => p.id === guardada.cartera.plan_id)
  const textoRef = refActual ? indices.find((i) => i.id === refActual)?.nombre ?? refActual
    : plan ? `el plan «${plan.nombre}»` : 'la de cada fondo combinada con sus pesos'
  const nombreIndice = (i: string) => indices.find((x) => x.id === i)?.nombre ?? i
  const frente = plan && conPeso.length
    ? frentePlan(plan.huecos, conPeso.map((l) => ({ isin: l.fondo.isin, peso: l.peso, indice_id: l.fondo.indice_id })),
      new Map(indices.filter((i) => i.cubierto).map((i) => [i.id, i.cubierto!])))
    : null
  const selectorRef = (
    // ancho tope: el nombre del índice más largo no empuja la fila
    <select value={refActual ?? ''} disabled={ocupado} onChange={(e) => hacer(() => cambiarReferencia(e.target.value || null))} aria-label="Referencia"
      className="max-w-[22rem] min-w-0 truncate border border-borde bg-panel px-1.5 py-0.5 text-xs text-texto outline-none focus:border-acento">
      <option value="">{plan ? 'el plan' : 'combinada de los fondos'}</option>
      {indices.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
    </select>
  )

  // Lo que dice la cartera en conjunto (Resumen y Fondos) y, al editar, la guardada para comparar
  const ahora = conjunto(hayCalculo ? calc : null, coste, fondosE)
  const fondosGuardadosE = guardada.fondos.filter((l) => l.peso > 0).map((l) => ({ nombre: l.fondo.nombre, peso: l.peso, ter: ter(l.fondo) }))
  const antes = borrador ? conjunto(calcGuardado, costeCartera(fondosGuardadosE), fondosGuardadosE) : undefined
  const riesgoDe = new Map(calc?.fondos.map((f) => [f.isin, f.riesgo]))
  const expoRiesgo = hayCalculo && calc && fondosE.every((f) => riesgoDe.get(f.isin) != null)
    ? exposicion(fondosE.map((f) => ({ peso: Math.max(0, riesgoDe.get(f.isin)! * 100), nombre: f.nombre, c: f.c }))) : null

  if (informe && hayCalculo && calc && !borrador) {
    const n = simulacion.rebalanceos
    return <Informe real={!!real} nombre={cartera.nombre || 'Sin nombre'} objetivo={cartera.objetivo} textoRef={textoRef} calc={calc} sim={sim} fondos={conPeso} coste={coste} expo={expo}
      rebalanceo={`rebalanceo ${cartera.rebalanceo === 'bandas' ? textoBandas(bandas) : cartera.rebalanceo} (${n} ${n === 1 ? 'vez' : 'veces'})`}
      divisas={divisas(conPeso.map((l) => ({ peso: l.peso, nombre: l.fondo.nombre, categoria: l.fondo.categoria, c: datos.get(l.fondo.isin)?.comp ?? null })))}
      volver={() => setInforme(false)} />
  }
  return (
    <article className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 space-y-1.5">
          <h1><MiniTarjeta tinta={tinta} className="mr-2.5 h-5! w-8! align-[-1px]" />{cartera.nombre || 'Sin nombre'}</h1>
          <p className="text-sm text-suave">{real ? <>Llega de Finanzas · pesos de hoy · <span className={real.vieja ? 'text-aviso' : ''}>{real.texto}</span></> : 'Cartera modelo'}{cartera.objetivo && ` · ${cartera.objetivo}`} · {lineas.length} {lineas.length === 1 ? 'fondo' : 'fondos'}</p>
          {!borrador && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-suave">
              {planes.length > 0 && (
                <span className="flex min-w-0 items-center gap-1.5">Plan
                  <select value={guardada.cartera.plan_id ?? ''} disabled={ocupado} onChange={(e) => hacer(() => cambiarPlan(e.target.value ? +e.target.value : null))}
                    aria-label="Plan" className="max-w-[14rem] min-w-0 truncate border border-borde bg-panel px-1.5 py-0.5 text-xs text-texto outline-none focus:border-acento">
                    <option value="">ninguno</option>
                    {planes.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  </select>
                  {plan && <a href={`#/plan/${plan.id}`} className="text-xs hover:text-acento" aria-label="Abrir el plan">→</a>}
                  ·
                </span>
              )}
              <span className="flex min-w-0 items-center gap-1.5">Referencia {selectorRef}</span>
              {!real && <span>· Rebalanceo {cartera.rebalanceo === 'bandas' ? textoBandas(bandas) : cartera.rebalanceo}{calc?.ultimoRebalanceo && ` (último, ${fecha(calc.ultimoRebalanceo)})`}</span>}
            </p>
          )}
        </div>
        {!borrador && (
          <div className="flex flex-wrap justify-end gap-2">
            <a href={`#/simular/${id}`} title="Atajo: m" className="boton">Simular cambios</a>
            {hayCalculo && calc && <button onClick={() => setInforme(true)} className="boton">Informe</button>}
            {real ? <button onClick={() => hacer(duplicar)} disabled={ocupado} className="boton">Duplicar como modelo</button> : <>
            <button onClick={() => { setBorrador({ ...guardada.cartera, fondos: guardada.fondos, motivo: '' }); setPestana('fondos') }}
              className="boton-pri">Editar</button>
            <details className="relative" onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.removeAttribute('open')}>
              <summary aria-label="Más acciones" className="boton cursor-pointer list-none [&::-webkit-details-marker]:hidden">⋯</summary>
              <div className="absolute right-0 z-10 mt-1 flex w-max flex-col gap-1 flota panel p-1.5">
                <button onClick={() => hacer(duplicar)} disabled={ocupado} className="boton">Duplicar</button>
                <button onClick={() => hacer(archivar)} disabled={ocupado} className="boton hover:text-baja">Archivar</button>
              </div>
            </details></>}
          </div>
        )}
      </header>

      {!borrador && Math.abs(suma - 100) > 0.01 && <p className="text-baja">Los pesos suman {cifra(suma, 1)} %, no 100 %.</p>}
      {!borrador && avisoDiv && <p role="status" className="text-sm text-aviso">{avisoDiv}</p>}

      {borrador && (
        <section aria-labelledby="t-editando" className="space-y-3 rounded-md border-2 border-acento bg-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="t-editando" className="estrecha text-lg font-semibold">
              Editando
            </h2>
            <div className="flex gap-2">
              {guardada.fondos.length > 0
                ? <button onClick={() => setBorrador(null)} disabled={ocupado} className="boton">Cancelar</button>
                : <button onClick={() => hacer(descartar)} disabled={ocupado} className="boton">Cancelar</button>}
              <button onClick={() => hacer(guardar)} disabled={!puedeGuardar || ocupado} className="boton-pri">Guardar</button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input value={borrador.nombre} onChange={(e) => editar({ nombre: e.target.value })} aria-label="Nombre de la cartera" placeholder="Nombre"
              className={`${campo} min-w-48 font-semibold`} />
            <label className="flex items-center gap-2 text-suave">
              Rebalanceo
              <select value={borrador.rebalanceo} onChange={(e) => editar({ rebalanceo: e.target.value as q.Rebalanceo })} className={campo}>
                <option value="mensual">mensual</option>
                <option value="trimestral">trimestral</option>
                <option value="semestral">semestral</option>
                <option value="anual">anual</option>
                <option value="bandas">por bandas</option>
                <option value="ninguno">ninguno (los pesos derivan)</option>
              </select>
            </label>
            {borrador.rebalanceo === 'bandas' && (
              <label className="flex flex-wrap items-center gap-2 text-suave">
                ±
                <input type="number" min={0.5} max={100} step={0.5} value={borrador.banda} aria-label="Banda"
                  onChange={(e) => editar({ banda: Number(e.target.value) })} className={`${campo} w-16 text-right`} />
                <select value={borrador.banda_tipo} onChange={(e) => editar({ banda_tipo: e.target.value as Bandas['tipo'] })}
                  aria-label="Tipo de banda" className={campo}>
                  <option value="puntos">puntos</option>
                  <option value="relativa">% del peso de cada fondo</option>
                </select>
                revisada
                <select value={borrador.revision} onChange={(e) => editar({ revision: e.target.value as Bandas['revision'] })}
                  aria-label="Revisión de la banda" className={campo}>
                  <option value="diaria">cada día</option>
                  <option value="mensual">al final de cada mes</option>
                  <option value="trimestral">al final de cada trimestre</option>
                  <option value="semestral">al final de cada semestre</option>
                  <option value="anual">al final de cada año</option>
                </select>
              </label>
            )}
            <input value={borrador.objetivo ?? ''} onChange={(e) => editar({ objetivo: e.target.value })} placeholder="Objetivo (opcional)"
              aria-label="Objetivo" className={`${campo} min-w-0 flex-1`} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-3 gap-y-1 sm:grid-cols-[8rem_minmax(0,1fr)_14rem]">
            <span className="rotulo">Suma de pesos</span>
            <span aria-hidden="true" className="relative h-3 overflow-hidden rounded-xs bg-borde/55">
              <span className={`mueve absolute inset-y-0 left-0 ${Math.abs(suma - 100) < 0.01 ? 'bg-sube' : 'bg-baja'}`} style={{ width: `${Math.min(suma, 100)}%` }} />
            </span>
            <span className={`font-semibold tabular ${Math.abs(suma - 100) < 0.01 ? 'text-sube' : 'text-baja'}`}>
              {Math.abs(suma - 100) < 0.01 ? 'suman 100 %' : `suman ${cifra(suma, 1)} %: ${suma > 100 ? 'sobran' : 'faltan'} ${cifra(Math.abs(100 - suma), 1)}`}
            </span>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Buscador texto="Añadir fondo: nombre o ISIN" onElegir={(f) => !lineas.some((l) => l.fondo.isin === f.isin) && editar({ fondos: [...lineas, { fondo: f, peso: 0 }] })} />
            <input value={borrador.motivo} onChange={(e) => editar({ motivo: e.target.value })} placeholder="Motivo del cambio (opcional, va al historial)"
              aria-label="Motivo del cambio" className={`${campo} flex-1`} />
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div role="tablist" aria-label="Secciones de la cartera" className="pestanas">
        {pestanas.map((p) => (
          <button key={p} id={`pestana-${p}`} role="tab" aria-selected={pestana === p} aria-controls="panel-cartera" onClick={() => setPestana(p)}
            className="pestana">
            {p}{p === 'fondos' ? ` · ${lineas.length}` : p === 'cambios' ? ` · ${historial.length}` : ''}
          </button>
        ))}
      </div>
      <span className="text-xs max-md:hidden whitespace-nowrap text-suave">← → cambiar</span>
      </div>

      <div id="panel-cartera" role="tabpanel" aria-labelledby={`pestana-${pestana}`} className="space-y-5">
        {pestana === 'resumen' && (
          // Como el Resumen de la ficha: a la izquierda qué tiene (fondos y tipo de activo); a la derecha cómo ha ido.
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 lg:grid-cols-[320px_minmax(0,1fr)]">
            <aside className="space-y-5 lg:border-r lg:border-borde lg:pr-6">
              {lineas.length > 0 && (
                <Tarjeta titulo="Fondos" extra={<button onClick={() => setPestana('fondos')} className="text-xs text-suave hover:text-acento">Ver todos →</button>}>
                  <table className="w-full table-fixed text-sm">
                    <thead>
                      <tr className="border-b border-borde">
                        <th scope="col" className="rotulo pb-1.5 text-left font-normal">
                          Fondo{calc && !real && <span className="ml-2 normal-case tracking-normal text-suave"><span aria-hidden="true" className="mr-1 inline-block h-1 w-3 rounded-xs bg-acento align-middle" />objetivo <span aria-hidden="true" className="mr-1 ml-1.5 inline-block h-2 w-0.5 rounded-sm bg-texto align-middle" />hoy</span>}
                        </th>
                        <th scope="col" className="rotulo w-11 pb-1.5 text-right font-normal">Peso</th>
                      </tr>
                    </thead>
                    <tbody>
                      {principales.map(({ isin, nombre, peso, otros }) => {
                        const r = isin ? revision.get(isin) : undefined
                        const hoyP = isin ? pesoHoy.get(isin) : undefined
                        return (
                          <tr key={isin ?? 'otros'} className="border-t border-borde first:border-t-0">
                            <td className="py-1.5 pr-2">
                              <span className="flex min-w-0 items-baseline gap-1.5">
                                {r?.senales.length ? <span className="shrink-0 text-xs text-aviso" title={r.senales.map((x) => `${x.tipo}: ${x.motivo}`).join(' · ')} aria-label="Con señales de revisión">●</span> : null}
                                {isin ? <a href={`#/fondo/${isin}`} className="min-w-0 line-clamp-2 hover:text-acento" title={nombre}>{nombre}</a>
                                  : <span className="text-suave">Otros {otros} fondos</span>}
                              </span>
                              <span className="relative mt-1 block h-1 rounded-xs bg-borde/60" title={hoyP != null ? `Hoy ${pct(hoyP, 1, false)}` : undefined}>
                                <span className={`mueve absolute inset-y-0 left-0 rounded-xs ${isin ? 'bg-acento' : 'bg-suave'}`} style={{ width: `${Math.min(peso, 100)}%` }} />
                                {hoyP != null && Math.abs(hoyP * 100 - peso) >= 0.5 && <span className="mueve absolute -top-0.5 h-2 w-0.5 rounded-sm bg-texto" style={{ left: `${Math.min(hoyP * 100, 100)}%` }} />}
                              </span>
                            </td>
                            <td className="w-11 py-1.5 text-right align-top font-semibold tabular">{pct(peso / 100, 0, false)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </Tarjeta>
              )}
              {frente && (
                <Tarjeta titulo="Frente al plan" extra={<a href={`#/plan/${plan!.id}`} className="text-xs text-suave hover:text-acento">{plan!.nombre} →</a>}>
                  <table className="w-full table-fixed text-sm tabular">
                    <thead><tr className="border-b border-borde text-xs text-suave">
                      <th scope="col" className="pb-1.5 text-left font-normal">Hueco</th>
                      <th scope="col" className="w-12 pb-1.5 text-right font-normal">Plan</th>
                      <th scope="col" className="w-14 pb-1.5 text-right font-normal">Cartera</th>
                    </tr></thead>
                    <tbody>
                      {frente.huecos.map((h) => {
                        const d = h.actual - h.plan
                        return (
                          <tr key={h.indice_id} className="border-t border-borde first:border-t-0">
                            <td className="truncate py-1.5 pr-2" title={nombreIndice(h.indice_id)}>{nombreIndice(h.indice_id)}</td>
                            <td className="py-1.5 text-right">{pct(h.plan / 100, 0, false)}</td>
                            <td className={`py-1.5 text-right font-semibold ${Math.abs(d) >= 5 ? 'text-aviso' : ''}`} title={Math.abs(d) >= 0.5 ? `${d > 0 ? '+' : ''}${cifra(d, 1)} puntos` : undefined}>
                              {pct(h.actual / 100, 0, false)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                  {frente.fuera.length > 0 && (
                    <p className="mt-2 text-xs text-aviso">
                      Fuera del plan: {frente.fuera.map((i) => conPeso.find((l) => l.fondo.isin === i)!.fondo.nombre).join(', ')}
                      {' '}({pct(conPeso.filter((l) => frente.fuera.includes(l.fondo.isin)).reduce((t, l) => t + l.peso, 0) / 100, 0, false)}).
                    </p>
                  )}
                </Tarjeta>
              )}
              <Tarjeta titulo="Tipo de activo" extra={<button onClick={() => setPestana('exposición')} className="text-xs text-suave hover:text-acento">Exposición →</button>}>
                {expo ? <Reparto activos={expo.activos} cobertura={expo.cobertura} /> : <Cargando alto="h-14" />}
                {expoRiesgo && (
                  <p className="mt-3 text-sm" title="La volatilidad que pone cada fondo, repartida según su composición">
                    En riesgo: {expoRiesgo.activos.filter(([, v]) => v >= 0.5).map(([n, v]) => `${n.toLowerCase()} ${pct(v / 100, 0, false)}`).join(' · ')}
                  </p>
                )}
                {expo && (
                  <p className="mt-2 text-sm" title="Estimada: acciones por región; bonos en euros solo si su categoría es en euros; clases cubiertas y liquidez, en euros">
                    Divisa: {divisas(conPeso.map((l) => ({ peso: l.peso, nombre: l.fondo.nombre, categoria: l.fondo.categoria, c: datos.get(l.fondo.isin)?.comp ?? null })))
                      .filter(([, v]) => v >= 0.5).map(([n, v]) => `${n.toLowerCase()} ${pct(v / 100, 0, false)}`).join(' · ')}
                  </p>
                )}
              </Tarjeta>
            </aside>
            <div className="min-w-0 space-y-4">
              <Tarjeta titulo={real ? 'Con los pesos de hoy, hacia atrás' : undefined}
                extra={real && finanzas && <a href={finanzas} className="text-xs text-suave hover:text-acento">Rentabilidad real en Finanzas ›</a>}>
                {hayCalculo && sim.length > 1 ? (
                  <>
                    <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className={`cifra text-3xl tabular ${tono(acum(0))}`}>{pct(acum(0))}</span>
                        <span className="text-sm text-suave">{rango ? `en ${rango} ${rango === 1 ? 'año' : 'años'}` : 'desde el inicio'}{acum(1) != null && ` · referencia ${pct(acum(1))}`}</span>
                      </div>
                      <div role="group" aria-label="Periodo del gráfico" className="flex gap-0.5 rounded-sm bg-segmento p-0.5 text-xs">
                        {rangos.map(([etiqueta, n]) => (
                          <button key={etiqueta} onClick={() => setRango(n)} aria-pressed={rango === n}
                            className={`rounded-sm px-3 py-0.5 ${rango === n ? 'bg-acento text-sobre-acento' : 'text-suave hover:text-texto'}`}>{etiqueta}</button>
                        ))}
                      </div>
                    </div>
                    <Grafico lineas={grafica} alto="h-52 sm:h-56" />
                    <p className="text-xs text-suave">
                      Base 100 el {fecha(sim[0]?.fecha)}, limitada por {limita && nombreDe(limita.isin)} · {simulacion.rebalanceos} rebalanceos
                      {calc?.referenciaSerie.length ? <> · referencia: {textoRef}{calc.referenciaSerie[0].fecha > sim[0].fecha && `, desde el ${fecha(calc.referenciaSerie[0].fecha)}`}</> : null}.
                    </p>
                  </>
                ) : sinCalculo}
              </Tarjeta>
              {calc && (
                <>
                  <div className="[&>dl+dl]:border-t-0">
                    <Franja compacta cifras={([['Este año', 'ytd'], ['1 año', '1a'], ['3 años, anual', '3a'], ['5 años, anual', '5a'], ['10 años, anual', '10a']] as const).map(([et, v]) => {
                      const x = m?.[v]?.rentabilidad, r = ref[v]?.rentabilidad
                      return { etiqueta: et, valor: pct(x), clase: tono(x), pie: r == null ? 'sin referencia' : `ref. ${pct(r)}` }
                    })} />
                    <Franja compacta cifras={[
                      ...([['Volatilidad, 3 años', 'volatilidad', (v: number) => pct(v, 1, false)], ['Sharpe, 3 años', 'sharpe', (v: number) => cifra(v)],
                        ['Caída máx., 3 años', 'max_caida', (v: number) => pct(v)]] as const).map(([et, k, fmt]) => {
                        const v = m?.['3a']?.[k], r = ref['3a']?.[k]
                        return { etiqueta: et, valor: v == null ? '—' : fmt(v), pie: r == null ? 'sin referencia' : `ref. ${fmt(r)}` }
                      }),
                      { etiqueta: 'Diversificar quita', valor: ahora.quita == null ? '—' : `${cifra(ahora.quita * 100, 1)} pts`,
                        pie: ahora.quita != null && ahora.vol != null ? `fondos ${pct(ahora.vol + ahora.quita, 1, false)} → ${pct(ahora.vol, 1, false)}` : 'de volatilidad, 3 años' },
                      { etiqueta: 'Coste anual', valor: coste == null ? '—' : pct(coste / 100, 2, false), pie: 'TER ponderado' },
                    ]} />
                  </div>
                  <AnoAno metricas={calc.metricas} referencia={calc.referencia} anos={6} color={tinta} />
                </>
              )}
            </div>
          </div>
        )}

        {pestana === 'fondos' && (
          <>
            {/* la cartera en conjunto ya está en el Resumen: aquí solo al editar, frente a la guardada */}
            {borrador && hayCalculo && calc && <FranjaConjunto a={ahora} antes={antes} />}
            {!hayCalculo && lineas.length > 0 && sinCalculo}
            <TablaFondos filas={lineas.map((l) => ({ isin: l.fondo.isin, nombre: l.fondo.nombre, peso: l.peso, ter: ter(l.fondo), categoria: l.fondo.categoria }))}
              calc={hayCalculo ? calc : null} coste={coste} metricas={(isin) => datos.get(isin)?.metricas}
              bandas={reb === 'bandas' ? bandas : null} editar={editarPesos} real={!!real} />
            {hayCalculo && calc && (
              <Juntos calc={calc} fondos={fondosE} />
            )}
          </>
        )}

        {pestana === 'métricas' && (hayCalculo && calc
          ? <MetricasCartera calc={calc} lineas={movilesCartera} sim={sim} textoRef={textoRef}
            fondos={fondosE.map((f) => ({ isin: f.isin, nombre: f.nombre, peso: f.peso, metricas: datos.get(f.isin)?.metricas }))} />
          : sinCalculo)}

        {pestana === 'exposición' && (listos ? (
          <Exposicion
            fondos={conPeso.map((l) => {
              const d = datos.get(l.fondo.isin)!
              return { peso: l.peso, nombre: l.fondo.nombre, c: d.comp, duracion: l.fondo.duracion_efectiva, fechaCartera: d.fechaCartera }
            })}
          />
        ) : sinCalculo)}

        {pestana === 'futuro' && (hayCalculo && sim.length > 1 ? <Tarjeta titulo="Montecarlo"><MonteCarlo sim={sim} /></Tarjeta> : sinCalculo)}

        {pestana === 'cambios' && (
          <Tarjeta titulo="Historial de cambios" extra={<span className="text-xs text-suave">del más reciente al más antiguo</span>}>
            <ol className="relative ml-1 space-y-3 border-l border-borde pl-4 text-sm">
              {historial.map((c, i) => (
                <li key={i} className="relative">
                  <span aria-hidden="true" className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-sm bg-acento" />
                  <span className="block text-xs text-suave">{fecha(c.fecha)}</span>
                  {c.sale && <span className="mr-2 text-baja">Sale {nombreDe(c.sale)}</span>}
                  {c.entra && <span className="mr-2 text-sube">Entra {nombreDe(c.entra)}</span>}
                  {c.motivo && <span className="text-suave">{c.motivo}</span>}
                </li>
              ))}
            </ol>
          </Tarjeta>
        )}
      </div>
    </article>
  )
}
