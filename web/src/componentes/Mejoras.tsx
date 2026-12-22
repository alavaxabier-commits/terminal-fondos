import { useEffect, useState } from 'react'
import { cifra } from '../calculo/formato'
import * as q from '../datos/consultas'
import Tarjeta from './Tarjeta'

const CIFRAS: [string, keyof Pick<q.Mejora, 'sharpe_3a' | 'sharpe_5a' | 'rentabilidad_3a' | 'volatilidad_3a' | 'caida_3a'>, 1 | 100, 1 | -1][] = [
  ['Sharpe 3A', 'sharpe_3a', 1, 1], ['Sharpe 5A', 'sharpe_5a', 1, 1], ['Rentabilidad', 'rentabilidad_3a', 100, 1],
  ['Volatilidad', 'volatilidad_3a', 100, -1], ['Caída máxima', 'caida_3a', 100, 1],
]

/** Fondos que, en lugar de uno de la cartera, habrían dado mejor Sharpe sin menos rentabilidad ni más volatilidad o caída. «Probar» pasa el cambio a la propuesta. */
export default function Mejoras({ carteraId, fondos, usados, sinHistoria, onProbar }: {
  carteraId: number; fondos: { isin: string; nombre: string; peso: number; reparto: boolean }[] // los de la cartera guardada
  usados: Set<string> // los que ya tienen peso en la propuesta
  sinHistoria: boolean
  onProbar: (sale: string, entra: string) => Promise<void>
}) {
  const [datos, setDatos] = useState<Awaited<ReturnType<typeof q.mejoras>> | null>(null)
  const [notas, setNotas] = useState<Map<string, number>>(new Map())
  const [elegido, setElegido] = useState('')
  const [categoria, setCategoria] = useState(false)
  const [vende, setVende] = useState(true)
  const [ocupado, setOcupado] = useState('')
  const [error, setError] = useState('')
  const [fallo, setFallo] = useState('') // al probar un fondo
  useEffect(() => {
    q.umbrales().then((us) => setVende(us.find((u) => u.clave === 'solo_myinvestor')?.valor !== 0)).catch(() => {}) // solo el valor inicial de la casilla
  }, [])
  useEffect(() => {
    q.mejoras(carteraId).then(setDatos).catch((e: Error) => setError(e.message))
  }, [carteraId])

  const vale = (m: q.Mejora) => !usados.has(m.entra) && (!categoria || m.misma_categoria) && (!vende || m.myinvestor)
  const de = (isin: string) => (datos?.filas ?? []).filter((m) => m.sale === isin && vale(m)).slice(0, 10)
  const sale = elegido || (fondos.find((f) => de(f.isin).length) ?? fondos[0])?.isin
  const lista = de(sale)
  const isins = lista.map((m) => m.entra).join()
  useEffect(() => {
    if (!isins) return
    q.notasDe(isins.split(',')).then((ns) => { // la última de cada fondo
      const ult = new Map<string, (typeof ns)[number]>()
      for (const n of ns) if (!ult.has(n.isin) || ult.get(n.isin)!.fecha < n.fecha) ult.set(n.isin, n)
      setNotas((a) => new Map([...a, ...[...ult].map(([i, n]) => [i, Number(n.nota)] as const)]))
    }).catch(() => {}) // la nota es accesoria
  }, [isins])

  if (error) return <Tarjeta titulo="Fondos que la mejorarían"><p className="text-baja">No se han podido leer las propuestas: {error}</p></Tarjeta>
  if (!datos) return null
  const base = datos.base
  const reparto = fondos.find((f) => f.isin === sale)?.reparto
  const al = (f: { isin: string; peso: number }) => { const i = base?.isins.indexOf(f.isin) ?? -1; return i >= 0 && Math.abs(Number(base!.pesos?.[i]) - f.peso) < 0.01 }
  const cambiada = base?.pesos && (base.isins.length !== fondos.length || !fondos.every(al))

  async function probar(m: q.Mejora) {
    setOcupado(m.entra)
    setFallo('')
    try { await onProbar(m.sale, m.entra) } catch (e) { setFallo((e as Error).message) } finally { setOcupado('') }
  }
  return (
    <Tarjeta titulo="Fondos que la mejorarían">
      {!base?.pesos ? <p className="text-suave">Aún no se han calculado para esta cartera: estarán tras la próxima descarga diaria.</p>
        : sinHistoria ? <p className="text-suave">Hacen falta tres años de historia común de los fondos de la cartera para proponer cambios.</p> : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="flex min-w-0 max-w-full items-center gap-2"><span className="shrink-0">En lugar de</span>
              <select value={sale} onChange={(e) => setElegido(e.target.value)} className="min-w-0 rounded-sm border border-gris bg-panel px-3 py-1.5 outline-none focus:border-foco">
                {fondos.map((f) => <option key={f.isin} value={f.isin}>{f.nombre} ({de(f.isin).length})</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2">del mismo
              <select value={categoria ? 'c' : 't'} onChange={(e) => setCategoria(e.target.value === 'c')} className="rounded-sm border border-gris bg-panel px-3 py-1.5 outline-none focus:border-foco">
                <option value="t">tipo de activo</option>
                <option value="c">categoría</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={vende} onChange={(e) => setVende(e.target.checked)} className="accent-acento" />
              solo los que vende MyInvestor
            </label>
          </div>
          {cambiada && <p className="mt-2 text-sm text-aviso">La cartera ha cambiado desde el {new Date(base.calculada_en).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}: estas propuestas son para la de entonces y se rehacen en la próxima descarga diaria.</p>}
          {reparto && <p className="mt-2 text-sm text-aviso">Este fondo reparte dividendos y su serie no los incluye: parece peor de lo que es, así que las mejoras salen exageradas.</p>}
          {fallo && <p role="alert" className="mt-2 text-sm text-baja">No se ha podido probar: {fallo}</p>}
          {!lista.length ? <p className="mt-4 text-suave">Nada mejora claramente este hueco, o no hay historia suficiente para compararlo.</p> : (
            <ul className="mt-3 divide-y divide-borde border-t border-borde">
              {lista.map((m) => (
                <li key={m.entra} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 lg:grid-cols-[minmax(0,1fr)_34rem_auto]">
                  <div className="min-w-0">
                    <a href={`#/fondo/${m.entra}`} className="font-medium hover:text-acento">{m.fondo.nombre}</a>
                    <p className="text-xs text-suave">
                      {[m.fondo.categoria, notas.has(m.entra) && `nota ${Math.round(notas.get(m.entra)!)}`, m.fondo.ter != null && `TER ${cifra(Number(m.fondo.ter))} %`, !m.myinvestor && 'no se vende en MyInvestor'].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <button onClick={() => probar(m)} disabled={!!ocupado} aria-label={`Probar ${m.fondo.nombre}`} className="boton lg:order-last">{ocupado === m.entra ? 'Cargando…' : 'Probar'}</button>
                  <dl className="col-span-2 grid grid-cols-3 gap-x-3 gap-y-1.5 tabular sm:grid-cols-5 lg:col-span-1">
                    {CIFRAS.map(([n, k, por, signo]) => {
                      const x = m[k] == null ? null : m[k] * por, t = x == null ? '—' : cifra(Math.abs(x), por === 1 ? 2 : 1)
                      const cero = !/[1-9]/.test(t)
                      return (
                        <div key={k}>
                          <dt className="text-xs text-suave">{n}</dt>
                          <dd className={`font-semibold ${cero ? 'text-suave' : x! * signo > 0 ? 'text-sube' : 'text-baja'}`}>{!cero && (x! > 0 ? '+' : '−')}{t}{x != null && por === 100 && <span className="text-xs font-normal"> pts</span>}</dd>
                        </div>
                      )
                    })}
                  </dl>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-suave">
            Cada cifra es lo que cambiaría la cartera guardada con ese único cambio y el mismo peso (rentabilidad, volatilidad y caída, a 3 años). Solo salen fondos con nota
            en la mitad de arriba de su categoría que suben el Sharpe sin menos rentabilidad ni más volatilidad o caída, y sin repetir otro fondo tuyo. Calculado con el pasado: sirve para elegir qué probar, no para predecir.
          </p>
        </>
      )}
    </Tarjeta>
  )
}
