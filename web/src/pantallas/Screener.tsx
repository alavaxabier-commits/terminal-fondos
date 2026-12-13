import { Fragment, useEffect, useMemo, useState } from 'react'
import { cifra, hoy, pct } from '../calculo/formato'
import { aPesosTipo, BLOQUES, GRUPOS_PESOS, grupoPesos, NOMBRE_BLOQUE, PESOS_TIPO_DEFECTO, PLAZOS, type Bloque, type GrupoPesos, type PesosTipo, type Plazo } from '../calculo/nota'
import { cifraDe, COLUMNAS, conLimite, cubierta, DE_MONETARIOS, deModo, METRICAS_RANGO, type MetricaRango, type Rango, grupo, grupos, indexada, NOMBRE_GRUPO, mediana, MIN_CATEGORIA, ordenar, pasa, percentilDe, puntuar, textoExpo, tipoActivo, TIPOS, vistaMonetarios, type Filtros, type Modo, type Orden, type Puntuado, type RangoExpo } from '../calculo/screener'
import { DIMENSIONES, type ExpoFondo } from '../calculo/exposicion'
import Percentil from '../componentes/Percentil'
import { movimiento, tintas, ultimaSemana, viejo, type Puestos } from '../calculo/jornada'
import Tarjeta from '../componentes/Tarjeta'
import TarjetaFondo, { type VistaFicha } from '../componentes/TarjetaFondo'
import type { Senal } from '../calculo/senales'
import { revisar } from '../datos/revision'
import { useTeclasLista } from '../componentes/teclas'
import { alternar } from '../datos/bandeja'
import * as q from '../datos/consultas'
import Fallo from '../componentes/Fallo'

const POR_PAGINA = 100
type Gestion = 'todas' | 'indexada' | 'activa' | 'separados'
const GESTIONES: [Gestion, string, string][] = [['todas', 'Todas', ''], ['indexada', 'Indexadas', 'indexadas'], ['activa', 'Activas', 'activas'], ['separados', 'Separadas', 'separadas']]
type Panel = 'perfil' | 'liga' | 'cartera' | 'coste' | 'metricas' | 'exposicion' | 'donde' | 'columnas' | 'pesos' | null
/** Lo de la jornada que necesitan las filas: puestos de la nota guardada, carteras de cada fondo y la tinta de cada cartera. */
type Jornada = { puestos: Map<string, Puestos>; ultima: string; carteras: Map<string, { id: number; nombre: string }[]>; tinta: Map<number, string> }
/** La barra de desplegables, en dos grupos con su rótulo (Columnas va aparte, en la cabecera de la tabla). */
const BARRA: [string, Panel[]][] = [['Filtrar', ['liga', 'coste', 'metricas', 'exposicion', 'donde']], ['Nota', ['perfil', 'pesos', 'cartera']]]
const TITULO_TU_NOTA = 'Con tus pesos y plazo; la de la ficha es la guardada el lunes con los pesos por defecto'
const fechaCorta = (f: string) => new Date(f + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
const control = 'rounded-md border border-borde bg-panel px-2 py-1 text-texto outline-none focus:border-acento'
const tono = (v: number | null | undefined) => (v == null ? 'text-suave' : v >= 0 ? 'text-sube' : 'text-baja')
/** Color de cada bloque de la nota: el mismo en los pesos, en la barra de cada fondo y en la leyenda. Seis bloques no caben en
 *  una paleta legible (dataviz): el acento en dos intensidades alternas, separados por un hueco, y el nombre en la leyenda y el orden. */
const FUERTE = 'var(--color-acento)', FLOJO = 'color-mix(in srgb, var(--color-acento) 45%, var(--color-panel))'
const COLOR_BLOQUE: Record<Bloque, string> = {
  coste: FUERTE, proteccion: FLOJO, consistencia: FUERTE, riesgo: FLOJO, rentabilidad: FUERTE, gestor: FLOJO, tamano: FUERTE, tir: FLOJO,
  diversificacion: 'var(--color-gris)',
}

// Lo elegido se guarda en la pestaña (sessionStorage) para encontrarlo igual al volver de una ficha.
const CLAVE = 'screener'
type Guardado = { pesos: PesosTipo; tipoPesos: GrupoPesos; filtros: Filtros; modo: Modo; carteraId: number | ''; excluirSuyos: boolean; sel: string | null; abierta: boolean; vista: VistaFicha; mostrar: number; orden: Orden; plazo: Plazo | ''; y: number }
const textoRango = (m: MetricaRango, x: Rango) => {
  const [, nombre, u] = METRICAS_RANGO.find(([k]) => k === m)!
  const n = (v: number) => cifra(v, m === 'sharpe' ? 2 : 1)
  const que = x.min != null && x.max != null ? `${n(x.min)}–${n(x.max)}` : x.min != null ? `≥ ${n(x.min)}` : `≤ ${n(x.max!)}`
  return `${nombre} ${x.plazo.toUpperCase()} ${que}${u && ` ${u}`}`
}
const anos = (p: Plazo) => (p === '1a' ? '1 año' : `${parseInt(p)} años`)
const leer = (): Partial<Guardado> => { try { return JSON.parse(sessionStorage.getItem(CLAVE) ?? '{}') } catch { return {} } }
const escribir = (g: Partial<Guardado>) => { try { sessionStorage.setItem(CLAVE, JSON.stringify({ ...leer(), ...g })) } catch { /* sin almacenamiento: se pierde al salir */ } }

/** Columnas que se pueden poner en cada hueco de la tabla (las dos primeras, orden y fondo, son fijas). */
type Col = { texto: string; titulo?: string; orden?: Orden; izq?: boolean; celda: (f: Puntuado, x: { jornada: Jornada; plazo: Plazo | '' }) => React.ReactNode }
const fmtMetrica: Record<MetricaRango, (v: number | null) => string> = {
  rentabilidad: (v) => pct(v), volatilidad: (v) => pct(v, 1, false), sharpe: (v) => cifra(v), max_caida: (v) => pct(v),
}
const CORTO: Record<MetricaRango, string> = { rentabilidad: 'Rent.', volatilidad: 'Volat.', sharpe: 'Sharpe', max_caida: 'Caída' }
const COLS: Record<string, Col> = {
  puesto: { texto: 'Puesto', izq: true, titulo: 'Puesto en su categoría con la nota guardada el lunes (pesos por defecto) y puestos ganados o perdidos desde hace 4 semanas',
    celda: (f, x) => <CeldaSemana p={x.jornada.puestos.get(f.isin)} ultima={x.jornada.ultima} /> },
  nota: { texto: 'Nota', orden: 'nota', izq: true, celda: (f, x) => (
    <td className="pl-3 text-left">
      {f.nota == null ? <span className="text-[12px] text-suave">{x.plazo ? `sin ${anos(x.plazo)}` : 'sin historial'}</span>
        : <span className="cifra text-[21px] font-extrabold leading-none">{Math.round(f.nota)}</span>}
    </td>) },
  ter: { texto: 'TER', orden: 'ter', celda: (f) => <td className="pl-3">{f.ter == null ? <span className="text-suave">—</span> : `${cifra(f.ter)} %`}</td> },
  srri: { texto: 'SRRI', orden: 'srri', celda: (f) => <td className="pl-3">{f.srri ?? <span className="text-suave">—</span>}</td> },
  patrimonio: { texto: 'Patrim.', orden: 'patrimonio', titulo: 'Patrimonio del fondo, en millones de euros',
    celda: (f) => <td className="pl-3">{f.patrimonio_meur == null ? <span className="text-suave">—</span> : `${cifra(f.patrimonio_meur, 0)} M€`}</td> },
  ...Object.fromEntries(PLAZOS.flatMap((p) => METRICAS_RANGO.map(([n, nombre]): [string, Col] => {
    const k = `${p}|${n}`
    return [k, { texto: `${CORTO[n]} ${p}`, orden: k, titulo: `${nombre} a ${anos(p)}`, celda: (f) => (
      <ConPct v={cifraDe(f, k)} p={percentilDe(f, k)} texto={fmtMetrica[n](cifraDe(f, k))} clase={n === 'rentabilidad' ? tono(cifraDe(f, k)) : ''} />) }]
  }))),
  // rendimiento reciente de la vista Monetarios: solo lo tienen los monetarios y la renta fija a corto y ultracorto
  ...Object.fromEntries(([['m1', '1m', 'Último mes'], ['m2', '2m', '2 meses'], ['m3', '3m', '3 meses']] as const).map(([o, v, t]): [string, Col] => [o, {
    texto: `Rinde ${v.toUpperCase()}`, orden: o, titulo: `${t}: lo que ha ganado, pasado a un año (% anual; monetarios y renta fija a corto)`,
    celda: (f) => <ConPct v={cifraDe(f, `${v}|rentabilidad`)} p={percentilDe(f, `${v}|rentabilidad`)} texto={pct(cifraDe(f, `${v}|rentabilidad`), 2, false)} />,
  }])),
  dif: { texto: 'vs €STR', orden: 'dif', titulo: '3 meses: puntos por encima del €STR medio (monetarios y renta fija a corto)',
    celda: (f) => <ConPct v={cifraDe(f, '3m|diferencial_estr')} p={percentilDe(f, '3m|diferencial_estr')} texto={pct(cifraDe(f, '3m|diferencial_estr'), 2)} clase={tono(cifraDe(f, '3m|diferencial_estr'))} /> },
  mneg: { texto: 'Meses < 0', orden: 'mneg', titulo: 'Meses naturales en pérdidas en los últimos 12 (monetarios y renta fija a corto)',
    celda: (f) => <ConPct v={cifraDe(f, '12m|meses_negativos')} p={percentilDe(f, '12m|meses_negativos')} texto={cifra(cifraDe(f, '12m|meses_negativos'), 0)} clase={cifraDe(f, '12m|meses_negativos') ? 'text-baja' : ''} /> },
}
const colDe = (k: string, notaPropia: boolean): Col => (notaPropia && k === 'nota' ? { ...COLS[k], texto: 'Tu nota', titulo: TITULO_TU_NOTA } : COLS[k])
const COLS_DEFECTO = ['puesto', 'nota', 'ter', '3a|rentabilidad', '5a|rentabilidad', '3a|volatilidad', '3a|max_caida', '3a|sharpe']
// Las columnas elegidas se recuerdan en este navegador (no son de un perfil ni de la pestaña).
// -2: con el orden nuevo por defecto (rentabilidades antes que el riesgo), se olvida la elección guardada con el anterior
const CLAVE_COLS = 'screener-columnas-2'
const leerColumnas = (): string[] => {
  try { const c = JSON.parse(localStorage.getItem(CLAVE_COLS) ?? 'null'); return Array.isArray(c) && c.length === COLS_DEFECTO.length && c.every((k) => COLS[k]) ? c : COLS_DEFECTO } catch { return COLS_DEFECTO }
}

// En una pantalla ancha, la ficha del fondo elegido está siempre a la derecha de la tabla; en las estrechas, se abre bajo su fila.
const ANCHA = '(min-width: 88rem)' // la tabla entera (unos 65rem) y al menos 20rem de ficha
function useAncha() {
  const [ancha, setAncha] = useState(() => matchMedia(ANCHA).matches)
  useEffect(() => {
    const m = matchMedia(ANCHA), cambia = () => setAncha(m.matches)
    m.addEventListener('change', cambia)
    return () => m.removeEventListener('change', cambia)
  }, [])
  return ancha
}

/** Screener: el universo ordenado por la nota (bloques de 0 a 100 calculados en Python, pesos ajustables), con filtros y perfiles. */
export default function Screener() {
  const [g] = useState(leer)
  const [datos, setDatos] = useState<q.FilaScreener[] | null>(null)
  const [perfiles, setPerfiles] = useState<q.Perfil[]>([])
  const [carteras, setCarteras] = useState<q.Cartera[]>([])
  const [seguidos, setSeguidos] = useState<Set<string>>(new Set())
  const [error, setError] = useState('')
  const [pesos, setPesos] = useState<PesosTipo>(() => aPesosTipo(g.pesos))
  // pesos que se editan: los del tipo del filtro, o los de indexados si se filtra por ellos
  const [tipoPesos, setTipoPesos] = useState<GrupoPesos>(g.tipoPesos ?? 'renta variable')
  const [filtros, setFiltros] = useState<Filtros>(() => deModo(g.modo, g.filtros ?? { soloMyinvestor: true }).filtros)
  const [modo, setModo] = useState<Modo>(() => deModo(g.modo, g.filtros ?? { soloMyinvestor: true }).modo)
  const [carteraId, setCarteraId] = useState<number | ''>(g.carteraId ?? '')
  const [enCartera, setEnCartera] = useState<Set<string>>(new Set())
  const [excluirSuyos, setExcluirSuyos] = useState(g.excluirSuyos ?? false)
  const [div, setDiv] = useState<Map<string, number> | undefined>(undefined)
  const [expo, setExpo] = useState<Record<string, ExpoFondo> | null>(null)
  const [avisoDiv, setAvisoDiv] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(g.sel ?? null)
  // la ficha del elegido, abierta en la tabla bajo su fila; plazo del gráfico y origen de las alternativas, iguales para todos
  const [abierta, setAbierta] = useState(g.abierta ?? false)
  const [vista, setVista] = useState<VistaFicha>(g.vista ?? { rango: 3, alts: 'mi' })
  const [mostrar, setMostrar] = useState(g.mostrar ?? POR_PAGINA)
  const [orden, setOrden] = useState<Orden>(g.orden ?? 'nota')
  const [plazo, setPlazo] = useState<Plazo | ''>(g.plazo ?? '')
  const [panel, setPanel] = useState<Panel>(null)
  const [columnas, setColumnas] = useState<string[]>(leerColumnas)
  useEffect(() => { try { localStorage.setItem(CLAVE_COLS, JSON.stringify(columnas)) } catch { /* sin almacenamiento */ } }, [columnas])
  const [cats, setCats] = useState<Awaited<ReturnType<typeof q.categoriasReferencia>> | null>(null)
  const [senales, setSenales] = useState<Map<string, Senal[]>>(new Map())
  const [puestos, setPuestos] = useState<Map<string, Puestos> | null>(null)
  const [errorJornada, setErrorJornada] = useState('')
  const [errorExpo, setErrorExpo] = useState(false)
  const [deCarteras, setDeCarteras] = useState<Map<string, { id: number; nombre: string }[]>>(new Map())
  const [nombrePerfil, setNombrePerfil] = useState('')
  const [guardado, setGuardado] = useState('')
  // con el tipo monetario (o monetarios con renta fija a corto), el ranking cambia a la vista Monetarios (por defecto, por 3M); al salir, vuelve a la nota
  const monetarios = vistaMonetarios(filtros)
  const [buscaCat, setBuscaCat] = useState('')
  const ordenEf: Orden = monetarios ? (DE_MONETARIOS.includes(orden) || orden === 'ter' ? orden : 'm3') : DE_MONETARIOS.includes(orden) && !columnas.includes(orden) ? 'nota' : orden

  const falla = (e: Error) => setError(e.message)
  useEffect(() => {
    q.screener().then(setDatos).catch(falla)
    q.perfiles().then((ps) => {
      setPerfiles(ps)
      // pestaña nueva (nada guardado): arranca con el perfil «Por defecto», que se edita en Ajustes
      const d = !g.pesos && ps.find((p) => p.nombre === 'Por defecto')
      if (d) { setPesos(aPesosTipo(d.pesos)); const x = deModo(d.modo, d.filtros as Filtros); setFiltros(x.filtros); setModo(x.modo) }
    }).catch(falla)
    q.carteras().then(setCarteras).catch(falla)
    q.seguimiento().then((s) => setSeguidos(new Set(s.map((x) => x.isin)))).catch(falla)
    q.categoriasReferencia().then(setCats).catch(falla)
    // la jornada: si falla, la tabla sale sin puestos ni movimientos y se avisa encima de la tabla
    q.puestos().then(setPuestos).catch((e: Error) => { setPuestos(new Map()); setErrorJornada(e.message) })
    q.fondosEnCarteras().then(setDeCarteras).catch(falla)
    // señales de revisión de los fondos de las carteras, para la tarjeta (si fallan, la tarjeta sale sin ellas)
    revisar().then((r) => {
      const m = new Map<string, Senal[]>()
      for (const c of r.carteras)
        for (const x of c.fondos) {
          const antes = m.get(x.fondo.isin) ?? [] // un fondo en dos carteras: cada señal una vez
          m.set(x.fondo.isin, [...antes, ...x.senales.filter((s) => !antes.some((t) => t.tipo === s.tipo))])
        }
      setSenales(m)
    }).catch(() => {})
  }, [])
  useEffect(() => {
    setEnCartera(new Set()); setDiv(undefined); setAvisoDiv(null)
    if (carteraId === '') return
    Promise.all([q.cartera(carteraId), q.diversificacion(carteraId)]).then(([c, d]) => {
      const isins = c?.fondos.map((f) => f.fondo.isin) ?? []
      setEnCartera(new Set(isins))
      setDiv(d.percentiles)
      setAvisoDiv(q.avisoDiversificacion(d.base, isins))
    }).catch(falla)
  }, [carteraId])
  useEffect(() => escribir({ pesos, tipoPesos, filtros, modo, carteraId, excluirSuyos, sel, abierta, vista, mostrar, orden, plazo }), [pesos, tipoPesos, filtros, modo, carteraId, excluirSuyos, sel, abierta, vista, mostrar, orden, plazo])
  useEffect(() => { if (filtros.gestion === 'indexada') setTipoPesos('indexados'); else if (filtros.tipo) setTipoPesos(filtros.tipo) }, [filtros.tipo, filtros.gestion])
  // reglas de exposición: filas del panel; las que tienen mínimo o máximo filtran y salen en la barra y en las etiquetas
  const reglasExpo = Object.entries(filtros.exposicion ?? {}).filter((e): e is [string, RangoExpo] => e[1] != null)
  const reglasPuestas = reglasExpo.filter(([, r]) => conLimite(r))
  // se baja al abrir el grupo o con reglas puestas (perfil, pestaña recuperada); si falla, se reintenta al volver a abrirlo
  const abiertaExpo = panel === 'exposicion', conReglas = reglasPuestas.length > 0
  useEffect(() => { if (!expo && (abiertaExpo || conReglas)) { setErrorExpo(false); q.exposiciones().then(setExpo).catch((e: Error) => { setErrorExpo(true); falla(e) }) } }, [expo, abiertaExpo, conReglas])
  useEffect(() => () => escribir({ y: scrollY }), []) // al salir (p. ej. a una ficha), dónde estaba la lista
  useEffect(() => { if (datos && g.y) scrollTo(0, g.y) }, [datos, g])

  // sin cartera elegida, Diversificación no tiene datos y su peso se reparte entre los demás bloques
  const puntuados = useMemo(() => {
    const excluir = excluirSuyos ? enCartera : new Set<string>()
    return datos ? ordenar(puntuar(datos.filter((f) => pasa(f, filtros, hoy(), excluir, expo ?? undefined)), pesos, div, plazo || undefined), ordenEf) : []
  }, [datos, filtros, excluirSuyos, enCartera, pesos, div, ordenEf, plazo, expo])
  // todo el universo con la misma nota, para las alternativas de la tarjeta (no dependen de los filtros)
  const todos = useMemo(() => (datos ? puntuar(datos, pesos, div, plazo || undefined) : []), [datos, pesos, div, plazo])
  // shortcut: cuenta clases, no fondos (el percentil cuenta uno por fondo); basta para avisar de categorías casi vacías
  const tamano = useMemo(() => {
    const n = new Map<string, number>()
    for (const f of datos ?? []) if (f.categoria) n.set(f.categoria, (n.get(f.categoria) ?? 0) + 1)
    return n
  }, [datos])
  const pocos = (f: Puntuado) => f.nota != null && (tamano.get(f.categoria ?? '') ?? 0) < MIN_CATEGORIA ? tamano.get(f.categoria ?? '') ?? 0 : 0
  const listas: [string, Puntuado[]][] = modo === 'separados'
    ? [['Indexados', puntuados.filter(indexada)], ['Activos', puntuados.filter((f) => !indexada(f))]]
    : [['', puntuados]]
  // lo que pesa de verdad cada bloque: su barra entre la suma de las barras (sin Diversificación si no hay cartera)
  const editados = pesos[tipoPesos]
  const totalPesos = BLOQUES.reduce((s, k) => s + (k === 'diversificacion' && !div ? 0 : editados[k]), 0)
  const pesoReal = (k: Bloque) => (k === 'diversificacion' && !div ? 0 : editados[k] / (totalPesos || 1))
  // la nota de esta pantalla usa tus pesos y plazo; la de la ficha, la guardada el lunes con los pesos por defecto
  const notaPropia = !monetarios && (plazo !== '' || GRUPOS_PESOS.some((t) => BLOQUES.some((k) => pesos[t][k] !== PESOS_TIPO_DEFECTO[t][k])))
  const elegido = puntuados.find((f) => f.isin === sel) ?? null
  const jornada = useMemo<Jornada>(() => ({
    puestos: puestos ?? new Map(), ultima: ultimaSemana((puestos ?? new Map()).values()), carteras: deCarteras, tinta: tintas(carteras.map((c) => c.id)),
  }), [puestos, deCarteras, carteras])
  // las del tipo y grupo elegidos; con «Todos», todas, por tipo de activo (para mezclar, p. ej., monetarios y renta fija a ultracorto)
  const categorias = useMemo(() => {
    const n = new Map<string, number>()
    for (const f of datos ?? [])
      if (f.categoria && (!filtros.tipo || tipoActivo(f.categoria) === filtros.tipo) && (!filtros.grupo || grupo(f.categoria) === filtros.grupo))
        n.set(f.categoria, (n.get(f.categoria) ?? 0) + 1)
    const orden = (c: string) => TIPOS.indexOf(tipoActivo(c))
    return [...n].sort(([a], [b]) => orden(a) - orden(b) || a.localeCompare(b))
  }, [datos, filtros.tipo, filtros.grupo])
  const elegidas = filtros.categorias ?? []
  const marcarCat = (c: string) => filtrar({ categorias: elegidas.includes(c) ? elegidas.filter((x) => x !== c) : [...elegidas, c] })
  // fondos de cada grupo del tipo elegido (en todo el universo), para las pastillas
  const porGrupo = useMemo(() => {
    const n = new Map<string, number>()
    for (const f of datos ?? []) if (filtros.tipo && tipoActivo(f.categoria) === filtros.tipo) { const g = grupo(f.categoria); if (g) n.set(g, (n.get(g) ?? 0) + 1) }
    return n
  }, [datos, filtros.tipo])
  const divisas = useMemo(() => [...new Set((datos ?? []).map((f) => f.divisa).filter(Boolean) as string[])].sort(), [datos])
  const filtrar = (x: Partial<Filtros>) => { setFiltros((f) => ({ ...f, ...x })); setMostrar(POR_PAGINA) }

  const aplicarPerfil = (id: string) => {
    const p = perfiles.find((x) => String(x.id) === id)
    if (!p) return
    setPesos(aPesosTipo(p.pesos))
    const x = deModo(p.modo, p.filtros as Filtros)
    setFiltros(x.filtros)
    setModo(x.modo)
  }
  useEffect(() => {
    if (!panel) return
    const fuera = (e: MouseEvent) => { if (!(e.target as Element).closest('[data-desplegable]')) setPanel(null) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPanel(null) }
    addEventListener('mousedown', fuera); addEventListener('keydown', esc)
    return () => { removeEventListener('mousedown', fuera); removeEventListener('keydown', esc) }
  }, [panel])
  const seguirFondo = (isin: string) => q.seguir(isin).then(() => setSeguidos((s) => new Set(s).add(isin))).catch(falla)

  // lo que se ve, en orden: la lista del teclado; sin selección (o si los filtros la quitan), la primera fila
  const visibles = listas.flatMap(([, filas]) => filas.slice(0, mostrar))
  const primera = visibles[0]?.isin
  const sigue = visibles.some((f) => f.isin === sel)
  useEffect(() => { if (primera && !sigue) setSel(primera) }, [primera, sigue])
  // pulsar una fila la elige y abre su ficha; pulsar la abierta la cierra
  const pulsar = (i: string) => { if (i === sel) setAbierta((a) => !a); else { setSel(i); setAbierta(true) } }
  useTeclasLista(visibles.map((f) => f.isin), sel, setSel, {
    Enter: (i) => { location.hash = `#/fondo/${i}` },
    Escape: () => { if (!panel) setAbierta(false) }, // con un desplegable abierto, Esc cierra solo el desplegable
    s: (i) => { if (!seguidos.has(i)) seguirFondo(i) },
    b: (i) => { const f = visibles.find((x) => x.isin === i); if (f) alternar(f) },
  })

  const ancha = useAncha()
  const lado = ancha && !!elegido
  const ficha = elegido && (abierta || lado) ? (
    <TarjetaFondo f={elegido} todos={todos} plazo={plazo} colores={COLOR_BLOQUE} monetario={monetarios} cats={cats} pocos={pocos(elegido)}
      seguido={seguidos.has(elegido.isin)} seguir={() => seguirFondo(elegido.isin)} senales={senales.get(elegido.isin) ?? []} notaPropia={notaPropia}
      pesos={pesos[grupoPesos(elegido.categoria, indexada(elegido))]} vista={vista} setVista={setVista} cerrar={lado ? undefined : () => setAbierta(false)}
      elegir={(i) => { if (visibles.some((x) => x.isin === i)) setSel(i); else location.hash = `#/fondo/${i}` }} />
  ) : null
  const deTabla = { sel, setSel, abrir: pulsar, ficha: lado ? null : ficha, abierta: !!ficha, compacta: lado, seguidos, seguir: seguirFondo, conCategoria: elegidas.length !== 1, orden: ordenEf, setOrden, jornada, sinMI: !!filtros.soloMyinvestor }

  const rangosPuestos = (Object.entries(filtros.rangos ?? {}) as [MetricaRango, Rango | undefined][])
    .filter((e): e is [MetricaRango, Rango] => !!e[1] && (e[1].min != null || e[1].max != null))
  const ponRango = (m: MetricaRango, x: Partial<Rango>) => filtrar({ rangos: { ...filtros.rangos, [m]: { plazo: '3a', ...filtros.rangos?.[m], ...x } } })
  const ponExpo = (dim: string, r: RangoExpo | undefined) => filtrar({ exposicion: { ...filtros.exposicion, [dim]: r } })
  // filtros activos como pastillas: ✕ quita ese filtro (y los que dependen de él)
  const activos = ([
    [filtros.tipo, filtros.tipo, () => filtrar({ tipo: undefined, grupo: undefined, categorias: undefined })],
    [filtros.grupo, filtros.grupo, () => filtrar({ grupo: undefined, categorias: undefined })],
    ...elegidas.map((c) => [true, c, () => marcarCat(c)]),
    [filtros.gestion, filtros.gestion, () => filtrar({ gestion: undefined })],
    [filtros.terMax, `TER ≤ ${cifra(filtros.terMax)} %`, () => filtrar({ terMax: undefined })],
    [filtros.srriMax, `SRRI ≤ ${filtros.srriMax}`, () => filtrar({ srriMax: undefined })],
    [filtros.anosMin, `≥ ${cifra(filtros.anosMin, 0)} años`, () => filtrar({ anosMin: undefined })],
    [filtros.patrimonioMin, `≥ ${cifra(filtros.patrimonioMin, 0)} M€`, () => filtrar({ patrimonioMin: undefined })],
    ...rangosPuestos.map(([m, x]) => [true, textoRango(m, x), () => filtrar({ rangos: { ...filtros.rangos, [m]: undefined } })]),
    ...reglasPuestas.map(([d, r]) => [true, textoExpo(d, r), () => ponExpo(d, undefined)]),
    [filtros.divisa, filtros.divisa, () => filtrar({ divisa: undefined })],
    [filtros.soloMyinvestor, 'Solo MyInvestor', () => filtrar({ soloMyinvestor: undefined })],
    [carteraId, `Diversificar con ${carteras.find((c) => c.id === carteraId)?.nombre ?? 'su cartera'}`, () => { setCarteraId(''); setExcluirSuyos(false) }],
    [excluirSuyos, 'Sin los de la cartera', () => setExcluirSuyos(false)],
  ] as [unknown, string, () => void][]).filter(([v]) => v != null && v !== '' && v !== false)
  const quitarTodos = () => { setFiltros({}); setCarteraId(''); setExcluirSuyos(false); setMostrar(POR_PAGINA) }

  // la línea de resultado: medianas de lo que pasa los filtros
  const mi = puntuados.filter((f) => f.myinvestor).length
  const sobre = (xs: (number | null | undefined)[], f: (v: number) => string, que: string, mejor: 'max' | 'min' | null, cola = '') => {
    const v = xs.filter((x): x is number => x != null)
    return v.length ? `${que} ${f(mediana(v)!)}${mejor ? ` (${mejor === 'max' ? 'mejor' : 'mínimo'} ${f(Math[mejor](...v))})` : ''}${cola}` : ''
  }
  const resultado = datos ? [
    `${cifra(puntuados.length, 0)} fondos de ${cifra(datos.length, 0)}`, `${cifra(mi, 0)} en MyInvestor`,
    ...(monetarios ? [
      sobre(puntuados.map((f) => cifraDe(f, '3m|rentabilidad')), (v) => pct(v, 2), 'rinde a 3 meses, mediana', 'max'),
      sobre(puntuados.map((f) => cifraDe(f, '3m|diferencial_estr')), (v) => pct(v, 2), 'vs €STR, mediana', null),
    ] : [sobre(puntuados.map((f) => f.nota), (v) => cifra(v, 0), 'nota mediana', 'max')]),
    sobre(puntuados.map((f) => f.ter), (v) => `${cifra(v)} %`, 'TER mediano', 'min'),
    ...(monetarios ? [] : [sobre(puntuados.map((f) => f.r3), (v) => pct(v), '3 años', null, ' mediana')]),
  ].filter(Boolean).join(' · ') : ''

  const guardarPerfil = async () => {
    const nombre = nombrePerfil.trim()
    if (!nombre) return
    try {
      await q.guardarPerfil({ nombre, pesos, filtros, modo })
      setPerfiles(await q.perfiles())
      setNombrePerfil('')
      setGuardado(nombre)
    } catch (e) { falla(e as Error) }
  }

  // gestión: un solo control para el filtro (indexadas o activas) y para verlas en dos tablas
  const gestionVista: Gestion = modo === 'separados' ? 'separados' : filtros.gestion ?? 'todas'
  const elegirGestion = (k: Gestion) => { setModo(k === 'separados' ? 'separados' : 'juntos'); filtrar({ gestion: k === 'indexada' || k === 'activa' ? k : undefined }) }
  // la barra: cada desplegable con lo que tiene puesto; en azul si tiene algo distinto de lo de por defecto
  const unir = (xs: unknown[]) => xs.filter(Boolean).join(' · ')
  const nombreCartera = carteras.find((c) => c.id === carteraId)?.nombre
  const mayorPeso = [...BLOQUES].sort((a, b) => pesoReal(b) - pesoReal(a))[0]
  const desplegables: { k: Panel; t: string; v: string; puesto: boolean; no?: boolean }[] = [
    { k: 'perfil', t: 'Perfil', v: perfiles.length ? `${perfiles.length} guardado${perfiles.length > 1 ? 's' : ''}` : 'ninguno', puesto: false },
    { k: 'liga', t: 'Categoría', v: unir([elegidas.length > 1 ? `${elegidas.length} categorías` : elegidas[0], GESTIONES.find(([k]) => k === gestionVista)?.[2]]) || 'todas',
      puesto: !!(elegidas.length || filtros.gestion) || modo !== 'juntos' },
    { k: 'cartera', t: 'Cartera', v: nombreCartera ? `${nombreCartera}${excluirSuyos ? ' · sin los suyos' : ''}` : 'ninguna', puesto: carteraId !== '' },
    { k: 'coste', t: 'Coste y riesgo', v: unir([filtros.terMax != null && `TER ≤ ${cifra(filtros.terMax)} %`, filtros.srriMax && `SRRI ≤ ${filtros.srriMax}`,
      filtros.anosMin != null && `≥ ${cifra(filtros.anosMin, 0)} años`, filtros.patrimonioMin != null && `≥ ${cifra(filtros.patrimonioMin, 0)} M€`]) || 'sin límites',
      puesto: filtros.terMax != null || !!filtros.srriMax || filtros.anosMin != null || filtros.patrimonioMin != null },
    { k: 'metricas', t: 'Métricas', v: rangosPuestos.length ? rangosPuestos.map(([m, x]) => textoRango(m, x)).join(' · ') : 'sin rangos', puesto: rangosPuestos.length > 0 },
    { k: 'exposicion', t: 'Exposición', v: reglasPuestas.map(([d, r]) => textoExpo(d, r)).join(' · ') || 'sin límites', puesto: reglasPuestas.length > 0 },
    { k: 'donde', t: 'Dónde', v: unir([filtros.soloMyinvestor && 'solo MyInvestor', filtros.divisa]) || 'todos', puesto: !!(filtros.soloMyinvestor || filtros.divisa) },
    { k: 'pesos', t: 'Pesos', v: monetarios ? 'no se usan en monetarios' : `${plazo ? plazo.toUpperCase() : 'auto'} · ${NOMBRE_BLOQUE[mayorPeso].toLowerCase()} ${Math.round(pesoReal(mayorPeso) * 100)} %`,
      puesto: !!plazo, no: monetarios },
  ]
  const abrir = (k: Panel) => setPanel(panel === k ? null : k)

  const existe = perfiles.find((p) => p.nombre === nombrePerfil.trim())
  const contenido: Record<Exclude<Panel, null>, React.ReactNode> = {
    perfil: (
      <div className="space-y-3">
        {perfiles.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {perfiles.map((p) => <button key={p.id} onClick={() => aplicarPerfil(String(p.id))} className="boton min-h-8 text-[13px]">{p.nombre}</button>)}
          </div>
        ) : <p className="text-[13px] text-suave">Aún no hay perfiles: guarda los filtros y los pesos de ahora.</p>}
        <form onSubmit={(e) => { e.preventDefault(); guardarPerfil() }} className="flex flex-wrap items-center gap-2 border-t border-borde pt-3">
          <label htmlFor="nombre-perfil" className="sr-only">Nombre del perfil</label>
          <input id="nombre-perfil" value={nombrePerfil} onChange={(e) => { setNombrePerfil(e.target.value); setGuardado('') }}
            placeholder="Nombre del perfil" className={`${control} min-w-0 flex-1`} />
          <button type="submit" disabled={!nombrePerfil.trim()} className="boton-pri">{existe ? 'Sustituir' : 'Guardar'}</button>
        </form>
        {existe && !guardado && <p role="status" className="text-[13px] text-aviso">Ya hay un perfil «{existe.nombre}»: se sustituirán sus pesos y filtros.</p>}
        {guardado && <p role="status" className="text-[13px] text-sube">Guardado «{guardado}»: guarda pesos y filtros.</p>}
      </div>
    ),
    liga: (
      <div className="space-y-2.5">
        <fieldset className="space-y-1.5">
          <legend className="flex w-full items-baseline justify-between gap-2 text-[13px]">
            <span>Categorías ({categorias.length}){elegidas.length > 0 && `: ${elegidas.length} elegida${elegidas.length > 1 ? 's' : ''}`}</span>
            {elegidas.length > 0 && <button onClick={() => filtrar({ categorias: undefined })} className="text-[12px] text-acento hover:underline">todas</button>}
          </legend>
          <input type="search" value={buscaCat} onChange={(e) => setBuscaCat(e.target.value)} placeholder="Buscar categoría" aria-label="Buscar categoría" className={`${control} w-full text-[13px]`} />
          <div className="max-h-64 w-80 max-w-full overflow-y-auto pr-1 text-[13px]">
            {categorias.filter(([c]) => elegidas.includes(c) || c.toLowerCase().includes(buscaCat.trim().toLowerCase())).map(([c, n], i, xs) => (
              <div key={c}>
                {!filtros.tipo && tipoActivo(c) !== tipoActivo(xs[i - 1]?.[0] ?? null) && <p className="rotulo mt-1.5">{tipoActivo(c)}</p>}
                <label className="flex cursor-pointer items-baseline gap-2 py-0.5">
                  <input type="checkbox" checked={elegidas.includes(c)} onChange={() => marcarCat(c)} className="accent-acento" />
                  <span className="min-w-0 flex-1">{c}</span><span className="tabular text-suave">{n}</span>
                </label>
              </div>
            ))}
          </div>
          {!filtros.tipo && <p className="text-[12px] text-suave">Monetarios con renta fija a corto o ultracorto: se ven en la tabla de monetarios.</p>}
        </fieldset>
        <div className="space-y-1.5">
          <span className="text-[13px]">Gestión</span>
          <div role="group" aria-label="Gestión" className="flex gap-0.5 rounded-sm bg-borde/50 p-0.5 text-[12px]">
            {GESTIONES.map(([k, t]) => (
              <button key={k} aria-pressed={gestionVista === k} onClick={() => elegirGestion(k)}
                className={`flex-1 rounded-sm px-2 py-1 ${gestionVista === k ? 'bg-panel text-texto ring-1 ring-borde' : 'text-suave hover:text-texto'}`}>{t}</button>
            ))}
          </div>
          <p className="text-[12px] text-suave">«Separadas»: dos tablas, indexados y activos. Sin gestión conocida, un fondo cuenta como activo.</p>
        </div>
      </div>
    ),
    cartera: (
      <div className="space-y-2.5">
        <Campo etiqueta="Diversificar con">
          <select value={carteraId} onChange={(e) => setCarteraId(e.target.value ? +e.target.value : '')} className={`${control} max-w-44`}>
            <option value="">ninguna</option>
            {carteras.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Excluir los que ya tiene">
          <Opcion on={excluirSuyos} disabled={carteraId === ''} onClick={() => setExcluirSuyos(!excluirSuyos)}>{excluirSuyos ? 'sí' : 'no'}</Opcion>
        </Campo>
        <p className="text-[12px] text-suave">Con una cartera, la nota suma el bloque Diversificación.</p>
      </div>
    ),
    coste: (
      <div className="space-y-2.5">
        <Campo etiqueta="TER máximo (%)"><CampoNumero valor={filtros.terMax} cambiar={(v) => filtrar({ terMax: v })} /></Campo>
        <Campo etiqueta="SRRI máximo">
          <span className="flex gap-0.5" role="group" aria-label="SRRI máximo">
            {[1, 2, 3, 4, 5, 6, 7].map((i) => (
              <button key={i} onClick={() => filtrar({ srriMax: filtros.srriMax === i ? undefined : i })} aria-pressed={filtros.srriMax === i}
                className={`grid h-5 w-5 place-items-center rounded-sm text-[11px] ${filtros.srriMax === i ? 'bg-acento text-sobre-acento' : filtros.srriMax != null && i < filtros.srriMax ? 'bg-acento/25 text-texto' : 'bg-borde/60 text-suave hover:text-texto'}`}>{i}</button>
            ))}
          </span>
        </Campo>
        <Campo etiqueta="Antigüedad mínima (años)"><CampoNumero valor={filtros.anosMin} cambiar={(v) => filtrar({ anosMin: v })} /></Campo>
        <Campo etiqueta="Patrimonio mínimo (M€)"><CampoNumero valor={filtros.patrimonioMin} cambiar={(v) => filtrar({ patrimonioMin: v })} /></Campo>
      </div>
    ),
    metricas: (
      <div className="space-y-2.5">
        <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-2 gap-y-1.5 text-[13px]">
          <span /><span className="rotulo">Plazo</span><span className="rotulo">Desde</span><span className="rotulo">Hasta</span>
          {METRICAS_RANGO.map(([m, nombre, u]) => (
            <Fragment key={m}>
              <span>{nombre}{u && <span className="text-suave"> ({u})</span>}</span>
              <select value={filtros.rangos?.[m]?.plazo ?? '3a'} onChange={(e) => ponRango(m, { plazo: e.target.value as Plazo })} aria-label={`Plazo de ${nombre}`} className={control}>
                {PLAZOS.map((p) => <option key={p} value={p}>{p.toUpperCase()}</option>)}
              </select>
              <CampoNumero valor={filtros.rangos?.[m]?.min} cambiar={(v) => ponRango(m, { min: v })} etiqueta={`${nombre}: desde`} />
              <CampoNumero valor={filtros.rangos?.[m]?.max} cambiar={(v) => ponRango(m, { max: v })} etiqueta={`${nombre}: hasta`} />
            </Fragment>
          ))}
        </div>
        <p className="text-[12px] text-suave">En % salvo el Sharpe; la caída, en positivo (hasta 20 = no ha caído más de un 20 %). Los fondos sin esa cifra (sin historial suficiente) no pasan.</p>
      </div>
    ),
    exposicion: (
      <div className="space-y-2.5">
        {!expo && (errorExpo ? <p role="status" className="text-[13px] text-baja">No se ha podido bajar la exposición: abre «Exposición» para volver a intentarlo.</p> : <p className="text-[13px] text-suave">Cargando la exposición de los fondos…</p>)}
        {reglasExpo.length > 0 && (
          <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-2 gap-y-1.5 text-[13px]">
            <span /><span className="rotulo">Desde</span><span className="rotulo">Hasta</span><span />
            {reglasExpo.map(([d, r]) => (
              <Fragment key={d}>
                <span>{d}{d === 'Duración' && <span className="text-suave"> (años)</span>}</span>
                <CampoNumero valor={r.min} cambiar={(v) => ponExpo(d, { ...r, min: v })} etiqueta={`${d}: desde`} />
                <CampoNumero valor={r.max} cambiar={(v) => ponExpo(d, { ...r, max: v })} etiqueta={`${d}: hasta`} />
                <button type="button" onClick={() => ponExpo(d, undefined)} aria-label={`Quitar ${d}`} className="min-h-7 min-w-7 text-suave hover:text-texto">✕</button>
              </Fragment>
            ))}
          </div>
        )}
        <select value="" onChange={(e) => { if (e.target.value) ponExpo(e.target.value, {}) }} aria-label="Añadir dimensión" className={`${control} w-full`}>
          <option value="">Añadir…</option>
          {DIMENSIONES.map(({ grupo, claves }) => (
            <optgroup key={grupo} label={grupo}>
              {claves.map((k) => <option key={k} value={k} disabled={filtros.exposicion?.[k] != null}>{k}</option>)}
            </optgroup>
          ))}
        </select>
        <p className="text-[12px] text-suave">En % del fondo entero (la duración, en años). Regiones, sectores, tamaño y estilo salen de la parte en acciones; tipo de bono y calidad, de la parte en bonos. Los fondos sin ese desglose no pasan.</p>
      </div>
    ),
    columnas: (
      <div className="space-y-2.5">
        {columnas.map((k, i) => (
          <Campo key={i} etiqueta={`Columna ${i + 3}`}>
            <select value={k} onChange={(e) => setColumnas((c) => c.map((x, j) => (j === i ? e.target.value : x)))} className={`${control} max-w-48`}>
              {Object.entries(COLS).map(([id, c]) => <option key={id} value={id}>{c.titulo && id !== 'puesto' ? c.titulo : c.texto}</option>)}
            </select>
          </Campo>
        ))}
        <p className="text-[12px] text-suave">Orden y Fondo son fijas. Se recuerdan en este navegador. «Rinde 1M/2M/3M», «vs €STR» y «Meses &lt; 0» solo los tienen los monetarios y la renta fija a corto y ultracorto plazo.</p>
        <button type="button" onClick={() => setColumnas(COLS_DEFECTO)} className="boton w-full text-[13px]">Columnas por defecto</button>
      </div>
    ),
    donde: (
      <div className="space-y-2.5">
        <Campo etiqueta="Solo MyInvestor">
          <Opcion on={!!filtros.soloMyinvestor} onClick={() => filtrar({ soloMyinvestor: filtros.soloMyinvestor ? undefined : true })}>{filtros.soloMyinvestor ? 'sí' : 'no'}</Opcion>
        </Campo>
        <Campo etiqueta="Divisa">
          <select value={filtros.divisa ?? ''} onChange={(e) => filtrar({ divisa: e.target.value || undefined })} className={control}>
            <option value="">todas</option>
            {divisas.map((d) => <option key={d}>{d}</option>)}
          </select>
        </Campo>
      </div>
    ),
    pesos: (
      <div className="space-y-3">
        <Campo etiqueta="Pesos de">
          <select value={tipoPesos} onChange={(e) => setTipoPesos(e.target.value as GrupoPesos)} aria-label="Pesos que se editan" className={control}>
            {GRUPOS_PESOS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Campo>
        <div role="group" aria-label="Plazo de las métricas de la nota" className="flex gap-0.5 rounded-sm bg-borde/50 p-0.5 text-[12px]">
          {(['', ...PLAZOS] as const).map((p) => (
            <button key={p} aria-pressed={plazo === p} onClick={() => setPlazo(p)}
              className={`flex-1 rounded-sm px-2 py-0.5 ${plazo === p ? 'bg-panel text-texto ring-1 ring-borde' : 'text-suave hover:text-texto'}`}>{p ? p.toUpperCase() : 'Auto'}</button>
          ))}
        </div>
        {BLOQUES.map((k) => (
          <label key={k} className={`grid grid-cols-[10px_1fr_auto] items-center gap-x-2 gap-y-1 text-[13px] ${k === 'diversificacion' && !div ? 'text-suave' : ''}`}>
            <i aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: COLOR_BLOQUE[k] }} />
            <span>{NOMBRE_BLOQUE[k]}</span><span className="text-right tabular">{k === 'diversificacion' && !div ? '—' : `${Math.round(pesoReal(k) * 100)} %`}</span>
            <input type="range" min={0} max={50} value={editados[k]} disabled={k === 'diversificacion' && !div} aria-label={`Peso de ${NOMBRE_BLOQUE[k]}`}
              onChange={(e) => setPesos((p) => ({ ...p, [tipoPesos]: { ...p[tipoPesos], [k]: +e.target.value } }))} className="col-start-2 col-end-4 accent-acento" />
          </label>
        ))}
        <p className="text-[12px] text-suave">
          Cada fondo usa los pesos de su grupo (los indexados, los suyos); estos son los de {tipoPesos}.{' '}
          {plazo ? `Métricas a ${anos(plazo)}; los fondos sin ese historial no tienen nota.` : 'Plazo auto: el más largo de cada fondo (5 años, o 3), como la nota guardada.'}{' '}
          {div ? 'Diversificación: 1 − correlación media con la cartera elegida (3 años), en percentil de su categoría.' : 'Diversificación necesita una cartera (en «Cartera»).'}
        </p>
        <button type="button" onClick={() => setPesos(PESOS_TIPO_DEFECTO)} className="boton w-full text-[13px]">Pesos por defecto (todos los tipos)</button>
      </div>
    ),
  }
  const titulos: Record<Exclude<Panel, null>, string> = { perfil: 'Perfil', liga: 'Categoría', cartera: 'Frente a una cartera', coste: 'Coste y riesgo', metricas: 'Rangos de métricas', exposicion: 'Exposición', donde: 'Dónde', columnas: 'Columnas de la tabla', pesos: 'Pesos de la nota' }
  // un desplegable no bloquea: la tabla se recalcula con él abierto; se cierra con ✕, Esc o al pulsar fuera
  // función, no componente: definido aquí dentro se volvería a montar en cada cambio y los campos perderían el foco
  // si el desplegable se sale por la derecha, se desplaza lo justo para entrar en la pantalla
  const dentro = (el: HTMLElement | null) => {
    if (!el) return
    el.style.marginLeft = ''
    const fuera = el.getBoundingClientRect().right - (innerWidth - 8)
    if (fuera > 0) el.style.marginLeft = `${-fuera}px`
  }
  const desplegable = (k: Exclude<Panel, null>, clase: string) => (
    <div data-desplegable role="dialog" aria-label={titulos[k]} ref={dentro} className={`aparece z-20 border border-regla bg-panel p-4 ${clase}`}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="estrecha text-[17px] font-bold uppercase tracking-[0.02em]">{titulos[k]}</h2>
        <button onClick={() => setPanel(null)} aria-label="Cerrar" className="min-h-7 min-w-7 text-suave hover:text-texto">✕</button>
      </div>
      {contenido[k]}
    </div>
  )

  return (
    <div className="space-y-4">
      {/* Sin título a la vista (la pestaña de arriba ya dice Screener): la altura, para la tabla. */}
      <h1 className="sr-only">Screener</h1>

      {/* Pestañas de liga (el tipo de activo, solo aquí) y, a su derecha, el grupo del tipo elegido (región o estilo, tipo de
          bono, perfil), siempre a la vista. */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1.5 border-b-2 border-regla">
      <div role="group" aria-label="Tipo de activo" className="flex min-w-0 gap-0.5 overflow-x-auto">
        {([undefined, ...TIPOS] as (Filtros['tipo'] | undefined)[]).map((t) => (
          <button key={t ?? 'todos'} aria-pressed={filtros.tipo === t} onClick={() => filtrar({ tipo: t, grupo: undefined, categorias: undefined })}
            className={`estrecha whitespace-nowrap px-3.5 pb-1 pt-1.5 text-[15px] font-bold uppercase ${filtros.tipo === t ? 'bg-texto text-fondo' : 'bg-borde/60 text-texto hover:bg-borde'}`}>
            {t ?? 'Todos'}
          </button>
        ))}
      </div>
      {filtros.tipo && grupos(filtros.tipo).length > 0 && (
        <div role="group" aria-label={NOMBRE_GRUPO[filtros.tipo]} className="flex flex-wrap items-center gap-1.5 pb-1.5">
          <span className="rotulo mr-1">{NOMBRE_GRUPO[filtros.tipo]}</span>
          <Opcion on={!filtros.grupo} onClick={() => filtrar({ grupo: undefined, categorias: undefined })}>todos</Opcion>
          {grupos(filtros.tipo).filter((g) => porGrupo.get(g)).map((g) => (
            <Opcion key={g} on={filtros.grupo === g} onClick={() => filtrar({ grupo: filtros.grupo === g ? undefined : g, categorias: undefined })}>
              {g === 'otros' ? 'resto' : g} <span className="opacity-60">{porGrupo.get(g)}</span>
            </Opcion>
          ))}
        </div>
      )}
      </div>

      {/* Filtros y nota: un botón por desplegable con lo que tiene puesto, en dos grupos con su rótulo; detrás, los filtros
          activos (al lado de «Nota» cuando cabe). */}
      <div role="toolbar" aria-label="Filtros y pesos" className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {BARRA.map(([rotulo, ks]) => (
          <div key={rotulo} role="group" aria-label={rotulo} className="flex flex-wrap items-center gap-1.5">
            <span className="rotulo mr-0.5">{rotulo}</span>
            {desplegables.filter((d) => ks.includes(d.k)).map((d) => (
              <div key={d.k} data-desplegable className="relative min-w-0">
                <button onClick={() => abrir(d.k)} aria-expanded={panel === d.k} disabled={d.no} title={`${d.t}: ${d.v}`}
                  className={`flex min-h-8 max-w-64 items-center gap-1.5 rounded-sm border px-2.5 text-[13px] disabled:opacity-60 ${panel === d.k ? 'border-texto bg-texto text-fondo'
                    : d.puesto ? 'border-acento/30 bg-acento/10 text-acento hover:border-acento' : 'border-borde bg-panel text-texto hover:border-suave'}`}>
                  <span className="shrink-0 opacity-80">{d.t}</span><span className="min-w-0 truncate text-left font-semibold">{d.v}</span><span aria-hidden="true" className="text-[10px]">▾</span>
                </button>
                {panel === d.k && d.k !== 'pesos' && desplegable(d.k as Exclude<Panel, null>, 'absolute left-0 top-full mt-1 w-[22rem] max-w-[calc(100vw-2rem)]')}
              </div>
            ))}
          </div>
        ))}
        {activos.length > 0 && (
          <div role="group" aria-label="Filtros activos" className="flex flex-wrap items-center gap-1.5 text-[12px]">
            {activos.map(([, texto, quitar], i) => (
              <button key={i} onClick={quitar} aria-label={`Quitar ${texto}`} className="rounded-sm border border-acento/30 bg-acento/10 px-2 py-0.5 text-acento hover:border-acento">
                {texto} <span aria-hidden="true">✕</span>
              </button>
            ))}
            <button onClick={quitarTodos} className="px-1 text-suave hover:text-texto">Quitar filtros</button>
          </div>
        )}
      </div>
      {avisoDiv && <p role="status" className="text-[13px] text-aviso">{avisoDiv}</p>}
      {error && <Fallo>No se ha podido leer: {error}</Fallo>}
      {errorJornada && <p role="status" className="text-[13px] text-baja">No se han podido leer los puestos de la semana ({errorJornada}): la tabla sale sin puestos ni movimiento.</p>}

      <div className="relative">
        {/* Pesos: a la derecha, encima de la tabla, para ver la nota moverse mientras se afinan; en pantallas estrechas, encima de todo. */}
        {panel === 'pesos' && desplegable('pesos', 'lg:absolute lg:right-0 lg:top-0 lg:w-[23rem] lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto')}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px]">
            {!datos ? <p className="text-suave">Cargando el universo…</p>
              : conReglas && !expo ? (errorExpo ? <p role="status" className="text-baja">No se ha podido bajar la exposición: abre «Exposición» para volver a intentarlo.</p> : <p className="text-suave">Cargando la exposición de los fondos…</p>)
              : <p role="status">{resultado}</p>}
            <div className="flex items-center gap-3 text-[12px] text-suave">
              <div data-desplegable className="relative">
                <button onClick={() => abrir('columnas')} aria-expanded={panel === 'columnas'} disabled={monetarios} title={monetarios ? 'Columnas fijas en monetarios' : 'Elegir las columnas de la tabla'}
                  className={`boton min-h-7 px-2 text-[12px] disabled:opacity-60 ${columnas.join() !== COLS_DEFECTO.join() ? 'text-acento' : ''}`}>Columnas ▾</button>
                {panel === 'columnas' && desplegable('columnas', 'absolute right-0 top-full mt-1 w-[22rem] max-w-[calc(100vw-2rem)]')}
              </div>
              <Leyenda monetarios={monetarios} />
            </div>
          </div>
          {/* En pantalla ancha: la tabla, a su ancho, a la izquierda; la ficha, en el hueco que deja, fija y con su propio
              desplazamiento, para ver a la vez las filas y el fondo elegido. */}
          <div className={lado ? 'grid grid-cols-[auto_minmax(20rem,1fr)] items-start gap-6' : ''}>
          <div className="min-w-0 space-y-4">
          {listas.map(([titulo, filas]) => (
            <Tarjeta key={titulo} titulo={titulo ? `${titulo} · ${filas.length}` : undefined}>
              {monetarios
                ? <TablaMonetarios filas={filas.slice(0, mostrar)} {...deTabla} />
                : <Tabla filas={filas.slice(0, mostrar)} {...deTabla} pocos={pocos} plazo={plazo} cargandoJornada={puestos == null} columnas={columnas} notaPropia={notaPropia} />}
              {filas.length > mostrar && (
                <button onClick={() => setMostrar((n) => n + POR_PAGINA)} className="boton mt-3 text-[13px]">Ver {Math.min(POR_PAGINA, filas.length - mostrar)} más</button>
              )}
            </Tarjeta>
          ))}
          <p className="text-[12px] text-suave">
            {monetarios ? 'En clases de distribución el cupón no entra y la cifra sale baja.' : 'Al final, los fondos con menos de 3 años, sin nota.'}
          </p>
          </div>
          {lado && (
            <aside className="sticky top-[calc(var(--alto-cabecera,48px)+0.5rem)] max-h-[calc(100dvh-var(--alto-cabecera,48px)-2.75rem)] overflow-y-auto border-2 border-acento">{ficha}</aside>
          )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Qué quiere decir cada marca de la tabla: un botón que abre la lista en una ventana emergente (Esc o fuera la cierra). */
function Leyenda({ monetarios }: { monetarios: boolean }) {
  const marca = 'rounded-sm px-1 text-[11px]'
  const filas: [React.ReactNode, string][] = [
    [<i aria-hidden="true" className="inline-block h-2.5 w-4 bg-tuyo align-[-1px] outline outline-borde" />, 'En tus carteras (■ color de cada una)'],
    ...(monetarios ? [] : [
      [<b className="estrecha text-texto">7.º/22</b>, 'Puesto en su categoría con la nota guardada el lunes'],
      [<><b className="text-sube">▲</b><b className="text-baja">▼</b></>, 'Puestos ganados o perdidos en un mes'],
      [<s>7.º</s>, 'Tachado: puesto de otra semana'],
    ] as [React.ReactNode, string][]),
    [<span className={`${marca} border border-acento/60 font-medium text-acento`}>MI</span>, 'Se puede comprar en MyInvestor'],
    ...(monetarios ? [] : [
      [<span className={`${marca} bg-aviso/15 text-aviso`}>3A</span>, 'Nota con métricas a 3 años (no tiene 5)'],
      [<span className={`${marca} bg-aviso/15 text-aviso`}>de N</span>, 'Categoría con pocos fondos: percentiles poco fiables'],
    ] as [React.ReactNode, string][]),
    [<span className="text-texto">p75</span>, 'Percentil en la categoría (100 = mejor)'],
    [<span className="text-acento">★</span>, 'En seguimiento'],
  ]
  return (
    <>
      <button popoverTarget="leyenda-screener" className="hover:text-texto">Leyenda</button>
      <div id="leyenda-screener" popover="auto" className="m-auto w-[22rem] max-w-[calc(100vw-2rem)] border border-regla bg-panel p-4 text-texto backdrop:bg-fondo/60">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="estrecha text-[17px] font-bold uppercase tracking-[0.02em]">Leyenda</h2>
          <button popoverTarget="leyenda-screener" popoverTargetAction="hide" aria-label="Cerrar" className="min-h-7 min-w-7 text-suave hover:text-texto">✕</button>
        </div>
        <dl className="grid grid-cols-[4.5rem_1fr] items-baseline gap-x-3 gap-y-2 text-[13px]">
          {filas.map(([m, t]) => <Fragment key={t}><dt className="text-right">{m}</dt><dd>{t}</dd></Fragment>)}
        </dl>
      </div>
    </>
  )
}

/** Línea de un desplegable: etiqueta a la izquierda, control a la derecha. */
const Campo = ({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) => (
  <label className="flex items-center justify-between gap-3 border-b border-borde/70 pb-1.5 text-[13px]">
    <span>{etiqueta}</span>{children}
  </label>
)
/** Pastilla que se activa o desactiva. */
const Opcion = ({ on, onClick, disabled, children }: { on: boolean; onClick: () => void; disabled?: boolean; children: React.ReactNode }) => (
  <button type="button" onClick={onClick} aria-pressed={on} disabled={disabled}
    className={`rounded-sm px-2.5 py-0.5 text-[12px] first-letter:uppercase disabled:opacity-50 ${on ? 'bg-acento text-sobre-acento' : 'bg-borde/50 text-texto hover:bg-borde'}`}>{children}</button>
)

const numero = (v: string) => {
  const x = Number(v.replace(',', '.'))
  return v.trim() === '' || !isFinite(x) ? undefined : x
}

/** Campo numérico que guarda lo escrito tal cual («0,» mientras se teclea «0,5») y avisa con el número. */
function CampoNumero({ valor, cambiar, etiqueta }: { valor: number | undefined; cambiar: (v: number | undefined) => void; etiqueta?: string }) {
  const [texto, setTexto] = useState(valor == null ? '' : String(valor).replace('.', ','))
  useEffect(() => { // cambio desde fuera (perfil, quitar filtros)
    if (numero(texto) !== valor) setTexto(valor == null ? '' : String(valor).replace('.', ','))
  }, [valor]) // eslint-disable-line react-hooks/exhaustive-deps
  return <input inputMode="decimal" aria-label={etiqueta} value={texto} onChange={(e) => { setTexto(e.target.value); cambiar(numero(e.target.value)) }} className={`${control} w-20 text-right`} />
}

type PropsTabla = {
  filas: Puntuado[]; sel: string | null; setSel: (i: string) => void; seguidos: Set<string>; seguir: (i: string) => void; conCategoria: boolean
  orden: Orden; setOrden: (o: Orden) => void; jornada: Jornada; sinMI: boolean
  abrir: (i: string) => void // al pulsar una fila
  ficha: React.ReactNode; abierta: boolean // la ficha bajo la fila elegida (o null si va al lado); si está abierta, aquí o al lado
  compacta: boolean // ficha al lado: nombres más estrechos
}

/** Cabecera ordenable: la flecha dice hacia dónde (↑ de menor a mayor, para las cifras donde menos es mejor). */
function Cabecera({ o, texto, titulo, orden, setOrden, clase = '' }: { o: Orden; texto: string; titulo?: string; orden: Orden; setOrden: (o: Orden) => void; clase?: string }) {
  const sube = o !== 'nota' && COLUMNAS[o][1]
  return (
    <th className={`pb-1.5 pl-3 font-normal whitespace-nowrap ${clase}`} title={titulo} aria-sort={orden === o ? (sube ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setOrden(o)} className={`min-h-6 uppercase ${orden === o ? 'text-acento' : 'hover:text-texto'}`}>{texto}{orden === o ? (sube ? ' ↑' : ' ↓') : ''}</button>
    </th>
  )
}

/** Nombre, etiquetas y categoría de un fondo en la lista. */
function CeldaFondo({ f, conCategoria, extra, jornada, sinMI }: { f: Puntuado; conCategoria: boolean; extra?: React.ReactNode; jornada: Jornada; sinMI: boolean }) {
  return (
    <td className="py-2 pl-3 text-left whitespace-normal">
      {jornada.carteras.get(f.isin)?.map((c) => (
        <i key={c.id} title={`En la cartera ${c.nombre}`} aria-label={`En la cartera ${c.nombre}`} role="img"
          className="mr-1.5 inline-block h-2.5 w-2.5 align-[0px]" style={{ background: jornada.tinta.get(c.id) }} />
      ))}
      <a href={`#/fondo/${f.isin}`} onClick={(e) => e.stopPropagation()} className="hover:text-acento">{f.nombre}</a>
      {f.myinvestor && !sinMI && <span className="ml-1.5 rounded-sm border border-acento/60 px-1 align-[1px] text-[11px] font-medium text-acento" title="Se puede comprar en MyInvestor">MI</span>}
      {(f.divisa !== 'EUR' || cubierta(f.nombre)) && <span className="ml-1.5 rounded-sm bg-borde/60 px-1.5 align-[1px] text-[11px] text-suave">{f.divisa}{cubierta(f.nombre) && ' cubierta'}</span>}
      {extra}
      {conCategoria && <span className="block text-[12px] text-suave">{f.categoria}</span>}
    </td>
  )
}

/** Fila de la clasificación: tinte azul claro si es tuyo, contorno azul si está elegida, filete fuerte cada cinco filas.
 *  Si está elegida y la ficha va bajo la fila (pantallas estrechas), va debajo, a todo lo ancho (`columnas`), con el mismo contorno. */
function Fila({ f, i, k, sel, setSel, abrir, ficha, abierta: hayFicha, columnas, seguidos, seguir, jornada, children }: { f: Puntuado; i: number | null; k: number; sel: string | null; setSel: (i: string) => void; abrir: (i: string) => void; ficha: React.ReactNode; abierta: boolean; columnas: number; seguidos: Set<string>; seguir: (i: string) => void; jornada: Jornada; children: React.ReactNode }) {
  const elegida = sel === f.isin
  const tuyo = jornada.carteras.has(f.isin)
  // lo tuyo sigue en azul claro aunque esté elegido; la selección se marca con el contorno azul
  const fondo = tuyo ? 'bg-tuyo' : elegida ? 'bg-acento/15' : 'hover:bg-borde/30'
  const abierta = elegida && hayFicha
  return (
    <>
    {/* al moverse con j/k, la fila no se queda bajo la cabecera pegada de la tabla ni bajo la barra de estado */}
    <tr data-isin={f.isin} aria-current={elegida || undefined} aria-expanded={elegida ? abierta : undefined} onClick={() => abrir(f.isin)} onFocus={() => setSel(f.isin)}
      className={`scroll-mt-[calc(var(--alto-cabecera,48px)+2.5rem)] scroll-mb-10 cursor-pointer border-t ${k > 0 && k % 5 === 0 ? 'border-regla/60' : 'border-borde/70'} ${fondo} ${elegida ? 'outline-2 -outline-offset-2 outline-acento' : ''}`}>
      <td className={`estrecha py-2 pl-3 text-left text-[12px] leading-none ${elegida ? 'text-acento' : 'text-suave'}`}>{i ?? ''}</td>
      {children}
      <td className="pl-2">
        <button onClick={(e) => { e.stopPropagation(); if (!seguidos.has(f.isin)) seguir(f.isin) }} aria-label={seguidos.has(f.isin) ? 'En seguimiento' : 'Añadir a seguimiento'}
          className={`min-h-7 min-w-7 rounded-sm ${seguidos.has(f.isin) ? 'text-acento' : 'text-suave hover:bg-borde/50 hover:text-acento'}`}>{seguidos.has(f.isin) ? '★' : '+'}</button>
      </td>
    </tr>
    {elegida && ficha != null && (
      <tr>
        <td colSpan={columnas} className="p-0 shadow-[inset_2px_0_0_var(--color-acento),inset_-2px_0_0_var(--color-acento),inset_0_-2px_0_var(--color-acento)]">{ficha}</td>
      </tr>
    )}
    </>
  )
}

/** Cifra con su percentil en la categoría debajo (100 = mejor), en el color de su zona. */
const ConPct = ({ v, p, texto, clase = '' }: { v: number | null; p: number | null; texto: string; clase?: string }) =>
  <td className={`pl-3 leading-tight ${v == null ? 'text-suave' : clase}`}>
    {v == null ? '—' : texto}
    {v != null && <Percentil p={p} className="block text-[11px] font-normal" />}
  </td>

/** Puesto en su categoría («7.º/22») y, debajo, los ganados o perdidos en un mes; tachado con su fecha si no es de esta semana. */
function CeldaSemana({ p, ultima }: { p: Puestos | undefined; ultima: string }) {
  if (!p) return <td className="pl-3 text-left text-suave">—</td>
  const v = viejo(p, ultima), m = movimiento(p)
  const puesto = <><span className="text-[15px]">{p.puestos.at(-1)}.º</span><span className="text-[12px] text-suave">/{p.de}</span></>
  if (v) return (
    <td className="estrecha pl-3 text-left leading-tight text-suave">
      <s>{puesto}</s><span className="block text-[12px] text-baja">del {fechaCorta(v)}</span>
    </td>
  )
  return (
    <td className="estrecha pl-3 text-left leading-tight">
      {puesto}
      <span className={`block text-[12px] font-medium ${m == null || m === 0 ? 'text-suave' : m > 0 ? 'text-sube' : 'text-baja'}`}>
        {m == null ? 'sin mes' : m > 0 ? `▲ ${m}` : m < 0 ? `▼ ${-m}` : '= igual'}
        <span className="sr-only">{m == null ? '' : m > 0 ? ' puestos ganados en un mes' : m < 0 ? ' puestos perdidos en un mes' : ' en un mes'}</span>
      </span>
    </td>
  )
}

/** En el móvil la columna del puesto queda fuera de la vista: el movimiento va junto a la nota. */
function MovilMovimiento({ p }: { p: Puestos | undefined }) {
  const m = p ? movimiento(p) : null
  if (!m) return null
  return <span className={`estrecha ml-1.5 text-[13px] font-medium sm:hidden ${m > 0 ? 'text-sube' : 'text-baja'}`}>{m > 0 ? `▲${m}` : `▼${-m}`}</span>
}

// En pantallas anchas la tabla no se desplaza de lado, para que su cabecera se quede pegada al bajar.
function Tabla({ filas, sel, setSel, abrir, ficha, abierta, compacta, seguidos, seguir, conCategoria, orden, setOrden, pocos, plazo, jornada, cargandoJornada, columnas, sinMI, notaPropia }: PropsTabla & { pocos: (f: Puntuado) => number; plazo: Plazo | ''; cargandoJornada: boolean; columnas: string[]; notaPropia: boolean }) {
  const cab = { orden, setOrden }
  const cols = columnas.map((k) => colDe(k, notaPropia))
  return (
    <div className="overflow-x-auto lg:overflow-x-visible">
      <table className={`whitespace-nowrap text-right text-[13px] tabular ${compacta ? '' : 'min-w-[50rem]'}`}>
        <thead className="rotulo sticky top-(--alto-cabecera,48px) z-[1] bg-fondo shadow-[0_1px_0_var(--color-borde)]">
          <tr>
            <th className="w-12 pb-1.5 pl-3 text-left font-normal" title="Lugar en esta lista, con el orden y los filtros de la pantalla (no es el puesto en la categoría)">Orden</th>
            <th className={`pb-1.5 pl-3 text-left font-normal ${compacta ? 'w-[16rem]' : 'w-[22rem]'}`}>Fondo</th>
            {cols.map((c, i) => c.orden
              ? <Cabecera key={i} o={c.orden} texto={c.texto} titulo={c.titulo} clase={c.izq ? 'text-left' : ''} {...cab} />
              : <th key={i} className="pb-1.5 pl-3 text-left font-normal" title={c.titulo}>{c.texto === COLS.puesto.texto && cargandoJornada ? `${c.texto} …` : c.texto}</th>)}
            <th className="relative w-8"><span className="sr-only">Seguir</span></th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <Fila key={f.isin} f={f} i={f.nota == null && orden === 'nota' ? null : i + 1} k={i} sel={sel} setSel={setSel} abrir={abrir} ficha={ficha} abierta={abierta} columnas={cols.length + 3} seguidos={seguidos} seguir={seguir} jornada={jornada}>
              <CeldaFondo f={f} conCategoria={conCategoria} jornada={jornada} sinMI={sinMI} extra={<>
                {f.nota != null && <span className="estrecha ml-1.5 text-[15px] font-extrabold sm:hidden">· {Math.round(f.nota)}</span>}
                <MovilMovimiento p={jornada.puestos.get(f.isin)} />
                {f.solo3a && <span className="ml-1.5 rounded-sm bg-aviso/15 px-1.5 align-[1px] text-[11px] text-aviso" title="Menos de 5 años: métricas a 3 años">3A</span>}
                {pocos(f) > 0 && <span className="ml-1.5 rounded-sm bg-aviso/15 px-1.5 align-[1px] text-[11px] text-aviso" title={`Su categoría solo tiene ${pocos(f)} fondos en el universo: el percentil dice poco`}>de {pocos(f)}</span>}
              </>} />
              {cols.map((c, j) => <Fragment key={j}>{c.celda(f, { jornada, plazo })}</Fragment>)}
            </Fila>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Vista Monetarios: rendimiento reciente en lugar de la nota (especificación, «Vista Monetarios»). */
function TablaMonetarios({ filas, sel, setSel, abrir, ficha, abierta, compacta, seguidos, seguir, conCategoria, orden, setOrden, jornada, sinMI }: PropsTabla) {
  const cab = { orden, setOrden }
  const c = (f: Puntuado, k: string) => [cifraDe(f, k), percentilDe(f, k)] as const
  const rinde = ['1m|rentabilidad', '2m|rentabilidad', '3m|rentabilidad'] as const
  return (
    <div className="overflow-x-auto lg:overflow-x-visible">
      <table className={`whitespace-nowrap text-right text-[13px] tabular ${compacta ? '' : 'min-w-[50rem]'}`}>
        <thead className="rotulo sticky top-(--alto-cabecera,48px) z-[1] bg-fondo shadow-[0_1px_0_var(--color-borde)]">
          <tr className="text-[11px]">
            <th colSpan={2} />
            <th colSpan={3} className="border-b border-borde pb-1 pl-3 text-center font-normal">Lo que rinde ahora, en % anual</th>
            <th colSpan={5} />
          </tr>
          <tr>
            <th className="w-12 pb-1.5 pl-3 text-left font-normal" title="Lugar en esta lista, con el orden y los filtros de la pantalla (no es el puesto en la categoría)">Orden</th>
            <th className={`pb-1.5 pl-3 text-left font-normal ${compacta ? 'w-[16rem]' : 'w-[22rem]'}`}>Fondo</th>
            <Cabecera o="m1" texto="Último mes" titulo="Lo que ha ganado el último mes, pasado a un año (% anual)" {...cab} />
            <Cabecera o="m2" texto="2 meses" titulo="Lo que ha ganado en los últimos 2 meses, pasado a un año (% anual)" {...cab} />
            <Cabecera o="m3" texto="3 meses" titulo="Lo que ha ganado en los últimos 3 meses, pasado a un año (% anual)" {...cab} />
            <Cabecera o="dif" texto="vs €STR" titulo="3 meses: puntos que rinde por encima (o por debajo) del €STR medio de esos 3 meses" {...cab} />
            <Cabecera o="m12" texto="12 meses" titulo="Lo que ha ganado de verdad en los últimos 12 meses" {...cab} />
            <Cabecera o="mneg" texto="Meses < 0" titulo="Meses naturales en pérdidas en los últimos 12; un monetario no debería tener ninguno" {...cab} />
            <Cabecera o="ter" texto="TER" {...cab} />
            <th className="relative w-8"><span className="sr-only">Seguir</span></th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => {
            const [dif, pDif] = c(f, '3m|diferencial_estr')
            const [neg, pNeg] = c(f, '12m|meses_negativos')
            return (
              <Fila key={f.isin} f={f} i={i + 1} k={i} sel={sel} setSel={setSel} abrir={abrir} ficha={ficha} abierta={abierta} columnas={10} seguidos={seguidos} seguir={seguir} jornada={jornada}>
                <CeldaFondo f={f} conCategoria={conCategoria} jornada={jornada} sinMI={sinMI} />
                {rinde.map((k) => {
                  const [v, p] = c(f, k)
                  return <ConPct key={k} v={v} p={p} texto={pct(v, 2, false)} clase={k === '3m|rentabilidad' ? 'font-medium' : ''} />
                })}
                <ConPct v={dif} p={pDif} texto={pct(dif, 2)} clase={tono(dif)} />
                <ConPct v={cifraDe(f, '1a|rentabilidad')} p={percentilDe(f, '1a|rentabilidad')} texto={pct(cifraDe(f, '1a|rentabilidad'), 2, false)} />
                <ConPct v={neg} p={pNeg} texto={cifra(neg, 0)} clase={neg ? 'text-baja' : ''} />
                <td className="pl-3">{f.ter == null ? <span className="text-suave">—</span> : `${cifra(f.ter)} %`}</td>
              </Fila>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
