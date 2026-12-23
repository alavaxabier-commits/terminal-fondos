import { Fragment, useEffect, useMemo, useState } from 'react'
import { cifra, hoy, pct } from '../calculo/formato'
import { aPesosTipo, BLOQUES, BLOQUES_NOTA, GRUPOS_PESOS, grupoPesos, NOMBRE_BLOQUE, PESOS_TIPO_DEFECTO, PLAZOS, type Bloque, type GrupoPesos, type PesosTipo, type Plazo } from '../calculo/nota'
import { cifraDe, COLUMNAS, ligas, pocosDetras, unaPorFondo, conLimite, cubierta, DE_MONETARIOS, deModo, METRICAS_RANGO, type MetricaRango, type Rango, grupo, grupos, indexada, NOMBRE_GRUPO, mediana, MIN_CATEGORIA, ordenar, pasa, percentilDe, puntuar, textoExpo, tipoActivo, TIPOS, vistaMonetarios, type Filtros, type Modo, type Orden, type Puntuado, type RangoExpo } from '../calculo/screener'
import { DIMENSIONES, type ExpoFondo } from '../calculo/exposicion'
import { movimiento, tintas, ultimaSemana, viejo, type Puestos } from '../calculo/jornada'
import TarjetaFondo, { type VistaFicha } from '../componentes/TarjetaFondo'
import type { Senal } from '../calculo/senales'
import { revisar } from '../datos/revision'
import { useTeclasLista } from '../componentes/teclas'
import { alternar } from '../datos/bandeja'
import * as q from '../datos/consultas'
import Fallo from '../componentes/Fallo'
import CajaNota from '../componentes/CajaNota'
import Ligas, { LIGAS_VISTAS } from '../componentes/Ligas'
import NubeFondos, { LeyendaNube } from '../componentes/NubeFondos'
import { MAPA_MONETARIOS, mapas, puntosDe, type ClaveMapa } from '../calculo/mapa'
import { MiniTarjeta } from '../componentes/TarjetaCartera'

const POR_PAGINA = 100
/** Cómo se ven los fondos que pasan los filtros. */
type Forma = 'lista' | 'categorias' | 'mapa'
const FORMAS: [Forma, string][] = [['lista', 'Lista'], ['categorias', 'Por categoría'], ['mapa', 'Mapa']]
type Gestion = 'todas' | 'indexada' | 'activa' | 'separados'
const GESTIONES: [Gestion, string, string][] = [['todas', 'Todas', ''], ['indexada', 'Indexadas', 'indexadas'], ['activa', 'Activas', 'activas'], ['separados', 'Separadas', 'separadas']]
type Panel = 'perfil' | 'liga' | 'cartera' | 'coste' | 'metricas' | 'exposicion' | 'donde' | 'columnas' | 'pesos' | null
/** Con cuántos se compara un fondo con nota, si son menos de MIN_CATEGORIA (0 si son bastantes o no se sabe). */
const conPocos = (f: Puntuado, puestos: Map<string, Puestos> | null) => { const de = puestos?.get(f.isin)?.de ?? 0; return f.nota != null && de < MIN_CATEGORIA ? de : 0 }
/** Lo de la jornada que necesitan las filas: puestos de la nota guardada, carteras de cada fondo y la tinta de cada cartera. */
type Jornada = { puestos: Map<string, Puestos>; ultima: string; carteras: Map<string, { id: number; nombre: string }[]>; tinta: Map<number, string> }
/** La barra de desplegables, en dos grupos con su rótulo (Columnas va aparte, en la cabecera de la tabla). */
const BARRA: [string, Panel[]][] = [['Filtrar', ['liga', 'coste', 'metricas', 'exposicion', 'donde']], ['Nota', ['perfil', 'pesos', 'cartera']]]
const TITULO_TU_NOTA = 'Con tus pesos y plazo; la de la ficha es la guardada el lunes con los pesos por defecto'
const fechaCorta = (f: string) => new Date(f + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
const control = 'border border-gris bg-panel px-3 py-1.5 text-texto outline-none focus:border-foco'

// Lo elegido se guarda en la pestaña (sessionStorage) para encontrarlo igual al volver de una ficha.
const CLAVE = 'screener'
type Guardado = { pesos: PesosTipo; tipoPesos: GrupoPesos; filtros: Filtros; modo: Modo; carteraId: number | ''; excluirSuyos: boolean; sel: string | null; abierta: boolean; vista: VistaFicha; forma: Forma; mapa: ClaveMapa; plazoMapa: '1a' | '3a' | '5a'; mostrar: number; orden: Orden; plazo: Plazo | ''; y: number }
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
/** `ancho`, en rem (por defecto, ANCHO_COL). */
type Col = { texto: string; titulo?: string; orden?: Orden; izq?: boolean; ancho?: number; celda: (f: Puntuado, x: { jornada: Jornada; plazo: Plazo | '' }) => React.ReactNode }
const fmtMetrica: Record<MetricaRango, (v: number | null) => string> = {
  rentabilidad: (v) => pct(v), volatilidad: (v) => pct(v, 1, false), sharpe: (v) => cifra(v), max_caida: (v) => pct(v),
}
const CORTO: Record<MetricaRango, string> = { rentabilidad: 'Rent.', volatilidad: 'Volat.', sharpe: 'Sharpe', max_caida: 'Caída' }
const ANCHO_COL = 4.1
const COLS: Record<string, Col> = {
  puesto: { texto: 'Puesto', izq: true, ancho: 5, titulo: 'Puesto en su categoría con la nota guardada el lunes (pesos por defecto) y puestos ganados o perdidos desde hace 4 semanas',
    celda: (f, x) => <CeldaSemana p={x.jornada.puestos.get(f.isin)} ultima={x.jornada.ultima} /> },
  nota: { texto: 'Nota', orden: 'nota', ancho: 3.4, celda: (f, x) => (
    <td className="pr-2">
      {f.nota == null ? <span className="text-suave" title={x.plazo ? `Sin ${anos(x.plazo)} de historial` : 'Menos de 3 años de historial'}>—</span>
        : <CajaNota nota={f.nota} className="h-6.5 w-9 align-middle text-base" />}
    </td>) },
  ter: { texto: 'TER', orden: 'ter', titulo: 'TER: lo que cobra al año, %', ancho: 3.6, celda: (f) => <td className="pr-2">{f.ter == null ? <span className="text-suave">—</span> : cifra(f.ter)}</td> },
  srri: { texto: 'SRRI', orden: 'srri', celda: (f) => <td className="pr-2">{f.srri ?? <span className="text-suave">—</span>}</td> },
  patrimonio: { texto: 'Patrim.', orden: 'patrimonio', titulo: 'Patrimonio del fondo, en millones de euros', ancho: 5,
    celda: (f) => <td className="pr-2">{f.patrimonio_meur == null ? <span className="text-suave">—</span> : cifra(f.patrimonio_meur, 0)}</td> },
  ...Object.fromEntries(PLAZOS.flatMap((p) => METRICAS_RANGO.map(([n, nombre]): [string, Col] => {
    const k = `${p}|${n}`
    return [k, { texto: `${CORTO[n]} ${p}`, orden: k, titulo: `${nombre} a ${anos(p)}${n === 'sharpe' ? '' : ', %'}`, celda: (f) => (
      <ConPct v={cifraDe(f, k)} p={percentilDe(f, k)} texto={fmtMetrica[n](cifraDe(f, k))} />) }]
  }))),
  // rendimiento reciente de la vista Monetarios: solo lo tienen los monetarios y la renta fija a corto y ultracorto
  ...Object.fromEntries(([['m1', '1m', 'Último mes'], ['m2', '2m', '2 meses'], ['m3', '3m', '3 meses']] as const).map(([o, v, t]): [string, Col] => [o, {
    texto: `Rinde ${v.toUpperCase()}`, orden: o, ancho: 5, titulo: `${t}: lo que ha ganado, pasado a un año (% anual; monetarios y renta fija a corto)`,
    celda: (f) => <ConPct v={cifraDe(f, `${v}|rentabilidad`)} p={percentilDe(f, `${v}|rentabilidad`)} texto={pct(cifraDe(f, `${v}|rentabilidad`), 2, false)} />,
  }])),
  m12: { texto: '12 meses', orden: 'm12', ancho: 5, titulo: 'Lo que ha ganado de verdad en los últimos 12 meses, %',
    celda: (f) => <ConPct v={cifraDe(f, '1a|rentabilidad')} p={percentilDe(f, '1a|rentabilidad')} texto={pct(cifraDe(f, '1a|rentabilidad'), 2, false)} /> },
  dif: { texto: 'vs €STR', ancho: 5, orden: 'dif', titulo: '3 meses: puntos por encima del €STR medio (monetarios y renta fija a corto)',
    celda: (f) => <ConPct v={cifraDe(f, '3m|diferencial_estr')} p={percentilDe(f, '3m|diferencial_estr')} texto={pct(cifraDe(f, '3m|diferencial_estr'), 2)} /> },
  mneg: { texto: 'Meses < 0', ancho: 5.2, orden: 'mneg', titulo: 'Meses naturales en pérdidas en los últimos 12 (monetarios y renta fija a corto)',
    celda: (f) => <ConPct v={cifraDe(f, '12m|meses_negativos')} p={percentilDe(f, '12m|meses_negativos')} texto={cifra(cifraDe(f, '12m|meses_negativos'), 0)} /> },
}
const colDe = (k: string, notaPropia: boolean): Col => (notaPropia && k === 'nota' ? { ...COLS[k], texto: 'Tu nota', titulo: TITULO_TU_NOTA } : COLS[k])
/** Las de la vista Monetarios, que no se eligen: lo que rinde ahora en lugar de la nota. */
const COLS_MONETARIOS = ['m1', 'm2', 'm3', 'dif', 'm12', 'mneg', 'ter']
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
  const [forma, setForma] = useState<Forma>(g.forma ?? 'lista')
  const [claveMapa, setClaveMapa] = useState<ClaveMapa>(g.mapa ?? 'riesgo')
  const [plazoMapa, setPlazoMapa] = useState(g.plazoMapa ?? '3a')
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
      // pestaña nueva (nada guardado): arranca con el perfil «Por defecto», que se edita en Ajustes; los filtros que trae
      // un plan («Buscar fondos») se quedan
      const d = !g.pesos && ps.find((p) => p.nombre === 'Por defecto')
      if (d) { setPesos(aPesosTipo(d.pesos)); if (!g.filtros) { const x = deModo(d.modo, d.filtros as Filtros); setFiltros({ soloMyinvestor: true, ...x.filtros }); setModo(x.modo) } }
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
  useEffect(() => escribir({ pesos, tipoPesos, filtros, modo, carteraId, excluirSuyos, sel, abierta, vista, forma, mapa: claveMapa, plazoMapa, mostrar, orden, plazo }), [pesos, tipoPesos, filtros, modo, carteraId, excluirSuyos, sel, abierta, vista, forma, claveMapa, plazoMapa, mostrar, orden, plazo])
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
    if (!datos) return []
    const xs = unaPorFondo(ordenar(puntuar(datos.filter((f) => pasa(f, filtros, hoy(), excluir, expo ?? undefined)), pesos, div, plazo || undefined), ordenEf), deCarteras)
    return ordenEf === 'nota' ? pocosDetras(xs, (f) => conPocos(f, puestos) > 0) : xs
  }, [datos, filtros, excluirSuyos, enCartera, pesos, div, ordenEf, plazo, expo, deCarteras, puestos])
  // todo el universo con la misma nota, para las alternativas de la tarjeta (no dependen de los filtros)
  const todos = useMemo(() => (datos ? puntuar(datos, pesos, div, plazo || undefined) : []), [datos, pesos, div, plazo])
  const pocos = (f: Puntuado) => conPocos(f, puestos)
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
  const porLigas = useMemo(() => (forma === 'categorias'
    ? ligas(puntuados.filter((f) => !conPocos(f, puestos)), monetarios ? (f) => cifraDe(f, '3m|rentabilidad') : (f) => f.nota, deCarteras) : []),
  [forma, puntuados, puestos, monetarios, deCarteras])
  const mapa = useMemo(() => (monetarios ? MAPA_MONETARIOS : mapas(plazoMapa)[claveMapa]), [monetarios, plazoMapa, claveMapa])
  const visibles = forma === 'mapa' ? puntuados : forma === 'categorias' ? porLigas.slice(0, LIGAS_VISTAS).flatMap((l) => (l.tuyo ? [...l.top, l.tuyo] : l.top))
    : listas.flatMap(([, filas]) => filas.slice(0, mostrar))
  const primera = visibles[0]?.isin
  const sigue = (forma === 'lista' ? visibles : puntuados).some((f) => f.isin === sel)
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
    <TarjetaFondo f={elegido} todos={todos} plazo={plazo} tinta={jornada.tinta.get(jornada.carteras.get(elegido.isin)?.[0].id ?? -1)} monetario={monetarios} cats={cats} pocos={pocos(elegido)}
      seguido={seguidos.has(elegido.isin)} seguir={() => seguirFondo(elegido.isin)} senales={senales.get(elegido.isin) ?? []} notaPropia={notaPropia}
      pesos={pesos[grupoPesos(elegido.categoria, indexada(elegido))]} vista={vista} setVista={setVista} cerrar={lado ? undefined : () => setAbierta(false)}
      tuyos={deCarteras} elegir={(i) => { if (visibles.some((x) => x.isin === i)) setSel(i); else location.hash = `#/fondo/${i}` }} />
  ) : null
  const deTabla = { sel, setSel, abrir: pulsar, ficha: lado ? null : ficha, abierta: !!ficha, seguidos, conCategoria: elegidas.length !== 1, orden: ordenEf, setOrden, jornada, sinMI: !!filtros.soloMyinvestor }

  const rangosPuestos = (Object.entries(filtros.rangos ?? {}) as [MetricaRango, Rango | undefined][])
    .filter((e): e is [MetricaRango, Rango] => !!e[1] && (e[1].min != null || e[1].max != null))
  const ponRango = (m: MetricaRango, x: Partial<Rango>) => filtrar({ rangos: { ...filtros.rangos, [m]: { plazo: '3a', ...filtros.rangos?.[m], ...x } } })
  const ponExpo = (dim: string, r: RangoExpo | undefined) => filtrar({ exposicion: { ...filtros.exposicion, [dim]: r } })
  const quitarTodos = () => { setFiltros({}); setCarteraId(''); setExcluirSuyos(false); setMostrar(POR_PAGINA) }

  const enMapa = useMemo(() => (forma === 'mapa' ? puntosDe(puntuados, mapa).length : 0), [forma, puntuados, mapa])
  // la línea de resultado: medianas de lo que pasa los filtros
  const mi = puntuados.filter((f) => f.myinvestor).length
  const sobre = (xs: (number | null | undefined)[], f: (v: number) => string, que: string, mejor: 'max' | 'min' | null, cola = '') => {
    const v = xs.filter((x): x is number => x != null)
    return v.length ? `${que} ${f(mediana(v)!)}${mejor ? ` (${mejor === 'max' ? 'mejor' : 'mínimo'} ${f(Math[mejor](...v))})` : ''}${cola}` : ''
  }
  const resultado = datos ? [
    `${cifra(puntuados.length, 0)} fondos, una clase de cada uno`, !filtros.soloMyinvestor && `${cifra(mi, 0)} en MyInvestor`,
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
  // la barra: cada desplegable con lo que tiene puesto; con borde grueso si tiene algo distinto de lo de por defecto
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
            {perfiles.map((p) => <button key={p.id} onClick={() => aplicarPerfil(String(p.id))} className="boton min-h-8 text-sm">{p.nombre}</button>)}
          </div>
        ) : <p className="text-sm text-suave">Aún no hay perfiles: guarda los filtros y los pesos de ahora.</p>}
        <form onSubmit={(e) => { e.preventDefault(); guardarPerfil() }} className="flex flex-wrap items-center gap-2 border-t border-borde pt-3">
          <label htmlFor="nombre-perfil" className="sr-only">Nombre del perfil</label>
          <input id="nombre-perfil" value={nombrePerfil} onChange={(e) => { setNombrePerfil(e.target.value); setGuardado('') }}
            placeholder="Nombre del perfil" className={`${control} min-w-0 flex-1`} />
          <button type="submit" disabled={!nombrePerfil.trim()} className="boton-pri">{existe ? 'Sustituir' : 'Guardar'}</button>
        </form>
        {existe && !guardado && <p role="status" className="text-sm text-aviso">Ya hay un perfil «{existe.nombre}»: se sustituirán sus pesos y filtros.</p>}
        {guardado && <p role="status" className="text-sm text-sube">Guardado «{guardado}»: guarda pesos y filtros.</p>}
      </div>
    ),
    liga: (
      <div className="space-y-2.5">
        <fieldset className="space-y-1.5">
          <legend className="flex w-full items-baseline justify-between gap-2 text-sm">
            <span>Categorías ({categorias.length}){elegidas.length > 0 && `: ${elegidas.length} elegida${elegidas.length > 1 ? 's' : ''}`}</span>
            {elegidas.length > 0 && <button onClick={() => filtrar({ categorias: undefined })} className="text-xs font-medium underline">todas</button>}
          </legend>
          <input type="search" value={buscaCat} onChange={(e) => setBuscaCat(e.target.value)} placeholder="Buscar categoría" aria-label="Buscar categoría" className={`${control} w-full text-sm`} />
          <div className="max-h-64 w-80 max-w-full overflow-y-auto pr-1 text-sm">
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
          {!filtros.tipo && <p className="text-xs text-suave">Monetarios con renta fija a corto o ultracorto: se ven en la tabla de monetarios.</p>}
        </fieldset>
        <div className="space-y-1.5">
          <span className="text-sm">Gestión</span>
          <div role="group" aria-label="Gestión" className="flex casillas text-xs">
            {GESTIONES.map(([k, t]) => (
              <button key={k} aria-pressed={gestionVista === k} onClick={() => elegirGestion(k)}
                className={`flex-1 px-2 py-1 ${gestionVista === k ? 'bg-acento text-sobre-acento' : 'text-suave hover:text-texto'}`}>{t}</button>
            ))}
          </div>
          <p className="text-xs text-suave">«Separadas»: dos tablas, indexados y activos. Sin gestión conocida, un fondo cuenta como activo.</p>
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
        <p className="text-xs text-suave">Con una cartera, la nota suma el bloque Diversificación.</p>
      </div>
    ),
    coste: (
      <div className="space-y-2.5">
        <Campo etiqueta="TER máximo (%)"><CampoNumero valor={filtros.terMax} cambiar={(v) => filtrar({ terMax: v })} /></Campo>
        <Campo etiqueta="SRRI máximo">
          <span className="flex gap-0.5" role="group" aria-label="SRRI máximo">
            {[1, 2, 3, 4, 5, 6, 7].map((i) => (
              <button key={i} onClick={() => filtrar({ srriMax: filtros.srriMax === i ? undefined : i })} aria-pressed={filtros.srriMax === i}
                className={`grid h-5 w-5 place-items-center text-xs ${filtros.srriMax === i ? 'bg-acento text-sobre-acento' : filtros.srriMax != null && i < filtros.srriMax ? 'bg-acento/25 text-texto' : 'bg-borde/60 text-suave hover:text-texto'}`}>{i}</button>
            ))}
          </span>
        </Campo>
        <Campo etiqueta="Antigüedad mínima (años)"><CampoNumero valor={filtros.anosMin} cambiar={(v) => filtrar({ anosMin: v })} /></Campo>
        <Campo etiqueta="Patrimonio mínimo (M€)"><CampoNumero valor={filtros.patrimonioMin} cambiar={(v) => filtrar({ patrimonioMin: v })} /></Campo>
      </div>
    ),
    metricas: (
      <div className="space-y-2.5">
        <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-2 gap-y-1.5 text-sm">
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
        <p className="text-xs text-suave">En % salvo el Sharpe; la caída, en positivo (hasta 20 = no ha caído más de un 20 %). Los fondos sin esa cifra (sin historial suficiente) no pasan.</p>
      </div>
    ),
    exposicion: (
      <div className="space-y-2.5">
        {!expo && (errorExpo ? <p role="status" className="text-sm text-baja">No se ha podido bajar la exposición: abre «Exposición» para volver a intentarlo.</p> : <p className="text-sm text-suave">Cargando la exposición de los fondos…</p>)}
        {reglasExpo.length > 0 && (
          <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-2 gap-y-1.5 text-sm">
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
        <p className="text-xs text-suave">En % del fondo entero (la duración, en años). Regiones, sectores, tamaño y estilo salen de la parte en acciones; tipo de bono y calidad, de la parte en bonos. Los fondos sin ese desglose no pasan.</p>
      </div>
    ),
    columnas: (
      <div className="space-y-2.5">
        {columnas.map((k, i) => (
          <Campo key={i} etiqueta={`Columna ${i + 3}`}>
            <select value={k} onChange={(e) => setColumnas((c) => c.map((x, j) => (j === i ? e.target.value : x)))} className={`${control} max-w-48`}>
              {Object.entries(COLS).filter(([id]) => id !== 'm12').map(([id, c]) => <option key={id} value={id}>{c.titulo && id !== 'puesto' ? c.titulo : c.texto}</option>)}
            </select>
          </Campo>
        ))}
        <p className="text-xs text-suave">Orden y Fondo son fijas. Se recuerdan en este navegador. «Rinde 1M/2M/3M», «vs €STR» y «Meses &lt; 0» solo los tienen los monetarios y la renta fija a corto y ultracorto plazo.</p>
        <button type="button" onClick={() => setColumnas(COLS_DEFECTO)} className="boton w-full text-sm">Columnas por defecto</button>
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
        <div role="group" aria-label="Plazo de las métricas de la nota" className="flex casillas text-xs">
          {(['', ...PLAZOS] as const).map((p) => (
            <button key={p} aria-pressed={plazo === p} onClick={() => setPlazo(p)}
              className={`flex-1 px-2 py-0.5 ${plazo === p ? 'bg-acento text-sobre-acento' : 'text-suave hover:text-texto'}`}>{p ? p.toUpperCase() : 'Auto'}</button>
          ))}
        </div>
        {BLOQUES_NOTA.map((k) => (
          <label key={k} className={`grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 text-sm ${k === 'diversificacion' && !div ? 'text-suave' : ''}`}>
            <span>{NOMBRE_BLOQUE[k]}</span><span className="text-right tabular">{k === 'diversificacion' && !div ? '—' : `${Math.round(pesoReal(k) * 100)} %`}</span>
            <input type="range" min={0} max={50} value={editados[k]} disabled={k === 'diversificacion' && !div} aria-label={`Peso de ${NOMBRE_BLOQUE[k]}`}
              onChange={(e) => setPesos((p) => ({ ...p, [tipoPesos]: { ...p[tipoPesos], [k]: +e.target.value } }))} className="col-span-2 accent-acento" />
          </label>
        ))}
        <p className="text-xs text-suave">
          Cada fondo usa los pesos de su grupo (los indexados, los suyos); estos son los de {tipoPesos}.{' '}
          {plazo ? `Métricas a ${anos(plazo)}; los fondos sin ese historial no tienen nota.` : 'Plazo auto: el más largo de cada fondo (5 años, o 3), como la nota guardada.'}{' '}
          {div ? 'Diversificación: 1 − correlación media con la cartera elegida (3 años), en percentil de su categoría.' : 'Diversificación necesita una cartera (en «Cartera»).'}
        </p>
        <button type="button" onClick={() => setPesos(PESOS_TIPO_DEFECTO)} className="boton w-full text-sm">Pesos por defecto (todos los tipos)</button>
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
    <div data-desplegable role="dialog" aria-label={titulos[k]} ref={dentro} className={`aparece flota z-20 panel p-4 ${clase}`}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="estrecha text-lg font-semibold">{titulos[k]}</h2>
        <button onClick={() => setPanel(null)} aria-label="Cerrar" className="min-h-7 min-w-7 text-suave hover:text-texto">✕</button>
      </div>
      {contenido[k]}
    </div>
  )

  return (
    <div className="space-y-2.5">
      {/* Sin título a la vista (la pestaña de arriba ya dice Screener): la altura, para la tabla. */}
      <h1 className="sr-only">Screener</h1>

      {/* Pestañas de liga (el tipo de activo, solo aquí) y, a su derecha, el grupo del tipo elegido (región o estilo, tipo de
          bono, perfil), siempre a la vista. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div role="group" aria-label="Tipo de activo" className="pestanas">
        {([undefined, ...TIPOS] as (Filtros['tipo'] | undefined)[]).map((t) => (
          <button key={t ?? 'todos'} aria-pressed={filtros.tipo === t} onClick={() => filtrar({ tipo: t, grupo: undefined, categorias: undefined })}
            className="pestana">
            {t ?? 'Todos'}
          </button>
        ))}
      </div>
      {filtros.tipo && grupos(filtros.tipo).length > 0 && (
        <div role="group" aria-label={NOMBRE_GRUPO[filtros.tipo]} className="pestanas">
          <button aria-pressed={!filtros.grupo} onClick={() => filtrar({ grupo: undefined, categorias: undefined })} className="pestana">todos</button>
          {grupos(filtros.tipo).filter((g) => porGrupo.get(g)).map((g) => (
            <button key={g} aria-pressed={filtros.grupo === g} title={`${porGrupo.get(g)} fondos`} onClick={() => filtrar({ grupo: filtros.grupo === g ? undefined : g, categorias: undefined })} className="pestana">
              {g === 'otros' ? 'resto' : g}{filtros.grupo === g && <span className="font-normal opacity-75"> {porGrupo.get(g)}</span>}
            </button>
          ))}
        </div>
      )}
      </div>

      {/* Filtros y nota: un botón por desplegable, con lo que tiene puesto. En el móvil, una fila que se desliza y los desplegables,
          fijos en la pantalla (la fila los recortaría). */}
      <div role="toolbar" aria-label="Filtros y pesos" className="flex items-center gap-1.5 max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:py-px max-sm:[scrollbar-width:none] sm:flex-wrap">
        {BARRA.map(([rotulo, ks]) => (
          <div key={rotulo} role="group" aria-label={rotulo} className="flex shrink-0 items-center gap-1.5 sm:shrink sm:flex-wrap">
            {desplegables.filter((d) => ks.includes(d.k)).map((d) => (
              <div key={d.k} data-desplegable className="relative min-w-0">
                <button onClick={() => abrir(d.k)} aria-expanded={panel === d.k} disabled={d.no} title={`${d.t}: ${d.v}`}
                  className={`flex min-h-9 max-w-56 items-center gap-1.5 border px-2.5 text-sm disabled:opacity-60 ${panel === d.k ? 'border-texto bg-texto text-fondo'
                    : d.puesto ? 'border-acento bg-panel text-texto ring-1 ring-acento' : 'border-gris bg-panel text-texto hover:border-acento'}`}>
                  <span className={`shrink-0 ${d.puesto ? 'opacity-80' : ''}`}>{d.t}</span>{d.puesto && <span className="min-w-0 truncate text-left font-semibold">{d.v}</span>}<span aria-hidden="true" className="text-xs">▾</span>
                </button>
                {panel === d.k && d.k !== 'pesos' && desplegable(d.k as Exclude<Panel, null>, 'max-sm:fixed max-sm:inset-x-3 max-sm:top-24 max-sm:max-h-[calc(100dvh-9rem)] max-sm:overflow-y-auto sm:absolute sm:left-0 sm:top-full sm:mt-1 sm:w-[22rem] sm:max-w-[calc(100vw-2rem)]')}
              </div>
            ))}
          </div>
        ))}
        {(filtros.tipo || desplegables.some((d) => d.puesto && d.k !== 'pesos')) && <button onClick={quitarTodos} className="shrink-0 px-1 text-xs text-suave underline hover:text-texto">Quitar filtros</button>}
      </div>
      {avisoDiv && <p role="status" className="text-sm text-aviso">{avisoDiv}</p>}
      {error && <Fallo>No se ha podido leer: {error}</Fallo>}
      {errorJornada && <p role="status" className="text-sm text-baja">No se han podido leer los puestos de la semana ({errorJornada}): la tabla sale sin puestos ni movimiento.</p>}

      <div className="relative">
        {/* Pesos: a la derecha, encima de la tabla, para ver la nota moverse mientras se afinan; en pantallas estrechas, encima de todo. */}
        {panel === 'pesos' && desplegable('pesos', 'lg:absolute lg:right-0 lg:top-0 lg:w-[23rem] lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto')}
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-sm">
            {!datos ? <p className="text-suave">Cargando el universo…</p>
              : conReglas && !expo ? (errorExpo ? <p role="status" className="text-baja">No se ha podido bajar la exposición: abre «Exposición» para volver a intentarlo.</p> : <p className="text-suave">Cargando la exposición de los fondos…</p>)
              : <p role="status" title={resultado} className="min-w-0 max-sm:truncate">{resultado}</p>}
            <div className="flex items-center gap-3 text-xs text-suave">
              <div role="group" aria-label="Cómo se ven" className="pestanas">
                {FORMAS.map(([k, t]) => <button key={k} onClick={() => setForma(k)} aria-pressed={forma === k} className="pestana px-2.5! py-1! text-xs!">{t}</button>)}
              </div>
              {forma === 'lista' && <div data-desplegable className="relative">
                <button onClick={() => abrir('columnas')} aria-expanded={panel === 'columnas'} disabled={monetarios} title={monetarios ? 'Columnas fijas en monetarios' : 'Elegir las columnas de la tabla'}
                  className={`boton min-h-7 px-2 text-xs disabled:opacity-60 ${columnas.join() !== COLS_DEFECTO.join() ? 'text-acento' : ''}`}>Columnas ▾</button>
                {panel === 'columnas' && desplegable('columnas', 'absolute right-0 top-full mt-1 w-[22rem] max-w-[calc(100vw-2rem)]')}
              </div>}
              <Leyenda monetarios={monetarios} />
            </div>
          </div>
          {/* En pantalla ancha: la tabla, a su ancho, a la izquierda; la ficha, en el hueco que deja, fija y con su propio
              desplazamiento, para ver a la vez las filas y el fondo elegido. */}
          <div className={lado ? 'grid grid-cols-[minmax(0,1fr)_25rem] items-start gap-2.5' : ''}>
          <div className="min-w-0 space-y-2.5">
          {forma === 'categorias' ? (
            <Ligas ligas={porLigas} sel={lado ? sel : null} abrir={(i) => { if (lado) setSel(i); else location.hash = `#/fondo/${i}` }}
              abrirCategoria={(c) => { filtrar({ categorias: [c] }); setForma('lista') }} carteras={deCarteras} tinta={jornada.tinta} monetarios={monetarios} />
          ) : forma === 'mapa' ? (<>
            <section className="panel p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex max-w-full flex-wrap items-center gap-2">
                  {!monetarios && <div role="group" aria-label="Qué compara el mapa" className="pestanas">
                    {(Object.entries(mapas(plazoMapa)) as [ClaveMapa, typeof mapa][]).map(([k, x]) => <button key={k} onClick={() => setClaveMapa(k)} aria-pressed={claveMapa === k} className="pestana py-1!">{x.nombre}</button>)}
                  </div>}
                  {!monetarios && claveMapa === 'riesgo' && <div role="group" aria-label="Plazo del mapa" className="pestanas">
                    {(['1a', '3a', '5a'] as const).map((p) => <button key={p} onClick={() => setPlazoMapa(p)} aria-pressed={plazoMapa === p} className="pestana px-2.5! py-1!">{p.toUpperCase()}</button>)}
                  </div>}
                </div>
                <h2 className="text-sm">{mapa.pregunta}</h2>
              </div>
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs text-suave">
                <p><b className="text-texto">{mapa.y.texto}</b> y {mapa.x.texto} · {cifra(enMapa, 0)} de {cifra(puntuados.length, 0)} fondos{enMapa < puntuados.length && `; ${mapa.fuera ?? 'el resto no tiene estos datos'}`}</p>
                <LeyendaNube notas={!monetarios} />
              </div>
              <NubeFondos filas={puntuados} mapa={mapa} notas={!monetarios} sel={sel} tuyos={deCarteras} elegir={(i) => { setSel(i); setAbierta(true) }} className="h-80 sm:h-[clamp(20rem,calc(100dvh-24.5rem),44rem)]" />
              <p className="mt-1 text-xs text-suave">Líneas de puntos: la mediana de los que se ven.{enMapa >= 200 && ' Fuera del mapa, el 1 % de cada extremo.'}</p>
            </section>
            {!lado && ficha && <div className="panel">{ficha}</div>}
          </>) : (<>
          {listas.map(([titulo, filas]) => (
            <section key={titulo}>
              {titulo && <h2 className="mb-2 text-lg font-semibold">{titulo}, {filas.length}</h2>}
              <Tabla filas={filas.slice(0, mostrar)} {...deTabla} pocos={pocos} plazo={plazo} cargandoJornada={puestos == null} columnas={monetarios ? COLS_MONETARIOS : columnas} notaPropia={notaPropia} />
              {filas.length > mostrar && (
                <button onClick={() => setMostrar((n) => n + POR_PAGINA)} className="boton mt-3 text-sm">Ver {Math.min(POR_PAGINA, filas.length - mostrar)} más</button>
              )}
            </section>
          ))}
          <p className="text-xs text-suave">
            {monetarios ? 'En clases de distribución el cupón no entra y la cifra sale baja.' : 'Al final, los que se comparan con menos de 5 fondos y los de menos de 3 años, sin nota.'}
          </p>
          </>)}
          </div>
          {lado && (
            <aside className="sticky top-[calc(var(--alto-cabecera,48px)+0.5rem)] max-h-[calc(100dvh-var(--alto-cabecera,48px)-2.75rem)] overflow-y-auto panel">{ficha}</aside>
          )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Qué quiere decir cada marca de la tabla: un botón que abre la lista en una ventana emergente (Esc o fuera la cierra). */
function Leyenda({ monetarios }: { monetarios: boolean }) {
  const marca = 'px-1 text-xs'
  const filas: [React.ReactNode, string][] = [
    [<MiniTarjeta tinta="var(--color-cartera1)" className="align-[-1px]" />, 'En una de tus carteras, del color de cada una'],
    ...(monetarios ? [] : [
      [<b className="estrecha text-texto">7.º/22</b>, 'Puesto en su categoría con la nota guardada el lunes'],
      [<><b className="text-sube">▲</b><b className="text-baja">▼</b></>, 'Puestos ganados o perdidos en un mes'],
      [<s>7.º</s>, 'Tachado: puesto de otra semana'],
    ] as [React.ReactNode, string][]),
    [<span className={`${marca} border border-acento/60 font-medium text-acento`}>MI</span>, 'Se puede comprar en MyInvestor'],
    ...(monetarios ? [] : [
      [<span className={`${marca} bg-aviso/15 text-aviso`}>3A</span>, 'Nota con métricas a 3 años (no tiene 5)'],
    ] as [React.ReactNode, string][]),
    [<span className="tabular px-1.5" style={tinte(95)}>+8,4</span>, 'De los mejores de su categoría; más color, más arriba. Al pasar el ratón, el percentil'],
    [<span className="tabular px-1.5" style={tinte(5)}>-5,9</span>, 'De los peores de su categoría'],
    [<span className="text-acento">★</span>, 'En seguimiento'],
  ]
  return (
    <>
      <button popoverTarget="leyenda-screener" className="hover:text-texto">Leyenda</button>
      <div id="leyenda-screener" popover="auto" className="m-auto w-[22rem] max-w-[calc(100vw-2rem)] flota panel p-4 text-texto backdrop:bg-fondo/60">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="estrecha text-lg font-semibold">Leyenda</h2>
          <button popoverTarget="leyenda-screener" popoverTargetAction="hide" aria-label="Cerrar" className="min-h-7 min-w-7 text-suave hover:text-texto">✕</button>
        </div>
        <dl className="grid grid-cols-[4.5rem_1fr] items-baseline gap-x-3 gap-y-2 text-sm">
          {filas.map(([m, t]) => <Fragment key={t}><dt className="text-right">{m}</dt><dd>{t}</dd></Fragment>)}
        </dl>
      </div>
    </>
  )
}

/** Línea de un desplegable: etiqueta a la izquierda, control a la derecha. */
const Campo = ({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) => (
  <label className="flex items-center justify-between gap-3 border-b border-borde/70 pb-1.5 text-sm">
    <span>{etiqueta}</span>{children}
  </label>
)
/** Pastilla que se activa o desactiva. */
const Opcion = ({ on, onClick, disabled, children }: { on: boolean; onClick: () => void; disabled?: boolean; children: React.ReactNode }) => (
  <button type="button" onClick={onClick} aria-pressed={on} disabled={disabled}
    className={`px-2.5 py-0.5 text-xs first-letter:uppercase disabled:opacity-50 ${on ? 'bg-acento text-sobre-acento' : 'bg-borde/50 text-texto hover:bg-borde'}`}>{children}</button>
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
  filas: Puntuado[]; sel: string | null; setSel: (i: string) => void; seguidos: Set<string>; conCategoria: boolean
  orden: Orden; setOrden: (o: Orden) => void; jornada: Jornada; sinMI: boolean
  abrir: (i: string) => void // al pulsar una fila
  ficha: React.ReactNode; abierta: boolean // la ficha bajo la fila elegida (o null si va al lado); si está abierta, aquí o al lado
  pocos: (f: Puntuado) => number; plazo: Plazo | ''; cargandoJornada: boolean; columnas: string[]; notaPropia: boolean
}

/** Cabecera ordenable: la flecha dice hacia dónde (↑ de menor a mayor, para las cifras donde menos es mejor). */
function Cabecera({ o, texto, titulo, orden, setOrden }: { o: Orden; texto: string; titulo?: string; orden: Orden; setOrden: (o: Orden) => void }) {
  const sube = o !== 'nota' && COLUMNAS[o][1]
  return (
    <th className="pr-2 font-normal" title={titulo} aria-sort={orden === o ? (sube ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setOrden(o)} className={`min-h-6 first-letter:uppercase ${orden === o ? 'font-semibold text-texto' : 'hover:text-texto'}`}>{texto}{orden === o ? (sube ? '↑' : '↓') : ''}</button>
    </th>
  )
}

/** Fondo de una celda según su percentil: verde hacia arriba, teja hacia abajo, nada en el medio. */
const tinte = (p: number | null) => (p == null || Math.abs(p - 50) <= 12 ? undefined
  : { background: `color-mix(in srgb, var(--color-${p > 50 ? 'sube' : 'baja'}) ${Math.round((Math.abs(p - 50) - 12) * 0.75)}%, transparent)` })

/** Cifra sobre el color de su percentil en la categoría, que se lee al pasar el ratón. */
const ConPct = ({ v, p, texto }: { v: number | null; p: number | null; texto: string }) => (
  <td className={`border-l border-panel pr-2 ${v == null ? 'text-suave' : ''}`} style={v == null ? undefined : tinte(p)} title={v != null && p != null ? `Percentil ${Math.round(p)} de su categoría (100 = mejor)` : undefined}>
    {v == null ? '—' : texto.replace(/\s%$/, '')}{v != null && p != null && <span className="sr-only">, percentil {Math.round(p)}</span>}
  </td>
)

/** Puesto en su categoría («7.º/22») y si ha subido o bajado en un mes; tachado si no es de esta semana. */
function CeldaSemana({ p, ultima }: { p: Puestos | undefined; ultima: string }) {
  if (!p) return <td className="pl-2 text-left text-suave max-sm:hidden">—</td>
  const v = viejo(p, ultima), m = v ? 0 : movimiento(p)
  const puesto = <>{p.puestos.at(-1)}.º<span className="text-xs text-suave">/{p.de}</span></>
  const cambio = m ? `${Math.abs(m)} puesto${Math.abs(m) > 1 ? 's' : ''} ${m > 0 ? 'ganado' : 'perdido'}${Math.abs(m) > 1 ? 's' : ''} en un mes` : ''
  return (
    <td className="pl-2 text-left max-sm:hidden" title={v ? `Puesto del ${fechaCorta(v)}` : cambio || undefined}>
      {v ? <s className="text-suave">{puesto}</s> : puesto}
      {!!m && <span className={`ml-1 text-xs ${m > 0 ? 'text-sube' : 'text-baja'}`}><span aria-hidden="true">{m > 0 ? '▲' : '▼'}</span><span className="sr-only">{cambio}</span></span>}
    </td>
  )
}

/** La clasificación, una línea por fondo. La categoría, desde 1024 px; en el móvil tampoco sale el puesto y el resto de columnas se
 *  alcanza deslizando. En pantallas anchas no se desplaza de lado, para que su cabecera se quede pegada al bajar. */
function Tabla({ filas, sel, setSel, abrir, ficha, abierta: hayFicha, seguidos, conCategoria, orden, setOrden, pocos, plazo, jornada, cargandoJornada, columnas, sinMI, notaPropia }: PropsTabla) {
  const cols = columnas.map((k) => ({ k, ...colDe(k, notaPropia) }))
  const suma = (ks: typeof cols) => ks.reduce((s, c) => s + (c.ancho ?? ANCHO_COL), 0)
  const anchos = { '--ancho': `${suma(cols) + 16}rem`, '--movil': `${suma(cols.filter((c) => c.k !== 'puesto')) + 14}rem` } as React.CSSProperties
  const nCols = cols.length + (conCategoria ? 3 : 2)
  const marca = 'ml-1.5 shrink-0 px-1 text-xs font-normal'
  return (
    <div className="panel overflow-x-auto lg:overflow-clip">
      <table style={anchos} className="w-full min-w-(--ancho) table-fixed whitespace-nowrap text-right text-sm tabular max-sm:min-w-(--movil)">
        <colgroup>
          <col className="w-9" /><col className="max-sm:w-[11.75rem]" />{conCategoria && <col className="w-[10.5rem] max-lg:hidden" />}
          {cols.map((c, i) => <col key={i} className={c.k === 'puesto' ? 'max-sm:hidden' : ''} style={{ width: `${c.ancho ?? ANCHO_COL}rem` }} />)}
        </colgroup>
        <thead className="rotulo z-[1] bg-panel shadow-[0_1px_0_var(--color-borde)] lg:sticky lg:top-(--alto-cabecera,48px) [&_th]:py-1.5">
          <tr>
            <th title="Lugar en esta lista, con el orden y los filtros de la pantalla (no es el puesto en la categoría)"><span className="sr-only">Orden</span></th>
            <th className="pl-1 text-left font-normal">Fondo</th>
            {conCategoria && <th className="pl-2 text-left font-normal max-lg:hidden">Categoría</th>}
            {cols.map((c, i) => c.orden
              ? <Cabecera key={i} o={c.orden} texto={c.texto} titulo={c.titulo} orden={orden} setOrden={setOrden} />
              : <th key={i} className="pl-2 text-left font-normal max-sm:hidden" title={c.titulo}>{cargandoJornada ? `${c.texto} …` : c.texto}</th>)}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => {
            const elegida = sel === f.isin, abierta = elegida && hayFicha
            const fondo = elegida ? 'bg-segmento/70' : jornada.carteras.has(f.isin) ? 'bg-tuyo hover:bg-borde/50' : 'hover:bg-borde/30'
            return (
              <Fragment key={f.isin}>
                {orden === 'nota' && pocos(f) > 0 && !(i > 0 && pocos(filas[i - 1])) && (
                  <tr className="border-t border-borde bg-fondo/60"><td colSpan={nCols} className="py-1.5 pl-3 text-left text-xs text-suave">Se comparan con menos de {MIN_CATEGORIA} fondos: su nota dice poco</td></tr>
                )}
                {/* al moverse con j/k, la fila no se queda bajo la cabecera pegada de la tabla ni bajo la barra de estado */}
                <tr data-isin={f.isin} aria-current={elegida || undefined} aria-expanded={elegida ? abierta : undefined} onClick={() => abrir(f.isin)} onFocus={() => setSel(f.isin)}
                  className={`h-8 scroll-mt-[calc(var(--alto-cabecera,48px)+2.5rem)] scroll-mb-10 cursor-pointer border-t ${i > 0 ? 'border-borde/60' : 'border-transparent'} ${fondo}`}>
                  <td className={`text-center text-xs ${elegida ? 'text-acento shadow-[inset_4px_0_0_var(--color-acento)]' : 'text-suave'}`}>{f.nota == null && orden === 'nota' ? '' : i + 1}</td>
                  <td className="pl-1 text-left">
                    <span className="flex items-center">
                      {jornada.carteras.get(f.isin)?.map((c) => <MiniTarjeta key={c.id} nombre={c.nombre} tinta={jornada.tinta.get(c.id)} className="mr-1.5" />)}
                      <a href={`#/fondo/${f.isin}`} onClick={(e) => e.stopPropagation()} title={f.nombre} className="truncate font-semibold hover:underline">{f.nombre}</a>
                      {seguidos.has(f.isin) && <span className="ml-1 shrink-0 text-acento" role="img" aria-label="En seguimiento" title="En seguimiento">★</span>}
                      {f.myinvestor && !sinMI && <span className={`${marca} border border-acento/60 font-medium text-acento`} title="Se puede comprar en MyInvestor">MI</span>}
                      {(f.divisa !== 'EUR' || cubierta(f.nombre)) && <span className={`${marca} bg-borde/60 text-suave`} title={cubierta(f.nombre) ? 'Divisa cubierta' : undefined}>{f.divisa}{cubierta(f.nombre) && ' cub.'}</span>}
                      {f.solo3a && <span className={`${marca} bg-aviso/15 text-aviso`} title="Menos de 5 años: métricas a 3 años">3A</span>}
                    </span>
                  </td>
                  {conCategoria && <td className="truncate pl-2 text-left text-xs text-suave max-lg:hidden" title={f.categoria ?? undefined}>{f.categoria}</td>}
                  {cols.map((c, j) => <Fragment key={j}>{c.celda(f, { jornada, plazo })}</Fragment>)}
                </tr>
                {elegida && ficha != null && (
                  <tr><td colSpan={nCols} className="border-b border-borde p-0"><div className="sticky left-0 max-w-[calc(100vw-2rem)]">{ficha}</div></td></tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
