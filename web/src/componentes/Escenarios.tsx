import { useEffect, useMemo, useState } from 'react'
import { escenarios, GOLPES, type FondoGolpe, type Golpes } from '../calculo/escenarios'
import { cifra, pct } from '../calculo/formato'
import type { Semanal } from '../calculo/metricas'
import * as q from '../datos/consultas'
import { Numero } from './EstadisticasCartera'
import Tarjeta from './Tarjeta'

const COLUMNAS: [keyof Golpes, string, string, string][] = [
  ['bolsa', 'Bolsa mundial', '%', 'Bolsa'], ['tipos', 'Tipos de interés, en puntos', 'pt', 'Tipos'], ['dolar', 'Dólar frente al euro', '%', 'Dólar'],
]
const conSigno = (x: number) => { const t = cifra(Math.abs(x), 1); return `${/[1-9]/.test(t) ? (x > 0 ? '+' : '−') : ''}${t}` }
const tono = (x: number) => (Math.abs(x) < 0.05 ? 'text-suave' : x > 0 ? 'text-sube' : 'text-baja')

/** Cuánto se movería la cartera si cayera la bolsa, subieran los tipos o cayera el dólar, y qué fondo pone más. */
export default function Escenarios({ fondos }: { fondos: FondoGolpe[] }) {
  const [mundo, setMundo] = useState<Semanal | null>(null)
  const [error, setError] = useState('')
  const [textos, setTextos] = useState(() => Object.fromEntries(COLUMNAS.map(([k]) => [k, String(GOLPES[k])])) as Record<keyof Golpes, string>)
  useEffect(() => {
    q.referenciaSeries(['indice:msci-world']).then((m) => setMundo(m.get('indice:msci-world')?.semanal ?? new Map())).catch((e: Error) => setError(e.message))
  }, [])
  const r = useMemo(() => {
    const n = (k: keyof Golpes) => Number(textos[k]) || 0 // a medio escribir («-») cuenta como 0
    return mundo && escenarios(fondos, mundo, { bolsa: n('bolsa'), tipos: n('tipos'), dolar: n('dolar') })
  }, [fondos, mundo, textos])
  const max = r ? Math.max(...COLUMNAS.flatMap(([k]) => r[k].fondos.map((f) => Math.abs(f.efecto ?? 0))), 1) : 1
  const falta = r ? COLUMNAS.filter(([k]) => r[k].sinDato >= 0.5).map(([k, , , corto]) => `${corto.toLowerCase()}, el ${pct(r[k].sinDato / 100, 0, false)}`) : []
  return (
    <Tarjeta titulo="Si pasa esto" extra={<span className="text-xs text-suave">puntos de rentabilidad</span>}>
      {error ? <p className="text-baja">No se ha podido leer el índice mundial: {error}</p> : !r ? <p className="text-suave">Calculando…</p> : (
        <>
          <table className="w-full table-fixed text-center text-sm tabular">
            <thead><tr className="text-xs text-suave">
              <td className="w-[34%] sm:w-[43%]" />
              {COLUMNAS.map(([k, titulo, unidad, corto]) => (
                <th key={k} scope="col" className="px-0.5 pb-2 font-normal" title={titulo}>
                  {corto} <span>({unidad})</span>
                  <input type="number" step={k === 'tipos' ? 0.25 : 5} value={textos[k]} aria-label={titulo} onChange={(ev) => setTextos((t) => ({ ...t, [k]: ev.target.value }))}
                    className="mx-auto mt-1 block w-full max-w-18 border border-gris bg-panel px-1.5 py-1 text-center text-sm text-texto outline-none focus:border-foco" />
                </th>
              ))}
            </tr></thead>
            <tbody>
              <tr className="border-t border-borde">
                <th scope="row" className="text-left font-semibold">La cartera</th>
                {COLUMNAS.map(([k]) => {
                  const e = r[k]
                  return <td key={k} className={`cifra py-2 ${e.fondos.every((f) => f.efecto == null) ? 'text-suave' : `text-xl ${tono(e.total)}`}`}>{e.fondos.every((f) => f.efecto == null) ? 'sin dato' : conSigno(e.total)}</td>
                })}
              </tr>
              {fondos.map((f, i) => (
                <tr key={f.isin} className="border-t border-borde">
                  <th scope="row" className="text-left font-normal" title={f.nombre}>
                    <span className="flex items-center gap-1.5"><Numero n={i + 1} /><span className="truncate">{f.nombre}</span></span>
                  </th>
                  {COLUMNAS.map(([k]) => {
                    const e = r[k].fondos[i].efecto
                    return e == null ? <td key={k} className="py-1.5 text-aviso">sin dato</td> : Math.abs(e) < 0.05 ? <td key={k} className="py-1.5 text-suave">·</td>
                      : <td key={k} className="py-1.5" style={{ background: `color-mix(in srgb, var(--color-${e > 0 ? 'sube' : 'baja'}) ${Math.round(4 + (Math.abs(e) / max) * 30)}%, var(--color-panel))` }}>{conSigno(e)}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {falta.length > 0 && <p className="mt-2 text-xs text-aviso">Sin poder contar: {falta.join('; ')} de la cartera.</p>}
          <details className="mt-2 text-xs text-suave">
            <summary className="cursor-pointer">Cada golpe por separado: no se suman. Cómo se calcula</summary>
            <p className="mt-1">
              La bolsa mundial en euros ya lleva parte del dólar, por eso no se suman. Bolsa: lo que se ha movido cada fondo con el MSCI World en euros en los últimos
              3 años. Tipos: bonos y convertibles por su duración, con la misma subida en todos los plazos y países. Dólar: acciones de Estados Unidos y fondos de
              categorías en dólares, sin cubrir. En una crisis real los golpes suelen llegar juntos y ser mayores.
            </p>
          </details>
        </>
      )}
    </Tarjeta>
  )
}
