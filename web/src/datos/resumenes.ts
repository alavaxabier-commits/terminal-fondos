import { useEffect, useState } from 'react'
import { calcularCartera } from '../calculo/cartera'
import { tramo } from '../calculo/ejes'
import { hoy } from '../calculo/formato'
import { atrasados, rendimientos, simularCartera, type Metricas } from '../calculo/metricas'
import { haceDias, variacion, type Punto } from '../calculo/series'
import * as q from './consultas'
import { cargarFondo } from './series'

/** Una cartera y su referencia: lo que ganan este año (y su línea) y sus métricas, las mismas de su pantalla. */
export type ResumenCartera = {
  linea: Punto[]; lineaRef: Punto[]
  semana: number | null
  ultimo: string // día del último valor simulado
  sinPrecio: number // fondos que aún no han publicado el de ese día
  m: Metricas; ref: Metricas | null
}
type Comun = { cats: Awaited<ReturnType<typeof q.categoriasReferencia>>; rf: Map<string, number> }

/** La cartera simulada con su rebalanceo, calculada como en su pantalla (mismas referencias, €STR y bandas), más la línea
 *  de este año frente a su referencia. null si no tiene fondos. */
async function resumen(c: q.Cartera, { cats, rf }: Comun): Promise<ResumenCartera | null> {
  const d = await q.cartera(c.id)
  const lineas = d?.fondos.filter((l) => l.peso > 0) ?? []
  if (!lineas.length) return null
  const fs = await Promise.all(lineas.map(async (l) => {
    const x = await cargarFondo(l.fondo, cats)
    return { isin: l.fondo.isin, peso: l.peso, ...x, vol3: x.metricas.get('3a|volatilidad') ?? null }
  }))
  const bandas = { banda: c.banda || 5, tipo: c.banda_tipo, revision: c.revision }
  const sim = simularCartera(fs, c.rebalanceo, bandas).valor
  const calc = calcularCartera(fs, c.rebalanceo, rf, hoy(), bandas, await q.refCartera(c))
  const m = calc?.metricas
  if (!calc || !m || !sim.length) return null
  const ultimo = sim.at(-1)!.fecha, desde = `${+ultimo.slice(0, 4) - 1}-12-31`
  return {
    ultimo, m, ref: calc.referencia, sinPrecio: atrasados(fs, ultimo).length,
    linea: tramo(sim, desde), lineaRef: tramo(calc.referenciaSerie, desde),
    semana: variacion(sim, haceDias(ultimo, 7)),
  }
}

// Inicio y el lateral de Carteras enseñan lo mismo: se calcula una vez por visita, hasta que se cambie una cartera.
let hechos = new Map<string, Promise<ResumenCartera | null>>()
let comun: Promise<Comun> | null = null

addEventListener('carteras', () => { hechos = new Map() }) // el evento, en consultas.ts

/** El resumen de cada cartera, según se van calculando: sin él mientras carga, null sin fondos y Error si falla. */
export function useResumenes(carteras: q.Cartera[]) {
  const [resumenes, setResumenes] = useState<Map<number, ResumenCartera | null | Error>>(new Map())
  const [indices, setIndices] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    if (!carteras.length) return
    let vigente = true
    q.indicesReferencia().then((is) => vigente && setIndices(new Map(is.map((i) => [i.id, i.nombre])))).catch(() => {}) // sin nombres, el código
    comun ??= Promise.all([q.categoriasReferencia(), q.referenciaSeries(['indice:estr'])])
      .then(([cats, estr]) => ({ cats, rf: rendimientos(estr.get('indice:estr')?.semanal ?? new Map()) }))
    comun.catch(() => { comun = null })
    for (const c of carteras) {
      const clave = JSON.stringify(c)
      const r = hechos.get(clave) ?? comun.then((x) => resumen(c, x))
      hechos.set(clave, r)
      r.catch((e: Error) => { hechos.delete(clave); return e }).then((x) => vigente && setResumenes((m) => new Map(m).set(c.id, x)))
    }
    return () => { vigente = false }
  }, [carteras])
  /** Con qué se compara: el índice elegido, su plan o la combinación de las de sus fondos. */
  const referencia = (c: q.Cartera) => (c.referencia ? indices.get(c.referencia) ?? c.referencia : c.plan_id ? 'Su plan' : 'Ref. de sus fondos').replace(/ \(.*/, '')
  return { resumenes, referencia }
}
