// De dónde sale la diferencia de una cartera con su referencia: del reparto por mercados, de los fondos elegidos o del rebalanceo.
import type { FondoCartera, RefSerie } from './cartera'
import { combinarRend, rendimientos, semanal } from './metricas'
import type { Punto } from './series'

/** Diferencias anuales en tanto por uno; reparto + seleccion + rebalanceo = total. */
export type Atribucion = { semanas: number; total: number; reparto: number; seleccion: number; rebalanceo: number; fondos: { isin: string; aporta: number }[] }

/**
 * Sobre las últimas `anos` × 52 semanas comunes: `reparto`, los índices de los fondos con sus pesos frente a la referencia
 * (`refFija`; sin ella, la referencia son esos mismos índices y es 0); `seleccion`, los fondos frente a sus índices;
 * `rebalanceo`, la cartera simulada frente a mantener los pesos fijos cada semana. null sin esa historia o si a algún
 * fondo le falta la referencia.
 */
export function atribuir(fondos: FondoCartera[], sim: Punto[], refFija: RefSerie | null, anos: number): Atribucion | null {
  if (!fondos.length || fondos.some((f) => !f.ref)) return null
  const suma = fondos.reduce((s, f) => s + f.peso, 0)
  const w = fondos.map((f) => f.peso / suma)
  // los fondos, solo en las fechas de la simulación: si uno publica un día más tarde, no parece rebalanceo
  const fechas = new Set(sim.map((p) => p.fecha))
  const rend = fondos.map((f) => rendimientos(semanal(f.serie.filter((p) => fechas.has(p.fecha)))))
  const indices = fondos.map((f) => rendimientos(f.ref!.semanal))
  const cartera = rendimientos(semanal(sim))
  const fija = refFija && rendimientos(refFija.semanal)
  const semanas = [...combinarRend([...rend, ...indices, cartera, ...(fija ? [fija] : [])].map((r) => [r, 1])).keys()]
    .slice(0, -1).slice(-52 * anos) // sin la última, que va a medias: el índice puede llegar a otro día
  if (semanas.length < 52 * anos) return null
  const anual = (r: (k: string) => number) => semanas.reduce((p, k) => p * (1 + r(k)), 1) ** (1 / anos) - 1
  const media = (rs: Map<string, number>[]) => (k: string) => rs.reduce((s, r, i) => s + w[i] * r.get(k)!, 0)
  const K = anual(media(rend)), I = anual(media(indices)), F = fija ? anual((k) => fija.get(k)!) : I, S = anual((k) => cartera.get(k)!)
  const seleccion = K - I
  // Lo que aporta cada fondo, exacto al componer: su diferencia de cada semana, con la cartera antes y los índices después
  // (la suma es ∏K − ∏I), pasada a anual con la misma proporción que la selección.
  const rK = semanas.map(media(rend)), rI = semanas.map(media(indices))
  const antes = [1], despues = [1]
  for (const x of rK) antes.push(antes.at(-1)! * (1 + x))
  for (const x of [...rI].reverse()) despues.unshift(despues[0] * (1 + x))
  const a = rend.map((r, i) => w[i] * semanas.reduce((s, k, t) => s + (r.get(k)! - indices[i].get(k)!) * antes[t] * despues[t + 1], 0))
  const bruta = antes.at(-1)! - despues[0]
  const escala = Math.abs(bruta) > 1e-9 ? seleccion / bruta : despues[0] ** (1 / anos - 1) / anos
  return { semanas: semanas.length, total: S - F, reparto: I - F, seleccion, rebalanceo: S - K,
    fondos: fondos.map((f, i) => ({ isin: f.isin, aporta: a[i] * escala })) }
}
