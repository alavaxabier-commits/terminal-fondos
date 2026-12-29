import Icono from './Icono'
import { Fragment, useEffect, useState } from 'react'
import { cifra, pct, tinteMetrica } from '../calculo/formato'
import { PLAZOS, type Plazo } from '../calculo/nota'
import { cifraDe, COLUMNAS, cubierta, mediana, otraDivisa, METRICAS_RANGO, MIN_CATEGORIA, percentilDe, valorDe, type MetricaRango, type Orden, type Puntuado } from '../calculo/screener'
import { movimiento, viejo, type Puestos } from '../calculo/jornada'
import CajaNota from './CajaNota'
import { MiniTarjeta } from './TarjetaCartera'

/** Con cuántos se compara un fondo con nota, si son menos de MIN_CATEGORIA (0 si son bastantes o no se sabe). */
export const conPocos = (f: Puntuado, puestos: Map<string, Puestos> | null) => { const de = puestos?.get(f.isin)?.de ?? 0; return f.nota != null && de < MIN_CATEGORIA ? de : 0 }
/** Lo de la jornada que necesitan las filas: puestos de la nota guardada, carteras de cada fondo y la tinta de cada cartera. */
export type Jornada = { puestos: Map<string, Puestos>; ultima: string; carteras: Map<string, { id: number; nombre: string }[]>; tinta: Map<number, string> }
export const TITULO_TU_NOTA = 'Con tus pesos y plazo; la de la ficha es la guardada el lunes con los pesos por defecto'
const fechaCorta = (f: string) => new Date(f + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
export const anos = (p: Plazo) => (p === '1a' ? '1 año' : `${parseInt(p)} años`)

/** Columna de la tabla (las dos primeras, orden y fondo, son fijas). `ancho`, en rem (por defecto, ANCHO_COL). */
export type Col = { texto: string; titulo?: string; orden?: Orden; izq?: boolean; ancho?: number; celda: (f: Puntuado, x: { jornada: Jornada; plazo: Plazo | '' }) => React.ReactNode }
export const fmtMetrica: Record<MetricaRango, (v: number | null) => string> = {
  rentabilidad: (v) => pct(v), volatilidad: (v) => pct(v, 1, false), sharpe: (v) => cifra(v), max_caida: (v) => pct(v),
}
const CORTO: Record<MetricaRango, string> = { rentabilidad: 'Rent.', volatilidad: 'Volat.', sharpe: 'Sharpe', max_caida: 'Caída' }
export const ANCHO_COL = 4.1
export const COLS: Record<string, Col> = {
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
    texto: `Rinde ${v.toUpperCase()}`, orden: o, ancho: 5, titulo: `${t}: lo que ha ganado, pasado a un año (% anual; monetarios y renta fija a corto). Con riesgo de divisa, en su moneda, sin el cambio`,
    celda: (f) => <ConPct v={cifraDe(f, `${v}|rentabilidad`)} p={percentilDe(f, `${v}|rentabilidad`)} texto={pct(cifraDe(f, `${v}|rentabilidad`), 2, false)} />,
  }])),
  m12: { texto: '12 meses', orden: 'm12', ancho: 5, titulo: 'Lo que ha ganado de verdad en los últimos 12 meses, en euros, %',
    celda: (f) => <ConPct v={cifraDe(f, '1a|rentabilidad')} p={percentilDe(f, '1a|rentabilidad')} texto={pct(cifraDe(f, '1a|rentabilidad'), 2, false)} /> },
  dif: { texto: 'vs €STR', ancho: 5, orden: 'dif', titulo: '3 meses: puntos por encima del €STR medio (monetarios y renta fija a corto)',
    celda: (f) => <ConPct v={cifraDe(f, '3m|diferencial_estr')} p={percentilDe(f, '3m|diferencial_estr')} texto={pct(cifraDe(f, '3m|diferencial_estr'), 2)} /> },
  ...Object.fromEntries(([['c3', '3m', '3 meses'], ['c12', '1a', '12 meses']] as const).map(([o, v, t]): [string, Col] => [o, {
    texto: `Cambio ${v === '1a' ? '12M' : '3M'}`, orden: o, ancho: 5.6, titulo: `${t}: lo que sumó o restó el cambio de su divisa frente al euro, %, sin pasarlo a un año`,
    celda: (f) => <ConPct v={cifraDe(f, `${v}|cambio`)} p={null} texto={pct(cifraDe(f, `${v}|cambio`), 2)} />,
  }])),
  mneg: { texto: 'Meses < 0', ancho: 5.2, orden: 'mneg', titulo: 'Meses naturales en pérdidas en los últimos 12 (monetarios y renta fija a corto)',
    celda: (f) => <ConPct v={cifraDe(f, '12m|meses_negativos')} p={percentilDe(f, '12m|meses_negativos')} texto={cifra(cifraDe(f, '12m|meses_negativos'), 0)} /> },
}
/** La cifra de una columna, sin «%», como en sus celdas. */
export const textoCifra = (k: string, v: number) => (['nota', 'mneg', 'srri', 'patrimonio'].includes(k) ? cifra(v, 0) : k === 'ter' ? cifra(v)
  : k.includes('|') ? fmtMetrica[k.split('|')[1] as MetricaRango](v) : pct(v, 2, ['dif', 'c3', 'c12'].includes(k))).replace(/\s%$/, '')
const colDe = (k: string, notaPropia: boolean, propias?: Record<string, Col>): Col => (propias?.[k] ?? (notaPropia && k === 'nota' ? { ...COLS[k], texto: 'Tu nota', titulo: TITULO_TU_NOTA } : COLS[k]))
/** Las de la vista Monetarios, que no se eligen: lo que rinde ahora en lugar de la nota. */
export const COLS_MONETARIOS = ['m1', 'm2', 'm3', 'dif', 'm12', 'mneg', 'ter']
/** Y las de «Otras divisas»: lo que rinden en su moneda y, aparte, el cambio. */
export const COLS_OTRAS_DIVISAS = ['m1', 'm3', 'c3', 'm12', 'c12', 'mneg', 'ter']

// En una pantalla ancha, la ficha del fondo elegido está siempre a la derecha de la tabla; en las estrechas, se abre bajo su fila y, en el móvil, en un `PanelInferior`.
const ANCHA = '(min-width: 88rem)' // la tabla entera (unos 65rem) y al menos 20rem de ficha
export function useAncha(medio = ANCHA) {
  const [ancha, setAncha] = useState(() => matchMedia(medio).matches)
  useEffect(() => {
    const m = matchMedia(medio), cambia = () => setAncha(m.matches)
    m.addEventListener('change', cambia)
    return () => m.removeEventListener('change', cambia)
  }, [medio])
  return ancha
}
export const useMovil = () => useAncha('(max-width: 767px)') // donde el menú va abajo

type PropsTabla = {
  filas: Puntuado[]; sel: string | null; setSel: (i: string) => void; seguidos: Set<string>; conCategoria: boolean
  orden: Orden; setOrden: (o: Orden) => void; jornada: Jornada; sinMI: boolean
  abrir: (i: string) => void // al pulsar una fila
  ficha: React.ReactNode // la ficha bajo la fila elegida (o null si va al lado)
  pocos: (f: Puntuado) => number; plazo: Plazo | ''; cargandoJornada: boolean; columnas: string[]; notaPropia: boolean
  titulo?: string // en la cabecera, en lugar de «Fondo»
  anchoCategoria?: number // en rem
  propias?: Record<string, Col> // columnas que solo tiene quien la pone
  medianaDe?: Puntuado[] // de quiénes es la fila «Mediana», pegada a la cabecera (todos los que pasan los filtros, no solo los que se ven)
  subgrupo?: (f: Puntuado) => string | null // título antes de cada tramo; `filas` ya viene ordenada por él
  avisos?: Map<string, string> // ▲ tras el nombre, con su motivo al pasar el ratón
}

/** Cabecera ordenable: la flecha dice hacia dónde (arriba, de menor a mayor, para las cifras donde menos es mejor). */
function Cabecera({ o, texto, titulo, orden, setOrden }: { o: Orden; texto: string; titulo?: string; orden: Orden; setOrden: (o: Orden) => void }) {
  const sube = !!COLUMNAS[o]?.[1]
  return (
    <th className="pr-2 font-normal" title={titulo} aria-sort={orden === o ? (sube ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setOrden(o)} className={`dedo min-h-6 first-letter:uppercase ${orden === o ? 'font-semibold text-texto' : 'hover:text-texto'}`}>{texto}{orden === o && <Icono n={sube ? 'arriba' : 'abajo'} className="size-3.5" />}</button>
    </th>
  )
}

/** Cifra sobre el color de su percentil en la categoría, que se lee al pasar el ratón. */
const ConPct = ({ v, p, texto }: { v: number | null; p: number | null; texto: string }) => (
  <td className={`pr-2 ${v == null ? 'text-suave' : ''}`} style={v == null ? undefined : tinteMetrica(p)} title={v != null && p != null ? `Percentil ${Math.round(p)} de su categoría (100 = mejor)` : undefined}>
    {v == null ? '—' : texto.replace(/\s%$/, '')}{v != null && p != null && <span className="sr-only">, percentil {Math.round(p)}</span>}
  </td>
)

/** Puesto en su categoría («7.º/22») y si ha subido o bajado en un mes; tachado si no es de esta semana. */
export function CeldaSemana({ p, ultima }: { p: Puestos | undefined; ultima: string }) {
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
export default function Tabla({ filas, sel, setSel, abrir, ficha, seguidos, conCategoria, orden, setOrden, pocos, plazo, jornada, cargandoJornada, columnas, sinMI, notaPropia, titulo, anchoCategoria = 10.5, propias, avisos, medianaDe, subgrupo }: PropsTabla) {
  const cols = columnas.map((k) => ({ k, ...colDe(k, notaPropia, propias) }))
  const suma = (ks: typeof cols) => ks.reduce((s, c) => s + (c.ancho ?? ANCHO_COL), 0)
  const anchos = { '--ancho': `${suma(cols) + 16}rem`, '--movil': `${suma(cols.filter((c) => c.k !== 'puesto')) + 14}rem` } as React.CSSProperties
  const nCols = cols.length + (conCategoria ? 3 : 2)
  const marca = 'ml-1.5 shrink-0 rounded-celda px-1 text-xs font-normal'
  // al deslizar de lado, el nombre se queda: tapa lo que pasa por debajo, así que lleva el fondo opaco de su fila
  const fijo = 'bg-inherit max-lg:sticky max-lg:left-0 max-lg:z-1 max-lg:shadow-[1px_0_0_var(--color-borde)]'
  return (
    <div className="panel overflow-clip"><div className="desliza relative max-lg:overflow-x-auto">
      <table style={anchos} className="w-full min-w-(--ancho) table-fixed whitespace-nowrap text-right text-sm tabular max-sm:min-w-(--movil)">
        <colgroup>
          <col className="w-9" /><col className="max-sm:w-[11.75rem]" />{conCategoria && <col className="max-lg:hidden" style={{ width: `${anchoCategoria}rem` }} />}
          {cols.map((c, i) => <col key={i} className={c.k === 'puesto' ? 'max-sm:hidden' : ''} style={{ width: `${c.ancho ?? ANCHO_COL}rem` }} />)}
        </colgroup>
        <thead className="rotulo z-[1] bg-panel shadow-[0_1px_0_var(--color-borde)] lg:sticky lg:top-(--alto-cabecera,48px) [&_th]:py-1.5">
          <tr className="bg-panel">
            <th title="Lugar en esta lista, con el orden y los filtros de la pantalla (no es el puesto en la categoría)"><span className="sr-only">Orden</span></th>
            <th className={`pl-1 text-left ${fijo} ${titulo ? 'font-semibold text-texto' : 'font-normal'}`}>{titulo ?? 'Fondo'}</th>
            {conCategoria && <th className="pl-2 text-left font-normal max-lg:hidden">Categoría</th>}
            {cols.map((c, i) => c.orden
              ? <Cabecera key={i} o={c.orden} texto={c.texto} titulo={c.titulo} orden={orden} setOrden={setOrden} />
              : <th key={i} className="pl-2 text-left font-normal max-sm:hidden" title={c.titulo}>{cargandoJornada ? `${c.texto} …` : c.texto}</th>)}
          </tr>
          {medianaDe && medianaDe.length > 1 && (
            <tr className="h-8 bg-tuyo text-sm text-texto shadow-[inset_0_1px_0_var(--color-borde)]">
              <th scope="row" colSpan={2} className={`pl-3 max-lg:pl-10 max-lg:-left-9! text-left font-semibold ${fijo}`} title="La mitad de los fondos de la lista está por encima y la otra mitad, por debajo">Mediana</th>
              {conCategoria && <td className="max-lg:hidden" />}
              {cols.map((c, i) => {
                const v = c.orden ? mediana(medianaDe.map(valorDe(c.orden))) : null
                return <td key={i} className={`pr-2 ${c.k === 'puesto' ? 'max-sm:hidden' : ''}`}>{v != null ? textoCifra(c.k, v) : c.orden ? '—' : ''}</td>
              })}
            </tr>
          )}
        </thead>
        <tbody>
          {filas.map((f, i) => {
            const elegida = sel === f.isin
            const sub = subgrupo?.(f) ?? null, tramo = sub == null ? filas : filas.filter((x) => subgrupo!(x) === sub), lugar = tramo.indexOf(f)
            const fondo = elegida ? 'bg-[color-mix(in_srgb,var(--color-segmento)_70%,var(--color-panel))]' : jornada.carteras.has(f.isin) ? 'bg-tuyo hover:bg-[color-mix(in_srgb,var(--color-borde)_50%,var(--color-panel))]' : 'bg-panel hover:bg-[color-mix(in_srgb,var(--color-borde)_30%,var(--color-panel))]'
            return (
              <Fragment key={f.isin}>
                {sub != null && lugar === 0 && (
                  <tr className="border-t border-borde"><th scope="colgroup" colSpan={nCols} className="pt-3 pb-1 pl-3 text-left text-xs font-semibold"><span className="sticky left-3"><span className="inline-block first-letter:uppercase">{sub}</span><span className="font-normal text-suave"> · {tramo.length}</span></span></th></tr>
                )}
                {orden === 'nota' && pocos(f) > 0 && !(lugar > 0 && pocos(tramo[lugar - 1])) && (
                  <tr className="border-t border-borde bg-fondo/60"><td colSpan={nCols} className="py-1.5 pl-3 text-left text-xs text-suave">Se comparan con menos de {MIN_CATEGORIA} fondos: su nota dice poco</td></tr>
                )}
                {/* al moverse con j/k, la fila no se queda bajo la cabecera pegada de la tabla ni bajo la barra de estado */}
                <tr data-isin={f.isin} aria-current={elegida || undefined} onClick={() => abrir(f.isin)} onFocus={() => setSel(f.isin)}
                  className={`h-8 scroll-mt-[calc(var(--alto-cabecera,48px)+4.5rem)] scroll-mb-10 cursor-pointer border-t ${i > 0 ? 'border-borde/60' : 'border-transparent'} ${fondo}`}>
                  <td className={`text-center text-xs ${elegida ? 'text-acento shadow-[inset_4px_0_0_var(--color-acento)]' : 'text-suave'}`}>{f.nota == null && orden === 'nota' ? '' : lugar + 1}</td>
                  <td className={`pl-1 text-left ${fijo}`}>
                    <span className="flex items-center">
                      {jornada.carteras.get(f.isin)?.map((c) => <MiniTarjeta key={c.id} nombre={c.nombre} tinta={jornada.tinta.get(c.id)} className="mr-1.5" />)}
                      <a href={`#/fondo/${f.isin}`} onClick={(e) => e.stopPropagation()} title={f.nombre} className="truncate font-semibold hover:underline">{f.nombre}</a>
                      {avisos?.has(f.isin) && <span className="ml-1 shrink-0 text-xs text-aviso" role="img" aria-label={avisos.get(f.isin)} title={avisos.get(f.isin)}>▲</span>}
                      {seguidos.has(f.isin) && <span className="ml-1 shrink-0 text-acento" role="img" aria-label="En seguimiento" title="En seguimiento"><Icono n="estrella" lleno className="size-3.5" /></span>}
                      {f.myinvestor && !sinMI && <span className={`${marca} border border-acento/60 font-medium text-acento`} title="Se puede comprar en MyInvestor">MI</span>}
                      {(f.divisa !== 'EUR' || cubierta(f.nombre) || otraDivisa(f)) && <span className={`${marca} bg-borde/60 text-suave`} title={cubierta(f.nombre) ? 'Divisa cubierta' : f.divisa === 'EUR' ? 'La clase está en euros, pero se mueve con otra divisa' : undefined}>{f.divisa === 'EUR' && otraDivisa(f) ? 'EUR sin cubrir' : cubierta(f.nombre) ? (f.divisa === 'EUR' ? 'cub.' : `${f.divisa} cub.`) : f.divisa}</span>}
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
    </div></div>
  )
}
