import { Fragment, useState } from 'react'
import { lecturaRiesgo, type CalculoCartera } from '../calculo/cartera'
import { cifra, pct } from '../calculo/formato'
import { movimiento, viejo, type Puestos } from '../calculo/jornada'
import type { FondoRevisado } from '../datos/revision'
import { corto } from './EstadisticasCartera'
import Percentil from './Percentil'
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
        {antes && <span className="text-[12px] text-suave">con los pesos nuevos, frente a la cartera guardada</span>}
      </div>
      <div aria-live="polite" className="grid grid-cols-2 border-y border-borde lg:grid-cols-5">
        {celdas.map(([et, v, pie], i) => (
          <div key={et} className={`py-3 pr-3 ${i ? 'lg:border-l lg:border-borde lg:pl-4' : ''}`}>
            <div className="text-[12px] text-suave">{et}</div>
            <div className="cifra text-[26px] leading-tight tabular">{v}</div>
            <div className="text-[12px] tabular">{pie}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

type Fila = { isin: string; nombre: string; peso: number; ter: number | null }

/** El papel de cada fondo en esta cartera: peso (editable), peso de hoy, riesgo, rentabilidad y coste que pone y cuánto se parece
 *  al resto. Lo que dice el fondo por sí solo va en TablaLiga. */
export function TablaPapel({ filas, calc, coste, editar }: {
  filas: Fila[]; calc: CalculoCartera | null; coste: number | null
  editar?: { peso: (k: number, v: number) => void; quitar: (k: number) => void }
}) {
  const conPeso = filas.filter((f) => f.peso > 0)
  const total = conPeso.reduce((s, f) => s + f.peso, 0) || 1
  const parecido = calc ? lecturaRiesgo(calc, calc.fondos.map((x) => conPeso.find((f) => f.isin === x.isin)?.peso ?? 0)).parecido : []
  const de = (isin: string) => { const i = calc?.fondos.findIndex((x) => x.isin === isin) ?? -1; return i < 0 ? null : { ...calc!.fondos[i], parecido: parecido[i] } }
  const suma = filas.reduce((s, f) => s + f.peso, 0)
  const aporta = calc?.fondos.reduce((s, x) => s + (x.aporta['3a'] ?? 0), 0)
  const th = 'pb-1.5 pl-3 text-left font-normal'
  return (
    <Tarjeta titulo="Qué pone cada fondo en la cartera" extra={<span className="text-[12px] text-suave">cuánto pesa y cuánto riesgo, rentabilidad y coste pone</span>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] tabular text-[13px]">
          <thead>
            <tr className="rotulo">
              <th className="pb-1.5 text-left font-normal">Fondo</th>
              <th className={th}>Peso</th>
              <th className={th} title={`Peso tras moverse los precios desde el último rebalanceo${calc?.ultimoRebalanceo ? ` (${calc.ultimoRebalanceo.split('-').reverse().join('/')})` : ''}`}>Hoy</th>
              <th className={`${th} text-acento`} title="Parte de la volatilidad de la cartera a 3 años que pone cada fondo">Riesgo que pone</th>
              <th className={th} title="Puntos de rentabilidad acumulada a 3 años que pone (suman la de la cartera)">Aporta 3a</th>
              <th className={th} title="Parte del gasto anual de la cartera que pone cada fondo">Coste que pone</th>
              <th className={th} title="Correlación media con los demás fondos, ponderada por su peso; cerca de 0, diversifica">Se parece al resto</th>
              {editar && <th />}
            </tr>
          </thead>
          <tbody>
            {filas.map((f, k) => {
              const x = de(f.isin)
              const deriva = x && f.peso > 0 ? x.pesoHoy * 100 - (f.peso / total) * 100 : null
              const parteCoste = coste && f.ter != null && f.peso > 0 ? (f.peso * f.ter) / total / coste : null
              return (
                <tr key={f.isin} className="border-t border-borde/60">
                  <td className="py-2 pr-3 text-left"><a href={`#/fondo/${f.isin}`} className="font-semibold hover:text-acento">{f.nombre}</a></td>
                  <td className="pl-3">
                    {editar ? (
                      <span className="flex items-center gap-0.5">
                        <button onClick={() => editar.peso(k, Math.max(0, f.peso - 1))} aria-label={`Bajar el peso de ${f.nombre}`} className="h-8 w-7 rounded-xs border border-borde bg-fondo hover:border-acento">−</button>
                        <input type="number" min={0} max={100} step={0.5} value={f.peso} aria-label={`Peso de ${f.nombre}`}
                          onChange={(e) => editar.peso(k, Number(e.target.value))}
                          className="h-8 w-16 rounded-xs border border-borde bg-panel px-1.5 text-right outline-none focus:border-acento" />
                        <button onClick={() => editar.peso(k, Math.min(100, f.peso + 1))} aria-label={`Subir el peso de ${f.nombre}`} className="h-8 w-7 rounded-xs border border-borde bg-fondo hover:border-acento">+</button>
                      </span>
                    ) : <span className="estrecha text-[16px] font-bold">{pct(f.peso / 100, 0, false)}</span>}
                  </td>
                  <td className="pl-3 whitespace-nowrap">
                    {editar || !x ? <span className="text-suave">—</span> : <>{pct(x.pesoHoy, 1, false)}
                      {deriva != null && Math.abs(deriva) >= 0.5 && <span className={`ml-1 text-[11px] ${Math.abs(deriva) >= 5 ? 'text-aviso' : 'text-suave'}`}>{deriva > 0 ? '+' : '−'}{cifra(Math.abs(deriva), 1)}</span>}</>}
                  </td>
                  <td className="pl-3"><Barra v={x?.riesgo} clase="bg-acento" negrita /></td>
                  <td className={`pl-3 ${(x?.aporta['3a'] ?? 0) >= 0 ? 'text-sube' : 'text-baja'}`}>{x?.aporta['3a'] == null ? <span className="text-suave">—</span> : pct(x.aporta['3a']).replace(' %', ' pts')}</td>
                  <td className="pl-3"><Barra v={parteCoste} clase="bg-serie2" /></td>
                  <td className="pl-3">{x?.parecido == null ? <span className="text-suave">—</span> : cifra(x.parecido)}</td>
                  {editar && (
                    <td className="pl-3 text-right">
                      <button onClick={() => editar.quitar(k)} aria-label={`Quitar ${f.nombre}`} className="min-h-8 rounded-sm px-3 text-suave hover:bg-baja/10 hover:text-baja">Quitar</button>
                    </td>
                  )}
                </tr>
              )
            })}
            <tr className="border-t border-borde text-suave">
              <td className="py-2 text-left">Cartera</td>
              <td className={`pl-3 ${Math.abs(suma - 100) >= 0.01 ? 'text-baja' : ''}`}>{cifra(suma, suma % 1 ? 1 : 0)} %</td>
              <td className="pl-3">{calc && !editar ? '100 %' : ''}</td>
              <td className="pl-3">{calc ? `100 % · vol. ${pct(calc.metricas['3a']?.volatilidad, 1, false)}` : ''}</td>
              <td className="pl-3">{aporta == null ? '' : pct(aporta).replace(' %', ' pts')}</td>
              <td className="pl-3">{coste == null ? '' : `100 % · ${pct(coste / 100, 2, false)}`}</td>
              <td />
              {editar && <td />}
            </tr>
          </tbody>
        </table>
      </div>
    </Tarjeta>
  )
}

function Barra({ v, clase, negrita }: { v: number | null | undefined; clase: string; negrita?: boolean }) {
  if (v == null) return <span className="text-suave">—</span>
  return (
    <span className="flex min-w-32 items-center gap-2">
      <span aria-hidden="true" className="relative h-2.5 flex-1 rounded-xs bg-borde/55"><span className={`absolute inset-y-0 left-0 rounded-xs ${clase}`} style={{ width: `${Math.min(100, Math.max(0, v * 100))}%` }} /></span>
      <span className={`w-10 text-right ${negrita ? 'font-semibold' : ''}`}>{pct(v, 0, false)}</span>
    </span>
  )
}

const PLAZOS = [['1a', '1 año'], ['3a', '3 años'], ['5a', '5 años'], ['10a', '10 años']] as const
const COLUMNAS = [['rentabilidad', 'Rentab.', (v: number) => pct(v)], ['volatilidad', 'Volatilidad', (v: number) => pct(v, 1, false)],
  ['max_caida', 'Caída máx.', (v: number) => pct(v)], ['sharpe', 'Sharpe', (v: number) => cifra(v)]] as const

/** Los fondos de la cartera, uno por fila: lo que pone en la cartera (peso, peso de hoy, riesgo, coste, aportación) y cómo está
 *  en su categoría (nota, puesto, señales). Al pulsar uno se abre debajo: sus métricas con percentil al plazo elegido, el motivo
 *  de sus señales, su mejor alternativa y cuánto se parece a cada uno de los otros fondos. */
export function TablaFondos({ filas, calc, coste, metricas, percentiles, revision, puestos, semana, cartera }: {
  filas: (Fila & { categoria: string | null })[]; calc: CalculoCartera | null; coste: number | null
  metricas: (isin: string) => Map<string, number> | undefined; percentiles: (isin: string) => Map<string, number> | undefined
  revision: Map<string, FondoRevisado>; puestos: Map<string, Puestos>; semana: string; cartera: number
}) {
  const [plazo, setPlazo] = useState<(typeof PLAZOS)[number][0]>('3a')
  const [abierto, setAbierto] = useState<string | null>(null)
  const conPeso = filas.filter((f) => f.peso > 0)
  const total = conPeso.reduce((s, f) => s + f.peso, 0) || 1
  const pesos = calc?.fondos.map((x) => conPeso.find((f) => f.isin === x.isin)?.peso ?? 0) ?? []
  const parecido = calc ? lecturaRiesgo(calc, pesos).parecido : []
  const iDe = (isin: string) => calc?.fondos.findIndex((x) => x.isin === isin) ?? -1
  const aporta = calc?.fondos.reduce((s, x) => s + (x.aporta['3a'] ?? 0), 0)
  const th = 'pb-1.5 pl-3 text-left font-normal'
  const grupo = 'estrecha border-b border-borde pb-1 pl-3 text-left text-[12px] font-bold tracking-[0.06em] uppercase'
  return (
    <Tarjeta titulo="Los fondos" extra={
      <span className="flex flex-wrap items-center gap-2 text-[12px] text-suave">
        qué pone cada uno en la cartera y cómo está en su categoría · pulsa un fondo para ver su detalle
        <span role="group" aria-label="Plazo de las métricas del detalle" className="flex gap-0.5 rounded-sm bg-borde/50 p-0.5">
          {PLAZOS.map(([v, t]) => (
            <button key={v} onClick={() => setPlazo(v)} aria-pressed={plazo === v}
              className={`rounded-sm px-3 py-0.5 ${plazo === v ? 'bg-panel text-texto ring-1 ring-borde' : 'hover:text-texto'}`}>{t}</button>
          ))}
        </span>
      </span>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[60rem] tabular text-[13px]">
          <thead>
            <tr>
              <th />
              <th colSpan={5} className={grupo}>En la cartera</th>
              <th colSpan={3} className={grupo}>En su categoría</th>
            </tr>
            <tr className="rotulo">
              <th className="pt-1.5 pb-1.5 text-left font-normal">Fondo</th>
              <th className={th}>Peso</th>
              <th className={th} title={`Peso tras moverse los precios desde el último rebalanceo${calc?.ultimoRebalanceo ? ` (${calc.ultimoRebalanceo.split('-').reverse().join('/')})` : ''}`}>Hoy</th>
              <th className={`${th} text-acento`} title="Parte de la volatilidad de la cartera a 3 años que pone cada fondo">Riesgo que pone</th>
              <th className={th} title="Parte del gasto anual de la cartera que pone cada fondo">Coste que pone</th>
              <th className={th} title="Puntos de rentabilidad acumulada a 3 años que pone (suman la de la cartera)">Aporta 3a</th>
              <th className={th}>Nota</th>
              <th className={th} title="Puesto en su categoría por la nota guardada esta semana, y lo que ha subido o bajado en un mes">Puesto</th>
              <th className={th}>A revisar</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const i = iDe(f.isin), x = i < 0 ? null : calc!.fondos[i]
              const r = revision.get(f.isin), m = metricas(f.isin), p = percentiles(f.isin)
              const abre = abierto === f.isin
              const deriva = x && f.peso > 0 ? x.pesoHoy * 100 - (f.peso / total) * 100 : null
              const parteCoste = coste && f.ter != null && f.peso > 0 ? (f.peso * f.ter) / total / coste : null
              const otros = i < 0 || !calc?.correlacion ? []
                : calc.fondos.map((g, j) => ({ g, c: j === i ? null : calc.correlacion!.matriz[i][j] })).filter((y) => y.c != null).sort((a, b) => b.c! - a.c!)
              const nombreDe = (isin: string) => filas.find((y) => y.isin === isin)?.nombre ?? isin
              const alt = r?.alternativas[0]
              const hay = COLUMNAS.some(([k]) => m?.has(`${plazo}|${k}`))
              return (
                <Fragment key={f.isin}>
                  <tr onClick={() => setAbierto(abre ? null : f.isin)} className={`cursor-pointer border-t border-borde/60 hover:bg-borde/25 ${abre ? 'bg-borde/25' : ''}`}>
                    <td className="py-2 pr-3 text-left">
                      <span className="flex items-baseline gap-2">
                        <button aria-expanded={abre} aria-label={`${abre ? 'Cerrar' : 'Abrir'} el detalle de ${f.nombre}`} className="w-3 text-[11px] text-suave">{abre ? '▾' : '▸'}</button>
                        <span className="min-w-0">
                          <a href={`#/fondo/${f.isin}`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:text-acento">{f.nombre}</a>
                          <span className="block text-[12px] text-suave">{f.categoria ?? 'sin categoría'}</span>
                        </span>
                      </span>
                    </td>
                    <td className="pl-3"><span className="estrecha text-[16px] font-bold">{pct(f.peso / 100, 0, false)}</span></td>
                    <td className="pl-3 whitespace-nowrap">
                      {!x ? <span className="text-suave">—</span> : <>{pct(x.pesoHoy, 1, false)}
                        {deriva != null && Math.abs(deriva) >= 0.5 && <span className={`ml-1 text-[11px] ${Math.abs(deriva) >= 5 ? 'text-aviso' : 'text-suave'}`}>{deriva > 0 ? '+' : '−'}{cifra(Math.abs(deriva), 1)}</span>}</>}
                    </td>
                    <td className="pl-3"><Barra v={x?.riesgo} clase="bg-acento" negrita /></td>
                    <td className="pl-3"><Barra v={parteCoste} clase="bg-serie2" /></td>
                    <td className={`pl-3 whitespace-nowrap ${(x?.aporta['3a'] ?? 0) >= 0 ? 'text-sube' : 'text-baja'}`}>{x?.aporta['3a'] == null ? <span className="text-suave">—</span> : pct(x.aporta['3a']).replace(' %', ' pts')}</td>
                    <td className="pl-3 whitespace-nowrap">{r?.nota ? <><span className="estrecha text-[16px] font-bold">{cifra(r.nota.nota, 1)}</span><Percentil p={r.nota.percentil} className="ml-1 text-[11px]" /></> : <span className="text-suave">—</span>}</td>
                    <td className="pl-3 whitespace-nowrap"><Once p={puestos.get(f.isin)} semana={semana} /></td>
                    <td className="pl-3">{r?.senales.map((s) => <span key={s.tipo} className="mr-1 inline-block rounded-sm bg-aviso/15 px-2 text-[11px] whitespace-nowrap text-aviso">{s.tipo}</span>)}</td>
                  </tr>
                  {abre && (
                    <tr className="bg-borde/25">
                      <td colSpan={9} className="px-5 pt-1 pb-5">
                        <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)]">
                          <div>
                            <h3 className="rotulo mb-2">Frente a su categoría · {PLAZOS.find(([v]) => v === plazo)![1]}</h3>
                            {!hay && <p className="text-suave">Sin historia a {PLAZOS.find(([v]) => v === plazo)![1]}.</p>}
                            <dl className="space-y-1.5">
                              {[...(hay ? COLUMNAS.map(([k, t, fmt]) => [t, m?.get(`${plazo}|${k}`), fmt, p?.get(`${plazo}|${k}`)] as const) : []),
                                ['TER', f.ter, (v: number) => pct(v / 100, 2, false), p?.get('hoy|ter')] as const].map(([t, v, fmt, pc]) => (
                                <div key={t} className="grid grid-cols-[6.5rem_4.5rem_minmax(0,1fr)] items-center gap-2">
                                  <dt className="text-suave">{t}</dt>
                                  <dd className="estrecha text-right text-[15px] font-bold">{v == null ? '—' : fmt(v)}</dd>
                                  <dd><Percentil p={pc} barra /></dd>
                                </div>
                              ))}
                            </dl>
                          </div>
                          <div className="space-y-4">
                            {r?.senales.length ? (
                              <div>
                                <h3 className="rotulo mb-2">Por qué está a revisar</h3>
                                <ul className="space-y-1.5">
                                  {r.senales.map((s) => <li key={s.tipo}><span className="font-semibold text-aviso">{s.tipo}.</span> {s.motivo}</li>)}
                                </ul>
                              </div>
                            ) : <p className="text-suave">Sin señales de revisión.</p>}
                            {alt && (
                              <div>
                                <h3 className="rotulo mb-2">Mejor alternativa</h3>
                                <a href={`#/fondo/${alt.isin}`} className="font-semibold hover:text-acento">{alt.nombre}</a>
                                <p className="text-[12px] text-suave">
                                  nota {cifra(alt.nota, 1)} <Percentil p={alt.percentil} /> · TER {alt.ter == null ? '—' : pct(alt.ter / 100, 2, false)}
                                  {' · '}{alt.myinvestor ? 'en MyInvestor' : 'no está en MyInvestor'}{alt.c != null && ` · se parece ${cifra(alt.c)} a este`}
                                </p>
                                <div className="mt-2 flex gap-2">
                                  <a href={`#/comparar/${f.isin},${alt.isin}`} className="boton text-[12px]">Comparar</a>
                                  <a href={`#/simular/${cartera}/${f.isin}/${alt.isin}`} className="boton text-[12px]">Simular el cambio</a>
                                </div>
                              </div>
                            )}
                          </div>
                          <div>
                            <h3 className="rotulo mb-2">Con los demás fondos</h3>
                            {!otros.length ? <p className="text-suave">Sin correlaciones todavía.</p> : <>
                              {parecido[i] != null && <p className="mb-2">Se parece al resto <span className="font-semibold">{cifra(parecido[i])}</span><span className="text-suave"> (correlación media ponderada; cerca de 0, diversifica)</span></p>}
                              <ul className="space-y-1">
                                {otros.map(({ g, c }) => (
                                  <li key={g.isin} className="grid grid-cols-[minmax(0,1fr)_6rem_2.5rem] items-center gap-2">
                                    <span className="truncate">{corto(nombreDe(g.isin))}</span>
                                    <span aria-hidden="true" className="relative h-2 rounded-xs bg-borde/55"><span className="absolute inset-y-0 left-0 rounded-xs bg-acento" style={{ width: `${Math.max(0, c!) * 100}%` }} /></span>
                                    <span className={`text-right ${c! >= 0.9 ? 'font-semibold text-aviso' : ''}`}>{cifra(c)}</span>
                                  </li>
                                ))}
                              </ul>
                            </>}
                          </div>
                        </div>
                        <a href={`#/fondo/${f.isin}`} className="mt-4 inline-block text-[12px] text-suave hover:text-acento">Ficha completa del fondo →</a>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
            <tr className="border-t border-borde text-suave">
              <td className="py-2 pl-5 text-left">Cartera</td>
              <td className="pl-3">{cifra(filas.reduce((s, f) => s + f.peso, 0), 0)} %</td>
              <td className="pl-3">{calc ? '100 %' : ''}</td>
              <td className="pl-3">{calc ? `100 % · vol. ${pct(calc.metricas['3a']?.volatilidad, 1, false)}` : ''}</td>
              <td className="pl-3">{coste == null ? '' : `100 % · ${pct(coste / 100, 2, false)}`}</td>
              <td className="pl-3">{aporta == null ? '' : pct(aporta).replace(' %', ' pts')}</td>
              <td colSpan={3} />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-suave">Riesgo: parte de la volatilidad de la cartera a 3 años que pone cada fondo. Hoy: peso tras moverse los precios desde el último rebalanceo. pNN: percentil en su categoría (▲ mejor cuarto, ▼ peor).</p>
    </Tarjeta>
  )
}

/** El «once»: el puesto del fondo en su liga (categoría), en azul; tachado con su fecha si no es de esta semana. */
export function Once({ p, semana }: { p: Puestos | undefined; semana: string }) {
  if (!p) return <span className="text-suave">—</span>
  const v = viejo(p, semana), m = movimiento(p)
  return (
    <span className="inline-flex items-baseline gap-2">
      <span className={`estrecha inline-block min-w-[3.25rem] bg-once px-1.5 text-center text-[16px] font-extrabold text-sobre-once ${v ? 'line-through opacity-60' : ''}`}>{p.puestos.at(-1)}.º</span>
      <span className="text-[12px] text-suave">de {p.de}</span>
      {v ? <span className="text-[11px] text-baja">{new Date(v + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>
        : m ? <span title="Puestos ganados o perdidos en un mes" className={`estrecha text-[14px] font-bold ${m > 0 ? 'text-sube' : 'text-baja'}`}>{m > 0 ? `▲ ${m}` : `▼ ${-m}`}</span> : null}
    </span>
  )
}
