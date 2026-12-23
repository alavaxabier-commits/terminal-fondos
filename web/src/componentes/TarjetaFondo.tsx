import { Fragment, useEffect, useMemo, useState } from 'react'
import { cifra, hoy, pct } from '../calculo/formato'
import { anosDeMeses, rendMeses } from '../calculo/metricas'
import { BLOQUES, grupoPesos, pesosEfectivos, queMide, type Bloque, type Pesos, type Plazo } from '../calculo/nota'
import { alternativas, cifraDe, cubierta, unaPorFondo, type Puntuado } from '../calculo/screener'
import type { Senal } from '../calculo/senales'
import { base100, distancia, haceAnos, type Punto } from '../calculo/series'
import { alternar, MAX_BANDEJA, useBandeja } from '../datos/bandeja'
import * as q from '../datos/consultas'
import { serieEur } from '../datos/series'
import Grafico from './Grafico'
import CajaNota from './CajaNota'
import { Columnas } from './EstadisticasCartera'
import NubeFondos from './NubeFondos'
import { MAPA_MONETARIOS, mapaRiesgo } from '../calculo/mapa'
import Relieve from './Relieve'
import TarjetaCartera from './TarjetaCartera'
import { SIN_CARTERA } from '../calculo/jornada'
import { textoDif } from '../calculo/frase'
import { NombreBloque } from './TablaNota'
import Cargando from './Cargando'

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
    if (s) ref = [...s].map(([k, v]) => ({ fecha: new Date(Date.parse(k) + 4 * 864e5).toISOString().slice(0, 10), valor: v }))
    nombreRef = r.metodo === 'indice' ? r.indice?.nombre ?? 'Índice' : r.metodo === 'media_categoria' ? 'Media de su categoría' : ''
  }
  return { serie, ref, refMeses, nombreRef, carteras }
}

/** Cómo se ve la ficha: plazo del gráfico, si es el mapa de su categoría y de dónde salen las alternativas. Lo guarda el Screener, para que no cambie al
 *  pasar de un fondo a otro. */
export type VistaFicha = { rango: (typeof RANGOS)[number]; alts: 'mi' | 'todo'; mapa?: boolean }
const titulo = 'text-base font-extrabold'
const segmento = (on: boolean) => `px-2.5 py-0.5 ${on ? 'bg-acento text-sobre-acento' : 'text-suave hover:text-texto'}`
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** Ficha del fondo elegido en el Screener (a la derecha de la tabla o, en pantallas estrechas, bajo su fila): lo que la fila
 *  no dice. Arriba, su panel de color con el relieve frente a su referencia; debajo, en dos columnas si caben (según el ancho de la ficha,
 *  no de la pantalla), por qué la nota (cada bloque, al pulsarlo, dice qué mide) y año a año; y
 *  las alternativas de su categoría, de MyInvestor o de todo el universo. En los monetarios, lo que rinde ahora frente al
 *  €STR en lugar de la nota. */
export default function TarjetaFondo({ f, todos, plazo, tinta = SIN_CARTERA, monetario, cats, seguido, seguir, senales, elegir, pocos, notaPropia = false, pesos, vista, setVista, tuyos, cerrar }: {
  f: Puntuado; todos: Puntuado[]; plazo: Plazo | ''; tinta?: string; monetario: boolean; cats: Cats | null
  seguido: boolean; seguir: () => void; senales: Senal[]; elegir: (isin: string) => void; pocos: number; notaPropia?: boolean
  pesos: Pesos; vista: VistaFicha; setVista: (v: VistaFicha) => void; tuyos: { has: (isin: string) => boolean }; cerrar?: () => void // sin él, la ficha no se cierra (al lado de la tabla, siempre está)
}) {
  const [extra, setExtra] = useState<Extra | null>(null)
  const [anosFondo, setAnosFondo] = useState<Record<string, number> | null>(null)
  const bandeja = useBandeja()
  const enBandeja = bandeja.some((x) => x.isin === f.isin)

  useEffect(() => {
    let vigente = true // al moverse deprisa por la lista, la respuesta de un fondo anterior no pisa la del actual
    setExtra(null); setAnosFondo(null)
    cargar(f, cats).then((x) => vigente && setExtra(x)).catch(() => vigente && setExtra({ serie: [], ref: [], nombreRef: '', carteras: [] }))
    // años naturales del fondo: los de `metrica`, como en su ficha
    q.metricas(f.isin).then((ms) => vigente && setAnosFondo(Object.fromEntries(ms
      .filter((m) => m.nombre === 'rentabilidad' && m.valor != null && (/^\d{4}$/.test(m.ventana) || m.ventana === 'ytd')).map((m) => [m.ventana, m.valor]))))
      .catch(() => vigente && setAnosFondo({}))
    return () => { vigente = false }
  }, [f.isin, cats]) // eslint-disable-line react-hooks/exhaustive-deps

  const tam = 'min-h-8 px-2.5 text-sm'
  const columna = 'min-w-0 border-t border-borde pt-3 @2xl:border-t-0 @2xl:border-l @2xl:pl-6 @2xl:pt-0' // la de la derecha, junto a la nota
  const nombreRef = extra?.nombreRef || 'su referencia'
  const d = useMemo(() => (extra ? distancia(extra.serie, extra.ref, vista.rango) : null), [extra, vista.rango])
  const conRef = !!d && d.ref.length > 0
  const dif = conRef ? (d!.fondo.at(-1)! - d!.ref.at(-1)!) / 100 : null
  const enSerie = (vs: number[]) => vs.map((v, i) => ({ fecha: d!.fechas[i], valor: v / 100 - 1 }))
  // si el fondo (o la referencia) tiene menos historia que el plazo, se dice desde cuándo
  const corto = d && extra?.serie.length && Date.parse(d.desde) - Date.parse(haceAnos(extra.serie.at(-1)!.fecha, vista.rango)) > 10 * 864e5
  const periodo = corto ? `desde ${MESES[+d!.desde.slice(5, 7) - 1]} ${d!.desde.slice(0, 4)}` : `en ${vista.rango === 1 ? '1 año' : `${vista.rango} años`}`
  const refAnos = useMemo(() => (extra?.refMeses ? anosDeMeses(rendMeses(extra.refMeses), hoy()) : null), [extra])
  const anosVistos = Object.keys(anosFondo ?? {}).filter((k) => /^\d{4}$/.test(k)).sort().slice(-5).concat(anosFondo?.ytd != null ? ['ytd'] : [])
  const w = pesosEfectivos(f.bloques, pesos)
  const texto = queMide(grupoPesos(f.categoria, f.gestion === 'indexada'))
  const [abierto, setAbierto] = useState<Bloque | null>(null) // el bloque cuya explicación se ve
  const alts = alternativas(f, vista.alts === 'mi' ? todos.filter((x) => x.myinvestor) : todos, monetario)

  const mapa = useMemo(() => (monetario ? MAPA_MONETARIOS : mapaRiesgo(`${vista.rango}a`)), [monetario, vista.rango])
  const iguales = useMemo(() => (vista.mapa ? unaPorFondo(todos.filter((x) => x.isin === f.isin || (x.categoria === f.categoria && (vista.alts === 'todo' || x.myinvestor))), { has: (i) => i === f.isin }) : []),
    [vista.mapa, vista.alts, todos, f])

  // monetarios: lo que rinde ahora y el €STR de cada periodo (rentabilidad − diferencial), en la misma escala
  const rinde = (['1m', '2m', '3m'] as const).map((k) => {
    const r = cifraDe(f, `${k}|rentabilidad`), de = cifraDe(f, `${k}|diferencial_estr`)
    return { k, r, estr: r != null && de != null ? r - de : null }
  })
  const r12 = cifraDe(f, '1a|rentabilidad')
  const maxR = Math.max(...rinde.flatMap((x) => [x.r ?? 0, x.estr ?? 0]), r12 ?? 0) * 1.08 || 1

  return (
    <div className="@container"><section aria-label={`Ficha de ${f.nombre}`} className="bg-panel text-left text-sm whitespace-normal">
      {/* El panel del fondo, del color de su cartera, con su relieve; debajo, sus datos, las acciones y sus señales. */}
      <TarjetaCartera tinta={tinta}>
        <div className="px-4 pt-3.5 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg leading-tight"><a href={`#/fondo/${f.isin}`}>{f.nombre}</a></h2>
              <p className="mt-1">{f.isin}{f.categoria && ` · ${f.categoria}`}</p>
              <p>
                {extra == null ? '…' : extra.carteras.length
                  ? extra.carteras.map((c, i) => <Fragment key={c.id}>{i > 0 && ', '}<a href={`#/cartera/${c.id}`} className="font-semibold underline">{cifra(c.peso, 0)} % de {c.nombre}</a></Fragment>)
                  : 'En ninguna cartera'}
              </p>
            </div>
            <div className="flex shrink-0 items-start gap-2">
              {!monetario && f.nota != null && <span className="text-texto" title="Nota"><CajaNota nota={f.nota} className="h-10 w-11 text-xl" /></span>}
              {cerrar && <button onClick={cerrar} aria-label="Cerrar la ficha" title="Cerrar (Esc)" className="-mr-2 -mt-1 min-h-7 min-w-7">✕</button>}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
            <p className="w-full">
              <span className="cifra mr-2 whitespace-nowrap text-2xl leading-none">{d ? pct(d.fondo.at(-1)! / 100 - 1) : extra ? '—' : '…'}</span>{d && <b className="font-semibold">{periodo}</b>}
              {conRef && <span className="mt-1 block">{textoDif(dif!)}</span>}
            </p>
            <div role="group" aria-label="Qué se dibuja" className="pestanas sobre">
              {([[false, 'Evolución'], [true, 'Su categoría']] as const).map(([v, t]) => <button key={t} onClick={() => setVista({ ...vista, mapa: v })} aria-pressed={!!vista.mapa === v} className="pestana px-2.5! py-0.5!">{t}</button>)}
            </div>
            <div role="group" aria-label="Plazo del gráfico" className="pestanas sobre">
              {RANGOS.map((n) => <button key={n} onClick={() => setVista({ ...vista, rango: n })} aria-pressed={vista.rango === n} className="pestana px-2.5! py-0.5!">{n}A</button>)}
            </div>
          </div>
        </div>
        {vista.mapa ? (
          <div className="px-2 pb-1">
            <p className="px-2 text-xs">{mapa.y.texto} y {mapa.x.texto} · {vista.alts === 'mi' ? 'MyInvestor' : 'todo el universo'}</p>
            <NubeFondos sobre filas={iguales} mapa={mapa} sel={f.isin} tuyos={tuyos} elegir={elegir} className="h-44" />
          </div>
        ) : d ? <Relieve grande serie={enSerie(d.fondo)} referencia={conRef ? enSerie(d.ref) : []} tinta={tinta} className="min-h-44" etiqueta={`${f.nombre} ${periodo}: ${pct(d.fondo.at(-1)! / 100 - 1)}${conRef ? `; ${nombreRef}, ${pct(d.ref.at(-1)! / 100 - 1)}` : ''}`} />
          : <p className="grid h-44 place-items-center">{extra == null ? 'Cargando…' : 'Sin valores descargados.'}</p>}
      </TarjetaCartera>
      <div className="grid gap-x-6 gap-y-4 p-4 @2xl:grid-cols-2">
      <div className="min-w-0 space-y-3 @2xl:col-span-2">
          <div className="flex flex-wrap gap-1 text-xs">
            {[f.gestion === 'indexada' ? 'Indexado' : f.gestion === 'activa' ? 'Gestión activa' : 'Gestión sin dato', `${f.divisa ?? ''}${cubierta(f.nombre) ? ' cubierta' : ''}`,
              f.ter != null && `TER ${cifra(f.ter)} %`, f.patrimonio_meur != null && `${cifra(f.patrimonio_meur, 0)} M€`, f.myinvestor && 'En MyInvestor'].filter(Boolean).map((t) => <span key={t as string} className="bg-fondo px-2.5 py-0.5">{t}</span>)}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <a href={`#/fondo/${f.isin}`} className={`boton-pri flex-1 whitespace-nowrap ${tam}`}>Abrir ficha</a>
            <button onClick={() => alternar({ isin: f.isin, nombre: f.nombre })} disabled={!enBandeja && bandeja.length >= MAX_BANDEJA} aria-pressed={enBandeja}
              title={!enBandeja && bandeja.length >= MAX_BANDEJA ? `Como mucho ${MAX_BANDEJA} fondos en el comparador` : undefined}
              className={`boton flex-1 whitespace-nowrap ${tam}`}>{enBandeja ? '− Comparar' : '+ Comparar'}</button>
            <button onClick={seguir} disabled={seguido} className={`boton flex-1 whitespace-nowrap ${tam}`}>{seguido ? '★ Siguiendo' : '★ Seguir'}</button>
          </div>
          {senales.map((s) => <p key={s.tipo} className="text-sm text-aviso">▲ {s.tipo}: {s.motivo}</p>)}
      </div>

      {monetario ? (
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2"><h3 className={titulo}>Lo que rinde ahora, en % anual</h3><span className="text-xs text-suave">┆ €STR del periodo</span></div>
          {[...rinde.map(({ k, r, estr }) => [k === '1m' ? 'Último mes' : k === '2m' ? '2 meses' : '3 meses', r, estr] as const), ['12 meses', r12, null] as const].map(([et, r, estr]) => (
            <div key={et} className="grid grid-cols-[4.5rem_1fr_3.5rem] items-center gap-2">
              <span className="text-suave">{et}</span>
              <span className="relative h-3.5">
                {r != null && <span className={`mueve absolute inset-y-[3px] left-0 ${et === '12 meses' ? 'bg-suave/60' : 'bg-acento'}`} style={{ width: `${Math.max(0, r / maxR) * 100}%` }} />}
                {estr != null && <span className="mueve absolute -inset-y-0.5 border-l-[1.5px] border-dashed border-aviso" style={{ left: `${(estr / maxR) * 100}%` }} />}
              </span>
              <span className="text-right tabular">{r == null ? '—' : pct(r, 2, false)}</span>
            </div>
          ))}
          <p className="text-xs text-suave">
            {cifraDe(f, '3m|diferencial_estr') != null && <>A 3 meses rinde {pct(cifraDe(f, '3m|diferencial_estr'), 2)} frente al €STR. </>}
            {cifraDe(f, '12m|meses_negativos') != null && <>{cifra(cifraDe(f, '12m|meses_negativos'), 0)} meses en pérdidas en el último año.</>}
          </p>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className={titulo} title={notaPropia ? TU_NOTA : undefined}>Por qué {notaPropia ? 'tu nota' : 'la nota'}{plazo ? ` · a ${anos(plazo)}` : ''}</h3>
          </div>
          {f.nota == null ? <p className="text-suave">{plazo ? `Menos de ${anos(plazo)} de historial: no tiene nota a ese plazo.` : 'Menos de 3 años de historial: no tiene nota.'}</p> : (
            <>
              {BLOQUES.filter((k) => f.bloques[k] != null).map((k) => (
                <Fragment key={k}>
                <div className={`grid grid-cols-[minmax(0,3fr)_minmax(0,1fr)_1.75rem_2rem] items-center gap-2 ${f.bloques[k]! < 40 ? 'text-aviso' : ''}`}>
                  <NombreBloque k={k} texto={texto[k]} abierto={abierto === k} alternar={() => setAbierto(abierto === k ? null : k)} className="truncate" />
                  <span className="relative h-2 bg-segmento"><span className="mueve absolute inset-y-0 left-0" style={{ width: `${f.bloques[k]}%`, background: tinta }} /></span>
                  <span className="text-right tabular">{Math.round(f.bloques[k]!)}</span>
                  <span className="text-right text-xs tabular text-suave">{w[k] ? `+${cifra(w[k]! * f.bloques[k]!, 0)}` : ''}</span>
                </div>
                {abierto === k && <p className="pb-1 text-xs text-suave">{texto[k]}</p>}
                </Fragment>
              ))}
              <p className="text-xs text-suave">Puntuación de cada bloque (0–100) y lo que suma a la nota. En ámbar, los flojos (menos de 40). Pulsa un bloque para ver qué mide.{f.solo3a && ' Menos de 5 años: métricas a 3.'}{notaPropia && ` ${TU_NOTA}.`}</p>
            </>
          )}
          {pocos > 0 && <p className="text-xs text-aviso">Su categoría solo tiene {pocos} fondos en el universo: la nota dice poco.</p>}
        </div>
      )}

      <div className={columna}>
        <div className="mb-2">
          <h3 className={titulo}>Año a año{conRef && <span className="text-xs font-normal text-suave"> la raya, {nombreRef}</span>}</h3>
        </div>
        {anosFondo == null ? <Cargando /> : anosVistos.length ? <Columnas tinta={tinta} alto={96} datos={anosVistos.map((a) => ({ k: a, etiqueta: a === 'ytd' ? hoy().slice(0, 4) : a, v: anosFondo[a], ref: (conRef && refAnos?.[a]?.rentabilidad) || null, aMedias: a === 'ytd' }))} />
          : <p className="text-suave">Sin años naturales completos.</p>}
      </div>

      <div className="min-w-0 border-t border-borde pt-3 @2xl:col-span-2">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className={titulo}>Alternativas en su categoría</h3>
          <div role="group" aria-label="De dónde salen las alternativas" className="flex casillas text-xs">
            {([['mi', 'MyInvestor'], ['todo', 'Todo el universo']] as const).map(([k, t]) => (
              <button key={k} onClick={() => setVista({ ...vista, alts: k })} aria-pressed={vista.alts === k} className={segmento(vista.alts === k)}>{t}</button>
            ))}
          </div>
        </div>
        {alts.length ? (
          <ul className="divide-y divide-borde/60">
            {alts.map(({ f: a, motivo }) => (
              <li key={a.isin} className="grid grid-cols-[minmax(0,1fr)_auto_4rem] items-baseline gap-x-3 py-1.5 @2xl:grid-cols-[minmax(0,1fr)_auto_4rem_minmax(0,15rem)]">
                <button onClick={() => elegir(a.isin)} className="truncate text-left hover:text-acento">{a.nombre}</button>
                <span className="min-w-10 text-right tabular">{monetario ? pct(cifraDe(a, '3m|rentabilidad'), 2, false) : <span className="cifra text-lg leading-none">{Math.round(a.nota!)}</span>}</span>
                <span className="text-right tabular text-suave">{a.ter == null ? '—' : `${cifra(a.ter)} %`}</span>
                <span className="col-span-3 text-xs text-suave @2xl:col-span-1 @2xl:text-right">{motivo} · {a.myinvestor ? 'en MyInvestor' : 'no está en MyInvestor'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-1.5 text-suave">
            Ninguno {vista.alts === 'mi' ? 'en MyInvestor ' : ''}{monetario ? 'rinde más' : 'tiene más nota'} o es más barato en su categoría.
            {vista.alts === 'mi' && <> <button onClick={() => setVista({ ...vista, alts: 'todo' })} className="text-acento underline">Ver todo el universo</button></>}
          </p>
        )}
        <p className="mt-1 text-xs text-suave">{monetario ? '3 meses' : 'Nota'} · TER. {vista.alts === 'mi' ? 'Solo los que se pueden comprar en MyInvestor.' : 'También los que no vende MyInvestor: sirven de comparación.'}</p>
        <p className="mt-3 text-xs text-suave">j/k mover · Intro ficha completa{seguido ? '' : ' · s seguir'} · b comparar{cerrar ? ' · Esc cerrar' : ''}</p>
      </div>
    </div>
    </section></div>
  )
}

/** Evolución en base 100 frente a su referencia, a 1, 3 o 5 años (panel de Seguimiento). */
export function Evolucion({ extra }: { extra: Extra | null }) {
  const [rango, setRango] = useState<number>(3)
  const grafica = useMemo(() => {
    if (!extra?.serie.length) return null
    const ultima = extra.serie.at(-1)!.fecha
    const desde = [haceAnos(ultima, rango), extra.serie[0].fecha, extra.ref[0]?.fecha ?? ''].sort().at(-1)!
    const fondo = base100(extra.serie, desde)
    const ref = extra.ref.length ? base100(extra.ref, desde) : []
    const lineas = [{ nombre: 'Fondo', serie: fondo, color: 'acento' }]
    if (ref.length) lineas.push({ nombre: extra.nombreRef || 'Referencia', serie: ref, color: 'suave' })
    return { lineas, fin: fondo.at(-1)?.valor ?? null, finRef: ref.at(-1)?.valor ?? null }
  }, [extra, rango])
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-suave">Evolución · base 100</h3>
        <div role="group" aria-label="Periodo de la gráfica" className="flex casillas text-xs">
          {RANGOS.map((n) => (
            <button key={n} onClick={() => setRango(n)} aria-pressed={rango === n}
              className={`px-2.5 ${rango === n ? 'bg-acento text-sobre-acento' : 'text-suave hover:text-texto'}`}>{n}A</button>
          ))}
        </div>
      </div>
      {extra == null ? <Cargando /> : grafica ? (
        <>
          <Grafico lineas={grafica.lineas} alto="h-40" />
          {grafica.fin != null && grafica.finRef != null && (
            <p className="text-right text-xs tabular">
              <span className="text-suave">frente a {extra.nombreRef || 'su referencia'}: </span>
              <span className={grafica.fin - grafica.finRef >= 0 ? 'text-sube' : 'text-baja'}>{grafica.fin - grafica.finRef >= 0 ? '+' : ''}{cifra(grafica.fin - grafica.finRef, 1)} puntos</span>
            </p>
          )}
        </>
      ) : <p className="text-suave">Sin valores descargados.</p>}
    </>
  )
}
