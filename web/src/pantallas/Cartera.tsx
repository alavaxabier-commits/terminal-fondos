import { useEffect, useMemo, useState } from 'react'
import { calcularCartera, cambiosCartera, type RefSerie } from '../calculo/cartera'
import { cifra, fecha, hoy, pct } from '../calculo/formato'
import { rendimientos, simularCartera, type Bandas } from '../calculo/metricas'
import { divisas, exposicion } from '../calculo/exposicion'
import { base100, haceAnos, lineasCartera } from '../calculo/series'
import Buscador from '../componentes/Buscador'
import Reparto from '../componentes/Reparto'
import { AnoAno, corto, costeCartera, Juntos } from '../componentes/EstadisticasCartera'
import { conjunto, FranjaConjunto, TablaLiga, TablaPapel } from '../componentes/FondosCartera'
import MetricasCartera from '../componentes/MapaCartera'
import { aRevisar as nRevisar, pendientes, textoBanda, type Pendiente } from '../calculo/pendientes'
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
import { ultimaSemana, type Puestos } from '../calculo/jornada'
import Fallo from '../componentes/Fallo'
import Informe from '../componentes/Informe'

type Linea = { fondo: q.Fondo; peso: number }
type Borrador = q.CarteraEditable & { fondos: Linea[]; motivo: string }

const PESTANAS = ['resumen', 'fondos', 'métricas', 'exposición', 'futuro', 'cambios'] as const
type Pestana = (typeof PESTANAS)[number]
const RANGOS = [['1A', 1], ['3A', 3], ['5A', 5], ['10A', 10], ['Todo', 0]] as const
const campo = 'rounded-md border border-borde bg-panel px-2 py-1 text-texto outline-none focus:border-acento'
const tono = (v: number | null | undefined) => (v == null ? 'text-suave' : v >= 0 ? 'text-sube' : 'text-baja')

const REVISION = { diaria: 'cada día', mensual: 'cada mes', trimestral: 'cada trimestre', semestral: 'cada semestre', anual: 'cada año' }
const textoBandas = (b: Bandas) => `por bandas de ${textoBanda(b)}, revisadas ${REVISION[b.revision]}`

/** Una cartera modelo: fondos y pesos, valor simulado, estadísticas y X-Ray. Se edita aquí y todo se recalcula al momento. */
export default function Cartera({ id }: { id: number }) {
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
  const [indices, setIndices] = useState<{ id: string; nombre: string }[]>([])
  const [refFija, setRefFija] = useState<RefSerie | null>(null)
  const [aRevisar, setARevisar] = useState<Pendiente[]>([])

  async function leer() {
    const [c, cs, estr, h] = await Promise.all([q.cartera(id), q.categoriasReferencia(), q.referenciaSeries(['indice:estr']), q.cambios(id)])
    setCats(cs)
    setRf(rendimientos(estr.get('indice:estr')?.semanal ?? new Map()))
    setHistorial(h)
    setGuardada(c)
    setRefFija(c ? await q.refCartera(c.cartera) : null)
    if (c?.fondos.length) q.baseDiversificacion(id).then((b) => setAvisoDiv(q.avisoDiversificacion(b, c.fondos.map((f) => f.fondo.isin)))).catch((e: Error) => setError(e.message))
    // señales, banda y novedades de sus fondos: lo pendiente, contado como en Inicio, Revisión y la barra de estado
    revisar([id]).then((r) => {
      setRevision(new Map(r.carteras[0]?.fondos.map((f) => [f.fondo.isin, f])))
      setARevisar(r.carteras[0] ? pendientes(r.carteras[0]) : [])
    }).catch((e: Error) => setError(e.message))
    if (c && !c.fondos.length) { setBorrador({ ...c.cartera, fondos: [], motivo: '' }); setPestana('fondos') } // cartera nueva: directa a editar
  }
  // el «once»: puesto de cada fondo en su categoría esta semana (si falla, la columna sale vacía)
  const [puestos, setPuestos] = useState<Map<string, Puestos>>(new Map())
  const [informe, setInforme] = useState(false)
  useEffect(() => { q.puestos().then(setPuestos).catch((e: Error) => setError(`No se han podido leer los puestos de la semana: ${e.message}`)) }, [])
  const semana = useMemo(() => ultimaSemana(puestos.values()), [puestos])
  useEffect(() => {
    leer().catch((e: Error) => setError(e.message))
    q.indicesReferencia().then(setIndices).catch((e: Error) => setError(e.message))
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
    return lineasCartera(cartera?.nombre ?? 'Cartera', base100(sim, desde < sim[0].fecha ? sim[0].fecha : desde), calc?.referenciaSerie ?? [])
  }, [sim, rango, calc, cartera?.nombre])

  const movilesCartera = useMemo(() => [{ nombre: cartera?.nombre ?? 'Cartera', serie: sim, color: 'acento' },
    ...(calc?.referenciaSerie.length ? [{ nombre: 'Referencia', serie: calc.referenciaSerie, color: 'suave' }] : [])], [sim, calc, cartera?.nombre])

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
    setRefFija(await q.refCartera({ referencia: ref }))
    setGuardada((g) => g && { ...g, cartera: { ...g.cartera, referencia: ref } })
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
  const filasPapel = lineas.map((l) => ({ isin: l.fondo.isin, nombre: l.fondo.nombre, peso: l.peso, ter: ter(l.fondo) }))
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
  const pesoHoy = new Map(calc?.fondos.map((f) => [f.isin, f.pesoHoy]))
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
  const textoRef = refActual ? indices.find((i) => i.id === refActual)?.nombre ?? refActual : 'la de cada fondo combinada con sus pesos'
  const selectorRef = (
    // el ancho lo pone la columna, no el nombre del índice más largo (que se saldría de ella)
    <select value={refActual ?? ''} disabled={ocupado} onChange={(e) => hacer(() => cambiarReferencia(e.target.value || null))} aria-label="Referencia"
      className="w-full min-w-0 truncate border border-borde bg-panel px-1.5 py-0.5 text-[12px] text-texto outline-none focus:border-acento">
      <option value="">combinada de los fondos</option>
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

  // datos fijos de la cartera: en la columna del Resumen (en el móvil, al final, para no empujar el gráfico hacia abajo)
  const fichaCartera = (clase: string) => (
    <Tarjeta titulo="La cartera" className={clase}>
      <dl className="text-[13px]">
        {([
          ...(cartera.objetivo ? [['Objetivo', cartera.objetivo]] : []),
          ['Referencia', selectorRef],
          ['Rebalanceo', cartera.rebalanceo === 'bandas' ? textoBandas(bandas) : cartera.rebalanceo],
          ...(calc?.ultimoRebalanceo ? [['Último rebalanceo', fecha(calc.ultimoRebalanceo)]] : []),
          ['Coste (TER)', coste == null ? '—' : pct(coste / 100, 2, false)],
          ['Simulada', calc ? `del ${fecha(calc.desde)} al ${fecha(calc.hasta)}` : '—'],
        ] as [string, React.ReactNode][]).map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 border-t border-borde py-1 first:border-t-0">
            <dt className="shrink-0 text-suave">{k}</dt><dd className="min-w-0 text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </Tarjeta>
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
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-3xl! sm:text-4xl!">{cartera.nombre || 'Sin nombre'}</h1>
          <p className="text-[13px] text-suave">Cartera modelo{cartera.objetivo && ` · ${cartera.objetivo}`} · {lineas.length} {lineas.length === 1 ? 'fondo' : 'fondos'}</p>
        </div>
        {!borrador && (
          <div className="flex flex-wrap justify-end gap-2">
            <a href={`#/simular/${id}`} title="Atajo: m" className="boton">Simular cambios</a>
            {hayCalculo && calc && <button onClick={() => setInforme(true)} className="boton">Informe</button>}
            <button onClick={() => { setBorrador({ ...guardada.cartera, fondos: guardada.fondos, motivo: '' }); setPestana('fondos') }}
              className="boton-pri">Editar</button>
            <details className="relative" onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.removeAttribute('open')}>
              <summary aria-label="Más acciones" className="boton cursor-pointer list-none [&::-webkit-details-marker]:hidden">⋯</summary>
              <div className="absolute right-0 z-10 mt-1 flex w-max flex-col gap-1 border border-borde bg-panel p-1.5">
                <button onClick={() => hacer(duplicar)} disabled={ocupado} className="boton">Duplicar</button>
                <button onClick={() => hacer(archivar)} disabled={ocupado} className="boton hover:text-baja">Archivar</button>
              </div>
            </details>
          </div>
        )}
      </header>

      {!borrador && Math.abs(suma - 100) > 0.01 && <p className="text-baja">Los pesos suman {cifra(suma, 1)} %, no 100 %.</p>}
      {!borrador && avisoDiv && <p role="status" className="text-[13px] text-aviso">{avisoDiv}</p>}

      {borrador && (
        <section aria-labelledby="t-editando" className="space-y-3 rounded-sm border-2 border-acento bg-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="t-editando" className="estrecha text-[17px] font-bold tracking-[0.02em] uppercase">
              Editando
            </h2>
            <div className="flex gap-2">
              {guardada.fondos.length > 0
                ? <button onClick={() => setBorrador(null)} disabled={ocupado} className="boton">Cancelar</button>
                : <button onClick={() => hacer(descartar)} disabled={ocupado} className="boton">Cancelar</button>}
              <button onClick={() => hacer(guardar)} disabled={!puedeGuardar || ocupado} className="boton-pri">Guardar</button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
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
          <TablaPapel filas={filasPapel} calc={hayCalculo ? calc : null} coste={coste} editar={editarPesos} />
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

      <div role="tablist" aria-label="Secciones de la cartera" className="flex items-end gap-0.5 overflow-x-auto border-b-2 border-regla">
        {pestanas.map((p) => (
          <button key={p} id={`pestana-${p}`} role="tab" aria-selected={pestana === p} aria-controls="panel-cartera" onClick={() => setPestana(p)}
            className={`estrecha px-3.5 pt-1.5 pb-1 text-[15px] font-bold whitespace-nowrap uppercase ${pestana === p ? 'bg-texto text-fondo' : 'bg-borde/60 text-texto hover:bg-borde'}`}>
            {p}{p === 'fondos' ? ` · ${lineas.length}` : p === 'cambios' ? ` · ${historial.length}` : ''}
          </button>
        ))}
        <span className="ml-auto self-center pl-3 text-[11px] whitespace-nowrap text-suave">← → cambiar</span>
      </div>

      <div id="panel-cartera" role="tabpanel" aria-labelledby={`pestana-${pestana}`} className="space-y-5">
        {pestana === 'resumen' && (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 lg:grid-cols-[300px_minmax(0,1fr)]">
            {/* Columna, como en la ficha: lo que hay que revisar, los fondos y los datos de la cartera. */}
            <aside className="space-y-5 lg:border-r lg:border-borde lg:pr-6">
              <Tarjeta titulo="Estado">
                {aRevisar.length ? (
                  <>
                    <div className="flex items-end gap-3">
                      <span className="cifra text-6xl leading-[0.85] text-aviso">{nRevisar(aRevisar)}</span>
                      <span className="text-[12px] text-suave">a revisar</span>
                    </div>
                    <ul className="mt-3 text-[12px]">
                      {aRevisar.slice(0, 5).map((x, i) => (
                        <li key={i} title={x.texto} className="border-t border-borde py-1">
                          <span aria-hidden="true" className="text-aviso">● </span><a href={`#/fondo/${x.isin}`} className="hover:text-acento">{corto(x.nombre)}</a> · {x.titulo.toLowerCase()}
                        </li>
                      ))}
                    </ul>
                    <button onClick={() => setPestana('fondos')} className="mt-1 text-[12px] text-suave hover:text-acento">
                      {aRevisar.length > 5 ? `y ${aRevisar.length - 5} más, en Fondos →` : 'ver en Fondos →'}</button>
                  </>
                ) : <p className="text-[13px] text-suave">Nada a revisar: ni señales, ni fondos fuera de banda, ni novedades.</p>}
              </Tarjeta>
              {lineas.length > 0 && (
                <Tarjeta titulo="Fondos" extra={<button onClick={() => setPestana('fondos')} className="text-[12px] text-suave hover:text-acento">Ver todos →</button>}>
                  <ul className="space-y-3">
                    {principales.map(({ isin, nombre, peso, otros }) => {
                      const r = isin ? revision.get(isin) : undefined
                      const hoyP = isin ? pesoHoy.get(isin) : undefined
                      const rg = isin ? riesgoDe.get(isin) : undefined
                      return (
                        <li key={isin ?? 'otros'} className="text-[13px]">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="flex min-w-0 items-baseline gap-1.5">
                              {r?.senales.length ? <span className="shrink-0 text-[10px] text-aviso" title={r.senales.map((x) => `${x.tipo}: ${x.motivo}`).join(' · ')} aria-label="Con señales de revisión">●</span> : null}
                              {isin ? <a href={`#/fondo/${isin}`} className="min-w-0 truncate hover:text-acento">{nombre}</a>
                                : <span className="text-suave">Otros {otros} fondos</span>}
                            </span>
                            <span className="shrink-0 font-semibold tabular">{pct(peso / 100, 0, false)}</span>
                          </div>
                          <div className="relative mt-1 h-1.5 rounded-xs bg-borde/60" title={hoyP != null ? `Hoy ${pct(hoyP, 1, false)}` : undefined}>
                            <span className={`mueve absolute inset-y-0 left-0 rounded-xs ${isin ? 'bg-acento' : 'bg-suave'}`} style={{ width: `${Math.min(peso, 100)}%` }} />
                            {hoyP != null && Math.abs(hoyP * 100 - peso) >= 0.5 && <span className="mueve absolute -top-0.5 h-2.5 w-0.5 rounded-sm bg-texto" style={{ left: `${Math.min(hoyP * 100, 100)}%` }} />}
                          </div>
                          {isin && (rg != null || r?.fondo.ter != null) && (
                            <p className="mt-0.5 text-[12px] text-suave tabular">
                              {rg != null && `riesgo ${rg < 0.01 ? 'menos del 1 %' : pct(rg, 0, false)}`}{rg != null && r?.fondo.ter != null && ' · '}{r?.fondo.ter != null && `TER ${pct(Number(r.fondo.ter) / 100, 2, false)}`}
                            </p>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  {calc && <p className="mt-3 text-[11px] text-suave">Barra: peso objetivo · marca: peso de hoy. Riesgo: parte de la volatilidad de la cartera que pone cada fondo.</p>}
                </Tarjeta>
              )}
              {fichaCartera('hidden lg:block')}
            </aside>
            <div className="min-w-0 space-y-5">
              <Tarjeta>
                {hayCalculo && sim.length > 1 ? (
                  <>
                    <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className={`cifra text-5xl tabular ${tono(acum(0))}`}>{pct(acum(0))}</span>
                        <span className="text-[13px] text-suave">{rango ? `en ${rango} ${rango === 1 ? 'año' : 'años'}` : 'desde el inicio'}{acum(1) != null && ` · referencia ${pct(acum(1))}`}</span>
                      </div>
                      <div role="group" aria-label="Periodo del gráfico" className="flex gap-0.5 rounded-sm bg-borde/50 p-0.5 text-[12px]">
                        {rangos.map(([etiqueta, n]) => (
                          <button key={etiqueta} onClick={() => setRango(n)} aria-pressed={rango === n}
                            className={`rounded-sm px-3 py-0.5 ${rango === n ? 'bg-panel text-texto ring-1 ring-borde' : 'text-suave hover:text-texto'}`}>{etiqueta}</button>
                        ))}
                      </div>
                    </div>
                    <Grafico lineas={grafica} />
                    <p className="text-[11px] text-suave">
                      Base 100 el {fecha(sim[0]?.fecha)}, limitada por {limita && nombreDe(limita.isin)} · {simulacion.rebalanceos} rebalanceos
                      {calc?.referenciaSerie.length ? <> · referencia: {textoRef}{calc.referenciaSerie[0].fecha > sim[0].fecha && `, desde el ${fecha(calc.referenciaSerie[0].fecha)}`}</> : null}.
                    </p>
                  </>
                ) : sinCalculo}
              </Tarjeta>
              {calc && (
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
              )}
              {calc && <AnoAno metricas={calc.metricas} referencia={calc.referencia} />}
              <Tarjeta titulo="Tipo de activo" extra={<button onClick={() => setPestana('exposición')} className="text-[12px] text-suave hover:text-acento">Exposición →</button>}>
                {expo ? <Reparto activos={expo.activos} cobertura={expo.cobertura} /> : <Cargando alto="h-14" />}
                {expoRiesgo && (
                  <p className="mt-3 text-[13px]" title="La volatilidad que pone cada fondo, repartida según su composición">
                    En riesgo: {expoRiesgo.activos.filter(([, v]) => v >= 0.5).map(([n, v]) => `${n.toLowerCase()} ${pct(v / 100, 0, false)}`).join(' · ')}
                  </p>
                )}
                {expo && (
                  <p className="mt-2 text-[13px]" title="Estimada: acciones por región; bonos en euros solo si su categoría es en euros; clases cubiertas y liquidez, en euros">
                    Divisa: {divisas(conPeso.map((l) => ({ peso: l.peso, nombre: l.fondo.nombre, categoria: l.fondo.categoria, c: datos.get(l.fondo.isin)?.comp ?? null })))
                      .filter(([, v]) => v >= 0.5).map(([n, v]) => `${n.toLowerCase()} ${pct(v / 100, 0, false)}`).join(' · ')}
                  </p>
                )}
              </Tarjeta>
              {fichaCartera('lg:hidden')}
            </div>
          </div>
        )}

        {pestana === 'fondos' && (
          <>
            {hayCalculo && calc && <FranjaConjunto a={ahora} antes={antes} />}
            {!borrador && <TablaPapel filas={filasPapel} calc={hayCalculo ? calc : null} coste={coste} />}
            {!hayCalculo && lineas.length > 0 && sinCalculo}
            <TablaLiga filas={lineas.map((l) => ({ isin: l.fondo.isin, nombre: l.fondo.nombre, peso: l.peso, ter: ter(l.fondo), categoria: l.fondo.categoria }))}
              metricas={(isin) => datos.get(isin)?.metricas} percentiles={(isin) => datos.get(isin)?.percentiles}
              revision={revision} puestos={puestos} semana={semana} />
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
          <Tarjeta titulo="Historial de cambios" extra={<span className="text-[12px] text-suave">del más reciente al más antiguo</span>}>
            <ol className="relative ml-1 space-y-3 border-l border-borde pl-4 text-[13px]">
              {historial.map((c, i) => (
                <li key={i} className="relative">
                  <span aria-hidden="true" className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-sm bg-acento" />
                  <span className="block text-[12px] text-suave">{fecha(c.fecha)}</span>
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
