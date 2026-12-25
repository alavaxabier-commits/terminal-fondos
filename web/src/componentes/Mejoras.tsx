import { useEffect, useState } from 'react'
import { nombresColumna } from '../calculo/comparar'
import { cifra, delta } from '../calculo/formato'
import * as q from '../datos/consultas'
import { Selector } from './EnCategoria'
import Tarjeta from './Tarjeta'

/** Fondo de celda de un cambio: azul si mejora y teja si empeora, más fuerte cuanto más cerca de `tope`. */
export const tono = (x: number, tope: number) => ({ background: `color-mix(in srgb, var(--color-${x > 0 ? 'sube' : 'baja'}) ${Math.round(Math.min(34, 10 + (Math.abs(x) / tope) * 24))}%, var(--color-panel))` })

const FILAS = 5
const CIFRAS: [string, keyof Pick<q.Mejora, 'sharpe_3a' | 'rentabilidad_3a' | 'volatilidad_3a' | 'caida_3a'>, 1 | 100, 1 | -1, number][] = [
  ['Sharpe', 'sharpe_3a', 1, 1, 0.5], ['Rent.', 'rentabilidad_3a', 100, 1, 2.5], ['Volat.', 'volatilidad_3a', 100, -1, 1.5], ['Caída', 'caida_3a', 100, 1, 4],
]

/** Fondos que, en lugar del elegido, habrían dado mejor Sharpe a la cartera sin menos rentabilidad ni más volatilidad o caída.
 *  «Probar» pasa el cambio a la propuesta. Sin `elegido`, empieza en el primero que tenga alguno. */
export default function Mejoras({ carteraId, fondos, elegido, elegir, usados, sinHistoria, onProbar }: {
  carteraId: number; fondos: { isin: string; nombre: string; peso: number; reparto: boolean }[] // los de la cartera guardada
  elegido: string | null; elegir: (isin: string) => void
  usados: Set<string> // los que ya tienen peso en la propuesta
  sinHistoria: boolean
  onProbar: (sale: string, entra: string) => Promise<void>
}) {
  const [datos, setDatos] = useState<Awaited<ReturnType<typeof q.mejoras>> | null>(null)
  const [notas, setNotas] = useState<Map<string, number>>(new Map())
  const [categoria, setCategoria] = useState(true)
  const [vende, setVende] = useState(true)
  const [todas, setTodas] = useState(false)
  const [ocupado, setOcupado] = useState('')
  const [error, setError] = useState('')
  const [fallo, setFallo] = useState('') // al probar un fondo
  useEffect(() => {
    q.umbrales().then((us) => setVende(us.find((u) => u.clave === 'solo_myinvestor')?.valor !== 0)).catch(() => {}) // solo el valor inicial de la casilla
  }, [])
  useEffect(() => {
    q.mejoras(carteraId).then(setDatos).catch((e: Error) => setError(e.message))
  }, [carteraId])
  useEffect(() => setTodas(false), [elegido])

  const de = (isin: string, cat = categoria) => (datos?.filas ?? []).filter((m) => m.sale === isin && !usados.has(m.entra) && (!cat || m.misma_categoria) && (!vende || m.myinvestor)).slice(0, 10)
  const sale = elegido ?? (fondos.find((f) => de(f.isin).length) ?? fondos[0])?.isin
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
  if (!datos) return <Tarjeta titulo="Fondos que la mejorarían"><p className="text-suave">Cargando…</p></Tarjeta>
  const base = datos.base
  const cortos = nombresColumna(fondos.map((f) => f.nombre)), i = fondos.findIndex((f) => f.isin === sale)
  const al = (f: { isin: string; peso: number }) => { const i = base?.isins.indexOf(f.isin) ?? -1; return i >= 0 && Math.abs(Number(base!.pesos?.[i]) - f.peso) < 0.01 }
  const cambiada = base?.pesos && (base.isins.length !== fondos.length || !fondos.every(al))
  const otros = fondos.map((f, k) => ({ isin: f.isin, corto: cortos[k], n: de(f.isin).length })).filter((f) => f.n && f.isin !== sale)

  async function probar(m: q.Mejora) {
    setOcupado(m.entra)
    setFallo('')
    try { await onProbar(m.sale, m.entra) } catch (e) { setFallo((e as Error).message) } finally { setOcupado('') }
  }
  return (
    <section className="panel min-w-0 px-4.5 py-4 max-sm:px-3">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <h2 className="text-lg" title={fondos[i]?.nombre}>En lugar de {cortos[i] ?? 'uno de sus fondos'}</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <Selector opciones={[['c', 'misma categoría'], ['t', 'mismo tipo']]} valor={categoria ? 'c' : 't'} cambiar={(v) => setCategoria(v === 'c')} etiqueta="Dónde buscar" />
          <label className="flex min-h-6 items-center gap-1.5"><input type="checkbox" checked={vende} onChange={(e) => setVende(e.target.checked)} className="accent-acento" />solo MyInvestor</label>
        </div>
      </div>
      {!base?.pesos ? <p className="text-sm text-suave">Aún no se han calculado para esta cartera: estarán tras la próxima descarga diaria.</p>
        : sinHistoria ? <p className="text-sm text-suave">Hacen falta tres años de historia común de los fondos de la cartera para proponer cambios.</p> : (
        <>
          {cambiada && <p className="my-1 text-xs text-aviso">La cartera ha cambiado desde el {new Date(base.calculada_en).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}: son para la de entonces y se rehacen en la próxima descarga diaria.</p>}
          {fondos[i]?.reparto && <p className="my-1 text-xs text-aviso">Este fondo reparte dividendos y su serie no los incluye: las mejoras salen exageradas.</p>}
          {fallo && <p role="alert" className="my-1 text-sm text-baja">No se ha podido probar: {fallo}</p>}
          {!lista.length ? <p className="my-2 text-sm text-suave">Nada{categoria && ' de su categoría'} mejora claramente este hueco, o no hay historia suficiente para compararlo.{' '}
            {categoria && de(sale, false).length > 0 && <button onClick={() => setCategoria(false)} className="dedo min-h-6 underline hover:text-texto">Ver {de(sale, false).length} de su mismo tipo</button>}</p> : <>
            <p className="my-1 text-sm">Es el pasado, no una predicción: solo salen los que habrían ido mejor estos 3 años.{!categoria && ' Pueden invertir en otro mercado.'}</p>
            <table className="w-full table-fixed text-center text-sm tabular">
              <colgroup><col /><col className="w-12 max-sm:hidden" />{CIFRAS.map(([n]) => <col key={n} className="w-14 max-sm:w-11" />)}<col className="w-16 max-sm:w-14" /></colgroup>
              <thead className="text-xs text-suave [&_th]:font-normal"><tr className="h-6">
                <th className="text-left" title="Lo que cambiaría la cartera guardada con ese único cambio y el mismo peso, a 3 años">Cambio en la cartera, 3 años</th><th className="max-sm:hidden">TER</th>{CIFRAS.map(([n]) => <th key={n}>{n}</th>)}<th><span className="sr-only">Probar</span></th></tr></thead>
              <tbody>
                {lista.slice(0, todas ? undefined : FILAS).map((m) => (
                  <tr key={m.entra} className="h-10 border-t border-borde/60">
                    <th scope="row" className="min-w-0 pr-2 text-left leading-tight font-normal">
                      <a href={`#/fondo/${m.entra}`} title={m.fondo.nombre} className="line-clamp-2 hover:underline sm:line-clamp-1">{m.fondo.nombre}</a>
                      <span className="block truncate text-xs text-suave">{[notas.has(m.entra) && `nota ${Math.round(notas.get(m.entra)!)}`, m.fondo.categoria, !m.myinvestor && 'fuera de MyInvestor'].filter(Boolean).join(' · ')}</span>
                    </th>
                    <td className="max-sm:hidden">{cifra(m.fondo.ter == null ? null : Number(m.fondo.ter))}</td>
                    {CIFRAS.map(([n, k, por, signo, tope]) => {
                      const v = m[k] == null ? null : m[k] * por, t = v == null ? '—' : delta(v, por === 1 ? 2 : 1)
                      return <td key={k} title={n === 'Sharpe' && m.sharpe_5a != null ? `A 5 años: ${delta(m.sharpe_5a, 2)}` : undefined} className="border-l-2 border-panel" style={v != null && /[1-9]/.test(t) ? tono(v * signo, tope) : undefined}>{t}</td>
                    })}
                    <td className="text-right"><button onClick={() => probar(m)} disabled={!!ocupado} aria-label={`Probar ${m.fondo.nombre}`} className="dedo min-h-8 pl-2 font-semibold underline underline-offset-2 disabled:text-suave">{ocupado === m.entra ? '…' : 'Probar'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>}
          <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-suave">
            {lista.length > FILAS && <button onClick={() => setTodas(!todas)} className="dedo min-h-6 font-semibold text-texto underline">{todas ? `Ver ${FILAS}` : `Ver las ${lista.length}`}</button>}
            {otros.length > 0 && <span>También hay para {otros.map((f, k) => <span key={f.isin}>{k > 0 && ' · '}<button onClick={() => elegir(f.isin)} className="dedo min-h-6 underline hover:text-texto">{f.corto} ({f.n})</button></span>)}</span>}
          </p>
          {lista.length > 0 && <p className="mt-1 text-xs text-suave">Suben el Sharpe sin menos rentabilidad ni más volatilidad o caída.</p>}
        </>
      )}
    </section>
  )
}
