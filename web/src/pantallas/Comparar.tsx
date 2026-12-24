import { useCallback, useEffect, useMemo, useState } from 'react'
import { nombresColumna } from '../calculo/comparar'
import type { Composicion } from '../calculo/exposicion'
import { fecha } from '../calculo/formato'
import { rendimientos, riesgo, semanal } from '../calculo/metricas'
import { tintas } from '../calculo/jornada'
import { PESOS_TIPO_DEFECTO } from '../calculo/nota'
import { filaDe, indexada, puntuar, type Puntuado } from '../calculo/screener'
import { base100, haceAnos, inicioComun, ventaja, type Punto } from '../calculo/series'
import CompararExposicion from '../componentes/CompararExposicion'
import CompararMetricas from '../componentes/CompararMetricas'
import Candidatos from '../componentes/Candidatos'
import { corto } from '../componentes/EstadisticasCartera'
import Grafico from '../componentes/Grafico'
import TablaComparar, { BloquesNota, Raya, type Comparado } from '../componentes/TablaComparar'
import Tarjeta from '../componentes/Tarjeta'
import { escribiendo } from '../componentes/teclas'
import { bandeja, fijarBandeja, MAX_BANDEJA, type EnBandeja } from '../datos/bandeja'
import * as q from '../datos/consultas'
import { serieEur } from '../datos/series'
import Cargando from '../componentes/Cargando'
import Fallo from '../componentes/Fallo'
import { MiniTarjeta } from '../componentes/TarjetaCartera'

type Datos = {
  fondo: q.Fondo; serie: Punto[]; comp: Composicion | null
  mi: boolean; fila: Puntuado
  carteras: { id: number; nombre: string; tinta?: string }[] // las carteras en que está (lo tuyo); las pone Comparar
}

// Tres colores validados (dataviz) y dos grises para el 4.º y el 5.º, que se leen por su nombre y por la tabla. Tokens de estilos.css.
const COLORES = ['serie1', 'serie2', 'serie3', 'serie4', 'serie5']
const RANGOS = [1, 3, 5, 10] as const
const PESTANAS = ['resumen', 'métricas', 'exposición'] as const
type Pestana = (typeof PESTANAS)[number]
async function cargar(isin: string): Promise<Datos | null> {
  const fondo = await q.fondo(isin)
  if (!fondo) return null
  const [serie, ms, comps, mi] = await Promise.all([serieEur(isin, fondo.divisa), q.metricasDe([isin]), q.composiciones([isin]), q.enMyinvestor([isin])])
  return { fondo, serie, comp: comps[0]?.datos ?? null, mi: mi.has(isin), fila: puntuar([filaDe(fondo as unknown as Parameters<typeof filaDe>[0], mi.has(isin), ms)], PESOS_TIPO_DEFECTO)[0], carteras: [] }
}

/** Cuadraditos con la tinta de las carteras en que está el fondo. */
const Tinta = ({ d }: { d: Datos }) => <>{d.carteras.map((c) => (
  <MiniTarjeta key={c.id} nombre={c.nombre} tinta={c.tinta} />
))}</>

/** Comparador: hasta 5 fondos (la lista es la misma que la franja «Comparando»), con un plazo común y las pestañas de la ficha. */
export default function Comparar({ isins }: { isins: string[] }) {
  const [datos, setDatos] = useState<Map<string, Datos | null>>(new Map())
  const [error, setError] = useState('')
  const [rango, setRango] = useState(3)
  const [pestana, setPestana] = useState<Pestana>('resumen')
  const [medida, setMedida] = useState<string | null>(null) // el fondo contra el que se miden los demás
  const [anadiendo, setAnadiendo] = useState(false)
  const [enCarteras, setEnCarteras] = useState<{ por: Map<string, { id: number; nombre: string }[]>; tinta: Map<number, string> } | null>(null)

  useEffect(() => {
    Promise.all([q.fondosEnCarteras(), q.carteras()]).then(([por, cs]) => setEnCarteras({ por, tinta: tintas(cs.map((c) => c.id)) })).catch((e: Error) => setError(e.message))
  }, [])

  useEffect(() => {
    const faltan = isins.filter((i) => !datos.has(i))
    if (!faltan.length) return
    Promise.all(faltan.map(async (i) => [i, await cargar(i)] as const))
      .then((nuevos) => setDatos((d) => new Map([...d, ...nuevos])))
      .catch((e: Error) => setError(e.message))
  }, [isins.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const fondos = isins.map((i) => datos.get(i)).filter((d): d is Datos => !!d)
    .map((d) => ({ ...d, carteras: (enCarteras?.por.get(d.fondo.isin) ?? []).map((c) => ({ ...c, tinta: enCarteras?.tinta.get(c.id) })) }))
  const listos = isins.every((i) => datos.has(i))
  const nombre = (i: string) => datos.get(i)?.fondo.nombre ?? bandeja().find((x) => x.isin === i)?.nombre ?? i
  const ir = (lista: EnBandeja[]) => {
    fijarBandeja(lista)
    location.hash = lista.length ? `#/comparar/${lista.map((x) => x.isin).join(',')}` : '#/comparar'
  }

  // Con un enlace (Revisión, a mano) la lista del comparador pasa a ser la de la dirección.
  useEffect(() => {
    if (listos) fijarBandeja(fondos.map((d) => ({ isin: d.fondo.isin, nombre: d.fondo.nombre })))
  }, [listos, isins.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (escribiendo(e)) return
      if (e.key === 'a' && isins.length < MAX_BANDEJA) { e.preventDefault(); setAnadiendo(true); return }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      const p = PESTANAS[PESTANAS.indexOf(pestana) + (e.key === 'ArrowRight' ? 1 : -1)]
      if (p) setPestana(p)
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  })

  const cerrarCandidatos = useCallback(() => setAnadiendo(false), [])
  const color = (d: Datos) => COLORES[isins.indexOf(d.fondo.isin)]

  const lineas = useMemo(() => {
    const conSerie = fondos.filter((d) => d.serie.length)
    if (!conSerie.length) return []
    const ultima = conSerie.map((d) => d.serie.at(-1)!.fecha).sort()[0]
    const desde = inicioComun(conSerie.map((d) => d.serie), haceAnos(ultima, rango))
    return conSerie.map((d) => ({ nombre: d.fondo.nombre, isin: d.fondo.isin, corto: corto(d.fondo.nombre), serie: base100(d.serie, desde), color: color(d) }))
  }, [listos, rango, isins.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  // toda su historia, para las rentabilidades y volatilidades móviles
  const series = useMemo(() => fondos.filter((d) => d.serie.length).map((d) => ({ nombre: d.fondo.nombre, corto: corto(d.fondo.nombre), serie: d.serie, color: color(d) })), [listos, isins.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const columnas = nombresColumna(fondos.map((d) => d.fondo.nombre))
  const filas: Comparado[] = fondos.map((d, i) => ({ f: d.fila, corto: corto(d.fondo.nombre), columna: columnas[i], color: color(d), mi: d.mi, carteras: d.carteras }))

  // por parejas: un fondo con poca historia no deja a los demás sin la suya
  const corr = useMemo(() => {
    const rs = fondos.map((d) => rendimientos(semanal(d.serie)))
    return rs.map((a, i) => rs.map((b, j) => (i === j ? 1 : riesgo([a, b], [1, 1], rango)?.matriz[0][1] ?? null)))
  }, [listos, rango, isins.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const cats = new Set(fondos.map((d) => d.fondo.categoria)), gestiones = new Set(fondos.map((d) => indexada(d.fila)))
  const aviso = cats.size > 1 ? `${fondos.length} fondos de ${cats.size} categorías: la nota se mide en la suya y no se compara entre ellas`
    : gestiones.size > 1 ? 'La nota de un indexado y la de un activo van en escalas distintas y no se comparan' : ''
  const quitar = (i: string) => ir(isins.filter((x) => x !== i).map((x) => ({ isin: x, nombre: nombre(x) })))
  const botonAnadir = isins.length < MAX_BANDEJA
    ? <button type="button" onClick={() => setAnadiendo(true)} aria-expanded={anadiendo} title="Tecla a" className="min-h-9 text-suave hover:text-acento">+ Añadir fondo <span className="ml-1 text-xs">a</span></button>
    : <span className="text-xs text-suave">Como mucho {MAX_BANDEJA}: quita uno para añadir otro.</span>
  const plazo = (
    <div role="group" aria-label="Plazo" className="flex casillas text-xs">
      {RANGOS.map((n) => (
        <button key={n} onClick={() => setRango(n)} aria-pressed={rango === n}
          className={`min-h-6 px-3 py-0.5 ${rango === n ? 'bg-acento text-sobre-acento' : 'text-suave hover:text-texto'}`}>{n}A</button>
      ))}
    </div>
  )

  return (
    <div className="space-y-2.5">
      <h1 className="sr-only">Comparador</h1>
      {isins.length > 0 && <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div role="tablist" aria-label="Secciones del comparador" className="pestanas">
          {PESTANAS.map((p) => (
            <button key={p} id={`pestana-${p}`} role="tab" aria-selected={pestana === p} aria-controls="panel-comparar" onClick={() => setPestana(p)}
              className="pestana">{p}</button>
          ))}
        </div>
        <p className="min-w-0 flex-1 text-xs text-suave max-md:order-last max-md:basis-full empty:hidden">{pestana === 'resumen' && aviso}</p>
        <div className="md:ml-auto">{plazo}</div>
      </div>}
      {/* En Resumen, la lista es la propia tabla */}
      {isins.length > 0 && !(pestana === 'resumen' && listos) && (
        <ul className="flex items-center gap-2 text-sm max-sm:overflow-x-auto">
          {isins.map((i, k) => (
            <li key={i} className="flex items-center gap-2 bg-panel pl-2.5 max-sm:shrink-0 sm:min-w-0">
              <Raya color={COLORES[k]} />
              {fondos.filter((d) => d.fondo.isin === i).map((d) => <Tinta key={i} d={d} />)}
              <a href={`#/fondo/${i}`} title={nombre(i)} className="truncate hover:underline max-sm:max-w-36">{nombre(i)}</a>
              <button type="button" onClick={() => quitar(i)} aria-label={`Quitar ${nombre(i)}`} className="min-h-8 min-w-8 shrink-0 text-suave hover:text-baja">✕</button>
            </li>
          ))}
          <li className="shrink-0 whitespace-nowrap">{botonAnadir}</li>
        </ul>
      )}
      {listos && isins.some((i) => datos.get(i) === null) && <p className="text-xs text-aviso">No existe: {isins.filter((i) => datos.get(i) === null).map((i) => <button key={i} type="button" onClick={() => quitar(i)} className="mr-2 underline">{i} (quitar)</button>)}</p>}

      {error && <Fallo>No se han podido leer los fondos: {error}</Fallo>}
      {!isins.length && <div className="panel px-4 py-3"><p className="text-suave">Añade hasta {MAX_BANDEJA} fondos para compararlos: aquí, o con «+ Comparar» (tecla b) en el Screener, en Seguimiento o en la ficha.</p>{botonAnadir}</div>}
      {isins.length > 0 && !listos && <Cargando alto="h-80" />}

      {anadiendo && (
        <Candidatos isins={isins} categorias={fondos.map((d) => d.fondo.categoria)} rango={rango} cerrar={cerrarCandidatos}
          anadir={(f) => ir([...isins.map((x) => ({ isin: x, nombre: nombre(x) })), f])} />
      )}

      {listos && fondos.length > 0 && (
        <div id="panel-comparar" role="tabpanel" aria-labelledby={`pestana-${pestana}`} className="space-y-2.5">
          {pestana === 'resumen' && <Resumen lineas={lineas} rango={rango} base={isins.length > 1 && medida && isins.includes(medida) ? medida : null} medir={(i) => setMedida((m) => (m === i ? null : i))}
            filas={filas} quitar={quitar} anadir={botonAnadir} />}
          {pestana === 'métricas' && <CompararMetricas filas={filas} lineas={lineas} series={series} rango={rango} />}
          {pestana === 'exposición' && <CompararExposicion fondos={filas.map((x, i) => ({ ...x, c: fondos[i].comp, ficha: fondos[i].fondo }))} corr={corr} rango={rango} />}
        </div>
      )}
    </div>
  )
}

type Linea = { isin: string; nombre: string; corto: string; serie: Punto[]; color: string }

function Resumen({ filas, lineas, rango, base, medir, quitar, anadir }: {
  filas: Comparado[]; lineas: Linea[]; rango: number; base: string | null; medir: (isin: string) => void; quitar: (isin: string) => void; anadir: React.ReactNode
}) {
  const vara = lineas.find((l) => l.isin === base)
  const dibujo = useMemo(() => lineas.map((l) => ({ ...l, serie: vara ? ventaja(l.serie, vara.serie) : l.serie.map((p) => ({ ...p, valor: p.valor - 100 })) })), [lineas, vara])
  const desde = lineas[0]?.serie[0]?.fecha, ultima = lineas.map((l) => l.serie.at(-1)?.fecha ?? '').sort()[0]
  const corta = desde && Date.parse(desde) - Date.parse(haceAnos(ultima, rango)) > 45 * 864e5 // alguno tiene menos historia que el plazo
  return (
    <>
      <TablaComparar filas={filas} ventana={`${rango}a`} base={base} medir={medir} quitar={quitar}
        pie={<div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 px-3">{anadir}{filas.length > 1 && <span className="text-xs text-suave max-sm:pb-2">{base ? 'En azul, lo que mejora al elegido más de un 5 %; en naranja, lo que lo empeora.' : 'En azul, el mejor; en naranja, el peor. Pulsa un fondo para medir los demás contra él.'}</span>}</div>} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]">
        <Tarjeta titulo={vara ? `Ventaja sobre ${vara.corto}` : lineas.length > 1 ? 'Lo que ha ganado cada uno' : 'Lo que ha ganado'} extra={desde && <span className={`text-xs ${corta ? 'text-aviso' : 'text-suave'}`}>
          {vara ? 'cuánto más o menos tendrías, %' : 'en euros'} · desde el {fecha(desde)}{corta && ', cuando empieza el más nuevo'}</span>}>
          {lineas.length ? <Grafico lineas={dibujo} alFinal alto="h-64 sm:h-80" /> : <p className="text-suave">Aún no hay valores descargados.</p>}
        </Tarjeta>
        <Tarjeta titulo="De qué está hecha la nota"><BloquesNota filas={filas} /></Tarjeta>
      </div>
    </>
  )
}
