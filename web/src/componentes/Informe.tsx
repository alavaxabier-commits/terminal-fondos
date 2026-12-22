import { useEffect } from 'react'
import { periodos, rendMensuales, repartoMeses, type CalculoCartera } from '../calculo/cartera'
import type { Exposicion, Fila } from '../calculo/exposicion'
import { cifra, fecha, pct } from '../calculo/formato'
import { base100, lineasCartera, movil, type Punto } from '../calculo/series'
import type { Fondo } from '../datos/consultas'
import { leerTema, ponerTema } from './tema'

/** Informe de la cartera en dos hojas A4, para imprimir o guardar en PDF desde el navegador. Hoja 1: rentabilidad y riesgo;
 *  hoja 2: fondos y exposición. Mismos cálculos que la pantalla Cartera; siempre en tema claro. */
export default function Informe({ real, nombre, objetivo, textoRef, rebalanceo, calc, sim, fondos, coste, expo, divisas, volver }: {
  real: boolean; nombre: string; objetivo: string | null; textoRef: string; rebalanceo: string; calc: CalculoCartera; sim: Punto[]
  fondos: { fondo: Fondo; peso: number }[]; coste: number | null; expo: Exposicion | null; divisas: Fila[]; volver: () => void
}) {
  // en papel, tema claro; al salir, el que hubiera
  useEffect(() => { ponerTema('claro'); return () => ponerTema(leerTema()) }, [])
  const cab = (titulo: string, hoja: number) => (
    <header className="flex items-end justify-between gap-6 border-b-2 border-regla pb-2">
      <div className="min-w-0">
        <h1 className="truncate text-[20pt]! leading-none font-bold">{nombre}</h1>
        <p className="mt-1 text-[8.5pt] text-suave">{titulo}</p>
      </div>
      <p className="max-w-[62%] shrink-0 text-right text-[7.8pt] leading-snug text-suave">
        Informe a {fecha(new Date().toISOString())} · datos al {fecha(calc.hasta)} · hoja {hoja} de 2<br />
        {real ? 'Cartera real' : 'Cartera modelo'}{objetivo && ` · ${objetivo}`} · {fondos.length} {fondos.length === 1 ? 'fondo' : 'fondos'}<br />
        Referencia: {textoRef} · {rebalanceo}
      </p>
    </header>
  )
  const pie = (hoja: number, extra = '') => (
    <footer className="mt-auto flex justify-between gap-6 border-t border-regla pt-1.5 text-[6.8pt] leading-snug text-suave">
      <span>{real ? 'Cartera real, con los pesos de hoy hacia atrás,' : 'Cartera modelo'} simulada del {fecha(calc.desde)} al {fecha(calc.hasta)}. Valores liquidativos en euros, sin dividendos: las clases
        de reparto salen bajas. Rentabilidades de más de un año, anualizadas.{extra}</span>
      <span className="font-mono whitespace-nowrap">Terminal de fondos · {hoja}/2</span>
    </footer>
  )
  return (
    <div className="space-y-4 [print-color-adjust:exact] print:space-y-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <button onClick={volver} className="boton">← Volver a la cartera</button>
        <p className="text-[12px] text-suave">Para guardarlo en PDF, elige «Guardar como PDF» en el diálogo de impresión.</p>
        <button onClick={() => print()} className="boton-pri">Descargar PDF</button>
      </div>
      <Hoja>{cab('Rentabilidad y riesgo', 1)}<HojaRentabilidad nombre={nombre} calc={calc} sim={sim} />{pie(1, ' Volatilidad y Sharpe con datos semanales.')}</Hoja>
      <Hoja>{cab('Fondos y exposición', 2)}<HojaFondos calc={calc} fondos={fondos} coste={coste} expo={expo} divisas={divisas} />
        {pie(2, expo ? ' Composición: último X-Ray de cada fondo, ponderado por su peso; renta variable sobre la parte en acciones y renta fija sobre la parte en bonos.' : '')}</Hoja>
    </div>
  )
}

const Hoja = ({ children }: { children: React.ReactNode }) => (
  <section className="mx-auto flex h-[297mm] w-[210mm] flex-col gap-[3.5mm] overflow-hidden border border-borde bg-panel px-[12mm] pt-[11mm] pb-[9mm] text-[8.6pt] leading-snug text-texto
    print:break-after-page print:border-0 print:bg-transparent">{children}</section>
)
const Bloque = ({ titulo, nota, children, className = '' }: { titulo: string; nota?: string; children: React.ReactNode; className?: string }) => (
  <section className={`min-w-0 border-t-2 border-regla pt-1.5 ${className}`}>
    <h2 className="estrecha mb-1.5 flex items-baseline justify-between gap-3 text-[9.5pt]! font-bold uppercase">
      {titulo}{nota && <small className="font-sans text-[7.5pt] font-normal normal-case text-suave">{nota}</small>}
    </h2>
    {children}
  </section>
)
const Sub = ({ children }: { children: React.ReactNode }) => (
  <h3 className="estrecha mt-2 mb-0.5 flex justify-between border-b border-regla text-[7.2pt] font-bold uppercase text-suave first:mt-0">{children}</h3>
)
const tono = (v: number | null | undefined) => (v == null ? '' : v >= 0 ? 'text-sube' : 'text-baja')
const th = 'estrecha px-1 pb-0.5 text-right text-[7pt] font-semibold uppercase text-suave first:pl-0 first:text-left'
const td = 'border-b border-borde px-1 py-[0.9mm] text-right tabular first:pl-0 first:text-left'

// ------------------------------------------------------------------ hoja 1
const PLAZOS = [['1a', '1 año'], ['3a', '3 años'], ['5a', '5 años'], ['10a', '10 años']] as const
const GRUPOS: [string, [string, string, (v: number) => string, boolean][]][] = [ // [grupo, [clave, nombre, formato, con referencia]]
  ['Rentabilidad', [['rentabilidad', 'Anualizada', (v) => pct(v), true], ['acumulada', 'Acumulada', (v) => pct(v), true]]],
  ['Riesgo', [['volatilidad', 'Volatilidad', (v) => pct(v, 1, false), true], ['max_caida', 'Máxima caída', (v) => pct(v), true]]],
  ['Rentabilidad por riesgo', [['sharpe', 'Sharpe', (v) => cifra(v), true], ['sortino', 'Sortino', (v) => cifra(v), true]]],
  ['Frente a la referencia', [['alfa', 'Alfa', (v) => pct(v), false], ['beta', 'Beta', (v) => cifra(v), false], ['tracking_error', 'Tracking error', (v) => pct(v, 1, false), false]]],
]
const PERIODOS = [[1, '1 mes'], [12, '1 año'], [36, '3 años, anual'], [60, '5 años, anual']] as const
const MES = new Intl.DateTimeFormat('es-ES', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const mes = (k: string) => MES.format(new Date(`${k}-01T00:00:00Z`)).replace('.', '')
const tramo = (p: { desde: string; hasta: string }) => (p.desde === p.hasta ? mes(p.hasta) : `${mes(p.desde)} – ${mes(p.hasta)}`)

function HojaRentabilidad({ nombre, calc, sim }: { nombre: string; calc: CalculoCartera; sim: Punto[] }) {
  const m = calc.metricas, ref = calc.referencia ?? {}
  const lineas = lineasCartera(nombre, base100(sim, sim[0].fecha), calc.referenciaSerie)
  const anos = Object.keys(m).filter((k) => /^\d{4}$/.test(k)).sort().slice(-10)
  if (m.ytd) anos.push('ytd')
  const plazos = PLAZOS.filter(([v]) => m[v])
  const pers = PERIODOS.map(([n, et]) => ({ et, c: periodos(sim, n), r: calc.referenciaSerie.length ? periodos(calc.referenciaSerie, n) : null })).filter((x) => x.c)
  const tramos = repartoMeses(rendMensuales(sim)), alto = Math.max(1, ...tramos.map((t) => t.n))
  const moviles = lineas.map((l) => ({ ...l, serie: movil(l.serie, 3) })).filter((l) => l.serie.length)
  return (
    <>
      <Bloque titulo="Valor de la cartera, base 100" nota={`desde el ${fecha(sim[0].fecha)}`}>
        <Leyenda lineas={lineas} /><Lineas lineas={lineas} alto={100} />
      </Bloque>
      {anos.length > 0 && (
        <Bloque titulo="Año a año">
          <table className="w-full">
            <thead><tr><th className={th} />{anos.map((a) => <th key={a} className={th}>{a === 'ytd' ? 'Este año' : a}</th>)}</tr></thead>
            <tbody>
              <tr><td className={td}>Cartera</td>{anos.map((a) => <td key={a} className={`${td} ${tono(m[a]?.rentabilidad)}`}>{pct(m[a]?.rentabilidad)}</td>)}</tr>
              <tr><td className={`${td} text-suave`}>Referencia</td>{anos.map((a) => <td key={a} className={`${td} text-suave`}>{pct(ref[a]?.rentabilidad)}</td>)}</tr>
            </tbody>
          </table>
        </Bloque>
      )}
      <Bloque titulo="Métricas por plazo" nota="cartera y referencia">
        <table className="w-full">
          <thead>
            <tr><th className={th} />{plazos.map(([v, t]) => <th key={v} colSpan={2} className={`${th} border-l border-borde text-center!`}>{t}</th>)}</tr>
            <tr><th className={th} />{plazos.map(([v]) => [<th key={v} className={`${th} border-l border-borde`}>Cartera</th>, <th key={`${v}r`} className={`${th} font-medium`}>Ref.</th>])}</tr>
          </thead>
          <tbody>
            {GRUPOS.map(([g, filas]) => [
              <tr key={g}><td colSpan={9} className="estrecha border-b border-regla pt-1.5 text-[7pt] font-bold uppercase text-suave">{g}</td></tr>,
              ...filas.filter(([k]) => plazos.some(([v]) => m[v]?.[k] != null)).map(([k, et, f, conRef]) => (
                <tr key={k}>
                  <td className={td}>{et}</td>
                  {plazos.map(([v]) => [
                    <td key={v} className={`${td} border-l border-borde font-semibold`}>{m[v]?.[k] == null ? '—' : f(m[v][k])}</td>,
                    <td key={`${v}r`} className={`${td} text-suave`}>{conRef && ref[v]?.[k] != null ? f(ref[v][k]) : '—'}</td>,
                  ])}
                </tr>
              )),
            ])}
          </tbody>
        </table>
      </Bloque>
      {pers.length > 0 && (
        <Bloque titulo="Mejores y peores periodos" nota="ventanas móviles de cierre a cierre de mes">
          <table className="w-full">
            <thead><tr>{['Plazo', 'Mejor', 'Cuándo', 'Peor', 'Cuándo', 'Peor ref.', 'En positivo'].map((t, i) => <th key={i} className={th}>{t}</th>)}</tr></thead>
            <tbody>
              {pers.map(({ et, c, r }) => (
                <tr key={et}>
                  <td className={td}>{et}</td>
                  <td className={`${td} font-semibold ${tono(c!.mejor.r)}`}>{pct(c!.mejor.r)}</td><td className={`${td} text-suave`}>{tramo(c!.mejor)}</td>
                  <td className={`${td} font-semibold ${tono(c!.peor.r)}`}>{pct(c!.peor.r)}</td><td className={`${td} text-suave`}>{tramo(c!.peor)}</td>
                  <td className={`${td} text-suave`}>{pct(r?.peor.r)}</td>
                  <td className={`${td} font-semibold`}>{pct(c!.positivos, 0, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Bloque>
      )}
      <div className="grid grid-cols-2 gap-[6mm]">
        <Bloque titulo="Rentabilidad a 3 años, móvil" nota="anualizada">
          {moviles.length ? <Lineas lineas={moviles} ancho={340} alto={100} cero /> : <p className="text-suave">Menos de 3 años de historia.</p>}
        </Bloque>
        <Bloque titulo="Meses buenos y malos" nota={`${tramos.reduce((s, t) => s + t.n, 0)} meses · tramos de 1 punto`}>
          <div className="flex h-[24mm] items-end gap-[1.2mm]" role="img" aria-label="Meses por tramo de rentabilidad">
            {tramos.map((t) => (
              <div key={t.desde} className="flex h-full flex-1 flex-col items-center justify-end">
                <span className="font-mono text-[6.5pt] text-suave">{t.n || ''}</span>
                <span className={t.desde < 0 ? 'w-full bg-baja' : 'w-full bg-sube'} style={{ height: `${(t.n / alto) * 80}%` }} />
              </div>
            ))}
          </div>
          <div className="flex gap-[1.2mm] font-mono text-[6.5pt] text-suave">
            {tramos.map((t) => <span key={t.desde} className="flex-1 text-center">{t.desde > 0 ? `+${t.desde}` : t.desde}</span>)}
          </div>
        </Bloque>
      </div>
    </>
  )
}

const Leyenda = ({ lineas }: { lineas: { nombre: string; color: string }[] }) => (
  <p className="-mt-1 mb-0.5 flex justify-end gap-3 text-[7.5pt]">
    {lineas.map((l) => <span key={l.nombre} className={l.color !== 'suave' ? 'text-acento' : 'text-suave'}>━ {l.nombre}</span>)}
  </p>
)

/** Líneas en SVG (no ECharts: en papel, nítido y sin esperar a que se pinte). Eje x por fecha, años abajo. */
function Lineas({ lineas, alto, ancho = 700, cero = false }: { lineas: { nombre: string; serie: Punto[]; color: string }[]; alto: number; ancho?: number; cero?: boolean }) {
  const izq = 30, abajo = 13
  const t = (f: string) => Date.parse(f)
  const todos = lineas.flatMap((l) => l.serie)
  const t0 = Math.min(...todos.map((p) => t(p.fecha))), t1 = Math.max(...todos.map((p) => t(p.fecha)))
  let mn = Math.min(...todos.map((p) => p.valor)), mx = Math.max(...todos.map((p) => p.valor))
  if (cero) { mn = Math.min(mn, 0); mx = Math.max(mx, 0) }
  const paso = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((p) => (mx - mn) / p <= 5) ?? 1000
  mn = Math.floor(mn / paso) * paso; mx = Math.ceil(mx / paso) * paso
  const X = (f: string) => izq + ((t(f) - t0) / (t1 - t0 || 1)) * (ancho - izq - 4)
  const Y = (v: number) => 4 + (1 - (v - mn) / (mx - mn || 1)) * (alto - abajo - 6)
  const marcas = Array.from({ length: Math.round((mx - mn) / paso) + 1 }, (_, i) => mn + i * paso)
  const a0 = new Date(t0).getUTCFullYear() + 1, a1 = new Date(t1).getUTCFullYear()
  const anos = Array.from({ length: Math.max(0, a1 - a0 + 1) }, (_, i) => a0 + i)
  const salto = Math.ceil(anos.length / (ancho / 55))
  return (
    <svg viewBox={`0 0 ${ancho} ${alto}`} className="w-full" role="img" aria-label={lineas.map((l) => l.nombre).join(' y ')}>
      {marcas.map((v) => (
        <g key={v}>
          <line x1={izq} x2={ancho - 4} y1={Y(v)} y2={Y(v)} className={v === 0 && cero ? 'stroke-texto' : 'stroke-borde'} strokeWidth={0.6} />
          <text x={izq - 4} y={Y(v) + 3} textAnchor="end" className="fill-suave font-mono text-[8px]">{cifra(v, 0)}</text>
        </g>
      ))}
      {anos.filter((_, i) => i % salto === 0).map((a) => (
        <text key={a} x={X(`${a}-01-01`)} y={alto - 2} textAnchor="middle" className="fill-suave font-mono text-[8px]">{a}</text>
      ))}
      {[...lineas].reverse().map((l) => (
        <polyline key={l.nombre} fill="none" strokeWidth={l.color !== 'suave' ? 1.6 : 1.1} className={l.color !== 'suave' ? 'stroke-acento' : 'stroke-gris'}
          points={l.serie.map((p) => `${X(p.fecha).toFixed(1)},${Y(p.valor).toFixed(1)}`).join(' ')} />
      ))}
    </svg>
  )
}

// ------------------------------------------------------------------ hoja 2
const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const p1 = (v: number) => cifra(v, 1)

function HojaFondos({ calc, fondos, coste, expo, divisas }: {
  calc: CalculoCartera; fondos: { fondo: Fondo; peso: number }[]; coste: number | null; expo: Exposicion | null; divisas: Fila[]
}) {
  const matriz = calc.correlacion?.matriz
  return (
    <>
      <Bloque titulo="Fondos">
        <table className="w-full">
          <thead><tr>{['', 'Fondo', 'ISIN', 'Gestora', 'Categoría', 'Gestión', 'Peso', 'TER'].map((t, i) => <th key={i} className={`${th} ${i === 1 || i === 3 || i === 4 ? 'text-left!' : ''}`}>{t}</th>)}</tr></thead>
          <tbody>
            {fondos.map(({ fondo: f, peso }, i) => (
              <tr key={f.isin}>
                <td className={`${td} estrecha font-bold text-suave`}>{LETRAS[i]}</td>
                <td className={`${td} max-w-[62mm] truncate text-left!`}>{f.nombre}</td>
                <td className={`${td} font-mono text-[7pt]`}>{f.isin}</td>
                <td className={`${td} max-w-[30mm] truncate text-left! text-suave`}>{f.gestora ?? '—'}</td>
                <td className={`${td} max-w-[48mm] truncate text-left! text-suave`}>{f.categoria ?? '—'}</td>
                <td className={`${td} text-suave`}>{f.gestion === 'indexada' ? 'Indexada' : f.gestion === 'activa' ? 'Activa' : '—'}</td>
                <td className={`${td} font-semibold`}>{cifra(peso, peso % 1 ? 1 : 0)} %</td>
                <td className={td}>{f.ter == null ? '—' : pct(Number(f.ter) / 100, 2, false)}</td>
              </tr>
            ))}
            <tr><td className={td} /><td className={`${td} text-left! font-semibold`}>Cartera</td><td className={td} colSpan={4} />
              <td className={`${td} font-semibold`}>100 %</td><td className={`${td} font-semibold`}>{coste == null ? '—' : pct(coste / 100, 2, false)}</td></tr>
          </tbody>
        </table>
      </Bloque>
      {expo ? (
        <>
          <Fila titulo="Cartera" nota="% de la cartera" plantilla="1.15fr 0.75fr 1fr 1.25fr">
            <div><Sub>Reparto de activos</Sub><Activos expo={expo} /></div>
            <div><Sub>Divisa</Sub><Barras filas={divisas.filter(([, v]) => v >= 0.5)} /></div>
            <div><Sub>Mayores posiciones</Sub><Cifras filas={[...expo.acciones, ...expo.otras].sort((a, b) => b.peso - a.peso).slice(0, 5).map((p) => [p.nombre, `${cifra(p.peso, 2)} %`])} /></div>
            <div><Sub>Correlación · {calc.correlacion ? `${Math.round(calc.correlacion.semanas / 52)} años` : '—'}</Sub>{matriz ? <Triangulo matriz={matriz} /> : <p className="text-suave">—</p>}</div>
          </Fila>
          {expo.rv >= 0.5 && (
            <Fila titulo="Renta variable" nota="% de las acciones" plantilla="1fr 1fr 0.85fr 0.85fr">
              <div><Sub>Sectores</Sub><Grupos grupos={expo.sectores} /></div>
              <div><Sub>Regiones</Sub><Grupos grupos={expo.regiones} /><Sub>Mercados</Sub><Barras filas={expo.mercados} /></div>
              <div><Sub>Estilo</Sub><Caja valores={expo.estiloRv} filas={['Grande', 'Mediana', 'Pequeña']} cols={['Valor', 'Mixto', 'Crec.']} />
                <Sub>Capitalización</Sub><Barras filas={expo.capitalizacion} /></div>
              <div><Sub>Cifras medias</Sub><Cifras filas={cifrasDe(expo.estadisticasRv)} /></div>
            </Fila>
          )}
          {expo.calidad.length > 0 && (
            <Fila titulo="Renta fija" nota="% de los bonos" plantilla="1fr 1fr 0.85fr 0.85fr">
              <div><Sub>Calidad crediticia</Sub><Barras filas={expo.calidad} /></div>
              <div><Sub>Tipo</Sub><Barras filas={expo.sectoresRf} /></div>
              <div><Sub>Estilo · calidad × tipos</Sub><Caja valores={expo.estiloRf} filas={['Alta', 'Media', 'Baja']} cols={['Baja', 'Media', 'Alta']} /></div>
              <div><Sub>Cifras medias</Sub><Cifras filas={cifrasDe(expo.estadisticasRf)} /></div>
            </Fila>
          )}
        </>
      ) : <p className="text-suave">Sin composición de los fondos.</p>}
    </>
  )
}

const Fila = ({ titulo, nota, plantilla, children }: { titulo: string; nota: string; plantilla: string; children: React.ReactNode }) => (
  <Bloque titulo={titulo} nota={nota}><div className="grid gap-[5mm]" style={{ gridTemplateColumns: plantilla }}>{children}</div></Bloque>
)
const cifrasDe = (cs: Exposicion['estadisticasRv']): [string, string][] =>
  cs.filter(([, v]) => v != null).map(([n, v, u]) => [n, u === '%' ? `${cifra(v, 1)} %` : u ? `${cifra(v, 1)} ${u}` : cifra(v, 1)])

function Activos({ expo }: { expo: Exposicion }) {
  return (
    <table className="w-full text-[7.4pt]">
      <tbody>{expo.activos.map(([n, v]) => <tr key={n}><td className={td}>{n}</td><td className={`${td} font-semibold`}>{p1(v)}</td></tr>)}</tbody>
    </table>
  )
}
function Barras({ filas }: { filas: Fila[] }) {
  const mx = Math.max(1, ...filas.map(([, v]) => v))
  return (
    <div>{filas.map(([n, v]) => (
      <div key={n} className="grid grid-cols-[minmax(0,1fr)_11mm_9mm] items-center gap-[1.5mm] border-b border-borde py-[0.15mm] text-[7.3pt]">
        <span className="truncate">{n}</span>
        <span className="relative h-[2.2mm] bg-borde/70"><i className="absolute inset-y-0 left-0 bg-acento" style={{ width: `${Math.max(0, v / mx) * 100}%` }} /></span>
        <span className="text-right tabular">{p1(v)}</span>
      </div>
    ))}</div>
  )
}
function Grupos({ grupos }: { grupos: { nombre: string; pct: number; filas: Fila[] }[] }) {
  return <>{grupos.filter((g) => g.pct >= 0.05).map((g) => (
    <div key={g.nombre}>
      <h4 className="estrecha mt-1 flex justify-between border-b border-regla text-[7pt] font-bold uppercase text-suave"><span>{g.nombre}</span><span className="tabular">{p1(g.pct)} %</span></h4>
      <Barras filas={g.filas} />
    </div>
  ))}</>
}
const Cifras = ({ filas }: { filas: [string, string][] }) => (
  <div>{filas.map(([n, v]) => (
    <div key={n} className="flex justify-between gap-2 border-b border-borde py-[0.35mm] text-[7.4pt]"><span className="truncate">{n}</span><b className="shrink-0 tabular">{v}</b></div>
  ))}</div>
)
function Caja({ valores, filas, cols }: { valores: Record<string, number>; filas: string[]; cols: string[] }) {
  if (!Object.keys(valores).length) return <p className="text-suave">—</p>
  return (
    <div className="grid w-fit grid-cols-[auto_repeat(3,7.5mm)] gap-[0.6mm] text-[6.8pt]">
      <span />{cols.map((c) => <span key={`c${c}`} className="text-center text-suave">{c}</span>)}
      {filas.map((f, i) => [
        <span key={`f${f}`} className="self-center pr-1 text-right text-suave">{f}</span>,
        ...cols.map((c, j) => {
          const v = valores[String(i * 3 + j + 1)] ?? 0
          return <span key={`${f}${c}`} className="flex h-[7.5mm] items-center justify-center font-mono tabular"
            style={{ background: `color-mix(in srgb, var(--color-acento) ${Math.min(v / 50, 1) * 75}%, color-mix(in srgb, var(--color-borde) 40%, transparent))`, color: v >= 36 ? 'var(--color-sobre-acento)' : undefined }}>{Math.round(v)}</span>
        }),
      ])}
    </div>
  )
}
/** Correlaciones entre fondos, solo el triángulo de abajo: cada pareja una vez. Letras de la tabla de fondos. */
function Triangulo({ matriz }: { matriz: (number | null)[][] }) {
  const n = matriz.length
  return (
    <table className="w-full text-[6.6pt]">
      <thead><tr><th />{matriz.slice(0, -1).map((_, j) => <th key={j} className="estrecha text-center font-semibold text-suave">{LETRAS[j]}</th>)}</tr></thead>
      <tbody>
        {matriz.slice(1).map((fila, k) => (
          <tr key={k}>
            <td className="estrecha pr-1 font-bold">{LETRAS[k + 1]}</td>
            {fila.slice(0, n - 1).map((v, j) => j <= k ? (
              <td key={j} className="border-b border-borde px-[0.3mm] py-[0.5mm] text-center tabular"
                style={v == null ? undefined : { background: `color-mix(in srgb, var(--color-acento) ${Math.max(0, v) * 70}%, transparent)`, color: v > 0.6 ? 'var(--color-sobre-acento)' : undefined }}>
                {v == null ? '—' : cifra(v, 2)}
              </td>
            ) : <td key={j} />)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
