import { Fragment } from 'react'
import { lecturaRiesgo, type CalculoCartera } from '../calculo/cartera'
import { cifra, pct } from '../calculo/formato'
import { aRevisar, type Pendiente } from '../calculo/pendientes'
import type { FondoRevisado } from '../datos/revision'
import CajaNota from './CajaNota'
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

/** Diferencia con la cartera guardada, en puntos, con su color (mejor en verde). */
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
        <h2 id="t-conjunto" className="text-lg">La cartera en conjunto, 3 años</h2>
        {antes && <span className="text-xs text-suave">con los pesos nuevos, frente a la cartera guardada</span>}
      </div>
      <div aria-live="polite" className="grid grid-cols-2 border-y border-borde @min-[58rem]:grid-cols-5">
        {celdas.map(([et, v, pie], i) => (
          <div key={et} className={`py-3 pr-3 ${i ? '@min-[58rem]:border-l @min-[58rem]:border-borde @min-[58rem]:pl-4' : ''}`}>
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

/** Una barra fina con su cifra; `max` es el valor que la llena. En el móvil solo queda la cifra. */
function Barra({ v, max, color, fuerte }: { v: number | null; max: number; color: string; fuerte?: boolean }) {
  return (
    <span className="flex items-center gap-2 leading-4.5">
      <span aria-hidden="true" className="h-1.75 flex-1 max-sm:hidden">{v != null && <span className="mueve block h-full" style={{ width: `${Math.min(100, Math.max(0, (v / max) * 100))}%`, background: color }} />}</span>
      <span className={`w-10 shrink-0 text-right max-sm:w-full ${fuerte ? 'font-semibold' : 'text-suave'}`}>{v == null ? '—' : pct(Math.round(v * 100) / 100 || 0, 0, false)}</span>
    </span>
  )
}

const nada = <span className="text-suave">—</span>

/** Los fondos de la cartera, uno por fila: su peso junto al riesgo que pone, su nota y cómo le ha ido (de `metrica`), también frente
 *  a su referencia. Debajo del que pide revisión, por qué y el fondo que lo mejoraría. Al editar, los pesos se cambian aquí.
 *  El número de cada fondo, en su círculo, es el de la matriz de correlación (Juntos). */
export function TablaFondos({ filas, calc, coste, metricas, tinta, revision, porRevisar, idCartera, editar }: {
  filas: Fila[]; calc: CalculoCartera | null; coste: number | null; tinta: string; idCartera: number
  metricas: (isin: string) => Map<string, number> | undefined
  revision: Map<string, FondoRevisado>; porRevisar: Pendiente[]
  editar?: { peso: (k: number, v: number) => void; quitar: (k: number) => void }
}) {
  const total = filas.reduce((s, f) => s + (f.peso > 0 ? f.peso : 0), 0) || 1
  const suma = filas.reduce((s, f) => s + f.peso, 0)
  const m = calc?.metricas, m3 = m?.['3a'], n = aRevisar(porRevisar)
  const deCalc = new Map(calc?.fondos.map((f, i) => [f.isin, { ...f, n: i + 1 }]))
  const max = Math.max(...filas.map((f) => Math.max(f.peso / total, deCalc.get(f.isin)?.riesgo ?? 0)), 0.01)
  const th = 'pb-1.5 pl-2 text-right align-bottom font-normal', td = 'pl-2 text-right', ancho = 'max-md:hidden'
  const siCabe = editar ? ancho : '' // en el móvil, al editar, solo el nombre y su peso
  const dif = (v: number | null | undefined) => v == null ? nada
    : <span className={Math.abs(v) < 0.0005 ? 'text-suave' : v > 0 ? 'text-sube' : 'text-baja'}>{Math.abs(v) < 0.0005 ? 'igual' : `${v > 0 ? '+' : ''}${cifra(v * 100, 1)}`}</span>
  const uno = (v: number | null | undefined) => (v == null ? nada : pct(v))
  return (
    <Tarjeta titulo="Fondos" extra={!editar && n > 0 && <a href="#/revision" className="text-sm font-semibold text-aviso hover:underline">{n} a revisar</a>}>
      <table className="w-full tabular text-sm">
        <thead>
          <tr className="rotulo">
            <th scope="col" className="pb-1.5 text-left align-bottom font-normal">Fondo</th>
            {editar && <th scope="col" className={th}>Peso, %</th>}
            <th scope="col" className={`${th} ${siCabe} sm:w-32 sm:text-left! @min-[72rem]:w-44`} title="Peso en la cartera y, debajo, la parte de la volatilidad a 3 años que pone el fondo">
              <span className="inline-flex flex-wrap justify-end gap-x-2.5 sm:justify-start">
                <span className="flex items-center gap-1"><i aria-hidden="true" className="h-2.5 w-2.5 max-sm:hidden" style={{ background: tinta }} />Peso</span>
                <span className="flex items-center gap-1"><i aria-hidden="true" className="h-2.5 w-2.5 bg-gris max-sm:hidden" />Riesgo<span className="max-sm:hidden"> que pone</span></span>
              </span>
            </th>
            <th scope="col" className={`${th} ${siCabe}`} title="Nota de la semana y su percentil en la categoría">Nota</th>
            <th scope="col" className={`${th} ${ancho}`}>TER</th>
            <th scope="col" className={`${th} ${ancho}`}>Este año</th>
            <th scope="col" className={`${th} ${ancho}`}>1 año</th>
            <th scope="col" className={`${th} ${siCabe}`} title="Rentabilidad anualizada">3 años</th>
            <th scope="col" className={`${th} ${ancho}`} title="Puntos al año, a 3 años, frente a su referencia: su índice o, si no tiene, la media de su categoría">Frente a ref.</th>
            <th scope="col" className={`${th} ${ancho}`} title="A 3 años">Sharpe</th>
            <th scope="col" className={`${th} ${ancho}`} title="Máxima caída en 3 años">Caída</th>
            {editar && <th scope="col"><span className="sr-only">Quitar</span></th>}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, k) => {
            const x = deCalc.get(f.isin), peso = Math.max(0, f.peso) / total, v = metricas(f.isin)
            const r = revision.get(f.isin), nota = r?.nota, alt = r?.alternativas[0], frente = v?.get('3a|diferencia_seguimiento')
            // con el sustituto delante, «hay algo mejor» lo dice ya él
            const motivos = editar ? [] : porRevisar.filter((p) => p.isin === f.isin && !(alt && p.titulo === 'Hay algo claramente mejor'))
            const avisado = !editar && porRevisar.some((p) => p.isin === f.isin)
            return (
              <Fragment key={f.isin}>
                <tr className={`border-t border-borde ${avisado ? 'bg-tinte-aviso' : ''}`}>
                  <td className="py-1.5 text-left">
                    <span className="flex items-baseline gap-2">
                      {x ? <Numero n={x.n} /> : <span className="w-5 shrink-0" />}
                      <span className="min-w-0">
                        <a href={`#/fondo/${f.isin}`} className="font-semibold hover:underline">{f.nombre}</a>
                        <span className="block text-xs text-suave max-md:hidden">{f.categoria ?? 'sin categoría'}</span>
                      </span>
                    </span>
                  </td>
                  {editar && (
                    <td className={td}>
                      <span className="inline-flex items-center gap-0.5">
                        <button onClick={() => editar.peso(k, Math.max(0, f.peso - 1))} aria-label={`Bajar el peso de ${f.nombre}`} className="h-8 w-7 rounded-control border border-gris bg-fondo hover:border-acento">−</button>
                        <input type="number" min={0} max={100} step={0.5} value={f.peso} aria-label={`Peso de ${f.nombre}`}
                          onChange={(e) => editar.peso(k, Number(e.target.value))}
                          className="h-8 w-16 border border-borde bg-panel px-1.5 text-right outline-none focus:border-acento" />
                        <button onClick={() => editar.peso(k, Math.min(100, f.peso + 1))} aria-label={`Subir el peso de ${f.nombre}`} className="h-8 w-7 rounded-control border border-gris bg-fondo hover:border-acento">+</button>
                      </span>
                    </td>
                  )}
                  <td className={`pl-2 ${siCabe}`} title={x && !editar ? `Hoy pesa ${pct(x.pesoHoy, 1, false)}, tras moverse los precios` : undefined}>
                    <Barra v={peso} max={max} color={tinta} fuerte /><Barra v={x?.riesgo ?? null} max={max} color="var(--color-gris)" />
                  </td>
                  <td className={`${td} ${siCabe} whitespace-nowrap`}>{nota ? <><CajaNota nota={nota.nota} className="h-6 w-8 text-sm" />{nota.percentil != null && <span className="ml-1.5 inline-block w-7 text-left text-xs text-suave max-md:hidden">p{Math.round(nota.percentil)}</span>}</> : nada}</td>
                  <td className={`${td} ${ancho} whitespace-nowrap`}>{f.ter == null ? nada : pct(f.ter / 100, 2, false)}</td>
                  <td className={`${td} ${ancho} whitespace-nowrap`}>{uno(v?.get('ytd|rentabilidad'))}</td>
                  <td className={`${td} ${ancho} whitespace-nowrap`}>{uno(v?.get('1a|rentabilidad'))}</td>
                  <td className={`${td} ${siCabe} font-semibold whitespace-nowrap`}>{uno(v?.get('3a|rentabilidad'))}<span className="block text-xs font-normal md:hidden">{dif(frente)}</span></td>
                  <td className={`${td} ${ancho}`}>{dif(frente)}</td>
                  <td className={`${td} ${ancho}`}>{v?.get('3a|sharpe') == null ? nada : cifra(v.get('3a|sharpe'))}</td>
                  <td className={`${td} ${ancho} whitespace-nowrap`}>{uno(v?.get('3a|max_caida'))}</td>
                  {editar && (
                    <td className={td}>
                      <button onClick={() => editar.quitar(k)} aria-label={`Quitar ${f.nombre}`} className="min-h-8 px-3 text-suave max-md:px-0 hover:bg-baja/10 hover:text-baja">Quitar</button>
                    </td>
                  )}
                </tr>
                {avisado && (
                  <tr>
                    <td colSpan={10} className="bg-tinte-aviso pb-2 pl-7 text-left text-sm">
                      <span className="font-semibold text-aviso" title={motivos.map((p) => p.texto).join(' ')}>▲ {motivos.length ? motivos.map((p) => `${p.titulo}: ${p.corto}`).join(' · ') : 'Hay algo claramente mejor'}</span>
                      {alt && nota && <><span className="mx-2 text-suave">·</span><a href={`#/simular/${idCartera}/${f.isin}/${alt.isin}`} className="enlace">Probar {alt.nombre}</a> <span className="text-suave">({cifra(nota.nota, 0)} → {cifra(alt.nota, 0)} de nota)</span></>}
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
          <tr className="border-t border-regla font-medium">
            <td className="py-1.5 pl-7 text-left">Cartera</td>
            {editar && <td className={`${td} md:hidden`}>{cifra(suma, suma % 1 ? 1 : 0)} %</td>}{editar && <td className={ancho} />}
            <td className={`${td} ${siCabe}`}><span className={Math.abs(suma - 100) >= 0.01 ? 'text-baja' : ''}>{cifra(suma, suma % 1 ? 1 : 0)} %</span></td>
            <td className={siCabe} />
            <td className={`${td} ${ancho} whitespace-nowrap`}>{coste == null ? '' : pct(coste / 100, 2, false)}</td>
            <td className={`${td} ${ancho} whitespace-nowrap`}>{uno(m?.ytd?.rentabilidad)}</td>
            <td className={`${td} ${ancho} whitespace-nowrap`}>{uno(m?.['1a']?.rentabilidad)}</td>
            <td className={`${td} ${siCabe} font-semibold whitespace-nowrap`}>{uno(m3?.rentabilidad)}</td>
            <td className={`${td} ${ancho}`}>{dif(m3?.diferencia_seguimiento)}</td>
            <td className={`${td} ${ancho}`}>{m3?.sharpe == null ? nada : cifra(m3.sharpe)}</td>
            <td className={`${td} ${ancho} whitespace-nowrap`}>{uno(m3?.max_caida)}</td>
            {editar && <td />}
          </tr>
        </tbody>
      </table>
    </Tarjeta>
  )
}
