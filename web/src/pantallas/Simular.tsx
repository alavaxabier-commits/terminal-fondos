import { useEffect, useMemo, useState } from 'react'
import { calcularCartera, type CalculoCartera, type RefSerie } from '../calculo/cartera'
import { probar as conCambio, textoCambios } from '../calculo/cambios'
import { cifra, delta, fecha, hoy } from '../calculo/formato'
import { covarianzas, CRISIS, rendimientos, semanal, simularCartera, type Bandas } from '../calculo/metricas'
import { papel } from '../calculo/nota'
import { proponer, type Metodo } from '../calculo/pesos'
import { base100, haceAnos, inicioComun } from '../calculo/series'
import { evolucion, type NotaSemanal } from '../calculo/senales'
import Buscador from '../componentes/Buscador'
import CajaNota from '../componentes/CajaNota'
import { Selector } from '../componentes/EnCategoria'
import Mejoras, { tono } from '../componentes/Mejoras'
import Grafico from '../componentes/Grafico'
import { useTeclasLista } from '../componentes/teclas'
import * as q from '../datos/consultas'
import { cargarFondo, type DatosFondo } from '../datos/series'
import Cargando from '../componentes/Cargando'
import Fallo from '../componentes/Fallo'

type Pesos = Map<string, number> // ISIN → %

type Lado = { sim: ReturnType<typeof simularCartera>['valor']; calc: CalculoCartera | null } | null

const VENTANAS = [['1a', '1 año'], ['3a', '3 años'], ['5a', '5 años'], ['10a', '10 años']] as const
// [nombre, clave, escala, decimales, 1 si más es mejor / -1 si menos es mejor, cambio con el color más fuerte]
const CIFRAS: [string, string, number, number, 1 | -1, number][] = [
  ['Rentabilidad, % anual', 'rentabilidad', 100, 1, 1, 2], ['Volatilidad, %', 'volatilidad', 100, 1, -1, 2],
  ['Mayor caída, %', 'max_caida', 100, 1, 1, 3], ['Sharpe', 'sharpe', 1, 2, 1, 0.15],
]
const PLAZOS = [['3', '3A'], ['5', '5A'], ['todo', 'Todo']] as const

const suma = (p: Pesos) => [...p.values()].reduce((s, x) => s + x, 0)
const correlacionMedia = (c: CalculoCartera | null) => {
  const xs = c?.correlacion?.matriz.flatMap((fila, i) => fila.filter((v, j) => j > i && v != null) as number[]) ?? []
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null
}

/** Simulador: a la izquierda, la propuesta (pesos, fondos que entran o salen) y qué fondos mejorarían la cartera; al lado, lo que
 *  cambia frente a la guardada, con el mismo rebalanceo.
 *  `sale`/`entra`: propuesta inicial que cambia un fondo por otro con el mismo peso (desde Revisión). */
export default function Simular({ id, sale, entra }: { id: number; sale?: string; entra?: string }) {
  const [guardada, setGuardada] = useState<{ cartera: q.Cartera; fondos: q.CarteraFondo[] } | null | undefined>(undefined)
  const [fondos, setFondos] = useState<q.Fondo[]>([]) // los de la cartera y los añadidos, en orden
  const [propuesta, setPropuesta] = useState<Pesos>(new Map())
  const [cats, setCats] = useState<Awaited<ReturnType<typeof q.categoriasReferencia>> | null>(null)
  const [rf, setRf] = useState<Map<string, number>>(new Map())
  const [refFija, setRefFija] = useState<RefSerie | null>(null)
  const [datos, setDatos] = useState<Map<string, DatosFondo>>(new Map())
  const [motivo, setMotivo] = useState('')
  const [automatico, setAutomatico] = useState('') // el último motivo puesto por la pantalla: uno escrito a mano no se toca
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [metodo, setMetodo] = useState<Metodo>('riesgo')
  const [tope, setTope] = useState(40)
  const [sel, setSel] = useState<string | null>(null) // el fondo para el que se buscan sustitutos
  const [falloGuardar, setFalloGuardar] = useState('')
  // la última propuesta calculada: de qué pesos salió (para probar otro método sin perder los fondos que dejó a cero) y qué decir
  const [calculada, setCalculada] = useState<{ de: Pesos; pesos: string; ceros: string[]; aviso: string } | null>(null)
  const [probados, setProbados] = useState<Map<string, string>>(new Map()) // fondo de la cartera → el que se prueba en su lugar
  const [notas, setNotas] = useState<Map<string, number>>(new Map()) // ISIN → nota de la semana

  useEffect(() => {
    Promise.all([q.cartera(id), q.categoriasReferencia(), q.referenciaSeries(['indice:estr']), entra ? q.fondo(entra) : null])
      .then(([c, cs, estr, nuevo]) => {
        setCats(cs)
        setRf(rendimientos(estr.get('indice:estr')?.semanal ?? new Map()))
        setGuardada(c)
        if (!c) return
        q.refCartera(c.cartera).then(setRefFija).catch((e: Error) => setError(e.message))
        const p: Pesos = new Map(c.fondos.map((l) => [l.fondo.isin, l.peso]))
        const fs = c.fondos.map((l) => l.fondo)
        if (sale && nuevo && p.has(sale) && !p.has(nuevo.isin)) {
          p.set(nuevo.isin, p.get(sale)!)
          p.set(sale, 0)
          fs.push(nuevo)
          const probado = new Map([[sale, nuevo.isin]])
          const texto = textoCambios(p, probado, (i) => fs.find((f) => f.isin === i)?.nombre ?? i)
          setProbados(probado)
          setSel(sale)
          setMotivo(texto)
          setAutomatico(texto)
        }
        setFondos(fs)
        setPropuesta(p)
      })
      .catch((e: Error) => setError(e.message))
  }, [id, sale, entra])

  const faltan = fondos.filter((f) => !datos.has(f.isin))
  useEffect(() => {
    if (!cats || !faltan.length) return
    let vigente = true
    Promise.all(faltan.map(async (f) => [f.isin, await cargarFondo(f, cats)] as const))
      .then((nuevos) => vigente && setDatos((d) => new Map([...d, ...nuevos])))
      .catch((e: Error) => setError(e.message))
    return () => { vigente = false }
  }, [cats, faltan.map((f) => f.isin).join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const isins = fondos.map((f) => f.isin).join()
  useEffect(() => {
    if (!isins) return
    q.notasDe(isins.split(',')).then((ns) => {
      const por = new Map<string, NotaSemanal[]>()
      for (const n of ns) por.set(n.isin, [...(por.get(n.isin) ?? []), n])
      setNotas(new Map([...por].flatMap(([i, l]) => { const e = evolucion(l); return e ? [[i, e.nota] as const] : [] })))
    }).catch(() => {}) // la nota es accesoria
  }, [isins])

  const actual: Pesos = useMemo(() => new Map(guardada?.fondos.map((l) => [l.fondo.isin, l.peso])), [guardada])
  const listos = fondos.length > 0 && fondos.every((f) => datos.has(f.isin))
  const c = guardada?.cartera
  const reb = c?.rebalanceo ?? 'anual'
  const bandas = useMemo<Bandas>(() => ({ banda: c?.banda || 5, tipo: c?.banda_tipo ?? 'puntos', revision: c?.revision ?? 'diaria' }), [c])

  const simular = (p: Pesos): Lado => {
    const fs = [...p].filter(([, x]) => x > 0).map(([isin, peso]) => {
      const d = datos.get(isin)!
      return { isin, peso, ...d, vol3: d.metricas.get('3a|volatilidad') ?? null }
    })
    if (!fs.length || fs.some((f) => f.serie.length < 2)) return null
    return { sim: simularCartera(fs, reb, bandas).valor, calc: calcularCartera(fs, reb, rf, hoy(), bandas, refFija) }
  }
  const clave = (p: Pesos) => JSON.stringify([...p])
  const a = useMemo(() => (listos ? simular(actual) : null), [listos, clave(actual), rf, bandas, refFija]) // eslint-disable-line react-hooks/exhaustive-deps
  const b = useMemo(() => (listos ? simular(propuesta) : null), [listos, clave(propuesta), rf, bandas, refFija]) // eslint-disable-line react-hooks/exhaustive-deps

  useTeclasLista(fondos.map((f) => f.isin), sel, setSel, { Enter: (i) => { location.hash = `#/fondo/${i}` } })

  if (error) return <Fallo>No se ha podido simular: {error}</Fallo>
  if (guardada === undefined) return <Cargando pagina />
  if (!guardada || !c) return <p className="text-suave">No existe esa cartera.</p>

  const nombreDe = (isin: string) => fondos.find((f) => f.isin === isin)?.nombre ?? isin
  const ter = (p: Pesos) => {
    const fs = [...p].filter(([, x]) => x > 0)
    return fs.every(([i]) => fondos.find((f) => f.isin === i)?.ter != null)
      ? fs.reduce((s, [i, x]) => s + x * Number(fondos.find((f) => f.isin === i)!.ter), 0) / (suma(p) || 1) : null
  }
  const ponMotivo = (texto: string) => {
    if (!motivo || motivo === automatico) setMotivo(texto)
    setAutomatico(texto)
  }
  const cambia = (isin: string, peso: number) => {
    const nueva = new Map(propuesta).set(isin, peso)
    setPropuesta(nueva)
    ponMotivo(textoCambios(nueva, probados, nombreDe)) // a mano ya no es la propuesta calculada: que no quede así en el historial
    setCalculada((c) => c && { ...c, ceros: c.ceros.filter((i) => i !== isin) })
  }
  const total = suma(propuesta)
  const igual = clave(new Map([...propuesta].filter(([, x]) => x > 0))) === clave(actual)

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
    const r = proponer(c.cov, isins.map((i) => de.get(i)!), isins.map((i) => papel(fondos.find((f) => f.isin === i)!.categoria)), metodo, tope, true)
    const nueva: Pesos = new Map([...propuesta].map(([i]) => [i, r.pesos[isins.indexOf(i)] ?? 0]))
    const max = `${String(tope).replace('.', ',')} %`
    const enTope = metodo === 'riesgo' && isins.length > 1 && r.pesos.some((p) => p >= tope - 1e-6)
    const texto = `Pesos por ${metodo === 'riesgo' ? 'riesgo igualado' : 'mínima volatilidad'}, tope ${max}${r.topado ? ' (superado)' : ''}`
    setPropuesta(nueva)
    ponMotivo([textoCambios(nueva, probados, nombreDe), texto].filter(Boolean).join('; '))
    setCalculada({ de, pesos: clave(nueva), ceros: isins.filter((i) => !nueva.get(i)),
      aviso: `Calculado con ${c.semanas} semanas comunes.${r.topado ? ` Con estos fondos no se puede cumplir el ${max}: se ha pasado lo justo.` : ''}${enTope ? ' El máximo por fondo impide igualar del todo el riesgo.' : ''}` })
  }

  async function probar(sale: string, entra: string) {
    const nuevo = fondos.find((f) => f.isin === entra) ?? await q.fondo(entra)
    if (!nuevo) throw new Error('ese fondo ya no está en la base')
    const c = conCambio({ propuesta, probados }, actual, sale, entra)
    setFondos((fs) => (fs.some((f) => f.isin === entra) ? fs : [...fs, nuevo]))
    setPropuesta(c.propuesta)
    setProbados(c.probados)
    setSel(sale)
    setCalculada((x) => x && { ...x, ceros: x.ceros.filter((i) => i !== sale && i !== entra && i !== probados.get(sale)) })
    ponMotivo(textoCambios(c.propuesta, c.probados, (i) => (i === entra ? nuevo.nombre : nombreDe(i))))
  }

  async function aplicar() {
    if (!confirm(`¿Guardar la propuesta como la nueva composición de «${c!.nombre}»? El cambio queda en su historial.`)) return
    setOcupado(true)
    setFalloGuardar('')
    try {
      const ahora = new Map([...propuesta].filter(([, x]) => x > 0))
      const { id: _, ...datosCartera } = c!
      await q.guardarCartera(id, datosCartera, [...ahora].map(([isin, peso]) => ({ isin, peso })), motivo)
      location.hash = `#/cartera/${id}`
    } catch (e) { setFalloGuardar((e as Error).message) } finally { setOcupado(false) } // la propuesta no se pierde
  }

  const suma100 = Math.abs(total - 100) < 0.01
  const enCartera = (isin: string) => (actual.has(isin) ? isin : [...probados].find(([, e]) => e === isin)?.[0] ?? null) // un fondo a prueba, el hueco que ocupa
  const riesgoDe = (x: Lado, isin: string) => { const r = x?.calc?.fondos.find((f) => f.isin === isin)?.riesgo; return r == null ? null : Math.max(0, r * 100) }
  const media = (p: Pesos) => { const fs = [...p].filter(([, x]) => x > 0); return fs.length && fs.every(([i]) => notas.has(i)) ? fs.reduce((s, [i, x]) => s + x * notas.get(i)!, 0) / suma(p) : null }

  return (
    <div className="space-y-2.5">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-lg!">Simular <a href={`#/cartera/${id}`} className="hover:underline">{c.nombre}</a>{' '}
          <span className="text-sm font-normal text-suave">· {igual ? 'sin cambios todavía' : 'propuesta sin guardar'} · rebalanceo {reb === 'bandas' ? 'por bandas' : reb}</span></h1>
        <div className="flex min-w-0 grow gap-2 text-sm sm:max-w-[36rem]">
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="motivo (va al historial)" title={motivo || undefined}
            aria-label="Motivo del cambio" className="min-w-0 flex-1 border border-gris bg-panel px-3 py-1 text-ellipsis outline-none focus:border-foco" />
          <button onClick={aplicar} disabled={ocupado || igual || !suma100 || [...propuesta.values()].some((x) => x < 0)} className="boton-pri">Aplicar a la cartera</button>
        </div>
      </header>
      {falloGuardar && <p role="alert" className="text-sm text-baja">No se ha podido guardar: {falloGuardar}. La propuesta sigue aquí: vuelve a pulsar «Aplicar a la cartera».</p>}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 xl:grid-cols-2 xl:grid-rows-[auto_1fr]">
        <section className="panel min-w-0 px-4.5 py-4 max-sm:px-3">
          <div className="mb-1 flex flex-wrap items-baseline gap-x-3"><h2 className="text-lg">Propuesta</h2><span className="text-xs text-suave">Pulsa un fondo para buscarle sustituto<span className="max-sm:hidden">. La raya ámbar, el riesgo que pone ahora</span></span></div>
          <table className="w-full table-fixed text-right text-sm tabular">
            <colgroup><col /><col className="w-11 max-sm:hidden" /><col className="w-12 max-sm:hidden" /><col className="w-14 max-sm:w-11" /><col className="w-20 max-sm:w-17" /><col className="w-9" /><col className="w-[7.5rem] max-sm:hidden" /><col className="w-10" /></colgroup>
            <thead className="text-xs text-suave [&_th]:font-normal"><tr className="h-6">
              <th className="text-left"><span className="sr-only">Fondo</span></th><th className="text-center max-sm:hidden">Nota</th><th className="max-sm:hidden">TER</th><th>Ahora</th><th className="pr-1">Propuesta</th><th />
              <th colSpan={2} className="max-sm:hidden" title="Parte de la volatilidad de la cartera que pone cada fondo, a 3 años">Riesgo que pone, %</th><th className="sm:hidden">Riesgo</th></tr></thead>
            <tbody>
              {fondos.map((f) => {
                const pa = actual.get(f.isin) ?? 0, pb = propuesta.get(f.isin) ?? 0, ra = riesgoDe(a, f.isin), rb = riesgoDe(b, f.isin), es = f.isin === sel
                return (
                  <tr key={f.isin} data-isin={f.isin} aria-current={es || undefined} onClick={() => setSel(f.isin)}
                    className={`h-8.5 scroll-mt-20 cursor-pointer border-t border-borde/60 ${es ? 'bg-segmento' : 'hover:bg-borde/30'}`}>
                    <th scope="row" className={`pl-2 text-left font-normal ${es ? 'shadow-[inset_4px_0_0_var(--color-acento)]' : ''}`}>
                      <a href={`#/fondo/${f.isin}`} onClick={(e) => e.stopPropagation()} title={`${f.nombre} · ${f.categoria ?? 'sin categoría'}`} className={`block truncate pl-1 hover:underline ${pa !== pb ? 'font-bold' : ''}`}>{f.nombre}</a></th>
                    <td className="text-center max-sm:hidden">{notas.has(f.isin) ? <CajaNota nota={notas.get(f.isin)!} className="h-6 w-8 align-middle text-sm" /> : <span className="text-suave">—</span>}</td>
                    <td className="max-sm:hidden">{cifra(f.ter == null ? null : Number(f.ter))}</td>
                    <td className="text-suave">{pa ? cifra(pa, Number.isInteger(pa) ? 0 : 1) : '—'}</td>
                    <td>
                      <input type="number" min={0} max={100} step={0.5} value={pb} aria-label={`Peso propuesto de ${f.nombre}, %`} onClick={(e) => e.stopPropagation()}
                        onChange={(e) => cambia(f.isin, Number(e.target.value))} className="h-7 w-16 border border-gris bg-panel px-1 text-right font-bold outline-none focus:border-foco" /></td>
                    <td className="text-center">
                      {pb > 0 ? <button onClick={(e) => { e.stopPropagation(); cambia(f.isin, 0) }} aria-label={`Quitar ${f.nombre}`} title="Quitar" className="min-h-8 w-full text-suave hover:text-baja">×</button>
                        : pa > 0 && <button onClick={(e) => { e.stopPropagation(); cambia(f.isin, pa) }} aria-label={`Volver a poner ${f.nombre}`} title="Volver a ponerlo" className="min-h-8 w-full text-suave hover:text-texto">↺</button>}</td>
                    <td className="max-sm:hidden"><span aria-hidden="true" className={`relative ml-2 block h-3 ${es ? 'bg-panel' : 'bg-segmento'}`}>
                      <span className="mueve absolute inset-y-0 left-0 bg-acento" style={{ width: `${Math.min(100, rb ?? 0)}%` }} />
                      {ra != null && <span className="absolute -inset-y-0.5 w-0.5 bg-aviso" style={{ left: `${Math.min(99, ra)}%` }} />}</span></td>
                    <td title={ra == null ? undefined : `Ahora, ${cifra(ra, 0)} %`}>{rb == null ? '—' : cifra(rb, 0)}</td>
                  </tr>
                )
              })}
              <tr className="h-7 border-t border-borde/60 text-suave">
                <td className="pl-3 text-left">Suma</td><td className="max-sm:hidden" /><td className="max-sm:hidden" /><td>{cifra(suma(actual), 0)}</td>
                <td className={`pr-1 ${suma100 ? '' : 'font-bold text-baja'}`}>{cifra(total, Number.isInteger(total) ? 0 : 1)}</td><td /><td className="max-sm:hidden" /><td />
              </tr>
            </tbody>
          </table>
          {!suma100 && <p role="status" className="text-xs text-aviso">{total < 100 ? 'Faltan' : 'Sobran'} {cifra(Math.abs(100 - total), 1)} puntos para poder aplicarla. Mientras, se simula repartida en proporción.</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <div className="flex min-w-[10.5rem] flex-1"><Buscador texto="añadir fondo o ISIN"
              onElegir={(f) => { if (!fondos.some((x) => x.isin === f.isin)) { setFondos((fs) => [...fs, f]); cambia(f.isin, 0) } }} /></div>
            <label className="flex items-center gap-2"><span className="text-suave">Repartir por</span>
              <select value={metodo} onChange={(e) => setMetodo(e.target.value as Metodo)} className="h-9 border border-gris bg-panel px-2 outline-none focus:border-foco"
                title={metodo === 'riesgo' ? 'Que cada fondo ponga el mismo riesgo dentro de su tipo de activo' : 'La mezcla que menos se ha movido; puede dejar fondos a cero'}>
                <option value="riesgo">riesgo igualado</option>
                <option value="volatilidad">mínima volatilidad</option>
              </select></label>
            <label className="flex items-center gap-2"><span className="text-suave">máx.</span>
              <input type="number" min={5} max={100} step={5} value={tope} onChange={(e) => setTope(Number(e.target.value))} aria-label="Peso máximo por fondo, %" className="h-9 w-14 border border-gris bg-panel px-1 text-right outline-none focus:border-foco" /></label>
            <button onClick={proponerPesos} disabled={!listos || !(tope > 0 && tope <= 100)} title="Solo mira el riesgo de los últimos 3 años, no la rentabilidad, y mantiene lo que hay en cada tipo de activo" className="boton">Calcular</button>
          </div>
          {calculada && calculada.pesos === clave(propuesta) && <p role="status" className="mt-1.5 text-xs text-suave">{calculada.aviso} Mantiene lo que hay en cada tipo de activo.</p>}
        </section>

        <section className="panel min-w-0 px-4.5 py-4 max-sm:px-3 xl:col-start-2 xl:row-span-2 xl:row-start-1">
          <div className="mb-1 flex flex-wrap items-baseline gap-x-3"><h2 className="text-lg">Qué cambia</h2><span className="text-xs text-suave">En verde, lo que mejora; en teja, lo que empeora</span></div>
          {!listos ? <Cargando alto="h-[30rem]" /> : !a || !b ? <p className="text-sm text-suave">{suma(propuesta) > 0 ? 'Algún fondo no tiene precios todavía.' : 'Pon algún peso en la propuesta.'}</p>
            : <Efecto a={a} b={b} igual={igual} ter={[ter(actual), ter(propuesta)]} nota={[media(actual), media(propuesta)]} />}
        </section>

        <Mejoras carteraId={id} fondos={guardada.fondos.map((l) => ({ isin: l.fondo.isin, nombre: l.fondo.nombre, peso: l.peso, reparto: l.fondo.distribucion === true }))} onProbar={probar}
          elegido={sel && enCartera(sel)} elegir={setSel} usados={new Set([...propuesta].filter(([, x]) => x > 0).map(([i]) => i))} sinHistoria={!!a && !a.calc?.metricas['3a']} />
      </div>
    </div>
  )
}

/** Lo que cambia la propuesta (b) frente a la cartera guardada (a): cifras por plazo, año a año y las dos en el tiempo. */
function Efecto({ a, b, igual, ter, nota }: { a: NonNullable<Lado>; b: NonNullable<Lado>; igual: boolean; ter: [number | null, number | null]; nota: [number | null, number | null] }) {
  const [plazo, setPlazo] = useState<string>('todo')
  const ma = a.calc?.metricas ?? {}, mb = b.calc?.metricas ?? {}
  const tiene = VENTANAS.filter(([v]) => ma[v] && v !== '1a')
  const cols = tiene.length ? tiene : VENTANAS.filter(([v]) => ma[v])
  const cambio = (x: number | null | undefined, y: number | null | undefined, dec: number) => { // null si no hay o no se nota
    const t = x == null || y == null || !isFinite(y - x) ? '' : delta(y - x, dec)
    return /[1-9]/.test(t) ? { t, d: y! - x! } : null
  }
  const anos = Object.keys(ma).filter((k) => /^\d{4}$/.test(k) && mb[k]).sort().slice(-8)
  const crisis = CRISIS.find(([k]) => k === 'covid' && a.calc?.crisis[k]?.propia && b.calc?.crisis[k]?.propia) ?? CRISIS.find(([k]) => k === '2025' && a.calc?.crisis[k]?.propia && b.calc?.crisis[k]?.propia)
  const caida = (x: NonNullable<Lado>) => (crisis ? x.calc!.crisis[crisis[0]].propia![0] * 100 : null)
  const sueltas: [string, number | null, number | null, number, 1 | -1, string?][] = [
    ['TER, %', ...ter, 2, -1], ['Nota media', ...nota, 0, 1], ['Correlación media', correlacionMedia(a.calc), correlacionMedia(b.calc), 2, -1, 'Entre los fondos, a 3 años: cuanto más baja, más diversifica'],
    ...(crisis ? [[crisis[0] === 'covid' ? 'Caída en la covid, %' : 'Caída por los aranceles, %', caida(a), caida(b), 1, 1, crisis[1]] as [string, number | null, number | null, number, 1, string]] : []),
  ]
  const lineas = useMemo(() => {
    const ultima = [a, b].map((x) => x.sim.at(-1)?.fecha ?? '').sort()[0]
    if (!ultima) return []
    const desde = inicioComun([a.sim, b.sim], plazo === 'todo' ? '' : haceAnos(ultima, Number(plazo)))
    const de = (nombre: string, sim: typeof a.sim, color: string) => ({ nombre, corto: nombre, color, serie: base100(sim, desde).map((p) => ({ ...p, valor: p.valor - 100 })) })
    return [de('ahora', a.sim, igual ? 'acento' : 'suave'), ...(igual ? [] : [de('propuesta', b.sim, 'acento')])]
  }, [a, b, igual, plazo])
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-center text-sm tabular" style={{ minWidth: `${9.5 + cols.length * 11}rem` }}>
          <colgroup><col className="w-[9.5rem]" /></colgroup>
          <thead className="text-xs text-suave [&_th]:font-normal">
            <tr className="h-5.5"><th className="sticky left-0 z-1 bg-panel" />{cols.map(([v, t]) => <th key={v} colSpan={3} scope="colgroup"><b className="text-texto">{t}</b></th>)}</tr>
            <tr className="h-5.5"><th className="sticky left-0 z-1 bg-panel" />{cols.map(([v]) => ['ahora', 'propuesta', 'cambia'].map((t) => <th key={v + t}>{t}</th>))}</tr>
          </thead>
          <tbody>{CIFRAS.map(([n, k, por, dec, signo, tope]) => (
            <tr key={k} className="h-8 border-t border-borde/60"><th scope="row" className="sticky left-0 z-1 bg-panel text-left font-normal">{n}</th>
              {cols.map(([v]) => {
                const x = ma[v]?.[k], y = mb[v]?.[k], d = cambio(x == null ? null : x * por, y == null ? null : y * por, dec)
                return [<td key={v + 'a'} className="border-l-2 border-panel text-suave">{cifra(x == null ? null : x * por, dec)}</td>, <td key={v + 'b'} className="font-bold">{cifra(y == null ? null : y * por, dec)}</td>,
                  <td key={v + 'c'} className={d ? 'font-bold' : 'text-suave'} style={d ? tono(d.d * signo, tope) : undefined}>{d?.t ?? (y == null ? '—' : '=')}</td>]
              })}</tr>
          ))}</tbody>
        </table>
      </div>
      {ma.ytd && mb.ytd && (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full table-fixed text-center text-sm tabular" style={{ minWidth: `${9.5 + (anos.length + 1) * 2.7}rem` }}>
            <colgroup><col className="w-[9.5rem]" /></colgroup>
            <thead className="text-xs text-suave [&_th]:font-normal"><tr className="h-5.5"><th className="sticky left-0 z-1 bg-panel text-left">Año a año</th>{anos.map((y) => <th key={y}>{y}</th>)}<th title="Este año, hasta hoy">{hoy().slice(0, 4)}*</th></tr></thead>
            <tbody><tr className="h-8 border-t border-borde/60"><th scope="row" className="sticky left-0 z-1 bg-panel text-left font-normal">Puntos que cambia</th>
              {[...anos, 'ytd'].map((y) => { const x = ma[y].rentabilidad * 100, z = mb[y].rentabilidad * 100, d = cambio(x, z, 1)
                return <td key={y} title={`Ahora ${delta(x, 1)} %, propuesta ${delta(z, 1)} %`} className={`border-l-2 border-panel ${d ? 'font-bold' : 'text-suave'}`} style={d ? tono(d.d, 3) : undefined}>{d?.t ?? '='}</td> })}</tr></tbody>
          </table>
        </div>
      )}
      <dl className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1 text-sm tabular">
        {sueltas.map(([n, x, y, dec, signo, ayuda]) => { const d = cambio(x, y, dec)
          return <div key={n} title={ayuda} className="flex gap-1.5"><dt>{n}</dt><dd>{!igual && <span className="text-suave">{cifra(x, dec)} → </span>}<b className={d ? (d.d * signo > 0 ? 'text-sube' : 'text-baja') : ''}>{cifra(y, dec)}</b></dd></div> })}
      </dl>
      <div className="mt-3 mb-1 flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-normal text-suave">Ganado desde el {fecha(lineas[0]?.serie[0]?.fecha)}, %</h3>
        <Selector opciones={[...PLAZOS]} valor={plazo} cambiar={setPlazo} etiqueta="Plazo del gráfico" /></div>
      <Grafico lineas={lineas} alFinal alto="h-64" />
    </div>
  )
}
