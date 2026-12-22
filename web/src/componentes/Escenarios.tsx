import { useEffect, useMemo, useState } from 'react'
import { escenarios, GOLPES, type FondoGolpe, type Golpes } from '../calculo/escenarios'
import { cifra, pct } from '../calculo/formato'
import type { Semanal } from '../calculo/metricas'
import * as q from '../datos/consultas'
import Tarjeta from './Tarjeta'

const COLUMNAS: [keyof Golpes, string, string, string][] = [
  ['bolsa', 'Bolsa mundial', '%', 'Bolsa'], ['tipos', 'Tipos de interés', 'puntos', 'Tipos'], ['dolar', 'Dólar frente al euro', '%', 'Dólar'],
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
  const nombre = new Map(fondos.map((f) => [f.isin, f.nombre]))
  return (
    <Tarjeta titulo="Escenarios" extra={<span className="text-xs text-suave">puntos de rentabilidad de la cartera</span>}>
      {error ? <p className="text-baja">No se ha podido leer el índice mundial: {error}</p> : !r ? <p className="text-suave">Calculando…</p> : (
        <>
          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-3">
            {COLUMNAS.map(([k, titulo, unidad]) => {
              const e = r[k]
              const mayor = [...e.fondos].filter((f) => f.efecto != null).sort((x, y) => Math.abs(y.efecto!) - Math.abs(x.efecto!))[0]
              return (
                <div key={k} className="min-w-0 space-y-1.5">
                  <label className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{titulo}</span>
                    <input type="number" step={k === 'tipos' ? 0.25 : 5} value={textos[k]} onChange={(ev) => setTextos((t) => ({ ...t, [k]: ev.target.value }))}
                      className="w-20 rounded-sm border border-gris bg-panel px-3 py-1 text-right text-texto outline-none focus:border-foco" />
                    <span className="text-suave">{unidad}</span>
                  </label>
                  {e.fondos.every((f) => f.efecto == null) ? <p className="cifra text-2xl text-suave">sin dato</p>
                    : <p className={`cifra text-2xl ${tono(e.total)}`}>{conSigno(e.total)} <span className="text-sm font-normal">pts</span></p>}
                  {mayor && Math.abs(mayor.efecto!) >= 0.05 && <p className="text-xs text-suave">El que más pone: {nombre.get(mayor.isin)}, {conSigno(mayor.efecto!)}.</p>}
                  {e.sinDato >= 0.5 && <p className="text-xs text-aviso">Falta por contar el {pct(e.sinDato / 100, 0, false)} de la cartera: {k === 'bolsa' ? 'sin un año de historia' : k === 'tipos' ? 'sin composición o sin duración conocida' : 'sin composición o sin divisa conocida'}.</p>}
                </div>
              )
            })}
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-right text-sm tabular [&_tr>*+*]:pl-2 sm:[&_tr>*+*]:pl-4">
              <thead><tr className="border-b border-borde text-xs text-suave">
                <th scope="col" className="pb-1.5 text-left font-normal">Fondo</th>
                {COLUMNAS.map(([k, , , corto]) => <th key={k} scope="col" className="w-14 pb-1.5 font-normal sm:w-20">{corto}</th>)}
              </tr></thead>
              <tbody>
                {fondos.map((f, i) => (
                  <tr key={f.isin} className="border-b border-borde/60">
                    <td className="py-1.5 text-left">{f.nombre}</td>
                    {COLUMNAS.map(([k]) => {
                      const e = r[k].fondos[i].efecto
                      return <td key={k} className={`py-1.5 ${e == null ? 'text-aviso' : tono(e)}`}>{e == null ? 'sin dato' : conSigno(e)}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-suave">
            Estimación lineal de un golpe cada vez: no se suman, porque la bolsa mundial en euros ya lleva parte del dólar. Bolsa: lo que se ha movido cada
            fondo con el MSCI World en euros en los últimos 3 años. Tipos: bonos y convertibles por su duración, con la misma subida en todos los plazos y países. Dólar: acciones
            de Estados Unidos y fondos de categorías en dólares, sin cubrir. En una crisis real los golpes suelen llegar juntos y ser mayores.
          </p>
        </>
      )}
    </Tarjeta>
  )
}
