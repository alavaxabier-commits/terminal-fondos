import { useEffect, useMemo, useState } from 'react'
import type { RefSerie } from '../calculo/cartera'
import { calcularColumna } from '../calculo/columnas'
import { nombresColumna } from '../calculo/comparar'
import { cifra } from '../calculo/formato'
import { tintas, tokenDe } from '../calculo/jornada'
import { rendimientos } from '../calculo/metricas'
import Cargando from '../componentes/Cargando'
import { Selector } from '../componentes/EnCategoria'
import Fallo from '../componentes/Fallo'
import ResultadoCarteras, { PESTANAS_RESULTADO, PLAZOS_RESULTADO } from '../componentes/ResultadoCarteras'
import { CabeceraFondos, Raya } from '../componentes/TablaComparar'
import Tarjeta from '../componentes/Tarjeta'
import * as q from '../datos/consultas'
import { cargarFondo, type DatosFondo } from '../datos/series'
import { ultimasNotas } from '../datos/notas'

const PESTANAS = [...PESTANAS_RESULTADO, 'fondos'] as const
type Leida = { cartera: q.Cartera; lineas: q.CarteraFondo[]; refFija: RefSerie | null; color: string }
type Datos = { carteras: Leida[]; datos: Map<string, DatosFondo>; rf: Map<string, number>; notas: Map<string, number> }
const MAXIMO = 5 // columnas que se leen bien juntas

async function cargar(): Promise<Datos> {
  const [cs, cats, estr] = await Promise.all([q.carteras(), q.categoriasReferencia(), q.referenciaSeries(['indice:estr'])])
  const color = tintas(cs.map((c) => c.id))
  const carteras = (await Promise.all(cs.map(async (c): Promise<Leida> => {
    const [d, refFija] = await Promise.all([q.cartera(c.id), q.refCartera(c)])
    return { cartera: c, lineas: d?.fondos.filter((l) => l.peso > 0) ?? [], refFija, color: tokenDe(color.get(c.id)!) }
  }))).filter((c) => c.lineas.length)
  const fondos = [...new Map(carteras.flatMap((c) => c.lineas.map((l) => [l.fondo.isin, l.fondo]))).values()]
  const [datos, notas] = await Promise.all([
    Promise.all(fondos.map(async (f) => [f.isin, await cargarFondo(f, cats)] as const)),
    ultimasNotas(fondos.map((f) => f.isin)).catch(() => new Map<string, number>()), // la nota es accesoria
  ])
  return { carteras, datos: new Map(datos), rf: rendimientos(estr.get('indice:estr')?.semanal ?? new Map()), notas }
}

/** Las carteras modelo, una por columna: cómo les ha ido a cada plazo, qué llevan dentro y qué fondos comparten. */
export default function CompararCarteras() {
  const [leido, setLeido] = useState<Datos | null>(null)
  const [error, setError] = useState('')
  const [fuera, setFuera] = useState<Set<number>>(new Set()) // las que se han quitado de la vista
  const [contra, setContra] = useState('') // la cartera con la que se miden las demás
  const [pestana, setPestana] = useState<(typeof PESTANAS)[number]>('resumen')
  const [rango, setRango] = useState(3)
  useEffect(() => {
    cargar().then((d) => { setLeido(d); setFuera(new Set(d.carteras.slice(MAXIMO).map((c) => c.cartera.id))) }).catch((e: Error) => setError(e.message))
  }, [])

  const todas = useMemo(() => {
    if (!leido) return []
    const cortos = nombresColumna(leido.carteras.map((c) => c.cartera.nombre))
    return leido.carteras.map((c, i) => calcularColumna({ ...c, ...leido, id: String(c.cartera.id), nombre: c.cartera.nombre, columna: cortos[i] }))
  }, [leido])
  const cols = useMemo(() => todas.filter((c) => !fuera.has(Number(c.f.isin))), [todas, fuera])
  const base = cols.find((c) => c.f.isin === contra) ?? null

  if (error) return <Fallo>No se han podido leer las carteras: {error}</Fallo>
  if (!leido) return <Cargando pagina />
  if (todas.length < 2) return <p className="panel px-4 py-3 text-suave">Hacen falta al menos dos carteras con fondos para compararlas.</p>

  const cambiar = (id: number) => setFuera((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })
  return (
    <div className="space-y-2.5">
      <h1 className="sr-only">Comparar carteras</h1>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        {todas.map((c) => {
          const id = Number(c.f.isin), puesta = !fuera.has(id)
          return (
            <label key={id} className="flex min-h-8 items-center gap-2">
              <input type="checkbox" checked={puesta} disabled={puesta ? cols.length <= 2 : cols.length >= MAXIMO} onChange={() => cambiar(id)} className="accent-acento" />
              <Raya color={c.color} /><span className="max-sm:hidden">{c.f.nombre}</span><span className="sm:hidden">{c.columna}</span>
            </label>
          )
        })}
        <label className="ml-auto flex items-center gap-2 max-sm:ml-0"><span className="text-suave">Medir contra</span>
          <select value={base?.f.isin ?? ''} onChange={(e) => setContra(e.target.value)} className="h-9 border border-gris bg-panel px-2 outline-none focus:border-foco">
            <option value="">ninguna</option>{cols.map((c) => <option key={c.f.isin} value={c.f.isin}>{c.f.nombre}</option>)}
          </select></label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div role="tablist" aria-label="Secciones de la comparación" className="pestanas">
          {PESTANAS.map((p) => <button key={p} id={`pestana-${p}`} role="tab" aria-selected={pestana === p} aria-controls="panel-carteras" onClick={() => setPestana(p)} className="pestana">{p}</button>)}
        </div>
        {(pestana === 'métricas' || pestana === 'exposición') && <Selector opciones={PLAZOS_RESULTADO} valor={String(rango)} cambiar={(v) => setRango(Number(v))} etiqueta="Plazo" />}
      </div>
      <div id="panel-carteras" role="tabpanel" aria-labelledby={`pestana-${pestana}`} className="hoja">
        {pestana === 'fondos' ? <Fondos carteras={leido.carteras.filter((c) => !fuera.has(c.cartera.id))} cols={cols} />
          : <ResultadoCarteras cols={cols} base={base} pestana={pestana} rango={rango} />}
      </div>
    </div>
  )
}

/** Qué peso tiene cada fondo en cada cartera: primero los que comparten. */
function Fondos({ carteras, cols }: { carteras: Leida[]; cols: ReturnType<typeof calcularColumna>[] }) {
  const filas = [...new Map(carteras.flatMap((c) => c.lineas.map((l) => [l.fondo.isin, l.fondo]))).values()]
    .map((f) => ({ f, pesos: carteras.map((c) => c.lineas.find((l) => l.fondo.isin === f.isin)?.peso ?? null) }))
    .map((x) => ({ ...x, en: x.pesos.filter((p) => p != null).length, mayor: Math.max(...x.pesos.map((p) => p ?? 0)) }))
    .sort((a, b) => b.mayor - a.mayor)
  const grupos = [['En varias carteras', filas.filter((x) => x.en > 1)], ['Solo en una', filas.filter((x) => x.en === 1)]] as const
  return (
    <Tarjeta titulo="Peso de cada fondo, %">
      <div role="group" aria-label="Fondos de cada cartera" tabIndex={0} className="overflow-x-auto">
        <table className="w-full table-fixed text-center text-sm tabular" style={{ minWidth: `${7 + cols.length * 3.3}rem` }}>
          <CabeceraFondos filas={cols} />
          {grupos.filter(([, fs]) => fs.length).map(([n, fs]) => (
            <tbody key={n}>
              <tr><th scope="rowgroup" colSpan={cols.length + 1} className="pt-2.5 pb-1 text-left text-xs font-normal text-suave">{n}</th></tr>
              {fs.map(({ f, pesos }) => (
                <tr key={f.isin} className="h-8 border-t border-borde/60">
                  <th scope="row" className="sticky left-0 z-1 truncate bg-panel pr-2 text-left font-normal"><a href={`#/fondo/${f.isin}`} title={`${f.nombre}, ${f.categoria ?? 'sin categoría'}`} className="hover:underline">{f.nombre}</a></th>
                  {pesos.map((p, i) => <td key={cols[i].f.isin} className={p == null ? 'text-suave' : 'font-semibold'}
                    style={p == null ? undefined : { background: `color-mix(in srgb, var(--color-cantidad) ${Math.round(Math.min(50, p * 0.8))}%, var(--color-panel))` }}>{p == null ? '·' : cifra(p, Number.isInteger(p) ? 0 : 1)}</td>)}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </Tarjeta>
  )
}
