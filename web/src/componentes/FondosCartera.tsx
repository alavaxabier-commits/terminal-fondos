import { lecturaRiesgo, type CalculoCartera } from '../calculo/cartera'
import { cifra, fecha, pct } from '../calculo/formato'
import { fueraDeBanda, type Bandas } from '../calculo/metricas'
import { corto, Numero } from './EstadisticasCartera'
import Tarjeta from './Tarjeta'

/** Lo que dice la cartera en conjunto, a 3 años: volatilidad, lo que quita diversificar, quién pone más riesgo,
 *  rentabilidad anual y coste. Sale en el Resumen y en Fondos; al editar, frente a la cartera guardada. */
export type Conjunto = { vol: number | null; quita: number | null; rent: number | null; coste: number | null; mayor: { nombre: string; riesgo: number; peso: number } | null }

export function conjunto(calc: CalculoCartera | null, coste: number | null, fondos: { nombre: string; peso: number }[]): Conjunto {
  if (!calc) return { vol: null, quita: null, rent: null, coste, mayor: null }
  const l = lecturaRiesgo(calc, fondos.map((f) => f.peso))
  const total = fondos.reduce((s, f) => s + f.peso, 0) || 1
  return {
    vol: l.vol, quita: l.quita, rent: calc.metricas['3a']?.rentabilidad ?? null, coste,
    mayor: l.mayor == null ? null : { nombre: fondos[l.mayor].nombre, riesgo: calc.fondos[l.mayor].riesgo!, peso: fondos[l.mayor].peso / total },
  }
}

/** Diferencia con la cartera guardada, en puntos, con su color (mejor en verde azulado). */
function Delta({ a, b, menosMejor, decimales = 1, escala = 100 }: { a: number | null; b: number | null | undefined; menosMejor: boolean; decimales?: number; escala?: number }) {
  if (a == null || b == null) return null
  const x = (a - b) * escala
  if (Math.abs(x) < 0.5 * 10 ** -decimales) return <span className="text-suave">igual</span>
  return <span className={`font-semibold ${(x < 0) === menosMejor ? 'text-sube' : 'text-baja'}`}>{x > 0 ? '+' : '−'}{cifra(Math.abs(x), decimales)} pts</span>
}

export function FranjaConjunto({ a, antes }: { a: Conjunto; antes?: Conjunto }) {
  const celdas: [string, string, React.ReactNode][] = [
    ['Volatilidad', pct(a.vol, 1, false), antes ? <><Delta a={a.vol} b={antes.vol} menosMejor /> <span className="text-suave">antes {pct(antes.vol, 1, false)}</span></> : null],
    ['Diversificar quita', a.quita == null ? '—' : `${cifra(a.quita * 100, 1)} pts`,
      antes ? <><Delta a={a.quita} b={antes.quita} menosMejor={false} /> <span className="text-suave">antes {antes.quita == null ? '—' : cifra(antes.quita * 100, 1)}</span></>
        : a.quita != null && a.vol != null && <span className="text-suave">media de los fondos {pct(a.vol + a.quita, 1, false)}</span>],
    ['Más riesgo lo pone', a.mayor ? pct(a.mayor.riesgo, 0, false) : '—', a.mayor && <span className="text-suave">{corto(a.mayor.nombre)}, con {pct(a.mayor.peso, 0, false)} del peso</span>],
    ['Rentabilidad anual', pct(a.rent), antes ? <><Delta a={a.rent} b={antes.rent} menosMejor={false} /> <span className="text-suave">antes {pct(antes.rent)}</span></> : null],
    ['Coste anual', a.coste == null ? '—' : pct(a.coste / 100, 2, false),
      antes ? <><Delta a={a.coste} b={antes.coste} menosMejor decimales={2} escala={1} /> <span className="text-suave">antes {antes.coste == null ? '—' : pct(antes.coste / 100, 2, false)}</span></> : <span className="text-suave">TER ponderado</span>],
  ]
  return (
    <section aria-labelledby="t-conjunto">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="t-conjunto" className="rotulo">La cartera en conjunto · 3 años</h2>
        {antes && <span className="text-xs text-suave">con los pesos nuevos, frente a la cartera guardada</span>}
      </div>
      <div aria-live="polite" className="grid grid-cols-2 border-y border-borde lg:grid-cols-5">
        {celdas.map(([et, v, pie], i) => (
          <div key={et} className={`py-3 pr-3 ${i ? 'lg:border-l lg:border-borde lg:pl-4' : ''}`}>
            <div className="text-xs text-suave">{et}</div>
            <div className="cifra text-2xl leading-tight tabular">{v}</div>
            <div className="text-xs tabular">{pie}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

type Fila = { isin: string; nombre: string; peso: number; ter: number | null; categoria: string | null }

function Barra({ v, clase, negrita }: { v: number | null | undefined; clase: string; negrita?: boolean }) {
  if (v == null) return <span className="text-suave">—</span>
  return (
    <span className="flex min-w-32 items-center gap-2">
      <span aria-hidden="true" className="relative h-2.5 flex-1 rounded-xs bg-borde/55"><span className={`absolute inset-y-0 left-0 rounded-xs ${clase}`} style={{ width: `${Math.min(100, Math.max(0, v * 100))}%` }} /></span>
      <span className={`w-10 text-right ${negrita ? 'font-semibold' : ''}`}>{pct(v, 0, false)}</span>
    </span>
  )
}

const nada = <span className="text-suave">—</span>
const signo = (v: number) => (v >= 0 ? 'text-sube' : 'text-baja')

/** Los fondos de la cartera, uno por fila: lo que pone cada uno en la cartera (peso, peso de hoy, riesgo y coste) y, tras la raya,
 *  cómo le ha ido (rentabilidad a 1 y 3 años, Sharpe y caída a 3 años, de `metrica`). Al editar, los pesos se cambian aquí.
 *  El número de cada fondo, en su círculo, es el de la matriz de correlación (Juntos). */
export function TablaFondos({ filas, calc, coste, metricas, bandas, editar, real }: {
  filas: Fila[]; calc: CalculoCartera | null; coste: number | null
  metricas: (isin: string) => Map<string, number> | undefined
  bandas: Bandas | null // null: rebalanceo de calendario o ninguno, no hay banda que vigilar
  editar?: { peso: (k: number, v: number) => void; quitar: (k: number) => void }
  real?: boolean // la recibida de Finanzas: su peso ya es el de hoy, no hay desvío que enseñar
}) {
  const total = filas.reduce((s, f) => s + (f.peso > 0 ? f.peso : 0), 0) || 1
  const suma = filas.reduce((s, f) => s + f.peso, 0)
  const m = calc?.metricas
  const th = 'pb-1.5 pl-3 text-right font-normal'
  const sep = 'border-l border-borde'
  return (
    <Tarjeta titulo="Los fondos" extra={<span className="text-xs text-suave">hasta la raya, lo que pone cada uno en la cartera; tras ella, cómo le ha ido al fondo</span>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[68rem] tabular text-sm">
          <thead>
            <tr className="rotulo">
              <th className="pb-1.5 text-left font-normal">Fondo</th>
              <th className={th}>Peso</th>
              {!real && <th className={th} title={`Peso tras moverse los precios desde el último rebalanceo${calc?.ultimoRebalanceo ? ` (${fecha(calc.ultimoRebalanceo)})` : ''}, y su desvío en puntos`}>Hoy</th>}
              <th className={`${th} text-left! text-acento`} title="Parte de la volatilidad de la cartera a 3 años que pone cada fondo">Riesgo que pone</th>
              <th className={`${th} text-left!`} title="Parte del gasto anual de la cartera que pone cada fondo">Coste que pone</th>
              <th className={`${th} ${sep}`}>Rent. 1a</th>
              <th className={th} title="Anualizada">Rent. 3a</th>
              <th className={th}>Sharpe 3a</th>
              <th className={th}>Caída 3a</th>
              {editar && <th />}
            </tr>
          </thead>
          <tbody>
            {filas.map((f, k) => {
              const i = calc?.fondos.findIndex((x) => x.isin === f.isin) ?? -1, x = i < 0 ? null : calc!.fondos[i]
              const objetivo = f.peso / total, desvio = x ? (x.pesoHoy - objetivo) * 100 : null
              const fuera = x != null && bandas != null && fueraDeBanda(x.pesoHoy, objetivo, bandas)
              const parteCoste = coste && f.ter != null && f.peso > 0 ? (f.peso * f.ter) / total / coste : null
              const v = metricas(f.isin), r1 = v?.get('1a|rentabilidad'), r3 = v?.get('3a|rentabilidad')
              const sh = v?.get('3a|sharpe'), caida = v?.get('3a|max_caida')
              return (
                <tr key={f.isin} className="border-t border-borde/60">
                  <td className="py-2 pr-3 text-left">
                    <span className="flex items-baseline gap-2">
                      {i < 0 ? <span className="w-5 shrink-0" /> : <Numero n={i + 1} />}
                      <span className="min-w-0">
                        <a href={`#/fondo/${f.isin}`} className="font-semibold hover:text-acento">{f.nombre}</a>
                        <span className="block text-xs text-suave">{f.categoria ?? 'sin categoría'}</span>
                      </span>
                    </span>
                  </td>
                  <td className="pl-3 text-right">
                    {editar ? (
                      <span className="inline-flex items-center gap-0.5">
                        <button onClick={() => editar.peso(k, Math.max(0, f.peso - 1))} aria-label={`Bajar el peso de ${f.nombre}`} className="h-8 w-7 rounded-xs border border-borde bg-fondo hover:border-acento">−</button>
                        <input type="number" min={0} max={100} step={0.5} value={f.peso} aria-label={`Peso de ${f.nombre}`}
                          onChange={(e) => editar.peso(k, Number(e.target.value))}
                          className="h-8 w-16 rounded-xs border border-borde bg-panel px-1.5 text-right outline-none focus:border-acento" />
                        <button onClick={() => editar.peso(k, Math.min(100, f.peso + 1))} aria-label={`Subir el peso de ${f.nombre}`} className="h-8 w-7 rounded-xs border border-borde bg-fondo hover:border-acento">+</button>
                      </span>
                    ) : <span className="estrecha text-lg font-semibold">{pct(f.peso / 100, real ? 1 : 0, false)}</span>}
                  </td>
                  {!real && <td className="pl-3 text-right whitespace-nowrap">
                    {editar || !x ? nada : <>{pct(x.pesoHoy, 1, false)}
                      {desvio != null && Math.abs(desvio) >= 0.05 && (
                        <span className={`block text-xs ${fuera ? 'font-semibold text-aviso' : 'text-suave'}`}>
                          {desvio > 0 ? '+' : '−'}{cifra(Math.abs(desvio), 1)} pts{fuera && ' · fuera de banda'}
                        </span>
                      )}</>}
                  </td>}
                  <td className="pl-3 pr-5"><Barra v={x?.riesgo} clase="bg-acento" negrita /></td>
                  <td className="pl-3 pr-5"><Barra v={parteCoste} clase="bg-serie2" /></td>
                  <td className={`pl-3 text-right ${sep} ${r1 == null ? '' : signo(r1)}`}>{r1 == null ? nada : pct(r1)}</td>
                  <td className={`pl-3 text-right ${r3 == null ? '' : signo(r3)}`}>{r3 == null ? nada : pct(r3)}</td>
                  <td className="pl-3 text-right">{sh == null ? nada : cifra(sh)}</td>
                  <td className="pl-3 text-right">{caida == null ? nada : pct(caida)}</td>
                  {editar && (
                    <td className="pl-3 text-right">
                      <button onClick={() => editar.quitar(k)} aria-label={`Quitar ${f.nombre}`} className="min-h-8 rounded-sm px-3 text-suave hover:bg-baja/10 hover:text-baja">Quitar</button>
                    </td>
                  )}
                </tr>
              )
            })}
            <tr className="border-t border-borde text-suave">
              <td className="py-2 pl-6 text-left">Cartera</td>
              <td className={`pl-3 text-right ${Math.abs(suma - 100) >= 0.01 ? 'text-baja' : ''}`}>{cifra(suma, suma % 1 ? 1 : 0)} %</td>
              {!real && <td className="pl-3 text-right">{calc && !editar ? '100 %' : ''}</td>}
              <td className="pl-3">{calc ? `vol. ${pct(m?.['3a']?.volatilidad, 1, false)}` : ''}</td>
              <td className="pl-3">{coste == null ? '' : `TER ${pct(coste / 100, 2, false)}`}</td>
              <td className={`pl-3 text-right ${sep}`}>{m?.['1a']?.rentabilidad == null ? '' : pct(m['1a'].rentabilidad)}</td>
              <td className="pl-3 text-right">{m?.['3a']?.rentabilidad == null ? '' : pct(m['3a'].rentabilidad)}</td>
              <td className="pl-3 text-right">{m?.['3a']?.sharpe == null ? '' : cifra(m['3a'].sharpe)}</td>
              <td className="pl-3 text-right">{m?.['3a']?.max_caida == null ? '' : pct(m['3a'].max_caida)}</td>
              {editar && <td />}
            </tr>
          </tbody>
        </table>
      </div>
    </Tarjeta>
  )
}
