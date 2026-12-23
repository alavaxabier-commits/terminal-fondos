import { useEffect, useMemo, useState } from 'react'
import { cifra, fecha, pct } from '../calculo/formato'
import { tintas } from '../calculo/jornada'
import { alternar, cifrasIndice, tramoSemanas, type Cifras, type Elegido } from '../calculo/mercado'
import { refSemanal, ventaja } from '../calculo/series'
import { carteras, mercado, type Mercado as Datos } from '../datos/consultas'
import Cargando from '../componentes/Cargando'
import Fallo from '../componentes/Fallo'
import Grafico from '../componentes/Grafico'
import { MiniTarjeta } from '../componentes/TarjetaCartera'

/** id del índice; nombre en la tabla; corto, en el gráfico si el de la tabla no se entiende solo; sector, su código en Morningstar;
 *  tir, la categoría de la que salen TIR y duración. */
type Fila = { id: string; nombre: string; corto?: string; sector?: string; tir?: string }
type Grupo = { titulo?: string; filas: Fila[] }
const ZONAS: Grupo[] = [
  { titulo: 'Sin cubrir la divisa', filas: [
    { id: 'msci-world', nombre: 'Mundo' }, { id: 'sp500', nombre: 'EE. UU.' }, { id: 'nasdaq100', nombre: 'Nasdaq 100' }, { id: 'msci-europe', nombre: 'Europa' },
    { id: 'msci-emu', nombre: 'Zona euro' }, { id: 'ibex35', nombre: 'España' }, { id: 'msci-japan', nombre: 'Japón' }, { id: 'msci-pacific-xj', nombre: 'Pacífico', corto: 'Pacífico sin Japón' },
    { id: 'msci-em', nombre: 'Emergentes' }, { id: 'msci-china', nombre: 'China' }] },
  { titulo: 'Cubierta a euros', filas: [{ id: 'msci-world-h', nombre: 'Mundo', corto: 'Mundo cubierto' }, { id: 'sp500-h', nombre: 'EE. UU.', corto: 'EE. UU. cubierto' }] },
  { titulo: 'Pequeñas compañías', filas: [{ id: 'msci-world-small', nombre: 'Mundo', corto: 'Pequeñas, mundo' }, { id: 'msci-europe-small', nombre: 'Europa', corto: 'Pequeñas, Europa' }] },
]
const SECTORES: Fila[] = [
  { id: 'msci-world-tec', nombre: 'Tecnología', sector: '311' }, { id: 'msci-world-fin', nombre: 'Financieras', sector: '103' }, { id: 'msci-world-ind', nombre: 'Industria', sector: '310' },
  { id: 'msci-world-salud', nombre: 'Salud', sector: '206' }, { id: 'msci-world-ciclico', nombre: 'Consumo cíclico', sector: '102' }, { id: 'msci-world-com', nombre: 'Comunicación', sector: '308' },
  { id: 'msci-world-basico', nombre: 'Consumo básico', sector: '205' }, { id: 'msci-world-energia', nombre: 'Energía', sector: '309' }, { id: 'msci-world-mat', nombre: 'Materiales', sector: '101' },
  { id: 'msci-world-electricas', nombre: 'Eléctricas', sector: '207' }, { id: 'inmobiliario', nombre: 'Inmobiliario', sector: '104' },
]
/** Sin índice propio: la mediana de los fondos de su categoría, que no tiene serie. */
const ESTILO: Fila[] = [{ id: 'Global Large-Cap Value Equity', nombre: 'Value' }, { id: 'Global Large-Cap Growth Equity', nombre: 'Growth' }]
const MATERIAS: Fila[] = [{ id: 'bbg-commodity', nombre: 'Todas', corto: 'Materias primas' }, { id: 'mineras-oro', nombre: 'Mineras de oro' }]
const RENTA_FIJA: Grupo[] = [
  { titulo: 'En euros', filas: [
    { id: 'estr', nombre: 'Liquidez (€STR)' }, { id: 'euro-govt', nombre: 'Deuda pública', corto: 'Deuda pública euro', tir: 'EUR Government Bond' }, { id: 'bbg-euro-agg', nombre: 'Aggregate', corto: 'Bonos en euros', tir: 'EUR Diversified Bond' },
    { id: 'euro-corp', nombre: 'Empresas', corto: 'Empresas euro', tir: 'EUR Corporate Bond' }, { id: 'iboxx-eur-hy', nombre: 'High yield', corto: 'High yield euro', tir: 'EUR High Yield Bond' }] },
  { titulo: 'Global, cubierta a euros', filas: [
    { id: 'global-govt', nombre: 'Deuda pública', corto: 'Deuda pública global', tir: 'Global Government Bond - EUR Hedged' }, { id: 'bbg-global-agg', nombre: 'Aggregate', corto: 'Bonos globales', tir: 'Global Diversified Bond - EUR Hedged' },
    { id: 'global-corp-h', nombre: 'Empresas', corto: 'Empresas global', tir: 'Global Corporate Bond - EUR Hedged' }, { id: 'global-hy-h', nombre: 'High yield', corto: 'High yield global', tir: 'Global High Yield Bond - EUR Hedged' },
    { id: 'em-bond-h', nombre: 'Emergentes', corto: 'Deuda emergente', tir: 'Global Emerging Markets Bond - EUR Hedged' }] },
]
const DIVISAS: Grupo = { titulo: 'Divisas frente al euro', filas: [{ id: 'USD', nombre: 'Dólar' }, { id: 'GBP', nombre: 'Libra' }, { id: 'JPY', nombre: 'Yen' }, { id: 'CHF', nombre: 'Franco suizo' }] }
const NOMBRES = new Map([...ZONAS, ...RENTA_FIJA, DIVISAS, { filas: SECTORES }, { filas: MATERIAS }].flatMap((g) => g.filas).map((f) => [f.id, f.corto ?? f.nombre]))
const BONOS = new Set(RENTA_FIJA.flatMap((g) => g.filas.map((f) => f.id)))

type Clave = keyof Cifras | 'ytd'
/** tope: con cuánto llega el color a su máximo; en los bonos y las divisas, con un tercio. */
type Columna = { k: Clave; texto: string; tope: number; movil?: boolean }
const COLUMNAS = (ano: string): Columna[] => [{ k: 'm1', texto: '1 mes', tope: 0.06 }, { k: 'm3', texto: '3 meses', tope: 0.12, movil: true }, { k: 'ytd', texto: ano, tope: 0.25 },
  { k: 'a1', texto: '1 año', tope: 0.25, movil: true }, { k: 'a3', texto: '3 años', tope: 0.2, movil: true }, { k: 'caida', texto: 'Caída', tope: 0.2, movil: true }]
const PLAZOS = [['3 meses', 13], ['1 año', 52], ['3 años', 156]] as const
const MUNDO = 'msci-world'

const cifraSola = (v: number | null | undefined, signo = true) => {
  if (v == null) return '—'
  const x = Math.round(v * 1000) / 1000 || 0 // sin «-0,0» ni «+0,0»
  return pct(x, 1, signo && x !== 0).replace(/\s*%/, '')
}
const tinte = (v: number | null | undefined, tope: number) => (v == null ? undefined
  : { background: `color-mix(in srgb, var(--color-${v >= 0 ? 'sube' : 'baja'}) ${Math.round(Math.min(1, Math.abs(v) / tope) * 34)}%, var(--color-panel))` })

/** Mercado: cada zona, sector, bono y divisa en varios plazos; al pulsar uno, entra en el gráfico. Todo de `fondos.mercado()`. */
export default function Mercado() {
  const [d, setD] = useState<Datos | Error | null>(null)
  const [tinta, setTinta] = useState<Map<number, string>>(new Map())
  const [elegidos, setElegidos] = useState<Elegido[]>(() => [MUNDO, 'msci-em', 'USD', 'bbg-euro-agg', 'bbg-commodity'].reduce<Elegido[]>(alternar, []))
  const [semanas, setSemanas] = useState<number>(52)
  const [frente, setFrente] = useState(false)
  useEffect(() => {
    mercado().then(setD, (e: Error) => setD(e))
    carteras().then((cs) => setTinta(tintas(cs.map((c) => c.id)))).catch((e: Error) => setD(e))
  }, [])

  const datos = d instanceof Error ? null : d
  const cifras = useMemo(() => new Map<string, Partial<Record<Clave, number | null>>>([
    ...(datos?.indices ?? []).map((i) => [i.id, { ...cifrasIndice(i.serie), ytd: i.ytd }] as const),
    ...(datos?.liga ?? []).map((l) => [l.categoria, { ytd: l.ytd, a1: l.r1a, a3: l.r3a }] as const),
  ]), [datos])
  const lineas = useMemo(() => {
    const puntos = (id: string) => refSemanal(new Map(tramoSemanas(datos?.indices.find((i) => i.id === id)?.serie ?? [], semanas)))
    const mundo = puntos(MUNDO)
    return elegidos.filter((e) => !(frente && e.id === MUNDO)).map((e) => {
      const s = puntos(e.id)
      return { nombre: NOMBRES.get(e.id)!, color: e.color, serie: frente ? ventaja(s, mundo) : s.map((p) => ({ ...p, valor: (p.valor / s[0].valor - 1) * 100 })) }
    }).filter((l) => l.serie.length)
  }, [datos, elegidos, semanas, frente])

  if (d instanceof Error) return <Fallo>No se ha podido leer el mercado: {d.message}</Fallo>
  if (!datos) return <Cargando pagina />

  const tir = new Map(datos.tir.map((t) => [t.categoria, t]))
  const tuyas = datos.liga.filter((l) => l.carteras.length)
  const matriz = { cifras, elegidos, elegir: (id: string) => setElegidos((e) => alternar(e, id)), columnas: COLUMNAS(datos.fecha.slice(0, 4)) }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h1 className="text-lg!">Mercado</h1>
        <p className="text-xs text-suave">En euros, a {fecha(datos.fecha)} · índices sin gastos · 3 años, al año · caída, desde el máximo de 3 años</p>
      </div>

      <div className="grid gap-2.5 lg:grid-cols-3">
        <Matriz titulo="Zonas" nota="%" grupos={ZONAS} {...matriz} />
        <Matriz titulo="Sectores" nota="% · al lado, lo que pesan en la bolsa mundial" pesos={datos.sectores}
          grupos={[{ filas: SECTORES }, { titulo: 'Estilo: mediana de los fondos de grandes compañías', filas: ESTILO }, { titulo: 'Materias primas', filas: MATERIAS }]} {...matriz} />
        <Matriz titulo="Renta fija y divisas" nota="% · duración en años" grupos={[...RENTA_FIJA, DIVISAS]} tir={tir} {...matriz} columnas={matriz.columnas.filter((c) => c.k !== 'm3' && c.k !== 'caida')} />
      </div>

      <div className="grid gap-2.5 lg:grid-cols-[minmax(0,1fr)_33.75rem]">
        <section aria-labelledby="t-grafico" className="panel flex min-w-0 flex-col p-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h2 id="t-grafico" className="min-w-0 text-base font-bold">Evolución <span className="text-xs font-normal text-suave">{frente ? '% de más o de menos que la bolsa mundial' : '% acumulado · pulsa un índice para ponerlo o quitarlo'}</span></h2>
            <div className="ml-auto flex flex-wrap gap-2">
              <button type="button" onClick={() => setFrente((x) => !x)} aria-pressed={frente}
                className={`casillas min-h-6 px-3 py-0.5 text-xs ${frente ? 'bg-acento! text-sobre-acento' : 'text-suave hover:text-texto'}`}>Frente a la bolsa mundial</button>
              <div role="group" aria-label="Plazo" className="flex casillas text-xs">
                {PLAZOS.map(([t, n]) => <button key={n} type="button" onClick={() => setSemanas(n)} aria-pressed={semanas === n}
                  className={`min-h-6 px-3 py-0.5 ${semanas === n ? 'bg-acento text-sobre-acento' : 'text-suave hover:text-texto'}`}>{t}</button>)}
              </div>
            </div>
          </div>
          {lineas.length ? <Grafico lineas={lineas} alFinal alto="h-72 lg:h-[21.5rem]" />
            : <p className="flex min-h-72 items-center justify-center text-sm text-suave">Pulsa un índice en las tablas de arriba para verlo aquí.</p>}
        </section>
        <TusCategorias filas={tuyas} tinta={tinta} ano={datos.fecha.slice(0, 4)} />
      </div>
    </div>
  )
}

function Matriz({ titulo, nota, grupos, columnas, cifras, elegidos, elegir, tir, pesos }: {
  titulo: string; nota: string; grupos: Grupo[]; columnas: Columna[]; cifras: Map<string, Partial<Record<Clave, number | null>>>
  elegidos: Elegido[]; elegir: (id: string) => void; tir?: Map<string, Datos['tir'][number]>; pesos?: Datos['sectores']
}) {
  const celda = 'border-l-2 border-panel px-0 text-center', oculta = (c: Columna) => (c.movil ? '' : 'max-sm:hidden')
  return (
    <section aria-label={titulo} className="panel min-w-0 p-4">
      <h2 className="text-base font-bold">{titulo} <span className="text-xs font-normal text-suave">{nota}</span></h2>
      <table className="tabular mt-1 w-full table-fixed text-sm">
        <thead className="text-xs text-suave">
          <tr className="h-6"><th className="w-[33%] p-0 text-left font-normal max-sm:w-[42%]"><span className="sr-only">Índice</span></th>
            {columnas.map((c) => <th key={c.k} className={`px-0 text-center font-normal whitespace-nowrap ${oculta(c)}`}>{c.texto}</th>)}
            {tir && <><th className="text-center font-normal">TIR</th><th className="text-center font-normal">Durac.</th></>}</tr>
        </thead>
        {grupos.map((g, i) => (
          <tbody key={i}>
            {g.titulo && <tr className="h-6"><th scope="rowgroup" className="p-0 text-left align-bottom whitespace-nowrap text-xs font-normal text-suave">{g.titulo}</th></tr>}
            {g.filas.map((f) => {
              const c = cifras.get(f.id), e = elegidos.find((x) => x.id === f.id), t = f.tir ? tir?.get(f.tir) : null, peso = f.sector ? pesos?.[f.sector] : null
              const nombre = <><span className="truncate">{f.nombre}</span>{peso != null && <span className="ml-auto pr-2 text-xs text-suave" title="Lo que pesa en la bolsa mundial, %">{cifra(peso, 0)}</span>}</>
              return (
                <tr key={f.id} className="h-[25px] border-t border-borde">
                  <th scope="row" className="p-0 text-left font-normal">
                    {NOMBRES.has(f.id) && c ? <button type="button" onClick={() => elegir(f.id)} aria-pressed={!!e} title={e ? 'Quitar del gráfico' : 'Ver en el gráfico'} className={`flex min-h-6 w-full items-center gap-1.5 text-left hover:text-acento hover:underline ${e ? 'font-bold' : ''}`}>
                      {e && <i aria-hidden className="h-1 w-3 shrink-0" style={{ background: `var(--color-${e.color})` }} />}{nombre}</button> : <span className="flex items-center">{nombre}</span>}
                  </th>
                  {columnas.map((x) => <td key={x.k} className={`${celda} ${oculta(x)} ${c?.[x.k] == null ? 'text-suave' : ''}`} style={tinte(c?.[x.k], x.tope * (BONOS.has(f.id) ? 0.35 : 1))}>{cifraSola(c?.[x.k], x.k !== 'caida')}</td>)}
                  {tir && <><td className={`${celda} font-bold`}>{t && cifra(t.tir, 1)}</td><td className={celda}>{t?.duracion != null && cifra(t.duracion, 1)}</td></>}
                </tr>
              )
            })}
          </tbody>
        ))}
      </table>
    </section>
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

function TusCategorias({ filas, tinta, ano }: { filas: Datos['liga']; tinta: Map<number, string>; ano: string }) {
  return (
    <section aria-labelledby="t-tuyas" className="panel min-w-0 p-4">
      <h2 id="t-tuyas" className="text-base font-bold">Tus categorías <span className="text-xs font-normal text-suave">%, mediana de sus fondos · de más a menos a 1 año</span></h2>
      {!filas.length ? <p className="mt-2 text-sm text-suave">Cuando tengas fondos en una cartera, aquí verás cómo van sus categorías.</p> : (
        <table className="tabular mt-1 w-full table-fixed text-sm">
          <thead className="text-xs text-suave"><tr className="h-6"><th className="text-left font-normal">Categoría</th><th className="w-[7.5rem] text-left font-normal max-sm:w-20">En tus carteras</th>
            <th className="w-14 text-right font-normal max-sm:hidden">{ano}</th><th className="w-14 text-right font-normal">1 año</th><th className="w-14 text-right font-normal">3 años</th></tr></thead>
          <tbody>{filas.map((l) => (
            <tr key={l.categoria} className="h-7 border-t border-borde">
              <th scope="row" className="truncate pr-2 text-left font-normal"><a href="#/screener" onClick={() => verEnScreener(l.categoria)} title={`${l.categoria}: ver sus ${l.n} fondos en el Screener`} className="hover:text-acento">{l.categoria}</a></th>
              <td><span className="flex flex-wrap gap-x-2 text-xs">{l.carteras.map((c) => <span key={c.id} className="flex items-center gap-1"><MiniTarjeta tinta={tinta.get(c.id)} nombre={c.nombre} />{cifra(c.peso, 0)}</span>)}</span></td>
              <td className="pr-1.5 text-right max-sm:hidden">{cifraSola(l.ytd)}</td><td className="pr-1 text-right" style={tinte(l.r1a, 0.25)}>{cifraSola(l.r1a)}</td><td className="text-right">{cifraSola(l.r3a)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </section>
  )
}
