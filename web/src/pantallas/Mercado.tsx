import { useEffect, useState } from 'react'
import { cifra, fecha, pct } from '../calculo/formato'
import { mercado, type Mercado as Datos } from '../datos/consultas'
import Cargando from '../componentes/Cargando'
import Fallo from '../componentes/Fallo'

type Fila = Datos['indices'][number]
const tono = (v: number | null | undefined) => (v == null ? 'text-suave' : v >= 0 ? 'text-sube' : 'text-baja')
/** Índices que no son bolsa (van en la segunda tabla). */
const OTROS = new Set(['bbg-euro-agg', 'euro-govt', 'euro-corp', 'bbg-global-agg', 'global-govt', 'global-corp-h', 'global-hy-h', 'iboxx-eur-hy', 'em-bond-h', 'bbg-commodity', 'mineras-oro'])
const NOMBRE_DIVISA: Record<string, string> = { USD: 'dólar', GBP: 'libra', JPY: 'yen', CHF: 'franco', SEK: 'corona sueca', NOK: 'corona noruega', AUD: 'dólar australiano', HKD: 'dólar de Hong Kong', SGD: 'dólar de Singapur' }
/** Pares de categorías value/growth de la tarjeta de estilo. */
const ESTILO = [['Global', 'Global'], ['EE. UU.', 'US'], ['Europa', 'Europe']] as const
/** Categorías de renta fija de la tarjeta de tipos, de menos a más riesgo. */
const TIPOS = [['Euro corto plazo', 'EUR Diversified Bond - Short Term'], ['Deuda pública euro', 'EUR Government Bond'], ['Corporativa euro', 'EUR Corporate Bond'],
  ['High yield euro', 'EUR High Yield Bond'], ['Emergentes cubierta', 'Global Emerging Markets Bond - EUR Hedged']] as const

/** Mercado: el año en grande (divisa, estilo, tipos), los índices, la liga de categorías y los flujos. Todo de `fondos.mercado()`. */
export default function Mercado() {
  const [d, setD] = useState<Datos | Error | null>(null)
  useEffect(() => { mercado().then(setD, (e: Error) => setD(e)) }, [])
  if (d instanceof Error) return <Fallo>No se ha podido leer el mercado: {d.message}</Fallo>
  if (!d) return <Cargando pagina />

  const ind = new Map(d.indices.map((i) => [i.id, i]))
  const r1a = (id: string) => ind.get(id)?.r1a ?? null
  const cat = new Map(d.liga.map((l) => [l.categoria, l]))
  const tir = new Map(d.tir.map((t) => [t.categoria, t]))
  const usd = d.divisas.find((x) => x.divisa === 'USD')
  // por_eur sube = el euro se aprecia
  const euro = (x: Datos['divisas'][number]) => x.hoy / x.antes - 1
  const estr = d.estr && d.estr.hace ? d.estr.hoy / d.estr.hace - 1 : null
  const estilo = ESTILO.flatMap(([n, p]) => [[`${n} value`, cat.get(`${p} Large-Cap Value Equity`)?.r1a ?? null, 'bg-serie2'], [`${n} growth`, cat.get(`${p} Large-Cap Growth Equity`)?.r1a ?? null, 'bg-serie1']] as const)
  const tipos = TIPOS.map(([n, c]) => [n, tir.get(c)] as const).filter(([, t]) => t)
  const maxTir = Math.max(...tipos.map(([, t]) => t!.tir), 1)
  const liga = d.liga.filter((l) => l.r1a != null)
  const puesto = new Map(liga.map((l, i) => [l.categoria, i + 1]))
  const tuyas = liga.filter((l) => l.tuya)
  // shortcut: sin flujos por categoría hasta que `metrica` tenga flujo a 3m; entonces se suma en fondos.mercado() y va debajo de la liga

  return (
    <div className="space-y-9">
      <div>
        <h1>Mercado</h1>
        <p className="mt-1 text-[13px] text-suave">Rentabilidades en euros, con el fondo indexado que representa a cada índice (con sus gastos) y la mediana de los fondos de cada categoría · divisas del BCE del {fecha(usd?.fecha)}</p>
      </div>

      <section aria-labelledby="t-ano" className="space-y-4">
        <Titulo id="t-ano" texto="Últimos 12 meses" />
        <div className="grid grid-cols-2 gap-px border border-borde bg-borde lg:grid-cols-4">
          <Cifra etiqueta="Bolsa mundial (MSCI World)" v={pct(r1a('msci-world'))} clase={tono(r1a('msci-world'))} pie={`cubierta a euros, ${pct(r1a('msci-world-h'))}`} />
          <Cifra etiqueta="Bonos en euros (Euro Aggregate)" v={pct(r1a('bbg-euro-agg'))} clase={tono(r1a('bbg-euro-agg'))} pie={`3 años, ${pct(ind.get('bbg-euro-agg')?.r3a)} al año`} />
          <Cifra etiqueta="Liquidez (€STR)" v={pct(estr, 1, false)} pie={`lo que ha dado en el año, a ${fecha(d.estr?.fecha)}`} />
          {usd && <Cifra etiqueta="Euro frente al dólar" v={pct(euro(usd))} clase={tono(euro(usd))} pie={`de ${cifra(usd.antes, 4)} a ${cifra(usd.hoy, 4)} dólares`} />}
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Tarjeta titulo="Divisa: con y sin cobertura" pie="Misma bolsa, con y sin cubrir el dólar. 1 año.">
            <Barras filas={[['MSCI World', r1a('msci-world'), 'bg-serie1'], ['cubierto', r1a('msci-world-h'), 'bg-serie4'], ['S&P 500', r1a('sp500'), 'bg-serie1'], ['cubierto', r1a('sp500-h'), 'bg-serie4']]} />
            <p className="border-t border-borde pt-2 text-[13px]">Euro en el año:{' '}
              {d.divisas.filter((x) => NOMBRE_DIVISA[x.divisa]).map((x, i) => <span key={x.divisa}>{i ? ' · ' : ''}<span className={tono(euro(x))}>{pct(euro(x))}</span> {NOMBRE_DIVISA[x.divisa]}</span>)}
            </p>
          </Tarjeta>
          <Tarjeta titulo="Estilo: value frente a growth" pie="Mediana de los fondos de cada categoría. 1 año.">
            <Barras filas={estilo} />
            <p className="border-t border-borde pt-2 text-[13px]">Pequeñas compañías: MSCI World Small Cap <span className={tono(r1a('msci-world-small'))}>{pct(r1a('msci-world-small'))}</span>, frente a <span className={tono(r1a('msci-world'))}>{pct(r1a('msci-world'))}</span> del MSCI World.</p>
          </Tarjeta>
          <Tarjeta titulo="Tipos: lo que paga hoy la renta fija" pie="TIR mediana de la cartera de los fondos, antes de gastos, y su duración en años.">
            <div className="grid grid-cols-[9.5rem_minmax(0,1fr)_5.5rem] items-center gap-x-2.5 gap-y-1.5 text-[13px]">
              {estr != null && <Barra nombre="€STR (último año)" ancho={estr * 100 / maxTir} color="bg-serie4" texto={pct(estr, 1, false)} />}
              {tipos.map(([n, t]) => <Barra key={n} nombre={n} ancho={t!.tir / maxTir} color="bg-serie1" texto={`${cifra(t!.tir, 1)} % · ${cifra(t!.duracion, 1)} a`} />)}
            </div>
          </Tarjeta>
        </div>
      </section>

      <section aria-labelledby="t-indices" className="space-y-3">
        <Titulo id="t-indices" texto="Índices" nota="Año natural, 12 meses y 3 años (anual)" />
        <div className="grid gap-6 lg:grid-cols-2">
          <TablaIndices titulo="Bolsa" filas={d.indices.filter((i) => !OTROS.has(i.id))} />
          <TablaIndices titulo="Renta fija y materias primas" filas={d.indices.filter((i) => OTROS.has(i.id))} />
        </div>
      </section>

      <section aria-labelledby="t-liga" className="space-y-3">
        <Titulo id="t-liga" texto="Liga de categorías" nota="Mediana de la categoría · 15 fondos o más · año natural, 12 meses y 3 años (anual) · ordenada a 1 año" />
        <div className="grid gap-6 lg:grid-cols-2">
          <TablaLiga titulo="Arriba" filas={liga.slice(0, 10)} puesto={puesto} />
          <TablaLiga titulo="Abajo" filas={liga.slice(-10).reverse()} puesto={puesto} />
        </div>
        {tuyas.length > 0 && <TablaLiga titulo="Tus ligas" filas={tuyas} puesto={puesto} total={liga.length} />}
        <p className="text-[12px] text-suave"><span className="inline-block size-2.5 border border-once bg-tuyo align-[-1px]" /> En amarillo, categorías con fondos de tus carteras.</p>
      </section>

    </div>
  )
}

const Titulo = ({ id, texto, nota }: { id: string; texto: string; nota?: string }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-texto pb-1">
    <h2 id={id} className="estrecha text-[22px] font-extrabold uppercase leading-tight">{texto}</h2>
    {nota && <span className="text-[12px] text-suave">{nota}</span>}
  </div>
)

const Cifra = ({ etiqueta, v, clase = '', pie }: { etiqueta: string; v: string; clase?: string; pie: string }) => (
  <div className="bg-panel px-4 py-3">
    <div className="text-[12px] text-suave">{etiqueta}</div>
    <div className={`cifra text-[34px] leading-tight ${clase}`}>{v}</div>
    <div className="text-[12px] text-suave">{pie}</div>
  </div>
)

const Tarjeta = ({ titulo, pie, children }: { titulo: string; pie: string; children: React.ReactNode }) => (
  <article className="flex flex-col gap-2.5 rounded-lg border border-borde bg-panel p-4">
    <h3 className="estrecha text-[17px] font-bold uppercase tracking-wide">{titulo}</h3>
    <p className="text-[13px] text-suave">{pie}</p>
    {children}
  </article>
)

/** Barras horizontales de rentabilidad, escaladas a la mayor del grupo. */
function Barras({ filas }: { filas: readonly (readonly [string, number | null, string])[] }) {
  const max = Math.max(...filas.map(([, v]) => Math.abs(v ?? 0)), 0.01)
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)_3.75rem] items-center gap-x-2.5 gap-y-1.5 text-[13px]">
      {filas.map(([n, v, c], i) => <Barra key={i} nombre={n} ancho={Math.max(v ?? 0, 0) / max} color={c} texto={pct(v)} />)}
    </div>
  )
}

const Barra = ({ nombre, ancho, color, texto }: { nombre: string; ancho: number; color: string; texto: string }) => (
  <>
    <span className="truncate">{nombre}</span>
    <span className="h-2.5 bg-borde"><span className={`block h-2.5 ${color}`} style={{ width: `${Math.min(ancho, 1) * 100}%` }} /></span>
    <span className="tabular text-right">{texto}</span>
  </>
)

const th = 'estrecha px-2.5 py-1.5 text-right text-[12px] font-bold uppercase tracking-wider text-suave'
const td = 'tabular border-t border-borde px-2.5 py-1.5 text-right'

function TablaIndices({ titulo, filas }: { titulo: string; filas: Fila[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full whitespace-nowrap">
        <thead><tr><th className={`${th} text-left!`}>{titulo}</th><th className={th}>Año</th><th className={th}>1 año</th><th className={th}>3 años</th></tr></thead>
        <tbody>{filas.map((i) => (
          <tr key={i.id}><td className={`${td} text-left!`}>{i.nombre}</td>
            {[i.ytd, i.r1a, i.r3a].map((v, k) => <td key={k} className={`${td} ${tono(v)}`}>{pct(v)}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  )
}

/** Al pulsar una categoría, el Screener abre filtrado por ella (sus filtros de tipo y grupo se quitan para no chocar). */
const verEnScreener = (categoria: string) => {
  let g: { filtros?: Record<string, unknown> } = {}
  try { g = JSON.parse(sessionStorage.getItem('screener') ?? '{}') } catch { /* sin guardado: se empieza de cero */ }
  const filtros: Record<string, unknown> = { ...g.filtros, categoria }
  delete filtros.tipo
  delete filtros.grupo
  sessionStorage.setItem('screener', JSON.stringify({ ...g, filtros }))
}

function TablaLiga({ titulo, filas, puesto, total }: { titulo: string; filas: Datos['liga']; puesto: Map<string, number>; total?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full whitespace-nowrap">
        <thead><tr><th className={`${th} text-left!`}>#</th><th className={`${th} text-left!`}>{titulo}</th><th className={th}>Fondos</th><th className={th}>Año</th><th className={th}>1 año</th><th className={th}>3 años</th></tr></thead>
        <tbody>{filas.map((l) => (
          <tr key={l.categoria}>
            <td className={`${td} cifra text-left!`}>{total ? `${puesto.get(l.categoria)} de ${total}` : puesto.get(l.categoria)}</td>
            <td className={`${td} text-left! ${l.tuya ? 'bg-tuyo' : ''}`}><a href="#/screener" onClick={() => verEnScreener(l.categoria)} className="hover:text-acento">{l.categoria}</a></td>
            <td className={`${td} text-suave`}>{l.n}</td>
            <td className={td}>{pct(l.ytd)}</td>
            <td className={`${td} ${tono(l.r1a)}`}>{pct(l.r1a)}</td>
            <td className={td}>{pct(l.r3a)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}
