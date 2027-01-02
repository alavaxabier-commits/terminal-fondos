import Icono from '../componentes/Icono'
import { useEffect, useMemo, useState } from 'react'
import { calcularCartera, type RefSerie } from '../calculo/cartera'
import { frentePlan } from '../calculo/plan'
import { cifra, delta, fecha, hoy, pct } from '../calculo/formato'
import { atrasados, rendimientos, simularCartera, type Bandas } from '../calculo/metricas'
import { divisas, exposicion } from '../calculo/exposicion'
import { porDias } from '../calculo/historial'
import { base100, haceAnos, lineasCartera } from '../calculo/series'
import Buscador from '../componentes/Buscador'
import CampoNumero from '../componentes/CampoNumero'
import Reparto from '../componentes/Reparto'
import FrenteReferencia, { type FilaReferencia } from '../componentes/FrenteReferencia'
import Relieve from '../componentes/Relieve'
import TarjetaCartera from '../componentes/TarjetaCartera'
import { enRelieve } from '../calculo/ejes'
import { textoDif } from '../calculo/frase'
import { SIN_CARTERA, tintas, tokenDe } from '../calculo/jornada'
import { costeCartera, Juntos, Parejas } from '../componentes/EstadisticasCartera'
import { conjunto, FranjaConjunto, TablaFondos } from '../componentes/FondosCartera'
import MetricasCartera from '../componentes/MapaCartera'
import { aRevisar, pendientes, textoBanda, type Pendiente } from '../calculo/pendientes'
import Diferencia from '../componentes/Diferencia'
import Escenarios from '../componentes/Escenarios'
import Exposicion from '../componentes/Exposicion'
import MonteCarlo from '../componentes/MonteCarlo'
import Tarjeta from '../componentes/Tarjeta'
import { escribiendo } from '../componentes/teclas'
import { baseCartera, leerBorrador, ponerBorrador } from '../datos/borrador'
import { avisar } from '../datos/aviso'
import * as q from '../datos/consultas'
import { revisar, type FondoRevisado } from '../datos/revision'
import { cargarFondo, type DatosFondo } from '../datos/series'
import Cargando from '../componentes/Cargando'
import Combobox from '../componentes/Combobox'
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
  const [fallo, setFallo] = useState('') // algo no ha salido, pero la cartera y lo que se edita siguen en pantalla
  const [ocupado, setOcupado] = useState(false)
  const [porRevisar, setPorRevisar] = useState<Pendiente[]>([])
  const [revision, setRevision] = useState<Map<string, FondoRevisado>>(new Map()) // nota de la semana y alternativas de cada fondo
  const [avisoDiv, setAvisoDiv] = useState<string | null>(null)
  const [pestana, setPestana] = useState<Pestana>('resumen')
  const [elegido, setRango] = useState<number>(ESTE_ANO)
  const [indices, setIndices] = useState<{ id: string; nombre: string; cubierto: string | null }[]>([])
  const [planes, setPlanes] = useState<q.Plan[]>([])
  const [refFija, setRefFija] = useState<RefSerie | null>(null)

  const noLee = (que: string) => (e: Error) => setFallo(`No se ha podido leer ${que}: ${e.message}. Recarga la página para volver a intentarlo.`)

  async function leer() {
    const [c, cs, estr, h] = await Promise.all([q.cartera(id), q.categoriasReferencia(), q.referenciaSeries(['indice:estr']), q.historialCartera(id)])
    setCats(cs)
    setRf(rendimientos(estr.get('indice:estr')?.semanal ?? new Map()))
    setHistorial(h)
    const pendiente = c && leerBorrador<Borrador>(`cartera-${id}`, baseCartera(c))
    setGuardada(c)
    if (pendiente) { setBorrador(c.fondos.length ? { ...pendiente, fondos: c.fondos } : pendiente); setPestana('fondos') }
    setRefFija(c ? await q.refCartera(c.cartera) : null)
    if (c?.fondos.length) q.baseDiversificacion(id).then((b) => setAvisoDiv(q.avisoDiversificacion(b, c.fondos.map((f) => f.fondo.isin)))).catch(noLee('la diversificación'))
    // lo pendiente de sus fondos: la ▲ junto a cada uno; el detalle, en Revisión
    revisar([id]).then((r) => {
      setPorRevisar(r.carteras.flatMap(pendientes))
      setRevision(new Map(r.carteras.flatMap((x) => x.fondos.map((f) => [f.fondo.isin, f]))))
    }).catch(noLee('lo pendiente de revisar'))
    if (c && !c.fondos.length && !pendiente) { setBorrador(sinTocar(c)); setPestana('fondos') } // cartera nueva: directa a editar
  }
  const [informe, setInforme] = useState(false)
  const [tinta, setTinta] = useState(SIN_CARTERA) // el color de la cartera, el mismo que en Inicio
  useEffect(() => {
    leer().catch((e: Error) => setError(e.message))
    q.indicesReferencia().then(setIndices).catch(noLee('los índices'))
    q.planes().then(setPlanes).catch(noLee('los planes'))
    q.carteras().then((cs) => setTinta(tintas(cs.map((c) => c.id)).get(id) ?? SIN_CARTERA)).catch(noLee('el color de la cartera'))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  // lo editado se queda en la pestaña: vuelve al entrar otra vez en la cartera
  const sinTocar = (g: NonNullable<typeof guardada>): Borrador => ({ ...g.cartera, fondos: g.fondos, motivo: '' })
  useEffect(() => {
    if (guardada) ponerBorrador(`cartera-${id}`, baseCartera(guardada), JSON.stringify(borrador) === JSON.stringify(sinTocar(guardada)) ? null : borrador)
  }, [id, guardada, borrador])

  const cartera = borrador ?? (guardada ? { ...guardada.cartera, fondos: guardada.fondos } : null)
  const lineas = cartera?.fondos ?? []

  // Carga lo que falte de cada fondo (también los que se añaden al editar)
  const faltan = lineas.filter((l) => !datos.has(l.fondo.isin)).map((l) => l.fondo)
  useEffect(() => {
    if (!cats || !faltan.length) return
    let vigente = true
    Promise.all(faltan.map(async (f) => [f.isin, await cargarFondo(f, cats)] as const))
      .then((nuevos) => vigente && setDatos((d) => new Map([...d, ...nuevos])))
      .catch(noLee('los precios'))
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
  const rangos = RANGOS.filter(([, n]) => (n === ESTE_ANO ? !sim.length || sim.at(-1)!.fecha >= `${hoy().slice(0, 4)}-01-01`
    : n === 0 || (sim.length > 1 && haceAnos(sim.at(-1)!.fecha, n) >= sim[0].fecha)))
  // en enero, hasta el primer precio del año no hay «Este año»: el primer plazo que haya
  const rango = rangos.some(([, n]) => n === elegido) ? elegido : rangos[0][1]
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

  if (error) return <Fallo>No se ha podido leer la cartera: {error}</Fallo>
  if (guardada === undefined) return <Cargando pagina />
  if (!guardada || !cartera) return <p className="text-suave">No existe esa cartera.</p>

  const suma = lineas.reduce((s, l) => s + l.peso, 0)
  const sinDatos = conPeso.filter((l) => datos.get(l.fondo.isin)?.serie.length === 0)
  const limita = [...fondosCalc].filter((f) => f.serie.length).sort((a, b) => b.serie[0].fecha.localeCompare(a.serie[0].fecha))[0]
  const nombreDe = (isin: string) => lineas.find((l) => l.fondo.isin === isin)?.fondo.nombre ?? guardada.fondos.find((l) => l.fondo.isin === isin)?.fondo.nombre ?? isin
  const editar = (cambio: Partial<Borrador>) => setBorrador((b) => (b ? { ...b, ...cambio } : b))
  // aquí solo se ponen fondos y pesos al crear la cartera; después se cambian en Simular
  const nueva = !guardada.fondos.length
  const puedeGuardar = borrador && borrador.nombre.trim() && borrador.banda > 0 && borrador.banda <= 100 && (!nueva || (lineas.length > 0 && Math.abs(suma - 100) < 0.01 && lineas.every((l) => l.peso > 0)))
  const otroRebalanceo = !!borrador && !nueva && (['rebalanceo', 'banda', 'banda_tipo', 'revision'] as const).some((k) => borrador[k] !== guardada.cartera[k])

  async function hacer(que: string, accion: () => Promise<void>) {
    setOcupado(true)
    setFallo('')
    try { await accion() } catch (e) { setFallo(`No se ha podido ${que}: ${(e as Error).message}.${borrador ? ' Lo que has escrito sigue aquí.' : ''}`) } finally { setOcupado(false) }
  }

  async function guardar() {
    if (!borrador) return
    await q.guardarCartera(id, { nombre: borrador.nombre.trim(), objetivo: borrador.objetivo?.trim() || null, rebalanceo: borrador.rebalanceo, banda: borrador.banda, banda_tipo: borrador.banda_tipo, revision: borrador.revision, referencia: guardada!.cartera.referencia },
      borrador.fondos.map((l) => ({ isin: l.fondo.isin, peso: l.peso })), borrador.motivo)
    setBorrador(null)
    await leer().catch((e: Error) => setError(e.message)) // ya está guardada: lo que falla es volver a leerla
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
    await q.archivarCartera(id)
    location.hash = '#/'
    avisar({ texto: `«${guardada!.cartera.nombre}» archivada: deja de verse y de actualizarse`, deshacer: () => q.archivarCartera(id, false).then(() => { location.hash = `#/cartera/${id}` }) })
  }

  const ter = (f: q.Fondo) => (f.ter == null ? null : Number(f.ter))
  const editarPesos = borrador && nueva ? {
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
  const porPeso = [...lineas].sort((x, y) => y.peso - x.peso).map((l) => ({ isin: l.fondo.isin as string | null, nombre: l.fondo.nombre, peso: l.peso, otros: 0 }))
  // siempre seis filas como mucho; la lista completa, en su pestaña
  const principales = porPeso.length > 6
    ? [...porPeso.slice(0, 5), { isin: null, nombre: '', peso: porPeso.slice(5).reduce((t, l) => t + l.peso, 0), otros: porPeso.length - 5 }]
    : porPeso
  const sinCalculo = !lineas.length ? <p className="text-suave">La cartera no tiene fondos todavía: añádelos con «Editar».</p>
    : !listos ? <p className="text-suave">Cargando precios…</p>
    : sinDatos.length ? <p className="text-suave">Sin precios todavía: {sinDatos.map((l) => l.fondo.nombre).join(', ')}. Se cargan en la próxima descarga (los fondos de una cartera se descargan cada día).</p>
    : <p className="text-suave">Sin historia común suficiente entre los fondos para calcular la cartera.</p>

  const refActual = guardada.cartera.referencia
  const plan = planes.find((p) => p.id === guardada.cartera.plan_id)
  const textoRef = refActual ? indices.find((i) => i.id === refActual)?.nombre ?? refActual
    : plan ? `el plan «${plan.nombre}»` : 'la de cada fondo combinada con sus pesos'
  const indiceDe = (f: q.Fondo) => { const k = cats && q.claveReferencia(f, cats); return k?.startsWith('indice:') ? k.slice(7) : null }
  const nombreIndice = (i: string) => indices.find((x) => x.id === i)?.nombre ?? i
  const frente = plan && cats && conPeso.length
    ? frentePlan(plan.huecos, conPeso.map((l) => ({ isin: l.fondo.isin, peso: l.peso, indice_id: l.fondo.indice_id, categoria: l.fondo.categoria })), cats,
      new Map(indices.filter((i) => i.cubierto).map((i) => [i.id, i.cubierto!])))
    : null
  // Dentro del panel de color: se eligen al momento, sin pasar por «Editar»
  const enPanel = 'en-linea min-w-0 pointer-coarse:py-1 cursor-pointer truncate [field-sizing:content] rounded-none border-b border-current bg-transparent font-medium outline-offset-2'
  const opcion = 'bg-panel text-texto'
  const sinIndice = plan ? 'el plan' : 'combinada de los fondos'
  const ajustes = !borrador && (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm">
      <span>Referencia</span>
      <Combobox etiqueta="Referencia" disabled={ocupado} valor={refActual ?? ''} texto={indices.find((i) => i.id === refActual)?.nombre ?? sinIndice} className={`${enPanel} max-w-52`}
        opciones={[{ id: '', nombre: sinIndice }, ...indices]} elegir={(v) => hacer('cambiar la referencia', () => cambiarReferencia(v || null))} />
      <span className="ml-2.5" title={`${cartera.rebalanceo === 'bandas' ? `Revisadas ${REVISION[bandas.revision]}. ` : ''}${!hayCalculo ? '' : calc?.ultimoRebalanceo ? `El último, el ${fecha(calc.ultimoRebalanceo)}` : 'Ninguno todavía'}`}>
        Rebalanceo {cartera.rebalanceo === 'bandas' ? `por bandas de ${textoBanda(bandas)}` : cartera.rebalanceo}</span>
      {planes.length > 0 && <span className="ml-2.5 flex min-w-0 items-center gap-1.5 whitespace-nowrap">Plan
        <select value={guardada.cartera.plan_id ?? ''} disabled={ocupado} onChange={(e) => hacer('cambiar el plan', () => cambiarPlan(e.target.value ? +e.target.value : null))} aria-label="Plan" className={`${enPanel} max-w-44`}>
          <option value="" className={opcion}>ninguno</option>
          {planes.map((p) => <option key={p.id} value={p.id} className={opcion}>{p.nombre}</option>)}
        </select>
        {plan && <a href={`#/plan/${plan.id}`} className="underline" aria-label="Abrir el plan">abrir</a>}
      </span>}
    </p>
  )

  // Lo que dice la cartera en conjunto (Resumen y Fondos) y, al editar, la guardada para comparar
  const ahora = conjunto(hayCalculo ? calc : null, coste, fondosE)
  const fondosGuardadosE = guardada.fondos.filter((l) => l.peso > 0).map((l) => ({ nombre: l.fondo.nombre, peso: l.peso, ter: ter(l.fondo) }))
  const antes = otroRebalanceo ? conjunto(calcGuardado, costeCartera(fondosGuardadosE), fondosGuardadosE) : undefined
  const riesgoDe = new Map(calc?.fondos.map((f) => [f.isin, f.riesgo]))
  const nRevisar = aRevisar(porRevisar)

  // El panel de la cartera, de su color: en el resumen, con lo ganado en el periodo y su relieve; en las demás pestañas, solo su nombre
  const relieve = enRelieve(grafica), inicio = grafica[0]?.serie[0]?.fecha
  const refTarde = grafica[1] && Date.parse(grafica[1].serie[0].fecha) - Date.parse(inicio!) > 10 * 864e5 // no se comparan desde fechas distintas
  // este año, los dos con cierres de mes exactos, como en «Año a año»
  const [ganado, ganadoRef] = rango === ESTE_ANO ? [m?.ytd?.rentabilidad ?? acum(0), ref.ytd?.rentabilidad ?? acum(1)] : [acum(0), acum(1)]
  const sinPrecio = sim.length ? atrasados(fondosCalc, sim.at(-1)!.fecha).length : 0
  // lo que matiza la cifra: solo si hace falta decirlo
  const matices = [
    inicio && inicio === sim[0]?.fecha && limita && `desde el ${fecha(inicio)}, donde empieza ${nombreDe(limita.isin)}`,
    refTarde && `la referencia, desde el ${fecha(grafica[1].serie[0].fecha)}`,
    sinPrecio > 0 && `${sinPrecio} ${sinPrecio === 1 ? 'fondo' : 'fondos'} sin precio aún del ${fecha(sim.at(-1)!.fecha)}: con el último suyo`,
  ].filter(Boolean).join('; ')
  /** Una fila de «Frente a su referencia»: la diferencia, en puntos (el Sharpe, tal cual), y si es a mejor (en la volatilidad, menos). */
  const fila = (etiqueta: string, v: string, k: 'rentabilidad' | 'sharpe' | 'volatilidad' | 'max_caida'): FilaReferencia => {
    const a = m?.[v]?.[k], b = ref[v]?.[k], tanto = k === 'sharpe'
    const texto = (x: number | null | undefined) => (tanto ? cifra(x) : pct(x, 1, k !== 'volatilidad'))
    const d = a == null || b == null ? null : Number(tanto ? (a - b).toFixed(2) : ((a - b) * 100).toFixed(1))
    return { etiqueta, v: texto(a), ref: texto(b), dif: d == null ? '—' : d === 0 ? 'igual' : delta(d, tanto ? 2 : 1), bien: d ? (d > 0) !== (k === 'volatilidad') : null }
  }
  const panelCartera = (conCifra: boolean) => (
    <TarjetaCartera tinta={tinta} className="flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-5 pt-3.5 pb-2">
        <div className={conCifra ? 'min-w-0 grow basis-72' : 'flex min-w-0 flex-wrap items-baseline gap-x-6'}>
          <h1>{cartera.nombre || 'Sin nombre'}{cartera.objetivo && <span className="ml-3 text-sm font-normal">Objetivo: {cartera.objetivo}</span>}</h1>
          {!conCifra && ajustes}
        </div>
        {conCifra && (
          <div role="group" aria-label="Periodo del gráfico" className="casillas sobre">
            {rangos.map(([etiqueta, n]) => <button key={etiqueta} onClick={() => setRango(n)} aria-pressed={rango === n} className="pestana">{etiqueta}</button>)}
          </div>
        )}
      </div>
      {conCifra && <>
        <div className="-mt-1 mb-2.5 px-5">{ajustes}</div>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5">
          <p className="cifra whitespace-nowrap text-2xl leading-none">{pct(ganado)}</p>
          <p className="text-sm font-semibold">{ganado != null && ganadoRef != null && !refTarde ? textoDif(ganado - ganadoRef) : `Desde el ${fecha(inicio)}`}</p>
          {matices && <p className="text-xs">{matices[0].toUpperCase() + matices.slice(1)}</p>}
        </div>
        <Relieve grande finAparte serie={relieve[0]} referencia={relieve[1] ?? []} finRef={refTarde ? null : ganadoRef} tinta={tinta} className="min-h-48" etiqueta={`${cartera.nombre}, desde el ${fecha(inicio)}: ${pct(ganado)}${ganadoRef != null ? `; referencia, ${pct(ganadoRef)}` : ''}`} />
      </>}
    </TarjetaCartera>
  )

  if (informe && hayCalculo && calc && !borrador) {
    const n = simulacion.rebalanceos
    return <Informe nombre={cartera.nombre || 'Sin nombre'} objetivo={cartera.objetivo} textoRef={textoRef} calc={calc} sim={sim} fondos={conPeso} coste={coste} expo={expo}
      rebalanceo={`rebalanceo ${cartera.rebalanceo === 'bandas' ? textoBandas(bandas) : cartera.rebalanceo} (${n} ${n === 1 ? 'vez' : 'veces'})`}
      divisas={divisas(conPeso.map((l) => ({ peso: l.peso, nombre: l.fondo.nombre, categoria: l.fondo.categoria, c: datos.get(l.fondo.isin)?.comp ?? null })))}
      volver={() => setInforme(false)} />
  }
  return (
    <article className="space-y-4">
      <header className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div role="tablist" aria-label="Secciones de la cartera" className="pestanas">
        {pestanas.map((p) => (
          <button key={p} id={`pestana-${p}`} role="tab" aria-selected={pestana === p} aria-controls="panel-cartera" onClick={() => setPestana(p)}
            className="pestana">
            {p}{p === 'fondos' ? ` ${lineas.length}` : p === 'cambios' && nCambios ? ` ${nCambios}` : ''}
          </button>
        ))}
      </div>
        {!borrador && (
          <div className="ml-auto flex flex-wrap gap-2">
            <a href={`#/simular/${id}`} title="Simular y aplicar cambios de fondos y pesos. Atajo: m" className="boton-pri">Cambiar pesos</a>
            {hayCalculo && calc && <button onClick={() => setInforme(true)} className="boton">Informe</button>}
            <button onClick={() => { setBorrador(sinTocar(guardada)); setPestana('fondos') }}
              title="Nombre, objetivo y rebalanceo" className="boton">Editar</button>
            <details className="relative" onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.removeAttribute('open')}>
              <summary aria-label="Más acciones" className="boton cursor-pointer list-none [&::-webkit-details-marker]:hidden">⋯</summary>
              <div className="absolute right-0 z-10 mt-1 flex w-max flex-col gap-1 flota panel p-1.5">
                <button onClick={() => hacer('duplicar la cartera', duplicar)} disabled={ocupado} className="boton">Duplicar</button>
                <button onClick={() => hacer('archivar la cartera', archivar)} disabled={ocupado} className="boton hover:text-baja">Archivar</button>
              </div>
            </details>
          </div>
        )}
      </div>
      </header>
      {fallo && <p role="alert" className="text-sm text-baja">{fallo}</p>}
      {(pestana !== 'resumen' || !hayCalculo || sim.length < 2) && panelCartera(false)}

      {!borrador && Math.abs(suma - 100) > 0.01 && <p className="text-baja">Los pesos suman {cifra(suma, 1)} %, no 100 %.</p>}
      {!borrador && avisoDiv && <p role="status" className="text-sm text-aviso">{avisoDiv}</p>}

      {borrador && (
        <section aria-labelledby="t-editando" className="space-y-3 rounded-panel border-2 border-acento bg-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="t-editando" className="estrecha text-lg font-semibold">
              {nueva ? 'Cartera nueva' : 'Nombre, objetivo y rebalanceo'}
            </h2>
            <div className="flex gap-2">
              {!nueva
                ? <button onClick={() => setBorrador(null)} disabled={ocupado} className="boton">Cancelar</button>
                : <button onClick={() => hacer('descartar la cartera', descartar)} disabled={ocupado} className="boton">Cancelar</button>}
              <button onClick={() => hacer('guardar', guardar)} disabled={!puedeGuardar || ocupado} className="boton-pri">Guardar</button>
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
                <CampoNumero paso={0.5} valor={borrador.banda} cambiar={(banda) => editar({ banda })} aria-label="Banda" className={`${campo} w-16 text-right`} />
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
              aria-label="Objetivo" className={`${campo} min-w-56 flex-1`} />
          </div>
          {nueva && <>
          <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-3 gap-y-1 sm:grid-cols-[8rem_minmax(0,1fr)_14rem]">
            <span className="rotulo">Suma de pesos</span>
            <span aria-hidden="true" className="relative h-3 overflow-hidden rounded-full bg-borde/55">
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
          </>}
        </section>
      )}

      <div id="panel-cartera" role="tabpanel" aria-labelledby={`pestana-${pestana}`} className="space-y-5">
        {pestana === 'resumen' && (
          // El panel de color con cómo ha ido y, a su lado, las cifras; debajo, los años, el reparto y los fondos en corto; al final, el plan.
          <div className="hoja">
            <div className="hoja lg:grid-cols-[minmax(0,1fr)_26rem]">
              {hayCalculo && sim.length > 1 ? panelCartera(true) : <Tarjeta>{sinCalculo}</Tarjeta>}
              {calc && (
                <Tarjeta titulo="Frente a su referencia">
                  <FrenteReferencia filas={[
                    ...([['1 año', '1a'], ['3 años, anual', '3a'], ['5 años, anual', '5a'], ['10 años, anual', '10a']] as const).filter(([, v]) => m?.[v])
                      .map(([et, v]) => fila(et, v, 'rentabilidad')),
                    fila('Sharpe, 3 años', '3a', 'sharpe'), fila('Volatilidad, 3 años', '3a', 'volatilidad'), fila('Caída máx., 3 años', '3a', 'max_caida'),
                  ]} />
                  <dl className="mt-2 space-y-0.5 border-t border-borde pt-2 text-sm">
                    <div className="flex justify-between gap-3"><dt>Coste anual, TER medio</dt><dd className="cifra text-base">{coste == null ? '—' : pct(coste / 100, 2, false)}</dd></div>
                    <div className="flex justify-between gap-3" title={ahora.quita != null && ahora.vol != null ? `Volatilidad a 3 años: la media de los fondos, ${pct(ahora.vol + ahora.quita, 1, false)}; la de la cartera, ${pct(ahora.vol, 1, false)}` : undefined}>
                      <dt>Volatilidad que quita diversificar</dt><dd className="cifra text-base whitespace-nowrap">{ahora.quita == null ? '—' : `${cifra(ahora.quita * 100, 1)} pts`}</dd></div>
                  </dl>
                </Tarjeta>
              )}
            </div>
            <div className="hoja md:grid-cols-2 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)_26rem]">
              {calc && <div className="hoja md:col-span-2 xl:col-span-1"><Parejas metricas={calc.metricas} referencia={calc.referencia} color={tinta}
                nombreRef={refActual || plan ? textoRef.replace(/ \(.*/, '') : 'referencia'} /></div>}
              <Tarjeta titulo="Reparto" extra={<button onClick={() => setPestana('exposición')} className="toque text-xs text-suave underline hover:text-texto">Exposición</button>}>
                {expo ? <Reparto activos={expo.activos} cobertura={expo.cobertura} /> : <Cargando alto="h-14" />}
                {expo && (
                  <p className="mt-1.5 text-xs text-suave" title="Estimada: acciones por región; bonos en euros solo si su categoría es en euros; clases cubiertas y liquidez, en euros">
                    Divisa: {divisas(conPeso.map((l) => ({ peso: l.peso, nombre: l.fondo.nombre, categoria: l.fondo.categoria, c: datos.get(l.fondo.isin)?.comp ?? null })))
                      .sort((x, y) => y[1] - x[1]).slice(0, 3).filter(([, v]) => v >= 0.5).map(([n, v]) => `${n.toLowerCase()} ${pct(v / 100, 0, false).replace(' ', '\u00a0')}`).join(', ')}
                  </p>
                )}
              </Tarjeta>
              {lineas.length > 0 && (
                <Tarjeta titulo="Fondos" extra={<span className="flex gap-3 text-xs text-suave">
                  {nRevisar > 0 && <a href="#/revision" className="font-semibold text-baja hover:underline">▲ {nRevisar} a revisar</a>}
                  <button onClick={() => setPestana('fondos')} className="toque underline hover:text-texto">Ver todo</button></span>}>
                  <table className="w-full table-fixed text-sm tabular">
                    <thead>
                      <tr className="rotulo text-right [&>th]:pb-1 [&>th]:font-normal">
                        <th scope="col" className="text-left">Fondo</th>
                        <th scope="col" className="w-13">Peso</th>
                        <th scope="col" className="w-14" title="Parte de la volatilidad de la cartera a 3 años que pone cada fondo">Riesgo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {principales.map(({ isin, nombre, peso, otros }) => {
                        const suyos = porRevisar.filter((p) => p.isin === isin)
                        const deLosSuyos = isin ? [isin] : porPeso.slice(5).map((l) => l.isin!)
                        const riesgos = deLosSuyos.map((i) => riesgoDe.get(i)), riesgo = riesgos.every((r) => r != null) ? riesgos.reduce((t: number, r) => t + r!, 0) : null
                        return (
                          <tr key={isin ?? 'otros'} className="border-t border-borde text-right">
                            <td className="truncate py-1 pr-2 text-left">
                              {suyos.length > 0 && <span className="mr-1.5 text-xs text-baja" title={suyos.map((p) => `${p.titulo}: ${p.texto}`).join(' · ')} role="img" aria-label="A revisar">▲</span>}
                              {isin ? <a href={`#/fondo/${isin}`} title={nombre} className="hover:underline">{nombre}</a> : <span className="text-suave">Otros {otros} fondos</span>}
                            </td>
                            <td className="cifra">{pct(peso / 100, 0, false)}</td>
                            <td className="text-suave">{riesgo == null ? '—' : pct(Math.round(riesgo * 100) / 100 || 0, 0, false)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </Tarjeta>
              )}
            </div>
            {frente && (
              <Tarjeta titulo="Frente al plan" extra={<a href={`#/plan/${plan!.id}`} className="text-xs text-suave hover:text-acento">{plan!.nombre}<Icono n="derecha" className="size-3.5" /></a>}>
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
            {/* la cartera en conjunto ya está en el Resumen: aquí solo al crearla o al cambiar el rebalanceo, frente al guardado */}
            {(otroRebalanceo || (borrador && nueva)) && hayCalculo && calc && <FranjaConjunto a={ahora} antes={antes} />}
            {!hayCalculo && lineas.length > 0 && sinCalculo}
            <div className={`hoja ${editarPesos || !calc?.correlacion ? '' : 'xl:grid-cols-[minmax(0,1fr)_23rem]'}`}>
            <TablaFondos filas={lineas.map((l) => ({ isin: l.fondo.isin, nombre: l.fondo.nombre, peso: l.peso, ter: ter(l.fondo), categoria: l.fondo.categoria }))}
              calc={hayCalculo ? calc : null} coste={coste} metricas={(isin) => datos.get(isin)?.metricas}
              tinta={tinta} revision={revision} porRevisar={porRevisar} idCartera={id} editar={editarPesos} />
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
              return { peso: l.peso, nombre: l.fondo.nombre, c: d.comp, duracion: l.fondo.duracion_efectiva, ficha: l.fondo, fechaCartera: d.fechaCartera, indice: indiceDe(l.fondo) }
            })}
            referencia={refActual ? [{ id: refActual, peso: 100 }] : plan?.huecos.map((h) => ({ id: h.indice_id, peso: h.peso }))}
          />
        ) : sinCalculo)}

        {pestana === 'futuro' && (hayCalculo && sim.length > 1 ? <MonteCarlo sim={sim} lateral={<Escenarios fondos={golpes} />} /> : sinCalculo)}

        {pestana === 'cambios' && (
          <Historial historial={historial!} pesos={pesosGuardados} reb={reb} bandas={bandas} ocupado={ocupado}
            quitar={(ids) => hacer('quitar el cambio', async () => { await q.quitarCambios(ids); setHistorial(await q.historialCartera(id)) })} />
        )}
      </div>
    </article>
  )
}
