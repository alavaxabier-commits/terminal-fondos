import { useEffect, useMemo, useState } from 'react'
import { calcularCartera, type RefSerie } from '../calculo/cartera'
import { frentePlan } from '../calculo/plan'
import { cifra, delta, fecha, hoy, pct } from '../calculo/formato'
import { atrasados, rendimientos, simularCartera, type Bandas } from '../calculo/metricas'
import { divisas, exposicion } from '../calculo/exposicion'
import { porDias } from '../calculo/historial'
import { base100, haceAnos, lineasCartera } from '../calculo/series'
import Buscador from '../componentes/Buscador'
import Reparto from '../componentes/Reparto'
import FrenteReferencia, { type FilaReferencia } from '../componentes/FrenteReferencia'
import Evolucion from '../componentes/Evolucion'
import { MiniTarjeta } from '../componentes/MiniTarjeta'
import { enEvolucion } from '../calculo/ejes'
import { IGUAL, textoDif } from '../calculo/frase'
import { SIN_CARTERA, tintas, tokenDe } from '../calculo/jornada'
import { costeCartera, Juntos, Parejas } from '../componentes/EstadisticasCartera'
import { conjunto, FranjaConjunto, TablaFondos } from '../componentes/FondosCartera'
import MetricasCartera from '../componentes/MapaCartera'
import { pendientes, textoBanda, type Pendiente } from '../calculo/pendientes'
import Diferencia from '../componentes/Diferencia'
import Escenarios from '../componentes/Escenarios'
import Exposicion from '../componentes/Exposicion'
import MonteCarlo from '../componentes/MonteCarlo'
import Tarjeta from '../componentes/Tarjeta'
import { escribiendo } from '../componentes/teclas'
import * as q from '../datos/consultas'
import { revisar, type FondoRevisado } from '../datos/revision'
import { cargarFondo, type DatosFondo } from '../datos/series'
import Cargando from '../componentes/Cargando'
import Historial from '../componentes/Historial'
import Fallo from '../componentes/Fallo'
import Informe from '../componentes/Informe'

type Linea = { fondo: q.Fondo; peso: number }
type Borrador = q.CarteraEditable & { fondos: Linea[]; motivo: string }

const PESTANAS = ['resumen', 'fondos', 'métricas', 'exposición', 'futuro', 'cambios'] as const
type Pestana = (typeof PESTANAS)[number]
const ESTE_ANO = -1
const RANGOS = [['Este año', ESTE_ANO], ['1 año', 1], ['3 años', 3], ['5 años', 5], ['10 años', 10], ['Todo', 0]] as const
const campo = 'border border-gris bg-panel px-3 py-1.5 text-texto outline-none focus:border-foco'

const REVISION = { diaria: 'cada día', mensual: 'cada mes', trimestral: 'cada trimestre', semestral: 'cada semestre', anual: 'cada año' }
const textoBandas = (b: Bandas) => `por bandas de ${textoBanda(b)}, revisadas ${REVISION[b.revision]}`

/** Una cartera modelo: fondos y pesos, valor simulado, estadísticas y X-Ray. Se edita aquí y todo se recalcula al momento. */
export default function Cartera({ id }: { id: number }) {
  const [guardada, setGuardada] = useState<{ cartera: q.Cartera; fondos: Linea[] } | null | undefined>(undefined)
  const [cats, setCats] = useState<Awaited<ReturnType<typeof q.categoriasReferencia>> | null>(null)
  const [rf, setRf] = useState<Map<string, number>>(new Map())
  const [datos, setDatos] = useState<Map<string, DatosFondo>>(new Map())
  const [historial, setHistorial] = useState<q.HistorialCartera | null>(null)
  const [borrador, setBorrador] = useState<Borrador | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [porRevisar, setPorRevisar] = useState<Pendiente[]>([])
  const [revision, setRevision] = useState<Map<string, FondoRevisado>>(new Map()) // nota de la semana y alternativas de cada fondo
  const [avisoDiv, setAvisoDiv] = useState<string | null>(null)
  const [pestana, setPestana] = useState<Pestana>('resumen')
  const [rango, setRango] = useState<number>(ESTE_ANO)
  const [indices, setIndices] = useState<{ id: string; nombre: string; cubierto: string | null }[]>([])
  const [planes, setPlanes] = useState<q.Plan[]>([])
  const [refFija, setRefFija] = useState<RefSerie | null>(null)

  async function leer() {
    const [c, cs, estr, h] = await Promise.all([q.cartera(id), q.categoriasReferencia(), q.referenciaSeries(['indice:estr']), q.historialCartera(id)])
    setCats(cs)
    setRf(rendimientos(estr.get('indice:estr')?.semanal ?? new Map()))
    setHistorial(h)
    setGuardada(c)
    setRefFija(c ? await q.refCartera(c.cartera) : null)
    if (c?.fondos.length) q.baseDiversificacion(id).then((b) => setAvisoDiv(q.avisoDiversificacion(b, c.fondos.map((f) => f.fondo.isin)))).catch((e: Error) => setError(e.message))
    // lo pendiente de sus fondos: la ▲ junto a cada uno; el detalle, en Revisión
    revisar([id]).then((r) => {
      setPorRevisar(r.carteras.flatMap(pendientes))
      setRevision(new Map(r.carteras.flatMap((x) => x.fondos.map((f) => [f.fondo.isin, f]))))
    }).catch((e: Error) => setError(e.message))
    if (c && !c.fondos.length) { setBorrador({ ...c.cartera, fondos: [], motivo: '' }); setPestana('fondos') } // cartera nueva: directa a editar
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
  const golpes = useMemo(() => fondosCalc.map((f) => {
    const l = conPeso.find((x) => x.fondo.isin === f.isin)!.fondo
    return { isin: f.isin, nombre: l.nombre, peso: f.peso, categoria: l.categoria, serie: f.serie, c: datos.get(f.isin)?.comp ?? null, duracion: l.duracion_efectiva == null ? null : Number(l.duracion_efectiva) }
  }), [fondosCalc]) // eslint-disable-line react-hooks/exhaustive-deps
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
    const hasta = sim.at(-1)!.fecha
    // este año, desde el último cierre del año pasado
    const desde = rango === ESTE_ANO ? sim.filter((p) => p.fecha < `${hasta.slice(0, 4)}-01-01`).at(-1)?.fecha ?? sim[0].fecha : rango ? haceAnos(hasta, rango) : sim[0].fecha
    return lineasCartera(cartera?.nombre ?? 'Cartera', base100(sim, desde < sim[0].fecha ? sim[0].fecha : desde), calc?.referenciaSerie ?? [], tokenDe(tinta))
  }, [sim, rango, calc, cartera?.nombre, tinta])

  // la referencia, desde que empieza la cartera: antes no hay con qué compararla
  const movilesCartera = useMemo(() => [{ nombre: cartera?.nombre ?? 'Cartera', serie: sim, color: tokenDe(tinta) },
    ...(calc?.referenciaSerie.length ? [{ nombre: 'Referencia', serie: calc.referenciaSerie.filter((p) => p.fecha >= calc.desde), color: 'suave' }] : [])], [sim, calc, cartera?.nombre, tinta])

  // ← y → cambian de pestaña, como en la ficha
  const pestanas = PESTANAS.filter((p) => p !== 'cambios' || (historial && guardada?.fondos.length))
  const pesosGuardados = useMemo(() => Object.fromEntries(guardada?.fondos.map((l) => [l.fondo.isin, l.peso]) ?? []), [guardada])
  const nCambios = useMemo(() => (historial ? porDias(historial.cambios, historial.creada).dias.length : 0), [historial])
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
    await q.guardarCartera(id, { nombre: borrador.nombre.trim(), objetivo: borrador.objetivo?.trim() || null, rebalanceo: borrador.rebalanceo, banda: borrador.banda, banda_tipo: borrador.banda_tipo, revision: borrador.revision, referencia: guardada!.cartera.referencia },
      borrador.fondos.map((l) => ({ isin: l.fondo.isin, peso: l.peso })), borrador.motivo)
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
  const hayCalculo = listos && !sinDatos.length
  const sinCalculo = !lineas.length ? <p className="text-suave">La cartera no tiene fondos todavía: añádelos con «Editar».</p>
    : !listos ? <p className="text-suave">Cargando precios…</p>
    : sinDatos.length ? <p className="text-suave">Sin precios todavía: {sinDatos.map((l) => l.fondo.nombre).join(', ')}. Se cargan en la próxima descarga (los fondos de una cartera se descargan cada día).</p>
    : <p className="text-suave">Sin historia común suficiente entre los fondos para calcular la cartera.</p>
  const rangos = RANGOS.filter(([, n]) => n <= 0 || (sim.length > 1 && haceAnos(sim.at(-1)!.fecha, n) >= sim[0].fecha))

  const refActual = guardada.cartera.referencia
  const plan = planes.find((p) => p.id === guardada.cartera.plan_id)
  const textoRef = refActual ? indices.find((i) => i.id === refActual)?.nombre ?? refActual
    : plan ? `el plan «${plan.nombre}»` : 'la de cada fondo combinada con sus pesos'
  const nombreIndice = (i: string) => indices.find((x) => x.id === i)?.nombre ?? i
  const frente = plan && conPeso.length
    ? frentePlan(plan.huecos, conPeso.map((l) => ({ isin: l.fondo.isin, peso: l.peso, indice_id: l.fondo.indice_id })),
      new Map(indices.filter((i) => i.cubierto).map((i) => [i.id, i.cubierto!])))
    : null
  // Se eligen al momento, sin pasar por «Editar»
  const selector = 'min-w-0 cursor-pointer truncate [field-sizing:content] bg-panel py-0.5 font-semibold text-texto hover:text-acento'
  const ajustes = !borrador && (
    <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-suave">
      <label className="flex min-w-0 items-center gap-1">Referencia:
        <select value={refActual ?? ''} disabled={ocupado} onChange={(e) => hacer(() => cambiarReferencia(e.target.value || null))} className={`${selector} max-w-64`}>
          <option value="">{plan ? 'el plan' : 'combinada de los fondos'}</option>
          {indices.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
        </select>
      </label>
      {planes.length > 0 && <span className="flex min-w-0 items-center gap-2"><label className="flex min-w-0 items-center gap-1">Plan:
        <select value={guardada.cartera.plan_id ?? ''} disabled={ocupado} onChange={(e) => hacer(() => cambiarPlan(e.target.value ? +e.target.value : null))} className={`${selector} max-w-44`}>
          <option value="">ninguno</option>
          {planes.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select></label>
        {plan && <a href={`#/plan/${plan.id}`} className="enlace" aria-label="Abrir el plan">abrir</a>}
      </span>}
      <span title={`${cartera.rebalanceo === 'bandas' ? `Revisadas ${REVISION[bandas.revision]}. ` : ''}${!hayCalculo ? '' : calc?.ultimoRebalanceo ? `El último, el ${fecha(calc.ultimoRebalanceo)}` : 'Ninguno todavía'}`}>
        Rebalanceo: <b className="font-semibold text-texto">{cartera.rebalanceo === 'bandas' ? `por bandas de ${textoBanda(bandas)}` : cartera.rebalanceo}</b></span>
      {cartera.objetivo && <span className="min-w-0 truncate" title={cartera.objetivo}>Objetivo: <b className="font-semibold text-texto">{cartera.objetivo}</b></span>}
    </div>
  )

  // Lo que dice la cartera en conjunto (Resumen y Fondos) y, al editar, la guardada para comparar
  const ahora = conjunto(hayCalculo ? calc : null, coste, fondosE)
  const fondosGuardadosE = guardada.fondos.filter((l) => l.peso > 0).map((l) => ({ nombre: l.fondo.nombre, peso: l.peso, ter: ter(l.fondo) }))
  const antes = borrador ? conjunto(calcGuardado, costeCartera(fondosGuardadosE), fondosGuardadosE) : undefined

  const lineasGrafico = enEvolucion(grafica), inicio = grafica[0]?.serie[0]?.fecha
  const refTarde = grafica[1] && Date.parse(grafica[1].serie[0].fecha) - Date.parse(inicio!) > 10 * 864e5 // no se comparan desde fechas distintas
  // este año, los dos con cierres de mes exactos, como en «Frente a su referencia»
  const [ganado, ganadoRef] = rango === ESTE_ANO ? [m?.ytd?.rentabilidad ?? acum(0), ref.ytd?.rentabilidad ?? acum(1)] : [acum(0), acum(1)]
  const sinPrecio = sim.length ? atrasados(fondosCalc, sim.at(-1)!.fecha).length : 0
  // lo que matiza la cifra: solo si hace falta decirlo
  const matices = [
    inicio && inicio === sim[0]?.fecha && limita && `desde el ${fecha(inicio)}, donde empieza ${nombreDe(limita.isin)}`,
    refTarde && `la referencia, desde el ${fecha(grafica[1].serie[0].fecha)}`,
    sinPrecio > 0 && `${sinPrecio} ${sinPrecio === 1 ? 'fondo' : 'fondos'} sin precio aún del ${fecha(sim.at(-1)!.fecha)}: con el último suyo`,
  ].filter(Boolean).join(' · ')
  const conDif = ganado != null && ganadoRef != null && !refTarde
  const notaGrafico = [conDif ? textoDif(ganado - ganadoRef) : `Desde el ${fecha(inicio)}`, matices].filter(Boolean).join(' · ')
  /** Una fila de «Frente a su referencia»: la diferencia en puntos (o en tanto, el Sharpe) y si es mejor. */
  const fila = (etiqueta: string, v: string, k: string, menosMejor = false): FilaReferencia => {
    const a = m?.[v]?.[k] ?? null, b = ref[v]?.[k] ?? null, d = a != null && b != null ? a - b : null, tanto = k === 'sharpe'
    const texto = (x: number | null) => (tanto ? cifra(x) : pct(x, 1, !menosMejor))
    const igual = d != null && Math.abs(d) < (tanto ? 0.005 : IGUAL)
    return { etiqueta, v: texto(a), ref: b == null ? null : texto(b), dif: d == null ? null : igual ? 'igual' : tanto ? delta(d, 2) : delta(d * 100, 1), bien: d == null || igual ? null : (d > 0) !== menosMejor }
  }

  const tablaFondos = <TablaFondos filas={lineas.map((l) => ({ isin: l.fondo.isin, nombre: l.fondo.nombre, peso: l.peso, ter: ter(l.fondo), categoria: l.fondo.categoria }))}
    calc={hayCalculo ? calc : null} coste={coste} metricas={(isin) => datos.get(isin)?.metricas}
    tinta={tinta} revision={revision} porRevisar={porRevisar} idCartera={id} editar={editarPesos} />

  if (informe && hayCalculo && calc && !borrador) {
    const n = simulacion.rebalanceos
    return <Informe nombre={cartera.nombre || 'Sin nombre'} objetivo={cartera.objetivo} textoRef={textoRef} calc={calc} sim={sim} fondos={conPeso} coste={coste} expo={expo}
      rebalanceo={`rebalanceo ${cartera.rebalanceo === 'bandas' ? textoBandas(bandas) : cartera.rebalanceo} (${n} ${n === 1 ? 'vez' : 'veces'})`}
      divisas={divisas(conPeso.map((l) => ({ peso: l.peso, nombre: l.fondo.nombre, categoria: l.fondo.categoria, c: datos.get(l.fondo.isin)?.comp ?? null })))}
      volver={() => setInforme(false)} />
  }
  return (
    <article className="space-y-4">
      <header>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-80">
            <h1 className="flex flex-wrap items-center gap-x-2.5"><MiniTarjeta tinta={tinta} />{cartera.nombre || 'Sin nombre'}
              {lineas.length > 0 && <span className="text-base font-normal tracking-normal text-suave">{lineas.length} {lineas.length === 1 ? 'fondo' : 'fondos'}</span>}</h1>
            {ajustes}
          </div>
          {!borrador && (
            <div className="flex flex-wrap gap-2">
              <a href={`#/simular/${id}`} title="Atajo: m" className="boton">Simular cambios</a>
              {hayCalculo && calc && <button onClick={() => setInforme(true)} className="boton">Informe</button>}
              <button onClick={() => { setBorrador({ ...guardada.cartera, fondos: guardada.fondos, motivo: '' }); setPestana('fondos') }}
                className="boton-pri">Editar</button>
              <details className="relative" onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.removeAttribute('open')}>
                <summary aria-label="Más acciones" className="boton cursor-pointer list-none [&::-webkit-details-marker]:hidden">⋯</summary>
                <div className="absolute right-0 z-10 mt-1 flex w-max flex-col gap-1 flota panel p-1.5">
                  <button onClick={() => hacer(duplicar)} disabled={ocupado} className="boton">Duplicar</button>
                  <button onClick={() => hacer(archivar)} disabled={ocupado} className="boton hover:text-baja">Archivar</button>
                </div>
              </details>
            </div>
          )}
        </div>
        <div className="mt-1.5 flex items-center gap-3 border-b border-borde">
          <div role="tablist" aria-label="Secciones de la cartera" className="pestanas min-w-0 border-0!">
            {pestanas.map((p) => (
              <button key={p} id={`pestana-${p}`} role="tab" aria-selected={pestana === p} aria-controls="panel-cartera" onClick={() => setPestana(p)}
                className="pestana">
                {p}{p === 'cambios' && nCambios ? ` ${nCambios}` : ''}
              </button>
            ))}
          </div>
          <span className="text-xs whitespace-nowrap text-suave max-md:hidden">← → cambiar</span>
        </div>
      </header>

      {!borrador && Math.abs(suma - 100) > 0.01 && <p className="text-baja">Los pesos suman {cifra(suma, 1)} %, no 100 %.</p>}
      {!borrador && avisoDiv && <p role="status" className="text-sm text-aviso">{avisoDiv}</p>}

      {borrador && (
        <section aria-labelledby="t-editando" className="space-y-3 rounded-[6px] bg-cabecera p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="t-editando" className="text-lg font-semibold">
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
            <span aria-hidden="true" className="relative h-3 overflow-hidden bg-borde/55">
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

      <div id="panel-cartera" role="tabpanel" aria-labelledby={`pestana-${pestana}`} className="space-y-5">
        {pestana === 'resumen' && (
          // Cómo ha ido y, a su lado, las cifras frente a la referencia; después, los fondos; al final, los años, el reparto y el plan.
          <div className="grid grid-cols-[minmax(0,1fr)] gap-y-6">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-6 @min-[56rem]:grid-cols-[minmax(0,1fr)_25.5rem]">
              {hayCalculo && sim.length > 1 ? (
                <section aria-label="Cómo ha ido" className="flex min-w-0 flex-col">
                  <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <p className="flex flex-1 flex-wrap items-center gap-x-4 text-sm whitespace-nowrap">
                      <span className="flex items-center gap-1.5"><i aria-hidden="true" className="h-0.75 w-3.5" style={{ background: tinta }} />Cartera <b className="cifra text-base">{pct(ganado)}</b></span>
                      {ganadoRef != null && <span className="flex items-center gap-1.5"><i aria-hidden="true" className="h-0.5 w-3.5 bg-gris" />Referencia <b className="cifra text-base">{pct(ganadoRef)}</b></span>}
                    </p>
                    <div role="group" aria-label="Periodo del gráfico" className="pestanas">
                      {rangos.map(([etiqueta, n]) => <button key={etiqueta} onClick={() => setRango(n)} aria-pressed={rango === n} className="pestana">{etiqueta}</button>)}
                    </div>
                  </div>
                  <Evolucion grande serie={lineasGrafico[0]} referencia={lineasGrafico[1] ?? []} finRef={refTarde ? null : ganadoRef} tinta={tinta} className="min-h-62" etiqueta={`${cartera.nombre}, desde el ${fecha(inicio)}: ${pct(ganado)}${ganadoRef != null ? `; referencia, ${pct(ganadoRef)}` : ''}`} />
                  <p className="mt-1.5 text-xs text-suave">{notaGrafico}</p>
                </section>
              ) : sinCalculo}
              {calc && (
                <section aria-labelledby="t-referencia">
                  <h2 id="t-referencia" className="mb-1 text-lg">Frente a su referencia</h2>
                  <FrenteReferencia filas={[
                    ...([['Este año', 'ytd'], ['1 año', '1a'], ['3 años, anual', '3a'], ['5 años, anual', '5a'], ['10 años, anual', '10a']] as const).filter(([, v]) => m?.[v]).map(([et, v]) => fila(et, v, 'rentabilidad')),
                    fila('Volatilidad, 3 años', '3a', 'volatilidad', true),
                    fila('Caída máxima, 3 años', '3a', 'max_caida'),
                    fila('Sharpe, 3 años', '3a', 'sharpe'),
                    { etiqueta: 'Coste anual, TER medio', v: coste == null ? '—' : pct(coste / 100, 2, false) },
                    { etiqueta: 'Volatilidad que quita diversificar', v: ahora.quita == null ? '—' : `${cifra(ahora.quita * 100, 1)} pts`,
                      ayuda: ahora.quita != null && ahora.vol != null ? `Volatilidad a 3 años: la media de los fondos, ${pct(ahora.vol + ahora.quita, 1, false)}; la de la cartera, ${pct(ahora.vol, 1, false)}` : undefined },
                  ]} />
                </section>
              )}
            </div>
            {lineas.length > 0 && tablaFondos}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-6 @min-[56rem]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
              {calc && <Parejas metricas={calc.metricas} referencia={calc.referencia} color={tinta}
                nombreRef={refActual || plan ? textoRef.replace(/ \(.*/, '') : 'referencia'} />}
              <Tarjeta titulo="Reparto" extra={<button onClick={() => setPestana('exposición')} className="enlace text-sm">Ver exposición</button>}>
                {expo ? <Reparto activos={expo.activos} cobertura={expo.cobertura} /> : <Cargando alto="h-14" />}
                {expo && (
                  <p className="mt-1.5 text-xs text-suave" title="Estimada: acciones por región; bonos en euros solo si su categoría es en euros; clases cubiertas y liquidez, en euros">
                    Divisa: {divisas(conPeso.map((l) => ({ peso: l.peso, nombre: l.fondo.nombre, categoria: l.fondo.categoria, c: datos.get(l.fondo.isin)?.comp ?? null })))
                      .sort((x, y) => y[1] - x[1]).slice(0, 3).filter(([, v]) => v >= 0.5).map(([n, v]) => `${n.toLowerCase()} ${pct(v / 100, 0, false).replace(' ', '\u00a0')}`).join(' · ')}
                  </p>
                )}
              </Tarjeta>
            </div>
            {frente && (
              <Tarjeta titulo="Frente al plan" extra={<a href={`#/plan/${plan!.id}`} className="enlace text-sm">{plan!.nombre}</a>}>
                <table className="w-full max-w-2xl table-fixed text-sm tabular">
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
          </div>
        )}

        {pestana === 'fondos' && (
          <>
            {/* la cartera en conjunto ya está en el Resumen: aquí solo al editar, frente a la guardada */}
            {borrador && hayCalculo && calc && <FranjaConjunto a={ahora} antes={antes} />}
            {!hayCalculo && lineas.length > 0 && sinCalculo}
            <div className={`grid grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-6 ${borrador || !calc?.correlacion ? '' : '@min-[85rem]:grid-cols-[minmax(0,1fr)_25rem]'}`}>
            {tablaFondos}
            {hayCalculo && calc && <Juntos calc={calc} fondos={fondosE} />}
            </div>
          </>
        )}

        {pestana === 'métricas' && (hayCalculo && calc
          ? <MetricasCartera calc={calc} lineas={movilesCartera} sim={sim} tinta={tinta}
            diferencia={<Diferencia fondos={fondosCalc} sim={sim} refFija={refFija} nombreDe={nombreDe} coste={coste} />} />
          : sinCalculo)}

        {pestana === 'exposición' && (listos ? (
          <Exposicion
            fondos={conPeso.map((l) => {
              const d = datos.get(l.fondo.isin)!
              return { peso: l.peso, nombre: l.fondo.nombre, c: d.comp, duracion: l.fondo.duracion_efectiva, ficha: l.fondo, fechaCartera: d.fechaCartera }
            })}
          />
        ) : sinCalculo)}

        {pestana === 'futuro' && (hayCalculo && sim.length > 1 ? <MonteCarlo sim={sim} lateral={<Escenarios fondos={golpes} />} /> : sinCalculo)}

        {pestana === 'cambios' && (
          <Historial historial={historial!} pesos={pesosGuardados} reb={reb} bandas={bandas} ocupado={ocupado}
            quitar={(ids) => hacer(async () => { await q.quitarCambios(ids); setHistorial(await q.historialCartera(id)) })} />
        )}
      </div>
    </article>
  )
}
