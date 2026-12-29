import Icono from '../componentes/Icono'
import { useEffect, useMemo, useState } from 'react'
import type { RefSerie } from '../calculo/cartera'
import { cuadrar, probar as conCambio, textoCambios } from '../calculo/cambios'
import { calcularColumna, type Columna } from '../calculo/columnas'
import { nombresColumna } from '../calculo/comparar'
import { cifra, fecha } from '../calculo/formato'
import { tintas, tokenDe } from '../calculo/jornada'
import { covarianzas, rendimientos, semanal } from '../calculo/metricas'
import { papel } from '../calculo/nota'
import { explicar, proponer, type Metodo } from '../calculo/pesos'
import Buscador from '../componentes/Buscador'
import CajaNota from '../componentes/CajaNota'
import { Selector } from '../componentes/EnCategoria'
import Mejoras from '../componentes/Mejoras'
import ResultadoCarteras, { Celdas, LineasCarteras, PESTANAS_RESULTADO, PLAZOS_RESULTADO, principales } from '../componentes/ResultadoCarteras'
import { Raya } from '../componentes/TablaComparar'
import { useTeclasLista } from '../componentes/teclas'
import { baseCartera, leerBorrador, ponerBorrador } from '../datos/borrador'
import * as q from '../datos/consultas'
import { ultimasNotas } from '../datos/notas'
import { cargarFondo, type DatosFondo } from '../datos/series'
import Cargando from '../componentes/Cargando'
import Fallo from '../componentes/Fallo'

type Pesos = Map<string, number> // ISIN → %

/** Una idea que se prueba: sus pesos, los fondos que cambia por otros y el motivo que irá al historial. `automatico`: el último motivo
 *  puesto por la pantalla; uno escrito a mano no se toca. */
type Variante = { letra: string; propuesta: Pesos; probados: Map<string, string>; motivo: string; automatico: string }
/** Las variantes sin aplicar que se guardan en la pestaña. */
type Pendiente = { fondos: q.Fondo[]; variantes: (Omit<Variante, 'propuesta' | 'probados'> & { propuesta: [string, number][]; probados: [string, string][] })[] }
type Otra = { cartera: q.Cartera; lineas: q.CarteraFondo[]; refFija: RefSerie | null }

const LETRAS = ['A', 'B', 'C'], COLOR: Record<string, string> = { A: 'serie1', B: 'serie2', C: 'serie3' }
const MAXIMO = 5 // columnas en total: la cartera, sus variantes y otras carteras
const PESTANAS = ['sustitutos', ...PESTANAS_RESULTADO] as const
const NOMBRE_PESTANA: Partial<Record<(typeof PESTANAS)[number], string>> = { resumen: 'todos los plazos' }
const vacia = (letra: string, propuesta: Pesos): Variante => ({ letra, propuesta, probados: new Map(), motivo: '', automatico: '' })

const suma = (p: Pesos) => [...p.values()].reduce((s, x) => s + x, 0)
/** Simulador: la cartera guardada y hasta tres variantes en columnas (pesos arriba, lo que habría pasado debajo), con las carteras que
 *  se quieran al lado; después, los fondos que la mejorarían y la comparación a fondo de las mismas columnas.
 *  `sale`/`entra`: la primera variante cambia un fondo por otro con el mismo peso (desde Revisión). */
export default function Simular({ id, sale, entra }: { id: number; sale?: string; entra?: string }) {
  const [guardada, setGuardada] = useState<{ cartera: q.Cartera; fondos: q.CarteraFondo[] } | null | undefined>(undefined)
  const [fondos, setFondos] = useState<q.Fondo[]>([]) // los de la cartera y los añadidos, en orden
  const [variantes, setVariantes] = useState<Variante[]>([vacia('A', new Map())])
  const [activa, setActiva] = useState(0) // la que reciben los sustitutos y el reparto automático
  const [otras, setOtras] = useState<Otra[]>([])
  const [carteras, setCarteras] = useState<q.Cartera[]>([])
  const [pestana, setPestana] = useState<(typeof PESTANAS)[number]>('sustitutos')
  const [plazo, setPlazo] = useState('3')
  const [cats, setCats] = useState<Awaited<ReturnType<typeof q.categoriasReferencia>> | null>(null)
  const [rf, setRf] = useState<Map<string, number>>(new Map())
  const [refFija, setRefFija] = useState<RefSerie | null>(null)
  const [datos, setDatos] = useState<Map<string, DatosFondo>>(new Map())
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [metodo, setMetodo] = useState<Metodo>('riesgo')
  const [tope, setTope] = useState(40)
  const [mantener, setMantener] = useState(true)
  const [sel, setSel] = useState<string | null>(null) // el fondo para el que se buscan sustitutos
  const [falloGuardar, setFalloGuardar] = useState('')
  const [falloOtra, setFalloOtra] = useState('') // al añadir una cartera
  // la última propuesta calculada: de qué pesos salió (para probar otro método sin perder los fondos que dejó a cero) y qué decir
  const [calculada, setCalculada] = useState<{ de: Pesos; pesos: string; ceros: string[]; aviso: string } | null>(null)
  const [notas, setNotas] = useState<Map<string, number>>(new Map()) // ISIN → nota de la semana

  const { propuesta, probados, motivo } = variantes[activa]
  const ponVariante = (x: Partial<Variante>, i = activa) => setVariantes((vs) => vs.map((v, k) => (k === i ? { ...v, ...x } : v)))

  const borrador = ['variantes', id, sale, entra].filter(Boolean).join('-') // cada cambio que se prueba, el suyo
  useEffect(() => {
    Promise.all([q.cartera(id), q.categoriasReferencia(), q.referenciaSeries(['indice:estr']), entra ? q.fondo(entra) : null])
      .then(([c, cs, estr, nuevo]) => {
        setCats(cs)
        setRf(rendimientos(estr.get('indice:estr')?.semanal ?? new Map()))
        setGuardada(c)
        if (!c) return
        q.refCartera(c.cartera).then(setRefFija).catch((e: Error) => setError(e.message))
        const x = leerBorrador<Pendiente>(borrador, baseCartera(c))
        if (x) {
          setFondos(x.fondos)
          setVariantes(x.variantes.map((v) => ({ ...v, propuesta: new Map(v.propuesta), probados: new Map(v.probados) })))
          return
        }
        const p: Pesos = new Map(c.fondos.map((l) => [l.fondo.isin, l.peso]))
        const fs = c.fondos.map((l) => l.fondo)
        let primera = vacia('A', p)
        if (sale && nuevo && p.has(sale) && !p.has(nuevo.isin)) {
          p.set(nuevo.isin, p.get(sale)!)
          p.set(sale, 0)
          fs.push(nuevo)
          const probado = new Map([[sale, nuevo.isin]])
          const texto = textoCambios(p, probado, (i) => fs.find((f) => f.isin === i)?.nombre ?? i)
          primera = { ...primera, probados: probado, motivo: texto, automatico: texto }
          setSel(sale)
        }
        setFondos(fs)
        setVariantes([primera])
      })
      .catch((e: Error) => setError(e.message))
  }, [id, sale, entra])

  useEffect(() => { q.carteras().then(setCarteras).catch((e: Error) => setError(e.message)) }, [])

  const faltan = [...new Map([...fondos, ...otras.flatMap((o) => o.lineas.map((l) => l.fondo))].map((f) => [f.isin, f])).values()].filter((f) => !datos.has(f.isin))
  useEffect(() => {
    if (!cats || !faltan.length) return
    let vigente = true
    Promise.all(faltan.map(async (f) => [f.isin, await cargarFondo(f, cats)] as const))
      .then((nuevos) => vigente && setDatos((d) => new Map([...d, ...nuevos])))
      .catch((e: Error) => setError(e.message))
    return () => { vigente = false }
  }, [cats, faltan.map((f) => f.isin).join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const isins = [...new Set([...fondos.map((f) => f.isin), ...otras.flatMap((o) => o.lineas.map((l) => l.fondo.isin))])].join()
  useEffect(() => {
    if (!isins) return
    ultimasNotas(isins.split(',')).then(setNotas).catch(() => {}) // la nota es accesoria
  }, [isins])

  const actual: Pesos = useMemo(() => new Map(guardada?.fondos.map((l) => [l.fondo.isin, l.peso])), [guardada])
  const listos = fondos.length > 0 && fondos.every((f) => datos.has(f.isin))
  const c = guardada?.cartera
  const clave = (p: Pesos) => JSON.stringify([...p].filter(([, x]) => x > 0).sort())
  const cambiada = (v: Variante) => clave(v.propuesta) !== clave(actual)
  useEffect(() => {
    const x: Pendiente = { fondos, variantes: variantes.map((v) => ({ ...v, propuesta: [...v.propuesta], probados: [...v.probados] })) }
    if (guardada) ponerBorrador(borrador, baseCartera(guardada), variantes.length > 1 || variantes.some(cambiada) ? x : null)
  }, [borrador, guardada, fondos, variantes]) // eslint-disable-line react-hooks/exhaustive-deps

  // cada columna se calcula una vez por juego de pesos: al escribir en una variante no se rehacen las demás
  const hechas = useMemo(() => new Map<string, Columna>(), [datos, rf, refFija, notas, guardada, otras, carteras]) // eslint-disable-line react-hooks/exhaustive-deps
  const color = useMemo(() => { const t = tintas(carteras.map((x) => x.id)); return (i: number) => (t.has(i) ? tokenDe(t.get(i)!) : 'acento') }, [carteras])
  const columna = (id: string, nombre: string, corto: string, tono: string, o: Otra): Columna => {
    const lineas = o.lineas.filter((l) => l.peso > 0), k = `${id} ${JSON.stringify(lineas.map((l) => [l.fondo.isin, l.peso]))}`
    if (!hechas.has(k)) hechas.set(k, calcularColumna({ id, nombre, columna: corto, color: tono, cartera: o.cartera, refFija: o.refFija, datos, rf, notas,
      lineas: lineas.every((l) => datos.has(l.fondo.isin)) ? lineas : [] })) // hasta que lleguen los precios, vacía
    return hechas.get(k)!
  }
  const conPesos = (p: Pesos): Otra => ({ cartera: c!, refFija, lineas: fondos.map((fondo) => ({ fondo, peso: p.get(fondo.isin) ?? 0 })) })
  const cortos = nombresColumna(otras.map((o) => o.cartera.nombre))
  const ahora = c ? columna('ahora', c.nombre, 'Ahora', color(c.id), conPesos(actual)) : null
  const deVariante = c ? variantes.map((v) => columna(v.letra, `Variante ${v.letra}`, v.letra, COLOR[v.letra], conPesos(v.propuesta))) : []
  const deOtra = otras.map((o, i) => columna(`cartera-${o.cartera.id}`, o.cartera.nombre, cortos[i], color(o.cartera.id), o))
  const todas = ahora ? [ahora, ...deVariante, ...deOtra] : []
  // en la comparación a fondo, solo las variantes que cambian algo; la misma lista mientras no cambien, para no redibujar los gráficos
  const lista = todas.filter((x) => { const v = variantes[deVariante.indexOf(x)]; return !v || cambiada(v) })
  const comparadas = useMemo(() => lista, [lista.map((x) => x.f.isin).join(), variantes.map((v) => clave(v.propuesta)).join(), hechas]) // eslint-disable-line react-hooks/exhaustive-deps

  const elegir = (isin: string) => { setSel(isin); setPestana('sustitutos') }
  useTeclasLista(fondos.map((f) => f.isin), sel, elegir, { Enter: (i) => { location.hash = `#/fondo/${i}` } })

  if (error) return <Fallo>No se ha podido simular: {error}</Fallo>
  if (guardada === undefined) return <Cargando pagina />
  if (!guardada || !c) return <p className="text-suave">No existe esa cartera.</p>

  const nombreDe = (isin: string) => fondos.find((f) => f.isin === isin)?.nombre ?? isin
  /** Los pesos nuevos de una variante y, si el motivo no se ha escrito a mano, el que los explica. */
  const ponPesos = (i: number, nueva: Pesos, extra = '', cambios: Partial<Variante> = {}, nombre = nombreDe) => {
    const v = { ...variantes[i], ...cambios }
    const texto = [textoCambios(nueva, v.probados, nombre), extra].filter(Boolean).join('; ')
    ponVariante({ ...cambios, propuesta: nueva, automatico: texto, ...(!v.motivo || v.motivo === v.automatico ? { motivo: texto } : {}) }, i)
  }
  const cambia = (i: number, isin: string, peso: number) => {
    ponPesos(i, new Map(variantes[i].propuesta).set(isin, peso)) // a mano ya no es la propuesta calculada: que no quede así en el historial
    setCalculada((c) => c && { ...c, ceros: c.ceros.filter((x) => x !== isin) })
  }
  const activar = (i: number) => { if (i !== activa) { setActiva(i); setCalculada(null) } }

  function proponerPesos() {
    const de = calculada && calculada.pesos === clave(propuesta) ? calculada.de : propuesta
    // también los que el cálculo anterior dejó a cero: con otro método pueden volver
    const isins = [...de].filter(([i, x]) => x > 0 || calculada?.ceros.includes(i)).map(([i]) => i)
    const aviso = (texto: string) => setCalculada({ de, pesos: clave(propuesta), ceros: calculada?.ceros ?? [], aviso: texto })
    if (!isins.some((i) => de.get(i)! > 0)) return aviso('Pon algún peso en la propuesta: se reparte entre los fondos que lo tengan.')
    const c = covarianzas(isins.map((i) => rendimientos(semanal(datos.get(i)!.serie))))
    if (!c) {
      const ultimo = [...isins].sort((x, y) => (datos.get(y)!.serie[0]?.fecha ?? '9').localeCompare(datos.get(x)!.serie[0]?.fecha ?? '9'))[0]
      return aviso(`Hace falta un año de precios común a todos; ${nombreDe(ultimo)} ${datos.get(ultimo)!.serie.length ? `es el que empieza más tarde, el ${fecha(datos.get(ultimo)!.serie[0].fecha)}` : 'no tiene precios'}.`)
    }
    const grupos = isins.map((i) => papel(fondos.find((f) => f.isin === i)!.categoria))
    const r = proponer(c.cov, isins.map((i) => de.get(i)!), grupos, metodo, tope, mantener)
    const nueva: Pesos = new Map([...propuesta].map(([i]) => [i, r.pesos[isins.indexOf(i)] ?? 0]))
    const max = `${String(tope).replace('.', ',')} %`
    const texto = `Pesos por ${metodo === 'riesgo' ? 'riesgo igualado' : 'mínima volatilidad'}, tope ${max}${r.topado ? ' (superado)' : ''}${mantener ? '' : ', sin mantener el peso de cada tipo de activo'}`
    ponPesos(activa, nueva, texto)
    setCalculada({ de, pesos: clave(nueva), ceros: isins.filter((i) => !nueva.get(i)),
      aviso: `${explicar(r.pesos, grupos, metodo, tope, mantener, r.topado)} Calculado con ${c.semanas} semanas comunes.` })
  }

  async function probarCambio(sale: string, entra: string) {
    const nuevo = fondos.find((f) => f.isin === entra) ?? await q.fondo(entra)
    if (!nuevo) throw new Error('ese fondo ya no está en la base')
    const c = conCambio({ propuesta, probados }, actual, sale, entra)
    setFondos((fs) => (fs.some((f) => f.isin === entra) ? fs : [...fs, nuevo]))
    setSel(sale)
    setCalculada((x) => x && { ...x, ceros: x.ceros.filter((i) => i !== sale && i !== entra && i !== probados.get(sale)) })
    ponPesos(activa, c.propuesta, '', { probados: c.probados }, (i) => (i === entra ? nuevo.nombre : nombreDe(i)))
  }

  function nuevaVariante() {
    const letra = LETRAS.find((l) => !variantes.some((v) => v.letra === l))!
    setVariantes([...variantes, { ...variantes[activa], letra }]) // empieza como la elegida
    setActiva(variantes.length)
    setCalculada(null)
  }
  /** Quita una variante; si es la única, la deja como la cartera. */
  function quitarVariante(i: number) {
    const quedan = variantes.filter((_, k) => k !== i)
    setVariantes(quedan.length ? quedan : [vacia('A', actual)])
    setActiva(Math.max(0, activa >= i ? activa - 1 : activa))
    setCalculada(null)
    setFalloGuardar('')
  }

  async function anadirCartera(otra: number) {
    try {
      const d = await q.cartera(otra)
      if (d) { const refFija = await q.refCartera(d.cartera); setOtras((os) => [...os, { cartera: d.cartera, lineas: d.fondos, refFija }]) }
    } catch (e) { setFalloOtra((e as Error).message) }
  }

  async function aplicar({ letra, propuesta, motivo }: Variante) {
    if (!confirm(`¿Guardar la variante ${letra} como la nueva composición de «${c!.nombre}»? El cambio queda en su historial${variantes.length > 1 ? ' y las demás variantes se descartan' : ''}.`)) return
    setOcupado(true)
    setFalloGuardar('')
    try {
      const ahora = new Map([...propuesta].filter(([, x]) => x > 0))
      const { id: _, ...datosCartera } = c!
      await q.guardarCartera(id, datosCartera, [...ahora].map(([isin, peso]) => ({ isin, peso })), motivo)
      ponerBorrador(borrador, null, null)
      location.hash = `#/cartera/${id}`
    } catch (e) { setFalloGuardar((e as Error).message) } finally { setOcupado(false) } // la propuesta no se pierde
  }

  const suma100 = (p: Pesos) => Math.abs(suma(p) - 100) < 0.01
  const enCartera = (isin: string) => (actual.has(isin) ? isin : [...probados].find(([, e]) => e === isin)?.[0] ?? null) // un fondo a prueba, el hueco que ocupa
  const riesgoDe = (x: Columna | null, isin: string) => { const r = x?.calc?.fondos.find((f) => f.isin === isin)?.riesgo; return r == null ? null : Math.max(0, r * 100) }
  const letra = variantes[activa].letra
  const peso = (x: number) => cifra(x, Number.isInteger(x) ? 0 : 1)
  // en el móvil caben la cartera y la variante elegida
  const soloAncha = (x: Columna) => (x === ahora || x === deVariante[activa] ? '' : 'max-sm:hidden')
  const hueco = <td className="max-sm:hidden" />
  const fuera = otras.map((o) => o.lineas.filter((l) => l.peso > 0 && !fondos.some((f) => f.isin === l.fondo.isin)))
  const porAnadir = carteras.filter((x) => x.id !== id && !otras.some((o) => o.cartera.id === x.id))
  const caben = todas.length < MAXIMO

  return (
    <div className="space-y-2.5">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1>Simular <a href={`#/cartera/${id}`} className="hover:underline">{c.nombre}</a></h1>
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          {variantes.length < LETRAS.length && caben && <button onClick={nuevaVariante} title={`Empieza como la ${letra}`} className="boton">+ Variante</button>}
          {porAnadir.length > 0 && caben && (
            <select value="" onChange={(e) => anadirCartera(Number(e.target.value))} aria-label="Poner otra cartera al lado" className="h-9 max-w-44 border border-gris bg-panel px-2 outline-none focus:border-foco">
              <option value="">+ Otra cartera</option>{porAnadir.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>)}
        </div>
      </header>
      {falloGuardar && <p role="alert" className="text-sm text-baja">No se ha podido guardar: {falloGuardar}. La propuesta sigue aquí: vuelve a pulsar «Aplicar».</p>}
      {falloOtra && <p role="alert" className="text-sm text-baja">No se ha podido añadir la cartera: {falloOtra}.</p>}

      <section className="panel px-4.5 py-3 max-sm:px-3">
        <h2 className="sr-only">Pesos y resultado</h2>
        {variantes.length > 1 && <div className="mb-2 sm:hidden"><Selector opciones={variantes.map((v, i) => [String(i), `Variante ${v.letra}`])} valor={String(activa)} cambiar={(i) => activar(Number(i))} etiqueta="Variante" /></div>}
        <table className="w-full table-fixed text-center text-sm tabular">
          <colgroup><col /><col className="w-12 max-sm:hidden" /><col className="w-13 max-sm:hidden" /><col className="w-32 max-sm:hidden" />
            {todas.map((x) => <col key={x.f.isin} className={`w-[12%] ${x === ahora ? 'max-sm:w-12' : 'max-sm:w-26'} ${soloAncha(x)}`} />)}<col className="w-9" /></colgroup>
          <thead className="text-xs text-suave [&_th]:font-normal"><tr className="h-9 align-middle">
            <th className="text-left">Pesos, %</th><th className="max-sm:hidden">Nota</th><th className="max-sm:hidden">TER</th>
            <th className="max-sm:hidden" title={`Parte de la volatilidad de la variante ${letra} que pone cada fondo, a 3 años; la raya, lo que pone ahora`}>Riesgo en {letra}, %</th>
            {todas.map((x) => {
              const i = deVariante.indexOf(x)
              return <th key={x.f.isin} className={soloAncha(x)} title={i < 0 ? x.f.nombre : variantes[i].motivo || undefined}>
                <span className="flex items-center justify-center gap-1.5"><span className={i < 0 ? 'max-sm:hidden' : ''}><Raya color={x.color} /></span>
                  {i < 0 ? <span className="truncate text-texto">{x.columna}</span>
                    : <button onClick={() => activar(i)} aria-pressed={i === activa} className={`dedo min-h-7 min-w-7 rounded-celda px-2 text-sm font-bold text-texto ${i === activa ? 'bg-segmento' : 'hover:bg-segmento'}`}>{x.columna}</button>}
                  {i >= 0 && (variantes.length > 1 || cambiada(variantes[i])) && <button onClick={() => quitarVariante(i)} aria-label={variantes.length > 1 ? `Quitar la variante ${x.columna}` : 'Deshacer los cambios'} title={variantes.length > 1 ? 'Quitar' : 'Deshacer los cambios'}
                    className="dedo min-h-7 hover:text-baja"><Icono n={variantes.length > 1 ? 'cerrar' : 'deshacer'} /></button>}
                  {i < 0 && x !== ahora && <button onClick={() => setOtras((os) => os.filter((o) => `cartera-${o.cartera.id}` !== x.f.isin))} aria-label={`Quitar ${x.f.nombre}`} title="Quitar" className="dedo min-h-7 hover:text-baja"><Icono n="cerrar" /></button>}
                </span></th>
            })}<th><span className="sr-only">Quitar el fondo</span></th></tr></thead>
          <tbody>
            {fondos.map((f) => {
              const pa = actual.get(f.isin) ?? 0, suyo = propuesta.get(f.isin) ?? 0, ra = riesgoDe(ahora, f.isin), rb = riesgoDe(deVariante[activa], f.isin), es = f.isin === sel
              return (
                <tr key={f.isin} data-isin={f.isin} aria-current={es || undefined} onClick={() => elegir(f.isin)}
                  className={`h-8.5 scroll-mt-20 cursor-pointer border-t border-borde/60 ${es ? 'bg-segmento' : 'hover:bg-borde/30'}`}>
                  <th scope="row" className={`text-left font-normal ${es ? 'pl-2 shadow-[inset_4px_0_0_var(--color-acento)]' : ''}`}>
                    <a href={`#/fondo/${f.isin}`} onClick={(e) => e.stopPropagation()} title={`${f.nombre}, ${f.categoria ?? 'sin categoría'}`} className="line-clamp-2 py-0.5 pr-2 leading-tight hover:underline">{f.nombre}</a></th>
                  <td className="max-sm:hidden">{notas.has(f.isin) ? <CajaNota nota={notas.get(f.isin)!} className="h-6 w-8 align-middle text-sm" /> : <span className="text-suave">—</span>}</td>
                  <td className="max-sm:hidden">{cifra(f.ter == null ? null : Number(f.ter))}</td>
                  <td className="max-sm:hidden"><span className="flex items-center gap-2 px-2" title={ra == null ? undefined : `Ahora, ${cifra(ra, 0)} %`}>
                    <span aria-hidden="true" className={`relative block h-3 flex-1 ${es ? 'bg-panel' : 'bg-segmento'}`}>
                      <span className="mueve absolute inset-y-0 left-0 bg-acento" style={{ width: `${Math.min(100, rb ?? 0)}%` }} />
                      {ra != null && <span className="absolute -inset-y-0.5 w-0.5 bg-aviso" style={{ left: `${Math.min(99, ra)}%` }} />}</span>
                    <span className="w-6 text-right">{rb == null ? '—' : cifra(rb, 0)}</span></span></td>
                  <td className="text-suave">{pa ? peso(pa) : '—'}</td>
                  {variantes.map((v, i) => { const p = v.propuesta.get(f.isin) ?? 0
                    return <td key={v.letra} className={soloAncha(deVariante[i])}>
                      <input type="number" min={0} max={100} step={0.5} value={p} aria-label={`Peso de ${f.nombre} en ${v.letra}, %`} onClick={(e) => e.stopPropagation()} onFocus={() => activar(i)}
                        onChange={(e) => cambia(i, f.isin, Number(e.target.value))} className={`h-7 w-16 border bg-panel px-1 text-right outline-none focus:border-foco ${p === pa ? 'border-borde text-suave' : 'border-gris font-bold'}`} /></td> })}
                  {otras.map((o, i) => { const p = o.lineas.find((l) => l.fondo.isin === f.isin)?.peso
                    return <td key={o.cartera.id} className={`text-suave ${soloAncha(deOtra[i])}`}>{p ? peso(p) : '—'}</td> })}
                  <td>{suyo > 0 ? <button onClick={(e) => { e.stopPropagation(); cambia(activa, f.isin, 0) }} aria-label={`Quitar ${f.nombre} de ${letra}`} title={`Quitar de ${letra}`} className="dedo min-h-8 w-full text-suave hover:text-baja"><Icono n="cerrar" /></button>
                    : pa > 0 && <button onClick={(e) => { e.stopPropagation(); cambia(activa, f.isin, pa) }} aria-label={`Volver a poner ${f.nombre} en ${letra}`} title={`Volver a ponerlo en ${letra}`} className="dedo min-h-8 w-full text-suave hover:text-texto"><Icono n="deshacer" /></button>}</td>
                </tr>
              )
            })}
            {fuera.some((l) => l.length > 0) && <tr className="h-8 border-t border-borde/60 text-suave max-sm:hidden"><th scope="row" className="text-left font-normal">Otros fondos de esas carteras</th>{hueco}{hueco}{hueco}<td>—</td>{variantes.map((v) => <td key={v.letra}>—</td>)}
              {fuera.map((l, i) => <td key={otras[i].cartera.id} title={l.map((x) => `${x.fondo.nombre}, ${peso(x.peso)} %`).join('\n')}>{l.length ? peso(l.reduce((s, x) => s + x.peso, 0)) : '—'}</td>)}<td /></tr>}
            <tr className="h-9 border-t border-borde/60 text-suave">
              <th scope="row" className="text-left font-normal">Suma</th>{hueco}{hueco}{hueco}<td>{peso(suma(actual))}</td>
              {variantes.map((v, i) => { const t = Math.round(suma(v.propuesta) * 10) / 10
                return <td key={v.letra} className={soloAncha(deVariante[i])}>{suma100(v.propuesta) ? 100 : <><b className="text-baja">{peso(t)}</b>{t > 0 && <button onClick={() => ponPesos(i, cuadrar(v.propuesta, actual))} title={`${t < 100 ? 'Faltan' : 'Sobran'} ${cifra(Math.abs(100 - t), 1)} puntos: los reparte entre los fondos que no has tocado, en proporción`} className="dedo ml-2 min-h-7 font-semibold text-texto underline">cuadrar</button>}</>}</td> })}
              {otras.map((o, i) => <td key={o.cartera.id} className={soloAncha(deOtra[i])}>{peso(suma(new Map(o.lineas.map((l) => [l.fondo.isin, l.peso]))))}</td>)}<td />
            </tr>
          </tbody>
          <tbody>
            <tr className="h-11"><th scope="rowgroup" colSpan={3} className="overflow-visible text-left font-normal">
              <span className="flex flex-wrap items-center gap-x-3"><b>Resultado</b><Selector opciones={PLAZOS_RESULTADO} valor={plazo} cambiar={setPlazo} etiqueta="Plazo" /></span></th></tr>
            {principales(`${plazo}a`).map((f) => <tr key={f.nombre} className="h-8 border-t border-borde/60"><th scope="row" className="text-left font-normal">{f.nombre}</th>{hueco}{hueco}{hueco}
              <Celdas fila={f} cols={todas} base={ahora} clase={soloAncha} /><td /></tr>)}
            <tr className="h-12 border-t border-borde/60"><td />{hueco}{hueco}{hueco}<td />
              {variantes.map((v, i) => <td key={v.letra} className={soloAncha(deVariante[i])}>
                <button onClick={() => aplicar(v)} disabled={ocupado || !cambiada(v) || !suma100(v.propuesta) || [...v.propuesta.values()].some((x) => x < 0)} aria-label={`Aplicar la variante ${v.letra} a la cartera`} className={i === activa ? 'boton-pri' : 'boton'}>Aplicar</button></td>)}
              {otras.map((o, i) => <td key={o.cartera.id} className={soloAncha(deOtra[i])} />)}<td /></tr>
          </tbody>
        </table>
        <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-borde pt-3 text-sm">
          <div className="flex min-w-[10.5rem] flex-1"><Buscador texto="añadir fondo o ISIN"
            onElegir={(f) => { if (!fondos.some((x) => x.isin === f.isin)) setFondos((fs) => [...fs, f]) }} /></div>
          <input value={motivo} onChange={(e) => ponVariante({ motivo: e.target.value })} placeholder={`motivo de ${letra} (va al historial)`} title={motivo || undefined}
            aria-label={`Motivo de la variante ${letra}`} className="h-9 min-w-[10.5rem] flex-1 border border-gris bg-panel px-3 text-ellipsis outline-none focus:border-foco" />
          <label className="flex items-center gap-2"><span className="text-suave">Repartir {letra} por</span>
            <select value={metodo} onChange={(e) => setMetodo(e.target.value as Metodo)} className="h-9 border border-gris bg-panel px-2 outline-none focus:border-foco"
              title={metodo === 'riesgo' ? (mantener ? 'Que cada fondo ponga el mismo riesgo que los demás de su tipo de activo' : 'Que todos los fondos pongan el mismo riesgo') : 'La mezcla que menos se ha movido; puede dejar fondos a cero'}>
              <option value="riesgo">riesgo igualado</option>
              <option value="volatilidad">mínima volatilidad</option>
            </select></label>
          <label className="flex items-center gap-2"><span className="text-suave">máx.</span>
            <input type="number" min={5} max={100} step={5} value={tope} onChange={(e) => setTope(Number(e.target.value))} aria-label="Peso máximo por fondo, %" className="h-9 w-14 border border-gris bg-panel px-1 text-right outline-none focus:border-foco" /></label>
          <label className="flex min-h-9 items-center gap-2" title="Si la quitas, el peso puede pasar de un tipo a otro, y casi siempre se va a lo más tranquilo: renta fija a corto y monetarios">
            <input type="checkbox" checked={mantener} onChange={(e) => setMantener(e.target.checked)} className="accent-acento" />Mantener cada tipo</label>
          <button onClick={proponerPesos} disabled={!listos || !(tope > 0 && tope <= 100)} title="Solo mira el riesgo de los últimos 3 años, no la rentabilidad" className="boton">Calcular</button>
        </div>
        {calculada && calculada.pesos === clave(propuesta) && <p role="status" className="mt-1.5 text-xs text-suave">{calculada.aviso}</p>}
      </section>

      <div role="tablist" aria-label="Análisis" className="pestanas pt-1">
        {PESTANAS.map((p) => <button key={p} id={`pestana-${p}`} role="tab" aria-selected={pestana === p} aria-controls="panel-simular" onClick={() => setPestana(p)} className="pestana">{NOMBRE_PESTANA[p] ?? p}</button>)}
      </div>
      <div id="panel-simular" role="tabpanel" aria-labelledby={`pestana-${pestana}`} className="hoja">
        {!listos ? <Cargando alto="h-80" /> : pestana !== 'sustitutos' ? <ResultadoCarteras cols={comparadas} base={ahora} pestana={pestana} rango={Number(plazo)} /> : (
          <div className="hoja xl:grid-cols-2">
            <Mejoras carteraId={id} fondos={guardada.fondos.map((l) => ({ isin: l.fondo.isin, nombre: l.fondo.nombre, peso: l.peso, reparto: l.fondo.distribucion === true }))} onProbar={probarCambio}
              elegido={sel && enCartera(sel)} elegir={elegir} usados={new Set([...propuesta].filter(([, x]) => x > 0).map(([i]) => i))} sinHistoria={!!ahora?.calc && !ahora.calc.metricas['3a']} />
            <LineasCarteras cols={comparadas} />
          </div>
        )}
      </div>
    </div>
  )
}
