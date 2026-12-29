import { useEffect, useMemo, useRef, useState } from 'react'
import { fecha, pct } from '../calculo/formato'
import { tintas, ultimaSemana, type Puestos } from '../calculo/jornada'
import { grupoPesos, PESOS_TIPO_DEFECTO } from '../calculo/nota'
import { DE_MONETARIOS, otraDivisa, filaDe, frenteALoTuyo, indexada, ordenar, pocosDetras, puntuar, subgrupo, subgrupos, tipoActivo, TIPOS, type Orden, type Puntuado, type Tipo } from '../calculo/screener'
import type { Senal } from '../calculo/senales'
import { desdeAlta, refSemanal } from '../calculo/series'
import { alternar } from '../datos/bandeja'
import * as q from '../datos/consultas'
import { senalesSeguidos } from '../datos/revision'
import { serieEur } from '../datos/series'
import Cargando from '../componentes/Cargando'
import Fallo from '../componentes/Fallo'
import FrenteALoTuyo from '../componentes/FrenteALoTuyo'
import Tabla, { COLS_MONETARIOS, COLS_OTRAS_DIVISAS, conPocos, useAncha, useMovil, type Col, type Jornada } from '../componentes/TablaFondos'
import PanelInferior from '../componentes/PanelInferior'
import TarjetaFondo, { type Cats, type VistaFicha } from '../componentes/TarjetaFondo'
import { useTeclasLista } from '../componentes/teclas'

type Forma = 'lista' | 'tuyo'
const FORMAS: [Forma, string][] = [['lista', 'Lista'], ['tuyo', 'Frente a lo tuyo']]
const NOMBRE_TIPO: Record<Tipo, string> = { 'renta variable': 'Renta variable', 'renta fija': 'Renta fija', mixto: 'Mixtos', monetario: 'Monetarios', otros: 'Otros' }
const COLUMNAS = ['puesto', 'nota', 'ter', '3a|rentabilidad', '3a|volatilidad', '3a|max_caida', '3a|sharpe', 'alta', 'ref']
const COLUMNAS_OTRAS = [...COLS_OTRAS_DIVISAS, 'alta']
const COLUMNAS_MONETARIO = [...COLS_MONETARIOS.filter((k) => k !== 'm2'), 'alta']
const NADIE = new Set<string>()

// La vista y el fondo elegido se guardan en la pestaña, para encontrarlos igual al volver de una ficha.
type Guardado = { forma: Forma; sel: string | null; vista: VistaFicha }
const leer = (): Partial<Guardado> => { try { return JSON.parse(sessionStorage.getItem('seguimiento') ?? '{}') } catch { return {} } }

/** Seguimiento: los fondos que vigilas, por tipo de activo y, dentro, por subgrupo (región o estilo, tipo de bono, perfil), con las cifras del Screener y lo que han hecho desde que los sigues; o
 *  frente a los tuyos de su categoría. Al lado (o bajo su fila), la ficha del Screener con tu nota y sus señales. */
export default function Seguimiento() {
  const [g] = useState(leer)
  const [forma, setForma] = useState<Forma>(g.forma ?? 'lista')
  const [sel, setSel] = useState<string | null>(g.sel ?? null)
  const [vista, setVista] = useState<VistaFicha>(g.vista ?? { rango: 3, alts: 'mi' })
  useEffect(() => { try { sessionStorage.setItem('seguimiento', JSON.stringify({ forma, sel, vista })) } catch { /* sin almacenamiento */ } }, [forma, sel, vista])
  const [abierta, setAbierta] = useState(false)
  const [seguidos, setSeguidos] = useState<q.Seguido[] | null>(null)
  const [filas, setFilas] = useState<Puntuado[]>([]) // los que sigues y los de tus carteras
  const [universo, setUniverso] = useState<Puntuado[] | null>(null)
  const [desde, setDesde] = useState<Map<string, ReturnType<typeof desdeAlta>>>(new Map())
  const [senales, setSenales] = useState<Map<string, Senal[]>>(new Map())
  const [puestos, setPuestos] = useState<Map<string, Puestos> | null>(null)
  const [cats, setCats] = useState<Cats | null>(null)
  const [enCarteras, setEnCarteras] = useState<Jornada['carteras']>(new Map())
  const [tinta, setTinta] = useState<Map<number, string>>(new Map())
  const [orden, setOrden] = useState<Orden>('nota')
  const [error, setError] = useState('')
  const falla = (e: Error) => setError(e.message)

  useEffect(() => {
    q.carteras().then((cs) => setTinta(tintas(cs.map((c) => c.id)))).catch(falla)
    q.puestos().then(setPuestos).catch((e: Error) => { setPuestos(new Map()); falla(e) })
    q.screener().then((d) => setUniverso(puntuar(d, PESOS_TIPO_DEFECTO))).catch(falla) // solo para las alternativas de la ficha
    Promise.all([q.seguimiento(), q.fondosEnCarteras(), q.categoriasReferencia()]).then(async ([ss, car, cs]) => {
      const mios = ss.map((x) => x.isin), isins = [...new Set([...mios, ...car.keys()])]
      const [fichas, ms, mi] = await Promise.all([q.fichas(isins), q.metricasDe(isins), q.enMyinvestor(isins)])
      setFilas(puntuar(fichas.map((f) => filaDe(f as Parameters<typeof filaDe>[0], mi.has(f.isin), ms.filter((m) => m.isin === f.isin))), PESOS_TIPO_DEFECTO))
      setEnCarteras(car); setCats(cs); setSeguidos(ss)
      const suyas = fichas.filter((f) => mios.includes(f.isin)), clave = (f: q.Fondo) => q.claveReferencia(f, cs)
      q.notasDe(mios).then((ns) => senalesSeguidos(suyas.map((f) => ({ ...f, fund_id: f.fund_id ?? null })), ns)).then(setSenales).catch(falla)
      // Lo ganado desde el alta es accesorio: si una serie falla, ese fondo va sin ello.
      const refs = await q.referenciaSeries([...new Set(suyas.map(clave).filter((c) => c != null))])
      for (const f of suyas) serieEur(f.isin, f.divisa).then((s) => {
        const ref = refs.get(clave(f) ?? '')
        const x = desdeAlta(s, ref ? refSemanal(ref.semanal) : [], ss.find((y) => y.isin === f.isin)!.alta.slice(0, 10))
        setDesde((d) => new Map(d).set(f.isin, x))
      }).catch(() => {})
    }).catch(falla)
  }, [])

  const guardando = useRef<Promise<void>>(Promise.resolve()) // la nota recién escrita se guarda antes de quitarlo, para poder devolverla
  const cambiarNota = (isin: string, nota: string | null) => {
    setSeguidos((ss) => ss!.map((s) => (s.isin === isin ? { ...s, nota } : s)))
    guardando.current = q.cambiarNotaSeguimiento(isin, nota).catch(falla)
  }
  const quitar = (isin: string) => {
    const era = seguidos!.find((s) => s.isin === isin)!, vuelve = (s: q.Seguido) => setSeguidos((ss) => [s, ...ss!.filter((x) => x.isin !== isin)])
    setSeguidos((ss) => ss!.filter((s) => s.isin !== isin))
    setAbierta(false)
    guardando.current.then(() => q.dejarDeSeguir(isin, vuelve)).catch((e: Error) => { vuelve(era); falla(e) })
  }

  const jornada = useMemo<Jornada>(() => ({ puestos: puestos ?? new Map(), ultima: ultimaSemana((puestos ?? new Map()).values()), carteras: enCarteras, tinta }), [puestos, enCarteras, tinta])
  const propias = useMemo<Record<string, Col>>(() => {
    const col = (k: 'a' | 'dif', o: string, texto: string, titulo: string): Col => ({ texto, titulo, orden: o, ancho: k === 'a' ? 4.9 : 3.9, celda: (f) => {
      const x = desde.get(f.isin)?.[k], v = x == null ? null : Math.round(x * 1000) / 1000 || 0 // sin «-0,0»
      return <td className={`pr-2 ${!v ? 'text-suave' : v > 0 ? 'text-sube' : 'text-baja'}`}>{v == null ? '—' : pct(v).replace(/\s%$/, '')}</td>
    } })
    return { alta: col('a', 'alta', 'Desde alta', 'Lo que ha ganado desde el día que empezaste a seguirlo, %'),
      ref: col('dif', 'ref', 'vs ref.', 'Puntos que saca a su referencia (su índice o la media de su categoría) desde entonces, por semanas completas') }
  }, [desde])

  const suyos = useMemo(() => filas.filter((f) => seguidos?.some((s) => s.isin === f.isin)), [filas, seguidos])
  const tuyos = useMemo(() => filas.filter((f) => enCarteras.has(f.isin)), [filas, enCarteras])
  // cada tipo, por la columna elegida; si no la tiene, por nota (los monetarios, por lo que rinden a 3 meses)
  const grupos = useMemo(() => TIPOS.flatMap((t) => (t === 'monetario' ? [false, true] : [false]).map((otras) => ({ t, otras }))).map(({ t, otras }) => {
    const cols = otras ? COLUMNAS_OTRAS : t === 'monetario' ? COLUMNAS_MONETARIO : COLUMNAS
    const o = cols.includes(orden) ? orden : t === 'monetario' ? DE_MONETARIOS[2] : 'nota'
    const k = o === 'alta' ? 'a' : o === 'ref' ? 'dif' : null, v = (f: Puntuado) => (k && desde.get(f.isin)?.[k]) ?? -Infinity
    const fs = ordenar(suyos.filter((f) => tipoActivo(f.categoria) === t && (t !== 'monetario' || otraDivisa(f) === otras)), o)
    const ordenadas = k ? [...fs].sort((a, b) => (v(b) > v(a) ? 1 : v(b) < v(a) ? -1 : 0)) : o === 'nota' ? pocosDetras(fs, (f) => conPocos(f, puestos) > 0) : fs
    const subs = subgrupos(t) // se ordena dentro de cada subgrupo; los subgrupos no se mueven
    return { t, otras, cols, orden: o, filas: subs.length ? subs.flatMap((s) => ordenadas.filter((f) => subgrupo(f.categoria) === s)) : ordenadas }
  }).filter((x) => x.filas.length), [suyos, orden, desde, puestos])

  const visibles = useMemo(() => {
    if (forma === 'lista') return grupos.flatMap((x) => x.filas)
    const { pares, sueltos } = frenteALoTuyo(suyos, tuyos)
    return [...new Set([...pares.flatMap((p) => [p.tuyo, ...p.otros]), ...sueltos])]
  }, [forma, grupos, suyos, tuyos])
  const primera = visibles[0]?.isin, sigue = visibles.some((f) => f.isin === sel)
  useEffect(() => { if (primera && !sigue) setSel(primera) }, [primera, sigue])
  const ancha = useAncha(), movil = useMovil()
  const abrirFicha = (i: string) => { location.hash = `#/fondo/${i}` }
  useTeclasLista(visibles.map((f) => f.isin), sel, setSel, {
    Enter: abrirFicha,
    Escape: () => setAbierta(false),
    b: (i) => { const f = visibles.find((x) => x.isin === i); if (f) alternar(f) },
    x: (i) => { if (seguidos?.some((s) => s.isin === i)) quitar(i) },
  })

  if (!seguidos) return error ? <Fallo>No se ha podido leer: {error}</Fallo> : <Cargando pagina />
  const elegido = visibles.find((f) => f.isin === sel) ?? null
  const seguido = seguidos.find((s) => s.isin === sel)
  const lado = ancha && !!elegido
  const pocos = (f: Puntuado) => conPocos(f, puestos)
  const ficha = elegido && (lado || abierta) ? (
    <TarjetaFondo f={elegido} todos={universo} plazo="" jornada={jornada} monetario={tipoActivo(elegido.categoria) === 'monetario'} cats={cats} pocos={pocos(elegido)}
      seguido={!!seguido} senales={senales.get(elegido.isin) ?? []} pesos={PESOS_TIPO_DEFECTO[grupoPesos(elegido.categoria, indexada(elegido))]} vista={vista} setVista={setVista}
      cerrar={lado || movil ? undefined : () => setAbierta(false)} elegir={(i) => { if (visibles.some((x) => x.isin === i)) setSel(i); else abrirFicha(i) }}>
      {seguido && (
        <div className="space-y-1.5">
          <textarea key={seguido.isin} defaultValue={seguido.nota ?? ''} rows={2} placeholder="Por qué lo sigo" aria-label="Por qué lo sigo" title="Se guarda al salir del campo"
            onBlur={(x) => x.target.value !== (seguido.nota ?? '') && cambiarNota(seguido.isin, x.target.value || null)} className="block w-full border border-gris bg-panel px-3 py-1.5 outline-none focus:border-foco" />
          <p className="flex flex-wrap justify-between gap-x-3 text-xs text-suave">
            <span>Lo sigues desde el {fecha(seguido.alta)}</span><button onClick={() => quitar(seguido.isin)} className="underline hover:text-baja">Dejar de seguir</button>
          </p>
        </div>
      )}
    </TarjetaFondo>
  ) : null
  const cuenta = (n: number, uno: string, varios = uno) => n > 0 && `${n} ${n === 1 ? uno : varios}`
  const avisos = new Map([...senales].filter(([, ss]) => ss.length).map(([i, ss]) => [i, ss.map((s) => `${s.tipo}: ${s.motivo}`).join(' · ')]))

  return (
    <div className="space-y-2.5">
      {error && <Fallo>No se ha podido leer o guardar: {error}</Fallo>}
      {suyos.length === 0 ? <p className="text-suave">No sigues ningún fondo. Se añaden desde el Screener o desde una ficha («s»).</p> : (<>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <h1>{suyos.length} {suyos.length === 1 ? 'fondo' : 'fondos'} en seguimiento{' '}
            <span className="ml-2 inline-flex flex-wrap gap-x-3 text-sm font-normal text-suave">{[cuenta(suyos.filter((f) => (f.nota ?? 0) >= 90).length, 'con nota 90 o más'), cuenta(suyos.filter((f) => avisos.has(f.isin)).length, 'con aviso ▲', 'con avisos ▲'), cuenta(suyos.filter((f) => enCarteras.has(f.isin)).length, 'en tus carteras')].filter(Boolean).map((x) => <span key={x as string}>{x}</span>)}</span></h1>
          <div role="group" aria-label="Cómo se ven" className="casillas">
            {FORMAS.map(([k, t]) => <button key={k} onClick={() => setForma(k)} aria-pressed={forma === k} className="pestana">{t}</button>)}
          </div>
        </div>
        <div className={lado ? 'grid grid-cols-[minmax(0,1fr)_25rem] items-start gap-2.5' : ''}>
          {forma === 'tuyo' ? <FrenteALoTuyo seguidos={suyos} tuyos={tuyos} sel={lado ? sel : null} elegir={lado ? setSel : abrirFicha} jornada={jornada} /> : (
            <div className="min-w-0 space-y-2.5">
              {grupos.map((x) => (
                <Tabla key={x.t + x.otras} titulo={`${NOMBRE_TIPO[x.t]}${x.otras ? ' en otras divisas' : ''}, ${x.filas.length}`} filas={x.filas} columnas={x.cols} propias={propias} avisos={avisos} subgrupo={(f) => subgrupo(f.categoria)} orden={x.orden} setOrden={setOrden}
                  sel={sel} setSel={setSel} abrir={(i) => { if (i === sel) setAbierta((a) => !a); else { setSel(i); setAbierta(true) } }} ficha={lado || movil ? null : ficha}
                  seguidos={NADIE} conCategoria anchoCategoria={8} jornada={jornada} sinMI pocos={pocos} plazo="" cargandoJornada={puestos == null} notaPropia={false} />
              ))}
              <p className="text-xs text-suave">Puesto y nota, los de esta semana, con los pesos por defecto.</p>
            </div>
          )}
          {lado && <aside className="panel sticky top-[calc(var(--alto-cabecera,48px)+0.5rem)] max-h-[calc(100dvh-6.5rem)] overflow-y-auto overscroll-contain">{ficha}</aside>}
        </div>
        {movil && forma === 'lista' && ficha && <PanelInferior rotulo="Ficha" etiqueta={elegido!.nombre} cerrar={() => setAbierta(false)}>{ficha}</PanelInferior>}
      </>)}
    </div>
  )
}
