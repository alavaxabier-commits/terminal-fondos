import Icono from '../componentes/Icono'
import { useEffect, useMemo, useRef, useState } from 'react'
import { nombresColumna } from '../calculo/comparar'
import { cifra, delta, fecha, hoy, tinte } from '../calculo/formato'
import { tintas } from '../calculo/jornada'
import { PESOS_TIPO_DEFECTO } from '../calculo/nota'
import { desvio, pendientes, porRevisar, textoBanda, textoRebalanceo } from '../calculo/pendientes'
import { filaDe, mejora, puntuar, tipoActivo, valorDe, type Puntuado } from '../calculo/screener'
import { COMPARABLES, DIAS_SIN_VALOR, type Senal } from '../calculo/senales'
import { base100, haceAnos, inicioComun, type Punto } from '../calculo/series'
import * as q from '../datos/consultas'
import { correlacion, revisar, type FondoRevisado, type Revision as Datos } from '../datos/revision'
import { serieEur } from '../datos/series'
import Cargando from '../componentes/Cargando'
import CajaNota from '../componentes/CajaNota'
import { corto } from '../componentes/EstadisticasCartera'
import Fallo from '../componentes/Fallo'
import { textoCifra } from '../componentes/FrenteALoTuyo'
import Grafico from '../componentes/Grafico'
import PanelInferior from '../componentes/PanelInferior'
import { Raya } from '../componentes/TablaComparar'
import { useAncha, useMovil } from '../componentes/TablaFondos'
import { MiniTarjeta } from '../componentes/TarjetaCartera'
import { useTeclasLista } from '../componentes/teclas'

const AYUDA_NUEVA = 'La semana anterior no la tenía (solo Nota baja y Empeora: el TER y las correlaciones no se guardan por semana).'
/** Parte del umbral desde la que un fondo está cerca de avisar. */
const CERCA = 0.8

type EnCartera = { c: Datos['carteras'][number]; f: FondoRevisado }
const enCarteras = (d: Datos, isin: string): EnCartera[] => d.carteras.flatMap((c) => c.fondos.filter((f) => f.fondo.isin === isin).map((f) => ({ c, f })))
/** Lo más cerca que está un fondo de avisar por algo, en partes del umbral. */
const cercania = ({ c, f }: EnCartera) => Math.max(...[f.medidas.puesto, f.medidas.cambio, f.medidas.mejor, f.medidas.ter, f.medidas.correlacion, desvio(c, f.fondo.isin)].map((m) => m?.parte ?? 0))
const tipos = (f: FondoRevisado) => f.senales.map((s) => s.tipo)
const nuevas = (f: FondoRevisado) => tipos(f).filter((t) => COMPARABLES.includes(t) && !f.antes.includes(t))

/** Revisión semanal: todos los fondos de mis carteras con lo que mide cada aviso y su umbral y, al lado, el elegido frente a sus
 *  mejores alternativas. Empieza en el primero a revisar o, si no hay ninguno, en el más cerca de avisar. */
export default function Revision() {
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const panel = useRef<HTMLElement>(null)
  const ancha = useAncha(), movil = useMovil()
  const [abierta, setAbierta] = useState(false) // en el móvil, el elegido va en un panel que sube desde abajo
  useEffect(() => {
    revisar().then((d) => {
      const todos = d.carteras.flatMap((c) => c.fondos.map((f) => ({ c, f })))
      setSel(porRevisar(d.carteras)[0]?.isin ?? todos.sort((a, b) => cercania(b) - cercania(a))[0]?.f.fondo.isin ?? null)
      setDatos(d)
    }).catch((e: Error) => setError(e.message))
  }, [])
  const isins = useMemo(() => [...new Set(datos?.carteras.flatMap((c) => c.fondos.map((f) => f.fondo.isin)))], [datos])
  useTeclasLista(isins, sel, setSel, { Enter: (i) => { location.hash = `#/fondo/${i}` } })

  if (!datos) return error ? <Fallo>No se ha podido hacer la revisión: {error}</Fallo> : <Cargando pagina texto="Revisando las carteras…" />
  const marcados = porRevisar(datos.carteras)
  const n = marcados.length, nNuevas = marcados.reduce((s, x) => s + x.nuevas, 0)
  const resueltos = isins.flatMap((i) => { const { f } = enCarteras(datos, i)[0]; return f.antes.filter((t) => !tipos(f).includes(t)).map((t) => `${f.fondo.nombre}: ya sin «${t}»`) })
  const semana = datos.carteras.flatMap((c) => c.fondos.map((f) => f.nota?.fecha ?? '')).sort().at(-1)
  const tinta = tintas(datos.carteras.map((c) => c.cartera.id))
  const elegir = (i: string) => { setSel(i); if (movil) setAbierta(true); else if (!ancha) panel.current?.scrollIntoView({ block: 'start' }) } // en estrecho, el panel va debajo

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1>{n ? `${n} ${n === 1 ? 'fondo' : 'fondos'} a revisar` : 'Nada que revisar'}{' '}
          <span className="ml-2 inline-flex flex-wrap gap-x-3 text-sm font-normal text-suave">
            {nNuevas > 0 && <span className="text-aviso" title={AYUDA_NUEVA}>{nNuevas} {nNuevas === 1 ? 'señal nueva' : 'señales nuevas'}</span>}
            {resueltos.length > 0 && <span className="text-sube" title={resueltos.join('\n')}>{resueltos.length} ya sin señal</span>}
            <span>{isins.length} fondos en {datos.carteras.length} {datos.carteras.length === 1 ? 'cartera' : 'carteras'}{semana && `, semana del ${fecha(semana)}`}</span></span>
        </h1>
        <a href="#/ajustes" className="text-sm text-suave underline hover:text-texto">Cambiar umbrales</a>
      </div>
      {error && <Fallo>No se ha podido guardar: {error}</Fallo>}
      {!isins.length ? <p className="text-suave">No hay fondos que revisar. <a href="#/" className="font-medium underline">Crea una cartera en Inicio</a>.</p> : (
        <div className={`hoja ${ancha ? 'grid-cols-[minmax(0,1fr)_33rem]' : ''}`}>
          <Matriz datos={datos} sel={sel} elegir={elegir} tinta={tinta} />
          {!movil && <section ref={panel} className="panel min-w-0 scroll-mt-[calc(var(--alto-cabecera,48px)+0.5rem)] px-4.5 py-4 max-sm:px-3">
            {sel && <Elegido key={sel} en={enCarteras(datos, sel)} tinta={tinta} setError={setError} />}
          </section>}
        </div>
      )}
      {movil && abierta && sel && <PanelInferior rotulo="Revisión" etiqueta={enCarteras(datos, sel)[0].f.fondo.nombre} cerrar={() => setAbierta(false)}>
        <div className="px-3 py-4"><Elegido key={sel} en={enCarteras(datos, sel)} tinta={tinta} setError={setError} /></div>
      </PanelInferior>}
    </div>
  )
}

function Matriz({ datos, sel, elegir, tinta }: { datos: Datos; sel: string | null; elegir: (isin: string) => void; tinta: Map<number, string> }) {
  const u = Object.fromEntries(datos.umbrales.map((x) => [x.clave, x.valor]))
  const bandas = [...new Set(datos.carteras.filter((c) => c.cartera.rebalanceo === 'bandas').map(({ cartera: c }) => textoBanda({ banda: c.banda || 5, tipo: c.banda_tipo })))]
  const cols: [string, string, string][] = [
    ['Puesto', `< p${cifra(u.nota_baja_percentil, 0)}`, 'Nota baja: percentil de su nota en la categoría (100 = mejor)'],
    [`${u.empeora_meses} meses`, `−${cifra(u.empeora_puntos, 0)}`, `Empeora: puntos de nota ganados o perdidos en ${u.empeora_meses} meses`],
    ['Otro mejor', `+${cifra(u.mejor_puntos, 0)}`, 'Puntos de nota que le saca el mejor de su categoría con TER igual o menor'],
    ['TER', `+${cifra(u.caro_puntos_ter)}`, 'Caro: puntos de TER por encima de la mediana de su categoría'],
    ['Correl.', cifra(u.redundante_correlacion), 'Redundante: la correlación más alta con otro fondo de la misma cartera'],
    ['Desvío', bandas.length > 1 ? 'su banda' : bandas[0] ?? '', 'Fuera de banda: puntos que se ha alejado de su peso. Solo avisa en las carteras que rebalancean por bandas'],
  ]
  return (
    <section className="panel min-w-0 px-4.5 py-4 max-sm:px-3">
      <div className="mb-1 flex flex-wrap items-baseline gap-x-3"><h2 className="text-lg">Tus fondos</h2><span className="text-xs text-suave max-md:hidden">Resaltado, lo que avisa; en letra teja, lo que pasa del {CERCA * 100} % del umbral</span><span className="text-xs text-suave md:hidden">Toca uno para ver sus cifras y alternativas</span></div>
      <div className="md:hidden">
        {datos.carteras.map((c) => (
          <div key={c.cartera.id} className="mt-3 first:mt-1">
            <h3 className="flex flex-wrap items-center gap-x-1.5 pb-1 text-sm"><MiniTarjeta tinta={tinta.get(c.cartera.id)} /><a href={`#/cartera/${c.cartera.id}`} className="font-bold hover:underline">{c.cartera.nombre}</a>
              <span className="text-xs font-normal text-suave">{textoRebalanceo(c.cartera, hoy())}</span></h3>
            <ul>{c.fondos.map((f) => <EnMovil key={f.fondo.isin} c={c} f={f} cols={cols} es={f.fondo.isin === sel} elegir={elegir} />)}</ul>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto max-md:hidden">
        <table className="w-full min-w-[43rem] table-fixed text-center text-sm whitespace-nowrap tabular">
          <colgroup><col className="max-sm:w-[10rem]" /><col className="w-10" /><col className="w-13" /><col className="w-11" />{cols.map(([t]) => <col key={t} className="w-[4.2rem]" />)}</colgroup>
          <thead className="text-xs text-suave [&_th]:font-normal">
            <tr className="h-5.5"><th className="sticky left-0 z-1 bg-panel"><span className="sr-only">Fondo</span></th><th className="text-right">Peso</th><th>Nota</th><th title="Puntos de nota ganados o perdidos esta semana">Sem.</th>{cols.map(([t, , ayuda]) => <th key={t} title={ayuda}>{t}</th>)}</tr>
            <tr className="h-5.5"><th className="sticky left-0 z-1 bg-panel text-left">avisa a partir de</th><td colSpan={3} />{cols.map(([t, a]) => <td key={t}>{a}</td>)}</tr>
          </thead>
          {datos.carteras.map((c) => {
            const banda = pendientes(c).filter((p) => p.tipo === 'banda').map((p) => p.isin), novedad = new Set(c.novedades.map((x) => x.isin))
            return (
              <tbody key={c.cartera.id}>
                <tr className="h-8.5 border-t border-borde/60"><th scope="rowgroup" colSpan={10} className="align-bottom text-left font-normal">
                  <span className="sticky left-0 inline-flex items-center gap-1.5 pb-1"><MiniTarjeta tinta={tinta.get(c.cartera.id)} /><a href={`#/cartera/${c.cartera.id}`} className="font-bold hover:underline">{c.cartera.nombre}</a>
                    <span className="text-xs text-suave">{textoRebalanceo(c.cartera, hoy())}</span></span></th></tr>
                {c.fondos.map((f) => {
                  const i = f.fondo.isin, m = f.medidas, d = desvio(c, i), t = tipos(f), es = i === sel, s = f.nota?.semana == null ? null : Math.round(f.nota.semana)
                  const avisa = t.length > 0 || banda.includes(i) || novedad.has(i)
                  const cel = (x: { v: number | null; parte: number | null } | null, texto: (v: number) => string, aviso: boolean, nada = '—', titulo?: string) => {
                    const cerca = !aviso && (x?.parte ?? 0) >= CERCA
                    return <td title={titulo} className={aviso ? 'font-extrabold' : cerca ? 'font-semibold text-baja' : x?.v == null || x.parte == null ? 'text-suave' : ''} style={tinte(aviso ? -1 : 0)}>
                      {x?.v == null ? nada : texto(x.v)}{(aviso || cerca) && <span className="sr-only">, {aviso ? 'avisa' : 'cerca de avisar'}</span>}</td>
                  }
                  const indice = m.sigue ? 'Indexado que sigue a su índice: su nota salta por unas décimas, así que se mira la diferencia con el índice' : undefined
                  return (
                    <tr key={i} data-isin={i} aria-current={es || undefined} onClick={() => elegir(i)} className={`group h-8 scroll-mt-20 scroll-mb-10 cursor-pointer border-t border-borde/60 ${es ? 'bg-segmento' : 'hover:bg-borde/30'}`}>
                      <th scope="row" className={`sticky left-0 z-1 pl-5.5 text-left font-normal ${es ? 'bg-segmento shadow-[inset_4px_0_0_var(--color-acento)]' : 'bg-panel group-hover:bg-tuyo'}`}>
                        <span className="relative flex items-center">
                          {avisa && <span className="absolute -left-4 text-xs text-aviso"><span aria-hidden="true">▲</span><span className="sr-only">a revisar: </span></span>}
                          <a href={`#/fondo/${i}`} onClick={(e) => e.stopPropagation()} title={`${f.fondo.nombre} · ${f.fondo.categoria ?? 'sin categoría'}`} className={`truncate hover:underline ${avisa ? 'font-bold' : ''}`}>{f.fondo.nombre}</a>
                        </span>
                      </th>
                      <td className="text-right">{cifra(f.peso, 0)}</td>
                      <td>{f.nota ? <CajaNota nota={f.nota.nota} className="h-6 w-8 align-middle text-sm" /> : <span className="text-suave">—</span>}</td>
                      <td className={`text-xs ${!s || m.sigue ? 'text-suave' : s > 0 ? 'text-sube' : 'text-baja'}`}>{s == null ? '—' : s === 0 ? '=' : delta(s, 0)}</td>
                      {cel(m.puesto, (v) => `p${Math.round(v)}`, t.includes('Nota baja'))}
                      {cel(m.cambio, (v) => delta(v, 0), t.includes('Empeora'), m.sigue ? 'índice' : '—', indice)}
                      {cel(m.mejor, (v) => delta(v, 0), t.includes('Hay algo claramente mejor'), m.sigue ? 'índice' : 'ninguno', indice)}
                      {cel(m.ter, (v) => delta(v, 2), t.includes('Caro'))}
                      {cel(m.correlacion, (v) => cifra(v), t.includes('Redundante'), '—', m.correlacion.con ? `Con ${m.correlacion.con}` : undefined)}
                      {cel(d, (v) => delta(v, 1), banda.includes(i))}
                    </tr>
                  )
                })}
              </tbody>
            )
          })}
        </table>
      </div>
      <p className="mt-2.5 text-xs text-suave max-md:hidden">▲ avisa también, sin columna: copia al índice, fuera de MyInvestor, {DIAS_SIN_VALOR} días sin valores, cambio de gestor, patrimonio bajo y entradas o salidas fuertes{!datos.conFlujos && ' (aún sin datos: hacen falta 3 meses de patrimonio)'}.</p>
    </section>
  )
}

/** Un fondo en el móvil, donde la tabla no cabe: por qué avisa o, si no avisa, de qué está cerca. */
function EnMovil({ c, f, cols, es, elegir }: { c: Datos['carteras'][number]; f: FondoRevisado; cols: [string, string, string][]; es: boolean; elegir: (isin: string) => void }) {
  const isin = f.fondo.isin, m = f.medidas, avisos = pendientes(c).filter((p) => p.isin === isin)
  const textos: [{ v: number | null; parte: number | null } | null, (v: number) => string][] = [ // en el orden de `cols`
    [m.puesto, (v) => `p${Math.round(v)}`], [m.cambio, (v) => delta(v, 0)], [m.mejor, (v) => delta(v, 0)], [m.ter, (v) => delta(v, 2)], [m.correlacion, (v) => cifra(v)], [desvio(c, isin), (v) => delta(v, 1)]]
  const cerca = textos.flatMap(([x, texto], i) => (x?.v != null && (x.parte ?? 0) >= CERCA ? [`${cols[i][0]} ${texto(x.v)} (avisa en ${cols[i][1]})`] : []))
  return (
    <li className="border-t border-borde/60">
      <button onClick={() => elegir(isin)} aria-pressed={es} className={`flex min-h-11 w-full items-center gap-2.5 px-2 py-1.5 text-left ${es ? 'bg-segmento shadow-[inset_4px_0_0_var(--color-acento)]' : ''}`}>
        <span className="min-w-0 flex-1 text-sm leading-snug">
          <span className={`block truncate ${avisos.length ? 'font-bold' : ''}`}>{f.fondo.nombre}</span>
          {avisos.map((p) => <span key={p.titulo + p.texto} className="block"><b className="font-semibold text-baja">▲ {p.titulo}</b>: {p.corto}</span>)}
          {!avisos.length && cerca.length > 0 && <span className="block text-xs text-suave">Cerca: {cerca.join(', ')}</span>}
        </span>
        <span className="text-sm tabular text-suave">{cifra(f.peso, 0)} %</span>
        {f.nota ? <CajaNota nota={f.nota.nota} className="h-7 w-9 text-sm" /> : <span className="w-9 text-center text-suave">—</span>}
      </button>
    </li>
  )
}

const FILAS: [string, string][] = [['nota', 'Nota'], ['1a|rentabilidad', '1 año, %'], ['3a|rentabilidad', '3 años, % anual'], ['5a|rentabilidad', '5 años, % anual'], ['3a|sharpe', 'Sharpe 3 a.'],
  ['3a|volatilidad', 'Volatilidad 3 a., %'], ['3a|max_caida', 'Mayor caída 3 a., %'], ['ter', 'TER, %']]
const FILAS_MONETARIO: [string, string][] = [['nota', 'Nota'], ['m1', 'Último mes, % anual'], ['m3', '3 meses, % anual'], ['m12', '12 meses, %'], ['mneg', 'Meses negativos'], ['ter', 'TER, %']]
const COLORES = ['acento', 'serie1', 'serie2', 'serie3', 'serie4', 'serie5'] // el tuyo, en tinta; hasta 5 alternativas si copia al índice
type Comparado = { f: Puntuado; serie: Punto[] }

/** El fondo elegido: por qué avisa y sus cifras frente a las de sus mejores alternativas. */
function Elegido({ en, tinta, setError }: { en: EnCartera[]; tinta: Map<number, string>; setError: (e: string) => void }) {
  const { f } = en[0], opciones = f.opciones, isin = f.fondo.isin
  const [datos, setDatos] = useState<Comparado[] | null>(null)
  const [fallo, setFallo] = useState('')
  const [alt, setAlt] = useState(0) // la alternativa sobre la que actúan los botones
  const [seguidos, setSeguidos] = useState<Set<string> | null>(null)
  useEffect(() => {
    let vivo = true
    const ids = [isin, ...opciones.map((o) => o.isin)]
    Promise.all([q.fichas(ids), q.metricasDe(ids), q.seguimiento()]).then(async ([fs, ms, seg]) => {
      const notas = new Map([[isin, f.nota?.nota ?? null], ...opciones.map((o) => [o.isin, o.nota] as const)]) // la de la semana, como en la matriz
      const xs = await Promise.all(ids.flatMap((i) => fs.filter((x) => x.isin === i)).map(async (x) => ({
        f: { ...puntuar([filaDe(x as unknown as Parameters<typeof filaDe>[0], true, ms.filter((m) => m.isin === x.isin))], PESOS_TIPO_DEFECTO)[0], nota: notas.get(x.isin) ?? null },
        serie: await serieEur(x.isin, x.divisa),
      })))
      if (vivo) { setDatos(xs); setSeguidos(new Set(seg.map((s) => s.isin))) }
    }).catch((e: Error) => vivo && setFallo(e.message))
    return () => { vivo = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- se monta de nuevo con cada fondo

  // «Redundante» y la banda dependen de la cartera: si está en varias, se dice en cuál
  const varias = en.length > 1
  const motivos = [...new Map(en.flatMap(({ c }) => pendientes(c).filter((p) => p.isin === isin).map((p) => {
    const texto = varias && (p.tipo === 'banda' || p.titulo === 'Redundante') ? `${c.cartera.nombre}: ${p.texto}` : p.texto
    return [p.titulo + texto, { ...p, texto }] as const
  }))).values()]
  const nueva = nuevas(f), pocas = Math.max(...en.map(cercania))
  // de lo que se ha podido leer: si falta la ficha de alguna, las columnas no se descolocan
  const columnas = nombresColumna((datos ?? []).map((d) => d.f.nombre)), elegida = datos?.[alt + 1]?.f

  return (
    <div className="space-y-2.5">
      <div>
        <h2 className="text-lg leading-tight"><a href={`#/fondo/${isin}`} className="hover:underline">{f.fondo.nombre}</a></h2>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs">
          {en.map(({ c, f: x }) => <span key={c.cartera.id} className="inline-flex items-center gap-1.5"><MiniTarjeta tinta={tinta.get(c.cartera.id)} />{c.cartera.nombre}, {cifra(x.peso, 0)} %</span>)}
          <span className="text-suave">{f.fondo.categoria ?? 'sin categoría'}</span>
        </p>
      </div>
      {motivos.length ? (
        <ul className="space-y-1 text-sm">{motivos.map((m) => (
          <li key={m.titulo + m.texto}><b className="text-aviso">{m.titulo}:</b>{nueva.includes(m.titulo as Senal['tipo']) && <span title={AYUDA_NUEVA} className="ml-1.5 rounded-celda border border-aviso px-1 text-xs font-semibold text-aviso">Nueva</span>} {m.texto}</li>
        ))}</ul>
      ) : <p className="text-sm text-suave">Sin avisos{pocas >= CERCA && ', pero cerca de uno (en letra teja en la tabla)'}.</p>}
      {fallo ? <Fallo>No se han podido leer sus cifras: {fallo}</Fallo> : !datos ? <Cargando alto="h-[30rem]" /> : <>
        <Tabla datos={datos} columnas={columnas} fuera={new Set(opciones.filter((o) => !o.myinvestor).map((o) => o.isin))} alt={alt} setAlt={setAlt} />
        {!elegida ? <p className="text-sm text-suave">Sin alternativas en su categoría con los filtros de Ajustes (MyInvestor y divisa).</p> : (
          <div className="flex flex-wrap gap-2 text-sm">
            {en.map(({ c }, k) => <a key={c.cartera.id} href={`#/simular/${c.cartera.id}/${isin}/${elegida.isin}`} className={`${k || !motivos.length ? 'boton' : 'boton-pri'} max-w-full whitespace-normal!`}>Probar {columnas[alt + 1]} en {varias ? c.cartera.nombre : 'la cartera'}</a>)}
            <a href={`#/comparar/${datos.map((d) => d.f.isin).slice(0, 5).join(',')}`} className="boton">Comparar</a>
            {seguidos?.has(elegida.isin) ? <button disabled className="boton"><Icono n="estrella" lleno />Siguiendo</button>
              : <button className="boton" onClick={() => q.seguir(elegida.isin).then(() => setSeguidos((s) => new Set(s).add(elegida.isin))).catch((e: Error) => setError(e.message))}>Seguir {columnas[alt + 1]}</button>}
          </div>
        )}
        <Evolucion datos={datos} />
      </>}
    </div>
  )
}

function Tabla({ datos, columnas, fuera, alt, setAlt }: { datos: Comparado[]; columnas: string[]; fuera: Set<string>; alt: number; setAlt: (n: number) => void }) {
  const [tuyo, ...otros] = datos
  const corr = useMemo(() => otros.map((o) => correlacion(tuyo.serie, o.serie)), [datos]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div>
      <table className="w-full table-fixed text-center text-sm tabular max-sm:text-xs">
        <colgroup><col className="w-[31%]" /></colgroup>
        <thead className="text-xs"><tr className="align-top">
          <th><span className="sr-only">Dato</span></th>
          {datos.map(({ f }, j) => (
            <th key={f.isin} className="px-0.5 pb-1 leading-tight font-normal" title={f.nombre}>
              <span className="block leading-none"><Raya color={COLORES[j]} /></span>
              {j === 0 ? <b className="line-clamp-2">{columnas[0]}</b>
                : <button type="button" aria-pressed={alt === j - 1} onClick={() => setAlt(j - 1)} title={`${f.nombre}: elegirla para los botones de abajo`} className={`dedo line-clamp-2 min-h-6 w-full ${alt === j - 1 ? 'font-bold underline underline-offset-2' : 'text-suave hover:text-texto'}`}>{columnas[j]}</button>}
              {fuera.has(f.isin) && <span className="block text-suave">fuera de MyInvestor</span>}
            </th>
          ))}
        </tr></thead>
        <tbody>
          {(tipoActivo(tuyo.f.categoria) === 'monetario' ? FILAS_MONETARIO : FILAS).map(([k, texto]) => (
            <tr key={k} className="h-7 border-t border-borde/60">
              <th scope="row" className="text-left leading-tight font-normal">{texto}</th>
              {datos.map(({ f }, j) => {
                const v = valorDe(k)(f), c = j ? mejora(f, tuyo.f, k) : 0
                return <td key={f.isin} className={`${v == null ? 'text-suave' : ''} ${j ? '' : 'font-bold'}`} style={tinte(c)}>
                  {v == null ? '—' : textoCifra(k, v)}{!!c && <span className="sr-only">, {c > 0 ? 'mejor' : 'peor'} que el tuyo</span>}</td>
              })}
            </tr>
          ))}
          {otros.length > 0 && <tr className="h-7 border-t border-borde/60"><th scope="row" className="text-left font-normal" title="Con tu fondo, a 3 años">Correlación</th><td className="text-suave">—</td>{corr.map((c, j) => <td key={j}>{cifra(c)}</td>)}</tr>}
        </tbody>
      </table>
    </div>
  )
}

function Evolucion({ datos }: { datos: Comparado[] }) {
  const lineas = useMemo(() => {
    const con = datos.map((d, j) => ({ ...d, color: COLORES[j] })).filter((d) => d.serie.length)
    if (!con.length) return []
    const ultima = con.map((d) => d.serie.at(-1)!.fecha).sort()[0], desde = inicioComun(con.map((d) => d.serie), haceAnos(ultima, 3))
    return con.map((d) => ({ nombre: d.f.nombre, corto: corto(d.f.nombre), color: d.color, serie: base100(d.serie, desde).map((p) => ({ ...p, valor: p.valor - 100 })) }))
  }, [datos])
  if (!lineas.length) return null
  return <div><h3 className="mb-1 text-xs font-normal text-suave">Ganado desde el {fecha(lineas[0].serie[0]?.fecha)}, %</h3><Grafico lineas={lineas} alFinal alto="h-52" /></div>
}
