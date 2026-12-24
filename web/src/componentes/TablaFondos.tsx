import { Fragment, useEffect, useState } from 'react'
import { cifra, pct } from '../calculo/formato'
import { PLAZOS, type Plazo } from '../calculo/nota'
import { cifraDe, COLUMNAS, cubierta, mediana, METRICAS_RANGO, MIN_CATEGORIA, percentilDe, valorDe, type MetricaRango, type Orden, type Puntuado } from '../calculo/screener'
import { movimiento, viejo, type Puestos } from '../calculo/jornada'
import CajaNota from './CajaNota'
import { MiniTarjeta } from './MiniTarjeta'

/** Con cuántos se compara un fondo con nota, si son menos de MIN_CATEGORIA (0 si son bastantes o no se sabe). */
export const conPocos = (f: Puntuado, puestos: Map<string, Puestos> | null) => { const de = puestos?.get(f.isin)?.de ?? 0; return f.nota != null && de < MIN_CATEGORIA ? de : 0 }
/** Lo de la jornada que necesitan las filas: puestos de la nota guardada, carteras de cada fondo y la tinta de cada cartera. */
export type Jornada = { puestos: Map<string, Puestos>; ultima: string; carteras: Map<string, { id: number; nombre: string }[]>; tinta: Map<number, string> }
export const TITULO_TU_NOTA = 'Con tus pesos y plazo; la de la ficha es la guardada el lunes con los pesos por defecto'
const fechaCorta = (f: string) => new Date(f + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
export const anos = (p: Plazo) => (p === '1a' ? '1 año' : `${parseInt(p)} años`)

/** Columna de la tabla (las dos primeras, orden y fondo, son fijas). `ancho`, en rem (por defecto, ANCHO_COL). `grupo`: el rótulo que comparte con las
 *  de al lado, en el primer piso de la cabecera; debajo, `corto`. */
export type Col = { texto: string; grupo?: string; corto?: string; titulo?: string; orden?: Orden; ancho?: number; celda: (f: Puntuado, x: { jornada: Jornada; plazo: Plazo | '' }) => React.ReactNode }
export const fmtMetrica: Record<MetricaRango, (v: number | null) => string> = {
  rentabilidad: (v) => pct(v), volatilidad: (v) => pct(v, 1, false), sharpe: (v) => cifra(v), max_caida: (v) => pct(v),
}
const CORTO: Record<MetricaRango, string> = { rentabilidad: 'Rent.', volatilidad: 'Volat.', sharpe: 'Sharpe', max_caida: 'Caída' }
export const ANCHO_COL = 3.9
export const COLS: Record<string, Col> = {
  puesto: { texto: 'Puesto', ancho: 5.4, titulo: 'Puesto en su categoría con la nota guardada el lunes (pesos por defecto) y puestos ganados o perdidos desde hace 4 semanas',
    celda: (f, x) => <CeldaSemana p={x.jornada.puestos.get(f.isin)} ultima={x.jornada.ultima} /> },
  nota: { texto: 'Nota', orden: 'nota', ancho: 3.4, celda: (f, x) => (
    <td className="pr-2">
      {f.nota == null ? <span className="text-suave" title={x.plazo ? `Sin ${anos(x.plazo)} de historial` : 'Menos de 3 años de historial'}>—</span>
        : <CajaNota nota={f.nota} className="h-6 w-8.5 align-middle text-base" />}
    </td>) },
  ter: { texto: 'TER', orden: 'ter', titulo: 'TER: lo que cobra al año, %', ancho: 3.5, celda: (f) => <td className="pr-2">{f.ter == null ? <span className="text-suave">—</span> : cifra(f.ter)}</td> },
  srri: { texto: 'SRRI', orden: 'srri', celda: (f) => <td className="pr-2">{f.srri ?? <span className="text-suave">—</span>}</td> },
  patrimonio: { texto: 'Patrim.', orden: 'patrimonio', titulo: 'Patrimonio del fondo, en millones de euros', ancho: 5,
    celda: (f) => <td className="pr-2">{f.patrimonio_meur == null ? <span className="text-suave">—</span> : cifra(f.patrimonio_meur, 0)}</td> },
  ...Object.fromEntries(PLAZOS.flatMap((p) => METRICAS_RANGO.map(([n, nombre]): [string, Col] => {
    const k = `${p}|${n}`
    return [k, { texto: `${CORTO[n]} ${p}`, ...(n === 'rentabilidad' ? { grupo: 'Rentabilidad anual', corto: anos(p) } : { grupo: `Riesgo a ${anos(p)}`, corto: CORTO[n] }), orden: k, titulo: `${nombre} a ${anos(p)}${n === 'sharpe' ? '' : ', %'}`, celda: (f) => (
      <ConPct v={cifraDe(f, k)} p={percentilDe(f, k)} texto={fmtMetrica[n](cifraDe(f, k))} />) }]
  }))),
  // rendimiento reciente de la vista Monetarios: solo lo tienen los monetarios y la renta fija a corto y ultracorto
  ...Object.fromEntries(([['m1', '1m', 'Último mes'], ['m2', '2m', '2 meses'], ['m3', '3m', '3 meses']] as const).map(([o, v, t]): [string, Col] => [o, {
    texto: `Rinde ${v.toUpperCase()}`, grupo: 'Rinde, % anual', corto: v === '1m' ? '1 mes' : `${v[0]} meses`, orden: o, ancho: 5, titulo: `${t}: lo que ha ganado, pasado a un año (% anual; monetarios y renta fija a corto)`,
    celda: (f) => <ConPct v={cifraDe(f, `${v}|rentabilidad`)} p={percentilDe(f, `${v}|rentabilidad`)} texto={pct(cifraDe(f, `${v}|rentabilidad`), 2, false)} />,
  }])),
  m12: { texto: '12 meses', orden: 'm12', ancho: 5, titulo: 'Lo que ha ganado de verdad en los últimos 12 meses, %',
    celda: (f) => <ConPct v={cifraDe(f, '1a|rentabilidad')} p={percentilDe(f, '1a|rentabilidad')} texto={pct(cifraDe(f, '1a|rentabilidad'), 2, false)} /> },
  dif: { texto: 'vs €STR', ancho: 5, orden: 'dif', titulo: '3 meses: puntos por encima del €STR medio (monetarios y renta fija a corto)',
    celda: (f) => <ConPct v={cifraDe(f, '3m|diferencial_estr')} p={percentilDe(f, '3m|diferencial_estr')} texto={pct(cifraDe(f, '3m|diferencial_estr'), 2)} /> },
  mneg: { texto: 'Meses < 0', ancho: 5.2, orden: 'mneg', titulo: 'Meses naturales en pérdidas en los últimos 12 (monetarios y renta fija a corto)',
    celda: (f) => <ConPct v={cifraDe(f, '12m|meses_negativos')} p={percentilDe(f, '12m|meses_negativos')} texto={cifra(cifraDe(f, '12m|meses_negativos'), 0)} /> },
}
/** La cifra de una columna, sin «%». */
export const textoCifra = (k: string, v: number) => (k === 'nota' || k === 'mneg' || k === 'srri' || k === 'patrimonio' ? cifra(v, 0) : k === 'ter' ? cifra(v) : k === 'ytd' ? pct(v)
  : k.includes('|') ? fmtMetrica[k.split('|')[1] as MetricaRango](v) : pct(v, 2, k === 'dif')).replace(/\s%$/, '')
/** El primer piso de la cabecera: las columnas seguidas del mismo grupo, juntas bajo su rótulo; una suelta va sin él (con su nombre entero). */
export function pisos(cols: { grupo?: string }[]): { grupo?: string; n: number }[] {
  const out: { grupo?: string; n: number }[] = []
  for (const { grupo } of cols) { const u = out.at(-1); if (grupo && u?.grupo === grupo) u.n++; else out.push({ grupo, n: 1 }) }
  return out.map((x) => (x.n > 1 ? x : { n: 1 }))
}
const colDe = (k: string, notaPropia: boolean, propias?: Record<string, Col>): Col => (propias?.[k] ?? (notaPropia && k === 'nota' ? { ...COLS[k], texto: 'Tu nota', titulo: TITULO_TU_NOTA } : COLS[k]))
/** Las de la vista Monetarios, que no se eligen: lo que rinde ahora en lugar de la nota. */
export const COLS_MONETARIOS = ['m1', 'm2', 'm3', 'dif', 'm12', 'mneg', 'ter']

// En una pantalla ancha, la ficha del fondo elegido está siempre a la derecha de la tabla; en las estrechas, se abre bajo su fila.
const ANCHA = '(min-width: 88rem)' // la tabla entera (unos 65rem) y al menos 20rem de ficha
export function useAncha() {
  const [ancha, setAncha] = useState(() => matchMedia(ANCHA).matches)
  useEffect(() => {
    const m = matchMedia(ANCHA), cambia = () => setAncha(m.matches)
    m.addEventListener('change', cambia)
    return () => m.removeEventListener('change', cambia)
  }, [])
  return ancha
}

type PropsTabla = {
  filas: Puntuado[]; sel: string | null; setSel: (i: string) => void; seguidos: Set<string>; conCategoria: boolean
  orden: Orden; setOrden: (o: Orden) => void; jornada: Jornada; sinMI: boolean
  abrir: (i: string) => void // al pulsar una fila
  ficha: React.ReactNode; abierta: boolean // la ficha bajo la fila elegida (o null si va al lado); si está abierta, aquí o al lado
  pocos: (f: Puntuado) => number; plazo: Plazo | ''; cargandoJornada: boolean; columnas: string[]; notaPropia: boolean
  titulo?: string // en la cabecera, en lugar de «Fondo»
  anchoCategoria?: number // en rem
  propias?: Record<string, Col> // columnas que solo tiene quien la pone
  mediana?: Puntuado[] // de quiénes es la fila «Mediana», bajo la cabecera (todos los que pasan los filtros, no solo los que se ven)
  avisos?: Map<string, string> // ▲ tras el nombre, con su motivo al pasar el ratón
}

/** Cabecera ordenable: la flecha dice hacia dónde (↑ de menor a mayor, para las cifras donde menos es mejor). */
function Cabecera({ o, texto, titulo, orden, setOrden }: { o: Orden; texto: string; titulo?: string; orden: Orden; setOrden: (o: Orden) => void }) {
  const sube = !!COLUMNAS[o]?.[1]
  return (
    <th className="pr-2 font-normal" title={titulo} aria-sort={orden === o ? (sube ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setOrden(o)} className={`min-h-6 first-letter:uppercase ${orden === o ? 'font-semibold text-texto' : 'hover:text-texto'}`}>{texto}{orden === o ? (sube ? ' ↑' : ' ↓') : ''}</button>
    </th>
  )
}

/** Fondo de una celda según su percentil: verde hacia arriba, rojo hacia abajo, nada en el medio. */
export const tinte = (p: number | null) => (p == null || Math.abs(p - 50) <= 12 ? undefined
  : { background: `color-mix(in srgb, var(--color-${p > 50 ? 'sube' : 'baja'}) ${Math.round((Math.abs(p - 50) - 12) * 0.75)}%, transparent)` })

/** Cifra sobre el color de su percentil en la categoría, que se lee al pasar el ratón. */
const ConPct = ({ v, p, texto }: { v: number | null; p: number | null; texto: string }) => (
  <td className={`border-l border-panel pr-2 ${v == null ? 'text-suave' : ''}`} style={v == null ? undefined : tinte(p)} title={v != null && p != null ? `Percentil ${Math.round(p)} de su categoría (100 = mejor)` : undefined}>
    {v == null ? '—' : texto.replace(/\s%$/, '')}{v != null && p != null && <span className="sr-only">, percentil {Math.round(p)}</span>}
  </td>
)

/** Puesto en su categoría («7.º/22») y si ha subido o bajado en un mes; tachado si no es de esta semana. */
export function CeldaSemana({ p, ultima }: { p: Puestos | undefined; ultima: string }) {
  if (!p) return <td className="pr-6 text-suave max-sm:hidden">—</td>
  const v = viejo(p, ultima), m = v ? 0 : movimiento(p)
  const puesto = <>{p.puestos.at(-1)}.º<span className="text-xs text-suave">/{p.de}</span></>
  const cambio = m ? `${Math.abs(m)} puesto${Math.abs(m) > 1 ? 's' : ''} ${m > 0 ? 'ganado' : 'perdido'}${Math.abs(m) > 1 ? 's' : ''} en un mes` : ''
  return (
    <td className="pr-2 max-sm:hidden" title={v ? `Puesto del ${fechaCorta(v)}` : cambio || undefined}>
      {v ? <s className="text-suave">{puesto}</s> : puesto}
      {/* el hueco de la flecha, siempre: los puestos quedan en columna */}
      <span className={`relative inline-block w-4 text-right text-xs ${m && m > 0 ? 'text-sube' : 'text-baja'}`}>{!!m && <><span aria-hidden="true">{m > 0 ? '▲' : '▼'}</span><span className="sr-only">{cambio}</span></>}</span>
    </td>
  )
}

/** La clasificación, una línea por fondo. La categoría, desde 1024 px; en el móvil tampoco sale el puesto y el resto de columnas se
 *  alcanza deslizando. En pantallas anchas no se desplaza de lado, para que su cabecera se quede pegada al bajar. */
export default function Tabla({ filas, sel, setSel, abrir, ficha, abierta: hayFicha, seguidos, conCategoria, orden, setOrden, pocos, plazo, jornada, cargandoJornada, columnas, sinMI, notaPropia, titulo, anchoCategoria = 9.5, propias, avisos, mediana: deQuienes }: PropsTabla) {
  const cols = columnas.map((k) => ({ k, ...colDe(k, notaPropia, propias) }))
  const arriba = pisos(cols), agrupada = arriba.flatMap((x) => Array.from({ length: x.n }, () => !!x.grupo))
  const suma = (ks: typeof cols) => ks.reduce((s, c) => s + (c.ancho ?? ANCHO_COL), 0)
  const anchos = { '--ancho': `${suma(cols) + 16}rem`, '--movil': `${suma(cols.filter((c) => c.k !== 'puesto')) + 14}rem` } as React.CSSProperties
  const nCols = cols.length + (conCategoria ? 3 : 2)
  const marca = 'ml-1.5 shrink-0 rounded-[3px] px-1 text-xs font-normal'
  return (
    <div className="panel overflow-x-auto lg:overflow-clip">
      <table style={anchos} className="w-full min-w-(--ancho) table-fixed whitespace-nowrap text-right text-sm tabular max-sm:min-w-(--movil)">
        <colgroup>
          <col className="w-8.5" /><col className="max-sm:w-[11.75rem]" />{conCategoria && <col className="max-lg:hidden" style={{ width: `${anchoCategoria}rem` }} />}
          {cols.map((c, i) => <col key={i} className={c.k === 'puesto' ? 'max-sm:hidden' : ''} style={{ width: `${c.ancho ?? ANCHO_COL}rem` }} />)}
        </colgroup>
        <thead className="rotulo z-[1] bg-panel shadow-[0_1px_0_var(--color-regla)] lg:sticky lg:top-(--alto-cabecera,48px)">
          {arriba.some((x) => x.grupo) && (
            <tr>
              <td colSpan={2} />{conCategoria && <td className="max-lg:hidden" />}
              {arriba.map((x, i) => (x.grupo
                ? <th key={i} scope="colgroup" colSpan={x.n} className="pt-1 pl-1.5 font-semibold text-texto"><span className="block border-b border-borde pb-0.5 text-center">{x.grupo}</span></th>
                : <td key={i} className={cols[arriba.slice(0, i).reduce((s, y) => s + y.n, 0)].k === 'puesto' ? 'max-sm:hidden' : ''} />))}
            </tr>
          )}
          <tr className="[&>th]:py-1">
            <th title="Lugar en esta lista, con el orden y los filtros de la pantalla (no es el puesto en la categoría)"><span className="sr-only">Orden</span></th>
            <th className={`pl-1 text-left ${titulo ? 'font-semibold text-texto' : 'font-normal'}`}>{titulo ?? 'Fondo'}</th>
            {conCategoria && <th className="pl-2 text-left font-normal max-lg:hidden">Categoría</th>}
            {cols.map((c, i) => c.orden
              ? <Cabecera key={i} o={c.orden} texto={agrupada[i] ? c.corto! : c.texto} titulo={c.titulo} orden={orden} setOrden={setOrden} />
              : <th key={i} className="pr-6 font-normal max-sm:hidden" title={c.titulo}>{cargandoJornada ? `${c.texto} …` : c.texto}</th>)}
          </tr>
          {deQuienes && deQuienes.length > 1 && (
            <tr className="h-8.25 bg-cabecera text-sm text-texto shadow-[0_-1px_0_var(--color-regla)]">
              <th scope="row" colSpan={2} className="pl-2 text-left font-semibold" title="La cifra que deja a la mitad de los fondos de la lista por encima y a la otra mitad por debajo">Mediana</th>
              {conCategoria && <td className="max-lg:hidden" />}
              {cols.map((c, i) => {
                const v = c.orden ? mediana(deQuienes.map(valorDe(c.k))) : null
                return <td key={i} className={`pr-2 ${c.orden ? '' : 'max-sm:hidden'}`}>{v != null ? textoCifra(c.k, v) : c.orden ? '—' : ''}</td>
              })}
            </tr>
          )}
        </thead>
        <tbody>
          {filas.map((f, i) => {
            const elegida = sel === f.isin, abierta = elegida && hayFicha
            const fondo = elegida ? 'bg-elegido' : jornada.carteras.has(f.isin) ? 'bg-tuyo hover:bg-elegido/60' : 'hover:bg-cabecera'
            return (
              <Fragment key={f.isin}>
                {orden === 'nota' && pocos(f) > 0 && !(i > 0 && pocos(filas[i - 1])) && (
                  <tr className="border-t border-borde bg-cabecera"><td colSpan={nCols} className="py-1.5 pl-2 text-left text-xs text-suave">Se comparan con menos de {MIN_CATEGORIA} fondos: su nota dice poco</td></tr>
                )}
                {/* al moverse con j/k, la fila no se queda bajo la cabecera pegada de la tabla ni bajo la barra de estado */}
                <tr data-isin={f.isin} aria-current={elegida || undefined} aria-expanded={elegida ? abierta : undefined} onClick={() => abrir(f.isin)} onFocus={() => setSel(f.isin)}
                  className={`h-8.25 scroll-mt-[calc(var(--alto-cabecera,48px)+6rem)] scroll-mb-10 cursor-pointer border-t ${i > 0 ? 'border-borde' : 'border-transparent'} ${fondo}`}>
                  <td className={`pl-2 text-left text-xs ${elegida ? 'text-acento' : 'text-suave'}`}>{f.nota == null && orden === 'nota' ? '' : i + 1}</td>
                  <td className="pl-1 text-left">
                    <span className="flex items-center">
                      {jornada.carteras.get(f.isin)?.map((c) => <MiniTarjeta key={c.id} nombre={c.nombre} tinta={jornada.tinta.get(c.id)} className="mr-1.5" />)}
                      <a href={`#/fondo/${f.isin}`} onClick={(e) => e.stopPropagation()} title={f.nombre} className="truncate font-medium hover:underline">{f.nombre}</a>
                      {avisos?.has(f.isin) && <span className="ml-1 shrink-0 text-xs text-aviso" role="img" aria-label={avisos.get(f.isin)} title={avisos.get(f.isin)}>▲</span>}
                      {seguidos.has(f.isin) && <span className="ml-1 shrink-0 text-acento" role="img" aria-label="En seguimiento" title="En seguimiento">★</span>}
                      {f.myinvestor && !sinMI && <span className={`${marca} border border-acento/60 font-medium text-acento`} title="Se puede comprar en MyInvestor">MI</span>}
                      {(f.divisa !== 'EUR' || cubierta(f.nombre)) && <span className={`${marca} bg-segmento text-suave`} title={cubierta(f.nombre) ? 'Divisa cubierta' : undefined}>{f.divisa}{cubierta(f.nombre) && ' cub.'}</span>}
                      {f.solo3a && <span className={`${marca} bg-tinte-aviso text-aviso`} title="Menos de 5 años: métricas a 3 años">3A</span>}
                    </span>
                  </td>
                  {conCategoria && <td className="truncate pl-2 text-left text-xs text-suave max-lg:hidden" title={f.categoria ?? undefined}>{f.categoria}</td>}
                  {cols.map((c, j) => <Fragment key={j}>{c.celda(f, { jornada, plazo })}</Fragment>)}
                </tr>
                {elegida && ficha != null && (
                  <tr><td colSpan={nCols} className="border-b border-borde p-0"><div className="sticky left-0 max-w-[calc(100vw-2rem)] px-2 pt-3 pb-5">{ficha}</div></td></tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
