import { useEffect, useMemo, useState } from 'react'
import { calcularCartera, cambiosCartera, type CalculoCartera, type RefSerie } from '../calculo/cartera'
import { probar as conCambio, textoCambios } from '../calculo/cambios'
import { cifra, fecha, hoy, pct } from '../calculo/formato'
import { covarianzas, rendimientos, semanal, simularCartera, type Bandas } from '../calculo/metricas'
import { tipoActivo } from '../calculo/nota'
import { proponer, type Metodo } from '../calculo/pesos'
import { base100 } from '../calculo/series'
import { evolucion, type NotaSemanal } from '../calculo/senales'
import Buscador from '../componentes/Buscador'
import Franja from '../componentes/Franja'
import Tarjeta from '../componentes/Tarjeta'
import Mejoras from '../componentes/Mejoras'
import Grafico from '../componentes/Grafico'
import * as q from '../datos/consultas'
import { cargarFondo, type DatosFondo } from '../datos/series'
import Cargando from '../componentes/Cargando'
import Fallo from '../componentes/Fallo'

type Pesos = Map<string, number> // ISIN → %

const VENTANAS = [['3a', '3A'], ['5a', '5A'], ['10a', '10A']] as const
// [nombre, clave, formato, 1 si más es mejor / -1 si menos es mejor]
const CIFRAS: [string, string, (v: number | undefined) => string, 1 | -1][] = [
  ['Rentabilidad anual', 'rentabilidad', (v) => pct(v), 1],
  ['Volatilidad', 'volatilidad', (v) => pct(v, 1, false), -1],
  ['Caída máxima', 'max_caida', (v) => pct(v), 1],
  ['Sharpe', 'sharpe', (v) => cifra(v), 1],
]

const suma = (p: Pesos) => [...p.values()].reduce((s, x) => s + x, 0)
const correlacionMedia = (c: CalculoCartera | null) => {
  const xs = c?.correlacion?.matriz.flatMap((fila, i) => fila.filter((v, j) => j > i && v != null) as number[]) ?? []
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null
}

/** Simulador: la cartera guardada frente a una propuesta (pesos, fondos que entran o salen), con el mismo rebalanceo.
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
  const [mantener, setMantener] = useState(true)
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

  const simular = (p: Pesos) => {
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
  const desde = a?.sim[0] && b?.sim[0] ? [a.sim[0].fecha, b.sim[0].fecha].sort()[1] : null
  const lineas = desde ? [
    { nombre: 'Actual', serie: base100(a!.sim, desde), color: 'suave' },
    { nombre: 'Propuesta', serie: base100(b!.sim, desde), color: 'acento' },
  ] : []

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
    const r = proponer(c.cov, isins.map((i) => de.get(i)!), isins.map((i) => tipoActivo(fondos.find((f) => f.isin === i)!.categoria)), metodo, tope, mantener)
    const nueva: Pesos = new Map([...propuesta].map(([i]) => [i, r.pesos[isins.indexOf(i)] ?? 0]))
    const max = `${String(tope).replace('.', ',')} %`
    const enTope = metodo === 'riesgo' && isins.length > 1 && r.pesos.some((p) => p >= tope - 1e-6)
    const texto = `Pesos por ${metodo === 'riesgo' ? 'riesgo igualado' : 'mínima volatilidad'}, tope ${max}${r.topado ? ' (superado)' : ''}${mantener ? ', mismo reparto por tipo de activo' : ''}`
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
    setCalculada((x) => x && { ...x, ceros: x.ceros.filter((i) => i !== sale && i !== entra && i !== probados.get(sale)) })
    ponMotivo(textoCambios(c.propuesta, c.probados, (i) => (i === entra ? nuevo.nombre : nombreDe(i))))
  }

  async function aplicar() {
    if (!confirm(`¿Guardar la propuesta como la nueva composición de «${c!.nombre}»? El cambio queda en su historial.`)) return
    setOcupado(true)
    try {
      const ahora = new Map([...propuesta].filter(([, x]) => x > 0))
      const { id: _, ...datosCartera } = c!
      await q.guardarCartera(id, datosCartera, [...ahora].map(([isin, peso]) => ({ isin, peso })), cambiosCartera(actual, ahora, motivo, nombreDe))
      location.hash = `#/cartera/${id}`
    } catch (e) { setError((e as Error).message) } finally { setOcupado(false) }
  }

  // Diferencia propuesta − actual: en puntos (x100) si es un porcentaje, a secas si no.
  const dif = (x: number | null | undefined, y: number | null | undefined, escala = 100, dec = 1, unidad = ' pts') =>
    x == null || y == null || Number.isNaN(x) || Number.isNaN(y) || Math.abs(y - x) * escala < 0.5 * 10 ** -dec ? '—' : `${y > x ? '+' : '−'}${cifra(Math.abs(y - x) * escala, dec)}${unidad}`
  const fila = (n: string, va: string, vb: string, mejor: boolean | null, d = '—') => (
    <tr key={n} className="border-b border-borde/50">
      <td className="py-1 text-left">{n}</td>
      <td className="text-suave">{va}</td>
      <td>{vb}</td>
      <td className={mejor == null ? 'text-suave' : mejor ? 'text-sube' : 'text-baja'}>{d}</td>
    </tr>
  )
  const compara = (x: number | null | undefined, y: number | null | undefined, signo: 1 | -1) =>
    x == null || y == null || Math.abs(x - y) < 1e-9 ? null : (y - x) * signo > 0

  // Veredicto a 3 años: propuesta − actual, en verde azulado si mejora y en coral si empeora.
  const color = (mejor: boolean | null) => (mejor == null ? 'text-suave' : mejor ? 'text-sube' : 'text-baja')
  const m3 = (x: typeof a, k: string) => x?.calc?.metricas['3a']?.[k]
  const veredicto = a && b ? [
    ...([['Rentabilidad anual', 'rentabilidad', 1], ['Caída máxima', 'max_caida', 1], ['Volatilidad', 'volatilidad', -1]] as const).map(([etiqueta, k, signo]) => (
      { etiqueta, valor: dif(m3(a, k), m3(b, k)), clase: color(compara(m3(a, k), m3(b, k), signo)), pie: `propuesta ${pct(m3(b, k), 1, k !== 'volatilidad')}` })),
    { etiqueta: 'Coste anual', valor: dif(ter(actual), ter(propuesta), 1, 2), clase: color(compara(ter(actual), ter(propuesta), -1)), pie: `propuesta ${pct((ter(propuesta) ?? NaN) / 100, 2, false)}` },
  ] : null

  return (
    <div className="space-y-6">
      <header>
        <h1>Simulador · <a href={`#/cartera/${id}`} className="hover:underline">{c.nombre}</a></h1>
        <p className="text-suave">La cartera guardada frente a la propuesta, las dos con rebalanceo {reb === 'bandas' ? 'por bandas' : reb}. Nada se guarda hasta pulsar «Aplicar a la cartera».</p>
      </header>

      <Tarjeta titulo="Pesos">
        <div className="overflow-x-auto">
        <table className="w-full text-right tabular sm:min-w-[36rem] [&_tr>*+*]:pl-2 sm:[&_tr>*+*]:pl-3">
          <thead className="rotulo">
            <tr className="border-b border-borde">
              <th className="py-1 text-left font-normal">Fondo</th><th className="font-normal">Actual</th><th className="font-normal">Propuesta</th><th />
            </tr>
          </thead>
          <tbody>
            {fondos.map((f) => {
              const pa = actual.get(f.isin) ?? 0, pb = propuesta.get(f.isin) ?? 0
              return (
                <tr key={f.isin} className={`border-b border-borde/50 ${pa !== pb ? 'bg-aviso/5' : ''}`}>
                  <td className="py-1 text-left">
                    <a href={`#/fondo/${f.isin}`} className="hover:text-acento">{f.nombre}</a>
                    <span className="ml-2 text-xs text-suave">{f.ter != null && `TER ${cifra(Number(f.ter))} %`}{notas.has(f.isin) && ` · nota ${Math.round(notas.get(f.isin)!)}`}</span>
                  </td>
                  <td className="whitespace-nowrap text-suave">{pa ? pct(pa / 100, 1, false) : '—'}</td>
                  <td>
                    <input type="number" min={0} max={100} step={0.5} value={pb} aria-label={`Peso propuesto de ${f.nombre}`}
                      onChange={(e) => cambia(f.isin, Number(e.target.value))}
                      className="w-16 border border-borde bg-panel px-1 py-0.5 text-right outline-none focus:border-acento" />
                  </td>
                  <td>
                    {pb > 0 ? <button onClick={() => cambia(f.isin, 0)} className="min-h-8 px-2 text-suave hover:text-baja">quitar</button>
                      : pa > 0 && <button onClick={() => cambia(f.isin, pa)} className="min-h-8 px-2 text-suave hover:text-texto">volver</button>}
                  </td>
                </tr>
              )
            })}
            <tr className="text-suave">
              <td className="py-1 text-left">Suma</td><td className="whitespace-nowrap">{pct(suma(actual) / 100, 1, false)}</td>
              <td className={Math.abs(total - 100) >= 0.01 ? 'text-baja' : ''}>{pct(total / 100, 1, false)}</td><td />
            </tr>
          </tbody>
        </table>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <label className="flex items-center gap-2">Proponer pesos
            <select value={metodo} onChange={(e) => setMetodo(e.target.value as Metodo)} className="rounded-sm border border-gris bg-panel px-3 py-1.5 outline-none focus:border-foco">
              <option value="riesgo">riesgo igualado</option>
              <option value="volatilidad">mínima volatilidad</option>
            </select>
          </label>
          <label className="flex items-center gap-2">máximo por fondo
            <input type="number" min={5} max={100} step={5} value={tope} onChange={(e) => setTope(Number(e.target.value))}
              className="w-20 rounded-sm border border-gris bg-panel px-3 py-1.5 text-right outline-none focus:border-foco" /> %
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={mantener} onChange={(e) => setMantener(e.target.checked)} className="accent-acento" />
            mantener el reparto por tipo de activo
          </label>
          <button onClick={proponerPesos} disabled={!listos || !(tope > 0 && tope <= 100)} className="boton">Calcular</button>
        </div>
        <p className="mt-1.5 text-xs text-suave">
          {metodo === 'riesgo' ? 'Riesgo igualado: busca que cada fondo ponga el mismo riesgo' + (mantener ? ' dentro de su tipo de activo.' : ' en la cartera.') : 'Mínima volatilidad: la mezcla que menos se ha movido; puede dejar fondos a cero.'}
          {' '}Solo mira el riesgo de los últimos 3 años, no la rentabilidad.
        </p>
        {calculada && calculada.pesos === clave(propuesta) && <p role="status" className="mt-1 text-sm">{calculada.aviso}</p>}

        {veredicto && <div className="my-4"><Franja cifras={veredicto} /></div>}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Buscador texto="añadir fondo a la propuesta: nombre o ISIN"
          onElegir={(f) => { if (!fondos.some((x) => x.isin === f.isin)) { setFondos((fs) => [...fs, f]); cambia(f.isin, 0) } }} />
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="motivo (va al historial si se aplica)"
          aria-label="Motivo del cambio" className="flex-1 border border-gris bg-panel px-3 py-1.5 outline-none focus:border-foco" />
        <button onClick={aplicar} disabled={ocupado || igual || Math.abs(total - 100) >= 0.01 || [...propuesta.values()].some((x) => x < 0)}
          className="boton-pri">Aplicar a la cartera</button>
        </div>
        {Math.abs(total - 100) >= 0.01 && <p className="mt-2 text-aviso">Los pesos de la propuesta suman {cifra(total, 1)} %: se simula igual (repartidos en proporción), pero para aplicarla tienen que sumar 100 %.</p>}
      </Tarjeta>

      <Mejoras carteraId={id} fondos={guardada.fondos.map((l) => ({ isin: l.fondo.isin, nombre: l.fondo.nombre, peso: l.peso, reparto: l.fondo.distribucion === true }))} onProbar={probar}
        usados={new Set([...propuesta].filter(([, x]) => x > 0).map(([i]) => i))} sinHistoria={!!a && !a.calc?.metricas['3a']} />

      {!listos ? <p className="text-suave">Cargando precios…</p> : !a || !b ? <p className="text-suave">Algún fondo no tiene precios todavía.</p> : (
        <>
          <Tarjeta titulo="Backtest (base 100)">
            <p className="mb-2 text-suave">Desde {fecha(desde)}, el primer día con datos de las dos.</p>
            <Grafico lineas={lineas} />
          </Tarjeta>

          <section className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2 [&>*]:min-w-0">
            {VENTANAS.map(([v, t]) => (
              <Tarjeta key={v} titulo={t} className="overflow-x-auto">
                <table className="w-full text-right tabular whitespace-nowrap [&_tr>*+*]:pl-3">
                  <thead className="rotulo">
                    <tr className="border-b border-borde"><th className="py-1" /><th className="font-normal">Actual</th><th className="font-normal">Propuesta</th><th className="font-normal">Diferencia</th></tr>
                  </thead>
                  <tbody>
                    {CIFRAS.map(([n, k, f, s]) => {
                      const x = a.calc?.metricas[v]?.[k], y = b.calc?.metricas[v]?.[k]
                      return fila(n, f(x), f(y), compara(x, y, s), dif(x, y, k === 'sharpe' ? 1 : 100, k === 'sharpe' ? 2 : 1, k === 'sharpe' ? '' : ' pts'))
                    })}
                  </tbody>
                </table>
              </Tarjeta>
            ))}
            <Tarjeta titulo="Coste y diversificación" className="overflow-x-auto">
              <table className="w-full text-right tabular whitespace-nowrap [&_tr>*+*]:pl-3">
                <thead className="rotulo">
                  <tr className="border-b border-borde"><th className="py-1" /><th className="font-normal">Actual</th><th className="font-normal">Propuesta</th><th className="font-normal">Diferencia</th></tr>
                </thead>
                <tbody>
                  {fila('Coste anual (TER)', pct((ter(actual) ?? NaN) / 100, 2, false), pct((ter(propuesta) ?? NaN) / 100, 2, false), compara(ter(actual), ter(propuesta), -1), dif(ter(actual), ter(propuesta), 1, 2))}
                  {fila('Correlación media entre fondos', cifra(correlacionMedia(a.calc)), cifra(correlacionMedia(b.calc)), compara(correlacionMedia(a.calc), correlacionMedia(b.calc), -1), dif(correlacionMedia(a.calc), correlacionMedia(b.calc), 1, 2, ''))}
                  {(() => {
                    const q3 = (x: CalculoCartera | null) => x?.volatilidadMedia != null && x.metricas['3a']?.volatilidad != null ? x.volatilidadMedia - x.metricas['3a'].volatilidad : null
                    return fila('Volatilidad que quita diversificar (3A)', pct(q3(a.calc), 1, false), pct(q3(b.calc), 1, false), compara(q3(a.calc), q3(b.calc), 1), dif(q3(a.calc), q3(b.calc)))
                  })()}
                  {fila('Simulada desde', fecha(a.calc?.desde), fecha(b.calc?.desde), null)}
                </tbody>
              </table>
            </Tarjeta>
          </section>
          <p className="text-suave">En verde azulado, lo que mejora la propuesta; en coral, lo que empeora. Cada ventana acaba en el último dato y solo sale con la historia completa.</p>
        </>
      )}
    </div>
  )
}
