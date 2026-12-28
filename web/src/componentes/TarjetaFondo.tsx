import Icono from './Icono'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { cifra, colorPercentil, delta, enAnos, flechaPercentil, hoy, millones, pct } from '../calculo/formato'
import { SIN_CARTERA, viejo } from '../calculo/jornada'
import { anosDeMeses, rendMeses } from '../calculo/metricas'
import { BLOQUES_NOTA, grupoPesos, pesosEfectivos, queMide, type Bloque, type Pesos, type Plazo } from '../calculo/nota'
import { alternativas, cifraDe, comparaTer, cubierta, indexada, otraDivisa, type Puntuado } from '../calculo/screener'
import type { Senal } from '../calculo/senales'
import { distancia, haceAnos, refSemanal, type Punto } from '../calculo/series'
import { alternar, MAX_BANDEJA, useBandeja } from '../datos/bandeja'
import * as q from '../datos/consultas'
import { serieEur } from '../datos/series'
import CajaNota from './CajaNota'
import Cargando from './Cargando'
import { Columnas } from './EstadisticasCartera'
import Relieve from './Relieve'
import type { Jornada } from './TablaFondos'
import { NombreBloque } from './TablaNota'
import { MiniTarjeta } from './TarjetaCartera'

export type Cats = Awaited<ReturnType<typeof q.categoriasReferencia>>
const RANGOS = [1, 3, 5] as const
const anos = (p: Plazo) => (p === '1a' ? '1 año' : `${parseInt(p)} años`)
const TU_NOTA = 'Con tus pesos y plazo; la de la ficha es la guardada el lunes con los pesos por defecto'

/** Lo que se carga al elegir un fondo: su serie, la de su referencia (la semanal que guarda `metricas`, y sus cierres de mes
 *  para los años naturales) y sus carteras. */
export type Extra = { serie: Punto[]; ref: Punto[]; refMeses?: Map<string, number>; nombreRef: string; carteras: { id: number; nombre: string; peso: number }[] }

export async function cargar(f: { isin: string; divisa: string | null }, cats: Cats | null): Promise<Extra> {
  const [serie, fondo, carteras] = await Promise.all([serieEur(f.isin, f.divisa), q.fondo(f.isin), q.carterasDe(f.isin)])
  let ref: Punto[] = [], refMeses: Map<string, number> | undefined, nombreRef = ''
  if (fondo && cats) {
    const clave = q.claveReferencia(fondo, cats)
    const [refs, r] = await Promise.all([q.referenciaSeries(clave ? [clave] : []), q.referencia(fondo)])
    const s = clave ? refs.get(clave)?.semanal : undefined
    refMeses = clave ? refs.get(clave)?.meses : undefined
    // la serie semanal va fechada por lunes: se pasa al viernes, como en las carteras
    if (s) ref = refSemanal(s)
    nombreRef = r.metodo === 'indice' ? r.indice?.nombre ?? 'Índice' : r.metodo === 'media_categoria' ? 'Media de su categoría' : ''
  }
  return { serie, ref, refMeses, nombreRef, carteras }
}

/** Cómo se ve la ficha: plazo del gráfico y de dónde salen las alternativas. Lo guarda el Screener, para que no cambie al pasar de un
 *  fondo a otro. */
export type VistaFicha = { rango: (typeof RANGOS)[number]; alts: 'mi' | 'todo' }
const titulo = 'text-base font-extrabold'
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
/** Nombres que caben a dos columnas; los demás bloques, con el suyo. */
const CORTO: Partial<Record<Bloque, string>> = { proteccion: 'Protección', gestor: 'Gestor', tamano: 'Tamaño', diversificacion: 'Diversifica' }
type Cifra = [valor: number | null, percentil: number | null] | null
/** Las filas de la tabla de cifras, con la métrica de cada una y cómo se escribe; sus columnas son los plazos del gráfico. */
const FILAS: [string, string, (v: number) => string][] = [
  ['Rent. anual', 'rentabilidad', (v) => pct(v)], ['Frente al índice', 'diferencia_seguimiento', (v) => delta(v * 100, 1)],
  ['Peor caída', 'max_caida', (v) => pct(v)], ['Sharpe', 'sharpe', (v) => cifra(v)],
]

/** Una cifra con su percentil en la categoría, teñida si está en el mejor o en el peor cuarto (la flecha, si cabe). */
function Celda({ c, texto }: { c: Cifra; texto: (v: number) => string }) {
  const [v, p] = c ?? [null, null]
  if (v == null) return <td className="px-1 py-px text-suave">—</td>
  return (
    <td className={`px-1 py-px whitespace-nowrap ${p == null ? '' : p >= 75 ? 'rounded-celda bg-tinte-sube' : p < 25 ? 'rounded-celda bg-tinte-baja' : ''}`}>
      {texto(v).replace(/\s%$/, '')}
      {p != null && <span className={`ml-1 text-xs ${colorPercentil(p)}`}><span aria-hidden="true" className="hidden @sm:inline">{flechaPercentil(p)}</span><span className="sr-only">percentil </span>p{Math.round(p)}</span>}
    </td>
  )
}

const cifraSola = (v: number | null): Cifra => (v == null ? null : [v, null])

/** Ficha del fondo elegido en el Screener o en Seguimiento (a la derecha de la tabla o, en pantallas estrechas, bajo su fila), para
 *  decidir sin desplazarse: sus cifras a 1, 3 y 5 años con el percentil (el plazo que se pulsa es el del gráfico), el relieve frente a
 *  su referencia, los bloques de la nota (al pulsar uno, qué mide y cuánto pone) y las alternativas de su categoría. En los
 *  monetarios, lo que rinde ahora frente al €STR y año a año, en lugar de la nota. Si es ancha, en dos columnas. */
export default function TarjetaFondo({ f, todos, plazo, jornada, monetario, cats, seguido, seguir, senales, elegir, pocos, notaPropia = false, pesos, vista, setVista, cerrar, children }: {
  f: Puntuado; todos: Puntuado[] | null; plazo: Plazo | ''; jornada: Jornada; monetario: boolean; cats: Cats | null
  seguido: boolean; seguir?: () => void; senales: Senal[]; elegir: (isin: string) => void; pocos: number; notaPropia?: boolean
  pesos: Pesos; vista: VistaFicha; setVista: (v: VistaFicha) => void; children?: React.ReactNode; cerrar?: () => void // `todos` null: aún se leen; children: lo que añada la pantalla, tras las señales; sin `cerrar`, la ficha no se cierra (al lado de la tabla, siempre está)
}) {
  const [extra, setExtra] = useState<Extra | null>(null)
  const [medidas, setMedidas] = useState<Record<string, Cifra> | null>(null) // las de `metrica`, como en su ficha
  const bandeja = useBandeja()
  const enBandeja = bandeja.some((x) => x.isin === f.isin)

  useEffect(() => {
    let vigente = true // al moverse deprisa por la lista, la respuesta de un fondo anterior no pisa la del actual
    setExtra(null); setMedidas(null)
    cargar(f, cats).then((x) => vigente && setExtra(x)).catch(() => vigente && setExtra({ serie: [], ref: [], nombreRef: '', carteras: [] }))
    q.metricas(f.isin).then((ms) => vigente && setMedidas(Object.fromEntries(ms.map((m) => [`${m.ventana}|${m.nombre}`, [m.valor, m.percentil]]))))
      .catch(() => vigente && setMedidas({}))
    return () => { vigente = false }
  }, [f.isin, cats]) // eslint-disable-line react-hooks/exhaustive-deps

  const tinta = jornada.tinta.get(jornada.carteras.get(f.isin)?.[0].id ?? -1) ?? SIN_CARTERA
  const tam = 'min-h-8 px-2.5 text-sm'
  const nombreRef = extra?.nombreRef || 'su referencia'
  const d = useMemo(() => (extra ? distancia(extra.serie, extra.ref, vista.rango) : null), [extra, vista.rango])
  const conRef = !!d && d.ref.length > 0
  const enSerie = (vs: number[]) => vs.map((v, i) => ({ fecha: d!.fechas[i], valor: v / 100 - 1 }))
  // si el fondo (o la referencia) tiene menos historia que el plazo, se dice desde cuándo
  const corto = d && extra?.serie.length && Date.parse(d.desde) - Date.parse(haceAnos(extra.serie.at(-1)!.fecha, vista.rango)) > 10 * 864e5
  const periodo = corto ? `desde ${MESES[+d!.desde.slice(5, 7) - 1]} ${d!.desde.slice(0, 4)}` : `en ${enAnos(vista.rango)}`
  const ultimo = extra?.serie.at(-1)?.fecha
  const puesto = jornada.puestos.get(f.isin)
  // mientras llegan las de `metrica`, las que ya trae la fila
  const medida = (k: string): Cifra => medidas?.[k] ?? f.cifras?.[k] ?? null
  const filas = FILAS.filter(([, k]) => k !== 'diferencia_seguimiento' || !medidas || RANGOS.some((n) => medida(`${n}a|${k}`)?.[0] != null)) // sin índice, sin esa fila

  const w = pesosEfectivos(f.bloques, pesos)
  const texto = queMide(grupoPesos(f.categoria, indexada(f)))
  const [abierto, setAbierto] = useState<Bloque | null>(null) // el bloque cuya explicación se ve
  const bloques = BLOQUES_NOTA.filter((k) => w[k])
  const flojos = bloques.some((k) => f.bloques[k]! < 40)
  const alts = alternativas(f, (todos ?? []).filter((x) => vista.alts === 'todo' || x.myinvestor), monetario).slice(0, 2)
  const otras = vista.alts === 'mi' ? 'todo' : 'mi'

  // monetarios: lo que rinde ahora y el €STR de cada periodo (rentabilidad − diferencial); a un año, si su referencia es el €STR
  const rinde = ([['1 mes', '1m', 'diferencial_estr'], ['3 meses', '3m', 'diferencial_estr'], ['1 año', '1a', 'diferencia_seguimiento']] as const).map(([t, v, k]) => {
    const r = medida(`${v}|rentabilidad`), de = v === '1a' && !nombreRef.includes('€STR') ? null : medida(`${v}|${k}`)?.[0] ?? null
    return { t, r, de, estr: r?.[0] != null && de != null ? r[0] - de : null }
  })
  // con riesgo de divisa: lo que rinde en su moneda (a un año, lo ganado en euros sin el cambio), el cambio y los dos juntos
  const conDivisa = otraDivisa(f)
  const enDivisa = ([['1 mes', '1m', 1 / 12], ['3 meses', '3m', 1 / 4], ['1 año', '1a', 1]] as const).map(([t, v, anos]) => {
    const r = medida(`${v}|rentabilidad`)?.[0] ?? null, cambio = medida(`${v}|cambio`)?.[0] ?? null
    if (r == null || cambio == null) return { t, suyo: null, cambio, euros: v === '1a' ? r : null }
    return v === '1a' ? { t, suyo: (1 + r) / (1 + cambio) - 1, cambio, euros: r } : { t, suyo: r, cambio, euros: (1 + r) ** anos * (1 + cambio) - 1 }
  })
  const refAnos = useMemo(() => (extra?.refMeses ? anosDeMeses(rendMeses(extra.refMeses), hoy()) : null), [extra])
  const anosVistos = Object.keys(medidas ?? {}).filter((k) => /^\d{4}\|rentabilidad$/.test(k)).map((k) => k.slice(0, 4)).sort().slice(-5).concat(medidas?.['ytd|rentabilidad']?.[0] != null ? ['ytd'] : [])
  const perdidas = cifraDe(f, '12m|meses_negativos')

  const boton = (n: (typeof RANGOS)[number]) => <button onClick={() => setVista({ ...vista, rango: n })} aria-pressed={vista.rango === n} title="El plazo del gráfico" className="pestana w-full bg-segmento px-1! py-0.5! text-xs!">{enAnos(n)}</button>
  const tabla = 'w-full border-separate border-spacing-0.5 text-right tabular [&_th]:font-normal [&_th:first-child]:text-left'

  return (
    <div className="@container"><section aria-label={`Ficha de ${f.nombre}`} className="text-left text-sm whitespace-normal">
      <div className="grid gap-x-6 gap-y-2 px-4 pt-3 pb-2 @2xl:grid-cols-2">
        <div className="min-w-0 space-y-2 @2xl:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 text-xs text-suave">
              <h2 className="text-lg leading-tight text-texto">{tinta !== SIN_CARTERA && <MiniTarjeta tinta={tinta} nombre={jornada.carteras.get(f.isin)![0].nombre} className="mr-1.5" />}<a href={`#/fondo/${f.isin}`}>{f.nombre}</a></h2>
              <p>{f.categoria}{puesto && !monetario && <>, {viejo(puesto, jornada.ultima) ? <s>{puesto.puestos.at(-1)}.º de {puesto.de}</s> : `${puesto.puestos.at(-1)}.º de ${puesto.de}`}</>}</p>
              <p>{[indexada(f) && 'Indexado', (f.divisa !== 'EUR' || cubierta(f.nombre)) && `${f.divisa ?? ''}${cubierta(f.nombre) ? ' cubierta' : ''}`, f.ter != null && `TER ${cifra(f.ter)} %`, f.patrimonio_meur != null && millones(f.patrimonio_meur),
                ultimo && `valor del ${+ultimo.slice(8)} ${MESES[+ultimo.slice(5, 7) - 1]}${ultimo.slice(0, 4) === hoy().slice(0, 4) ? '' : ` ${ultimo.slice(0, 4)}`}`, !f.myinvestor && 'no está en MyInvestor'].filter(Boolean).join(', ')}</p>
              <p>{f.isin}, {extra == null ? '…' : extra.carteras.length
                ? extra.carteras.map((c, i) => <Fragment key={c.id}>{i > 0 && ', '}<a href={`#/cartera/${c.id}`} className="font-semibold text-texto underline">{cifra(c.peso, 0)} % de {c.nombre}</a></Fragment>)
                : 'en ninguna cartera'}</p>
            </div>
            <div className="flex shrink-0 items-start gap-2">
              {!monetario && f.nota != null && <span className="text-texto" title="Nota"><CajaNota nota={f.nota} className="h-10 w-11 text-xl" /></span>}
              {cerrar && <button onClick={cerrar} aria-label="Cerrar la ficha" title="Cerrar (Esc)" className="-mr-2 -mt-1 dedo min-h-7 min-w-7 pointer-coarse:min-w-11"><Icono n="cerrar" /></button>}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <a href={`#/fondo/${f.isin}`} className={`boton-pri flex-1 whitespace-nowrap ${tam}`}>Abrir ficha</a>
            <button onClick={() => alternar({ isin: f.isin, nombre: f.nombre })} disabled={!enBandeja && bandeja.length >= MAX_BANDEJA} aria-pressed={enBandeja}
              title={!enBandeja && bandeja.length >= MAX_BANDEJA ? `Como mucho ${MAX_BANDEJA} fondos en el comparador` : undefined}
              className={`boton flex-1 whitespace-nowrap ${tam}`}>{enBandeja ? '− Comparar' : '+ Comparar'}</button>
            {seguir && <button onClick={seguir} aria-pressed={seguido} title={seguido ? 'Dejar de seguir' : undefined} className={`boton flex-1 whitespace-nowrap ${tam}`}><Icono n="estrella" lleno={seguido} />{seguido ? 'Siguiendo' : 'Seguir'}</button>}
          </div>
          {senales.map((s) => <p key={s.tipo} className="text-sm text-aviso">▲ {s.tipo}: {s.motivo}</p>)}
          {children}
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          {monetario && conDivisa ? (<>
            <table className={tabla}>
              <thead className="text-xs"><tr><th className="text-suave">En %</th>{enDivisa.map((x) => <th key={x.t} className="px-1">{x.t}</th>)}</tr></thead>
              <tbody>
                <tr><th>Rinde en su moneda, al año</th>{enDivisa.map((x) => <Celda key={x.t} c={cifraSola(x.suyo)} texto={(v) => pct(v, 2, false)} />)}</tr>
                <tr><th>Cambio frente al euro</th>{enDivisa.map((x) => <Celda key={x.t} c={cifraSola(x.cambio)} texto={(v) => pct(v, 2)} />)}</tr>
                <tr><th>Ganado en euros</th>{enDivisa.map((x) => <Celda key={x.t} c={cifraSola(x.euros)} texto={(v) => pct(v, 2)} />)}</tr>
              </tbody>
            </table>
            <p className="text-xs text-suave">{f.divisa === 'EUR' && 'La clase está en euros, pero se mueve con otra divisa. '}Cambio y ganado, los de ese tiempo, sin pasarlos a un año.</p>
          </>) : monetario ? (
            <table className={tabla}>
              <thead className="text-xs"><tr><th className="text-suave">En % anual</th>{rinde.map((x) => <th key={x.t} className="px-1">{x.t}</th>)}</tr></thead>
              <tbody>
                <tr><th>Rinde</th>{rinde.map((x) => <Celda key={x.t} c={x.r} texto={(v) => pct(v, 2, false)} />)}</tr>
                <tr><th>€STR</th>{rinde.map((x) => <Celda key={x.t} c={[x.estr, null]} texto={(v) => pct(v, 2, false)} />)}</tr>
                <tr><th>Diferencia</th>{rinde.map((x) => <Celda key={x.t} c={[x.de, null]} texto={(v) => pct(v, 2)} />)}</tr>
              </tbody>
            </table>
          ) : (
            <table className={tabla}>
              <thead><tr><th className="text-xs text-suave">En su categoría</th>{RANGOS.map((n) => <th key={n} className="p-0">{boton(n)}</th>)}</tr></thead>
              <tbody>{filas.map(([t, k, fmt]) => <tr key={k}><th>{k === 'diferencia_seguimiento' && nombreRef.startsWith('Media') ? 'Frente a la media' : t}</th>{RANGOS.map((n) => <Celda key={n} c={medida(`${n}a|${k}`)} texto={fmt} />)}</tr>)}</tbody>
            </table>
          )}
          {d ? <Relieve claro grande serie={enSerie(d.fondo)} referencia={conRef ? enSerie(d.ref) : []} tinta={tinta} className="-mx-4 min-h-33 @2xl:mr-0" etiqueta={`${f.nombre} ${periodo}: ${pct(d.fondo.at(-1)! / 100 - 1)}${conRef ? `; ${nombreRef}, ${pct(d.ref.at(-1)! / 100 - 1)}` : ''}`} />
            : <p className="grid min-h-33 grow place-items-center">{extra == null ? 'Cargando…' : 'Sin valores descargados.'}</p>}
          <div className="flex items-center justify-between gap-2 text-xs text-suave">
            <p>{conRef ? `Línea fina: ${nombreRef}` : 'Sin referencia'}{corto && `, ${periodo}`}</p>
            {monetario && <div role="group" aria-label="Plazo del gráfico" className="casillas shrink-0">{RANGOS.map((n) => <button key={n} onClick={() => setVista({ ...vista, rango: n })} aria-pressed={vista.rango === n} className="pestana">{enAnos(n)}</button>)}</div>}
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          {monetario ? (
            <div className="border-t border-borde pt-2 @2xl:border-t-0 @2xl:pt-0">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className={titulo}>Año a año</h3>
                {perdidas != null && <span className="text-xs text-suave">{perdidas === 1 ? '1 mes' : `${cifra(perdidas, 0)} meses`} en pérdidas en 12 meses</span>}
              </div>
              {medidas == null ? <Cargando /> : anosVistos.length ? <Columnas tinta={tinta} alto={0} datos={anosVistos.map((a) => ({ k: a, etiqueta: a === 'ytd' ? hoy().slice(0, 4) : a, v: medidas[`${a}|rentabilidad`]?.[0] ?? null, ref: (conRef && refAnos?.[a]?.rentabilidad) || null, aMedias: a === 'ytd' }))} />
                : <p className="text-suave">Sin años naturales completos.</p>}
            </div>
          ) : (
            <div className="border-t border-borde pt-2 @2xl:border-t-0 @2xl:pt-0">
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <h3 className={titulo} title={notaPropia ? TU_NOTA : undefined}>Por qué {notaPropia ? 'tu nota' : 'la nota'}{plazo ? `, a ${anos(plazo)}` : ''}</h3>
                <span className="text-xs text-suave">{[f.solo3a && f.nota != null && 'a 3 años: no tiene 5', flojos && <span key="f" className="text-aviso">en ámbar, menos de 40</span>].filter(Boolean).map((x, i) => <Fragment key={i}>{i > 0 && '; '}{x}</Fragment>)}</span>
              </div>
              {f.nota == null ? <p className="text-suave">{plazo ? `Menos de ${anos(plazo)} de historial: no tiene nota a ese plazo.` : 'Menos de 3 años de historial: no tiene nota.'}</p> : (<>
                <div className="grid grid-flow-col gap-x-5 gap-y-1" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridTemplateRows: `repeat(${Math.ceil(bloques.length / 2)}, auto)` }}>
                  {bloques.map((k) => (
                    <div key={k} className={`grid grid-cols-[5.75rem_minmax(0,1fr)_1.6rem] items-center gap-2 ${f.bloques[k]! < 40 ? 'text-aviso' : ''}`}>
                      <NombreBloque k={k} nombre={CORTO[k]} texto={texto[k]} abierto={abierto === k} alternar={() => setAbierto(abierto === k ? null : k)} className="truncate" />
                      <span className="relative h-2 overflow-hidden rounded-full bg-segmento"><span className="mueve absolute inset-y-0 left-0" style={{ width: `${f.bloques[k]}%`, background: tinta }} /></span>
                      <span className="text-right tabular">{Math.round(f.bloques[k]!)}</span>
                    </div>
                  ))}
                </div>
                {abierto && w[abierto] && <p className="mt-1 text-xs text-suave">Pone {cifra(w[abierto]! * f.bloques[abierto]!, 0)} de los {cifra(f.nota, 0)} puntos. {texto[abierto]}</p>}
              </>)}
              {pocos > 0 && <p className="mt-1 text-xs text-aviso">Su categoría solo tiene {pocos} fondos en el universo: la nota dice poco.</p>}
            </div>
          )}

          <div className="border-t border-borde pt-2">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className={titulo}>Alternativas en su categoría</h3>
              <button onClick={() => setVista({ ...vista, alts: otras })} className="shrink-0 text-xs underline">{otras === 'todo' ? 'todo el universo' : 'solo MyInvestor'}</button>
            </div>
            {todos == null ? <Cargando /> : alts.length ? (
              <ul>
                {alts.map(({ f: a, motivo }) => (
                  <li key={a.isin}><button onClick={() => elegir(a.isin)} title={motivo} className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2.5 rounded-celda py-0.5 text-left hover:bg-segmento">
                    <span className="truncate">{a.nombre}</span>
                    <span className="text-xs text-suave">{comparaTer(f.ter, a.ter)}{vista.alts === 'todo' && a.myinvestor && <span title="Se puede comprar en MyInvestor" className="ml-1.5 rounded-celda border border-acento/60 px-1 font-medium text-acento">MI</span>}</span>
                    {monetario ? <span className="tabular" title={conDivisa ? '3 meses en su moneda, en % anual' : '3 meses, en % anual'}>{pct(cifraDe(a, '3m|rentabilidad'), 2, false)}</span> : <CajaNota nota={a.nota!} className="h-6 w-8 text-sm" />}
                  </button></li>
                ))}
              </ul>
            ) : <p className="py-0.5 text-suave">Ninguna {vista.alts === 'mi' ? 'en MyInvestor ' : ''}{monetario ? 'rinde más' : 'tiene más nota'} o es más barata.</p>}
          </div>
        </div>
      </div>
    </section></div>
  )
}
