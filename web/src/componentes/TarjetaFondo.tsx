import { useEffect, useMemo, useState } from 'react'
import { cifra, hoy, pct } from '../calculo/formato'
import { leer as leerCuestionario, PREGUNTAS, respuesta } from '../calculo/cuestionario'
import { anosDeMeses, rendMeses, type Metricas } from '../calculo/metricas'
import { BLOQUES, NOMBRE_BLOQUE, pesosEfectivos, type Bloque, type Pesos, type Plazo } from '../calculo/nota'
import { alternativas, cifraDe, cubierta, type Puntuado } from '../calculo/screener'
import type { Senal } from '../calculo/senales'
import { base100, distancia, haceAnos, type Punto } from '../calculo/series'
import { alternar, MAX_BANDEJA, useBandeja } from '../datos/bandeja'
import * as q from '../datos/consultas'
import { serieEur } from '../datos/series'
import Grafico from './Grafico'
import GraficoDistancia from './GraficoDistancia'
import { COLOR as COLOR_RESPUESTA } from './TarjetaCuestionario'
import Cargando from './Cargando'

export type Cats = Awaited<ReturnType<typeof q.categoriasReferencia>>
const RANGOS = [1, 3, 5] as const
const anos = (p: Plazo) => (p === '1a' ? '1 año' : `${parseInt(p)} años`)
const TU_NOTA = 'Con tus pesos y plazo; la de la ficha es la guardada el lunes con los pesos por defecto'
const tono = (v: number | null | undefined) => (v == null ? '' : v >= 0 ? 'text-sube' : 'text-baja')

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

/** Cómo se ve la ficha: plazo del gráfico y de dónde salen las alternativas. Lo guarda el Screener, para que no cambie al
 *  pasar de un fondo a otro. */
export type VistaFicha = { rango: (typeof RANGOS)[number]; alts: 'mi' | 'todo' }
const titulo = 'text-[12px] font-medium text-suave'
const segmento = (on: boolean) => `rounded-sm px-2.5 ${on ? 'bg-panel text-texto ring-1 ring-borde' : 'text-suave hover:text-texto'}`
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** Ficha del fondo elegido en el Screener (a la derecha de la tabla o, en pantallas estrechas, bajo su fila): lo que la fila
 *  no dice. Bajo la cabecera, las cifras que la tabla esconde mientras está abierta (`kpis`). Luego, en dos columnas: el fondo
 *  frente a su referencia junto a por qué la nota (el gráfico toma la altura de la nota); el cuestionario junto a año a año; y
 *  las alternativas de su categoría, de MyInvestor o de todo el universo. En los monetarios, lo que rinde ahora frente al
 *  €STR en lugar de la nota. */
export default function TarjetaFondo({ f, todos, plazo, colores, monetario, cats, seguido, seguir, senales, elegir, pocos, notaPropia = false, pesos, vista, setVista, kpis, cerrar }: {
  f: Puntuado; todos: Puntuado[]; plazo: Plazo | ''; colores: Record<Bloque, string>; monetario: boolean; cats: Cats | null
  seguido: boolean; seguir: () => void; senales: Senal[]; elegir: (isin: string) => void; pocos: number; notaPropia?: boolean
  pesos: Pesos; vista: VistaFicha; setVista: (v: VistaFicha) => void; kpis?: React.ReactNode; cerrar: () => void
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

  const tam = 'min-h-8 px-2.5 text-[12.5px]'
  const columna = 'min-w-0 border-t border-borde pt-3 sm:border-t-0 sm:border-l sm:pl-6 sm:pt-0' // la de la derecha, junto al gráfico
  const nombreRef = extra?.nombreRef || 'su referencia'
  const d = useMemo(() => (extra ? distancia(extra.serie, extra.ref, vista.rango) : null), [extra, vista.rango])
  const conRef = !!d && d.ref.length > 0
  const dif = conRef ? d!.fondo.at(-1)! - d!.ref.at(-1)! : null
  // si el fondo (o la referencia) tiene menos historia que el plazo, se dice desde cuándo
  const corto = d && extra?.serie.length && Date.parse(d.desde) - Date.parse(haceAnos(extra.serie.at(-1)!.fecha, vista.rango)) > 10 * 864e5
  const periodo = corto ? `Desde ${MESES[+d!.desde.slice(5, 7) - 1]} ${d!.desde.slice(0, 4)}` : `${vista.rango}A`
  const refAnos = useMemo(() => (extra?.refMeses ? anosDeMeses(rendMeses(extra.refMeses), hoy()) : null), [extra])
  const cu = leerCuestionario(f.cuestionario)
  const w = pesosEfectivos(f.bloques, pesos)
  const alts = alternativas(f, vista.alts === 'mi' ? todos.filter((x) => x.myinvestor) : todos, monetario)

  // monetarios: lo que rinde ahora y el €STR de cada periodo (rentabilidad − diferencial), en la misma escala
  const rinde = (['1m', '2m', '3m'] as const).map((k) => {
    const r = cifraDe(f, `${k}|rentabilidad`), de = cifraDe(f, `${k}|diferencial_estr`)
    return { k, r, estr: r != null && de != null ? r - de : null }
  })
  const r12 = cifraDe(f, '1a|rentabilidad')
  const maxR = Math.max(...rinde.flatMap((x) => [x.r ?? 0, x.estr ?? 0]), r12 ?? 0) * 1.08 || 1

  return (
    <section aria-label={`Ficha de ${f.nombre}`} className="grid gap-x-6 gap-y-4 bg-panel p-4 text-left text-[13px] whitespace-normal sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      {/* Cabecera: nombre (y cerrar), datos, las cifras que esconde la tabla con las acciones al lado y, debajo, sus carteras,
          si lo sigues y sus señales. */}
      <div className="min-w-0 space-y-1.5 border-b border-borde pb-3 sm:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg font-semibold leading-tight tracking-tight"><a href={`#/fondo/${f.isin}`} className="hover:text-acento">{f.nombre}</a></h2>
            <button onClick={cerrar} aria-label="Cerrar la ficha" title="Cerrar (Esc)" className="-mr-1 -mt-1 min-h-7 min-w-7 shrink-0 text-suave hover:text-texto">✕</button>
          </div>
          <div className="flex flex-wrap gap-1 text-[11px] text-suave">
            {f.categoria && <span className="rounded-sm bg-borde/50 px-2">{f.categoria}</span>}
            <span className="rounded-sm bg-borde/50 px-2 font-mono">{f.isin}</span>
            <span className="rounded-sm bg-borde/50 px-2">{f.gestion === 'indexada' ? 'Indexado' : f.gestion === 'activa' ? 'Gestión activa' : 'Gestión sin dato'}</span>
            <span className="rounded-sm bg-borde/50 px-2">{f.divisa}{cubierta(f.nombre) && ' cubierta'}</span>
            {f.ter != null && <span className="rounded-sm bg-borde/50 px-2">TER {cifra(f.ter)} %</span>}
            {f.patrimonio_meur != null && <span className="rounded-sm bg-borde/50 px-2">{cifra(f.patrimonio_meur, 0)} M€</span>}
            {f.myinvestor && <span className="rounded-sm border border-acento/60 px-2 text-acento">En MyInvestor</span>}
          </div>
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            {kpis}
            <div className="ml-auto flex flex-wrap gap-1.5">
              <button onClick={seguir} disabled={seguido} className={`boton-pri ${tam}`}>{seguido ? '★ Siguiendo' : '★ Seguir'}</button>
              <button onClick={() => alternar({ isin: f.isin, nombre: f.nombre })} disabled={!enBandeja && bandeja.length >= MAX_BANDEJA} aria-pressed={enBandeja}
                title={!enBandeja && bandeja.length >= MAX_BANDEJA ? `Como mucho ${MAX_BANDEJA} fondos en el comparador` : undefined}
                className={`boton ${tam} ${enBandeja ? 'text-acento' : 'text-texto'}`}>{enBandeja ? '− Comparar' : '+ Comparar'}</button>
              <a href={`#/fondo/${f.isin}`} className={`boton ${tam}`}>Ficha completa →</a>
            </div>
          </div>
          <p className="text-[12.5px]">
            {extra == null ? <span className="text-suave">…</span> : extra.carteras.length
              ? <>En {extra.carteras.map((c, i) => <span key={c.id}>{i > 0 && ', '}<a href={`#/cartera/${c.id}`} className="hover:text-acento">{c.nombre}</a> ({cifra(c.peso, 0)} %)</span>)}</>
              : <span className="text-suave">No está en ninguna cartera</span>}
            <span className="text-suave"> · </span>{seguido ? <span className="text-acento">★ en seguimiento</span> : <span className="text-suave">no lo sigues</span>}
          </p>
          {senales.map((s) => <p key={s.tipo} className="text-[12.5px] text-aviso">▲ {s.tipo}: {s.motivo}</p>)}
      </div>

      {/* El gráfico no da altura a la fila: la llena (caja relativa, gráfico absoluto), que la pone la nota. En el móvil, la suya. */}
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className={titulo}>Frente a {nombreRef} · base 100</h3>
          <div role="group" aria-label="Plazo del gráfico" className="flex gap-0.5 rounded-sm bg-borde/50 p-0.5 text-[11px]">
            {RANGOS.map((n) => <button key={n} onClick={() => setVista({ ...vista, rango: n })} aria-pressed={vista.rango === n} className={segmento(vista.rango === n)}>{n}A</button>)}
          </div>
        </div>
        <div className="relative min-h-56 flex-1 sm:min-h-44">
          {extra == null ? <Cargando /> : d ? <GraficoDistancia fechas={d.fechas} fondo={d.fondo} ref={d.ref} nombreRef={nombreRef} />
            : <p className="text-suave">Sin valores descargados.</p>}
        </div>
        {d && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
            <span><i aria-hidden="true" className="mr-1.5 inline-block h-[3px] w-3.5 bg-acento align-middle" />Fondo <b className="tabular">{pct(d.fondo.at(-1)! / 100 - 1)}</b></span>
            {conRef && <>
              <span><i aria-hidden="true" className="mr-1.5 inline-block h-[2px] w-3.5 bg-suave align-middle" />{nombreRef} <b className="tabular">{pct(d.ref.at(-1)! / 100 - 1)}</b></span>
              <span><i aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-3.5 bg-sube/30 align-middle" />por delante</span>
              <span><i aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-3.5 bg-baja/30 align-middle" />por detrás</span>
              <span className="ml-auto tabular">{periodo}: <b className={tono(dif)}>{dif! >= 0 ? '+' : ''}{cifra(dif, 1)} puntos</b> frente a {nombreRef}</span>
            </>}
          </div>
        )}
      </div>

      {monetario ? (
        <div className={`${columna} flex flex-col gap-2`}>
          <div className="flex items-baseline justify-between gap-2"><h3 className={titulo}>Lo que rinde ahora, en % anual</h3><span className="text-[11px] text-suave">┆ €STR del periodo</span></div>
          {[...rinde.map(({ k, r, estr }) => [k === '1m' ? 'Último mes' : k === '2m' ? '2 meses' : '3 meses', r, estr] as const), ['12 meses', r12, null] as const].map(([et, r, estr]) => (
            <div key={et} className="grid grid-cols-[4.5rem_1fr_3.5rem] items-center gap-2">
              <span className="text-suave">{et}</span>
              <span className="relative h-3.5">
                {r != null && <span className={`mueve absolute inset-y-[3px] left-0 rounded-sm ${et === '12 meses' ? 'bg-suave/60' : 'bg-acento'}`} style={{ width: `${Math.max(0, r / maxR) * 100}%` }} />}
                {estr != null && <span className="mueve absolute -inset-y-0.5 border-l-[1.5px] border-dashed border-aviso" style={{ left: `${(estr / maxR) * 100}%` }} />}
              </span>
              <span className="text-right tabular">{r == null ? '—' : pct(r, 2, false)}</span>
            </div>
          ))}
          <p className="text-[11px] text-suave">
            {cifraDe(f, '3m|diferencial_estr') != null && <>A 3 meses rinde {pct(cifraDe(f, '3m|diferencial_estr'), 2)} frente al €STR. </>}
            {cifraDe(f, '12m|meses_negativos') != null && <>{cifra(cifraDe(f, '12m|meses_negativos'), 0)} meses en pérdidas en el último año.</>}
          </p>
        </div>
      ) : (
        <div className={`${columna} flex flex-col gap-1.5`}>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className={titulo} title={notaPropia ? TU_NOTA : undefined}>Por qué {notaPropia ? 'tu nota' : 'la nota'}{plazo ? ` · a ${anos(plazo)}` : ''}</h3>
            {f.nota != null && <span className="cifra text-2xl leading-none tabular">{Math.round(f.nota)}</span>}
          </div>
          {f.nota == null ? <p className="text-suave">{plazo ? `Menos de ${anos(plazo)} de historial: no tiene nota a ese plazo.` : 'Menos de 3 años de historial: no tiene nota.'}</p> : (
            <>
              {BLOQUES.filter((k) => f.bloques[k] != null).map((k) => (
                <div key={k} className={`grid grid-cols-[minmax(0,3fr)_minmax(0,1fr)_1.75rem_2rem] items-center gap-2 ${f.bloques[k]! < 40 ? 'text-aviso' : ''}`}>
                  <span className="truncate">{NOMBRE_BLOQUE[k]}</span>
                  <span className="relative h-1.5 overflow-hidden rounded-sm bg-borde/60"><span className="mueve absolute inset-y-0 left-0 rounded-sm" style={{ width: `${f.bloques[k]}%`, background: colores[k] }} /></span>
                  <span className="text-right tabular">{Math.round(f.bloques[k]!)}</span>
                  <span className="text-right text-[11px] tabular text-suave">{w[k] ? `+${cifra(w[k]! * f.bloques[k]!, 0)}` : ''}</span>
                </div>
              ))}
              <p className="text-[11px] text-suave">Puntuación de cada bloque (0–100) y lo que suma a la nota. En ámbar, los flojos (menos de 40).{f.solo3a && ' Menos de 5 años: métricas a 3.'}{notaPropia && ` ${TU_NOTA}.`}</p>
            </>
          )}
          {pocos > 0 && <p className="text-[12px] text-aviso">Su categoría solo tiene {pocos} fondos en el universo: la nota dice poco.</p>}
        </div>
      )}

      <div className="flex min-w-0 flex-col border-t border-borde pt-3">
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <h3 className={titulo}>Cuestionario</h3>
          {cu && <span className="text-[11px] text-suave" title="Nota = puntos ÷ puntos de las preguntas con respuesta × 100. Pasa el ratón por una pregunta para ver su regla.">
            <span className="cifra mr-1.5 text-2xl leading-none text-texto tabular">{Math.round(cu.nota)}</span>{cifra(cu.puntos, cu.puntos % 1 ? 1 : 0)} de {cifra(cu.posibles, 0)} puntos</span>}
        </div>
        {!cu ? <p className="text-suave">Sin nota: hace falta 3 años de historia y un índice de referencia.</p> : PREGUNTAS.map((p) => {
          const pts = cu.puntosDe[p.clave], r = respuesta(p, pts)
          return (
            <div key={p.clave} title={p.regla} className={`grid grid-cols-[1.4rem_minmax(0,1fr)_auto] items-baseline gap-2 border-t border-borde/50 py-1 first-of-type:border-t-0 ${r ? '' : 'text-suave'}`}>
              <span className={`estrecha text-[12px] font-bold ${r ? COLOR_RESPUESTA[r] : ''}`}>{r === 'sí' ? 'Sí' : r === 'no' ? 'No' : r === 'a medias' ? '½' : '—'}</span>
              <span>{p.texto}</span>
              <span className="text-right tabular text-suave">{pts == null ? 'sin dato' : `${cifra(pts, pts % 1 ? 1 : 0)}/${p.max}`}</span>
            </div>
          )
        })}
      </div>

      <div className="min-w-0 border-t border-borde pt-3 sm:border-l sm:pl-6">
        <div className="mb-2">
          <h3 className={titulo}>Año a año{conRef ? ` frente a ${nombreRef}` : ''}</h3>
          {conRef && <p className="text-[11px] text-suave">Debajo, la diferencia en puntos.</p>}
        </div>
        <AnoAAno fondo={anosFondo} ref={conRef ? refAnos : null} nombreRef={nombreRef} />
      </div>

      <div className="min-w-0 border-t border-borde pt-3 sm:col-span-2">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className={titulo}>Alternativas en su categoría</h3>
          <div role="group" aria-label="De dónde salen las alternativas" className="flex gap-0.5 rounded-sm bg-borde/50 p-0.5 text-[11px]">
            {([['mi', 'MyInvestor'], ['todo', 'Todo el universo']] as const).map(([k, t]) => (
              <button key={k} onClick={() => setVista({ ...vista, alts: k })} aria-pressed={vista.alts === k} className={segmento(vista.alts === k)}>{t}</button>
            ))}
          </div>
        </div>
        {alts.length ? (
          <ul className="divide-y divide-borde/60">
            {alts.map(({ f: a, motivo }) => (
              <li key={a.isin} className="grid grid-cols-[minmax(0,1fr)_auto_4rem] items-baseline gap-x-3 py-1.5 sm:grid-cols-[minmax(0,1fr)_auto_4rem_minmax(0,15rem)]">
                <button onClick={() => elegir(a.isin)} className="truncate text-left hover:text-acento">{a.nombre}</button>
                <span className="min-w-10 text-right tabular">{monetario ? pct(cifraDe(a, '3m|rentabilidad'), 2, false) : <span className="cifra text-lg leading-none">{Math.round(a.nota!)}</span>}</span>
                <span className="text-right tabular text-suave">{a.ter == null ? '—' : `${cifra(a.ter)} %`}</span>
                <span className="col-span-3 text-[11px] text-suave sm:col-span-1 sm:text-right">{motivo} · {a.myinvestor ? 'en MyInvestor' : 'no está en MyInvestor'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-1.5 text-suave">
            Ninguno {vista.alts === 'mi' ? 'en MyInvestor ' : ''}{monetario ? 'rinde más' : 'tiene más nota'} o es más barato en su categoría.
            {vista.alts === 'mi' && <> <button onClick={() => setVista({ ...vista, alts: 'todo' })} className="text-acento underline">Ver todo el universo</button></>}
          </p>
        )}
        <p className="mt-1 text-[11px] text-suave">{monetario ? '3 meses' : 'Nota'} · TER. {vista.alts === 'mi' ? 'Solo los que se pueden comprar en MyInvestor.' : 'También los que no vende MyInvestor: sirven de comparación.'}</p>
        <p className="mt-3 text-[11px] text-suave">j/k mover · Intro ficha completa{seguido ? '' : ' · s seguir'} · b comparar · Esc cerrar</p>
      </div>
    </section>
  )
}

/** Rentabilidad de los últimos años naturales (y este año) del fondo y de su referencia: dos barras por año y, debajo,
 *  la diferencia en puntos. Compacta, para la ficha del Screener (la de la ficha del fondo es AnoAno). */
function AnoAAno({ fondo, ref, nombreRef }: { fondo: Record<string, number> | null; ref: Metricas | null; nombreRef: string }) {
  if (fondo == null) return <Cargando />
  const anos = Object.keys(fondo).filter((k) => /^\d{4}$/.test(k)).sort().slice(-6)
  if (fondo.ytd != null) anos.push('ytd')
  if (!anos.length) return <p className="text-suave">Sin años naturales completos.</p>
  const r = (a: string) => ref?.[a]?.rentabilidad ?? null
  const cifras = anos.flatMap((a) => [fondo[a], r(a)]).filter((v): v is number => v != null)
  const alto = 96, sube = Math.max(0, ...cifras), baja = Math.max(0, ...cifras.map((v) => -v)), esc = alto / (sube + baja || 1), cero = sube * esc
  const barra = (v: number | null) => (v == null ? { display: 'none' } : { top: v >= 0 ? cero - v * esc : cero, height: Math.max(1, Math.abs(v) * esc) })
  const ano = (a: string) => (a === 'ytd' ? hoy().slice(0, 4) : a)
  return (
    <>
      <ol className="grid" style={{ gridTemplateColumns: `repeat(${anos.length}, minmax(0, 1fr))` }}>
        {anos.map((a) => {
          const dif = r(a) != null ? fondo[a] - r(a)! : null
          const texto = `${a === 'ytd' ? 'Este año' : a}: fondo ${pct(fondo[a])}${r(a) != null ? `, ${nombreRef} ${pct(r(a))}` : ''}`
          return (
            <li key={a} title={texto} className="flex flex-col items-center gap-0.5 tabular">
              <span className="sr-only">{texto}</span>
              <div aria-hidden="true" className="relative w-full" style={{ height: alto }}>
                <span className="absolute inset-x-0 h-px bg-gris" style={{ top: cero }} />
                <span className="mueve absolute left-[22%] w-[26%] bg-acento" style={barra(fondo[a])} />
                <span className="mueve absolute left-[52%] w-[26%] bg-gris" style={barra(r(a))} />
              </div>
              <span aria-hidden="true" className="estrecha text-[13px] font-bold">{ano(a)}</span>
              {dif != null && <span aria-hidden="true" className={`text-[12px] font-semibold ${Math.abs(dif) < 0.0005 ? 'text-suave' : tono(dif)}`}>{Math.abs(dif) < 0.0005 ? '0,0' : pct(dif).replace(' %', '')}</span>}
            </li>
          )
        })}
      </ol>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
        <span><i aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-2.5 bg-acento align-middle" />Fondo</span>
        {ref && <span><i aria-hidden="true" className="mr-1.5 inline-block h-2.5 w-2.5 bg-gris align-middle" />{nombreRef}</span>}
        {fondo.ytd != null && <span className="ml-auto text-suave">{hoy().slice(0, 4)}: en lo que va de año</span>}
      </div>
    </>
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
        <h3 className="text-[12px] font-medium text-suave">Evolución · base 100</h3>
        <div role="group" aria-label="Periodo de la gráfica" className="flex gap-0.5 rounded-sm bg-borde/50 p-0.5 text-[11px]">
          {RANGOS.map((n) => (
            <button key={n} onClick={() => setRango(n)} aria-pressed={rango === n}
              className={`rounded-sm px-2.5 ${rango === n ? 'bg-panel text-texto ring-1 ring-borde' : 'text-suave hover:text-texto'}`}>{n}A</button>
          ))}
        </div>
      </div>
      {extra == null ? <Cargando /> : grafica ? (
        <>
          <Grafico lineas={grafica.lineas} alto="h-40" />
          {grafica.fin != null && grafica.finRef != null && (
            <p className="text-right text-[12px] tabular">
              <span className="text-suave">frente a {extra.nombreRef || 'su referencia'}: </span>
              <span className={tono(grafica.fin - grafica.finRef)}>{grafica.fin - grafica.finRef >= 0 ? '+' : ''}{cifra(grafica.fin - grafica.finRef, 1)} puntos</span>
            </p>
          )}
        </>
      ) : <p className="text-suave">Sin valores descargados.</p>}
    </>
  )
}
