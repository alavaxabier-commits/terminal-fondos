import { mismosDias, simularCartera, type Bandas, type Rebalanceo } from './metricas'
import type { Punto } from './series'

export type PesosDe = Record<string, number> // isin → %
/** Un guardado de la cartera, con los pesos que tenía antes y los que quedaron. */
export type Cambio = { id: number; fecha: string; motivo: string | null; antes: PesosDe | null; despues: PesosDe | null }
/** Lo cambiado en un día. */
export type Dia = { fecha: string; ids: number[]; motivo: string; antes: PesosDe; despues: PesosDe }
export type Movimiento = { tipo: 'sale' | 'entra' | 'peso'; isin: string; antes: number; despues: number }

/** Lo que cambia entre dos repartos: primero lo que sale, luego lo que entra y al final los cambios de peso. */
export function movimientos(antes: PesosDe, despues: PesosDe): Movimiento[] {
  const de = (tipo: Movimiento['tipo'], isins: string[]) => isins.map((isin) => ({ tipo, isin, antes: antes[isin] ?? 0, despues: despues[isin] ?? 0 }))
  return [
    ...de('sale', Object.keys(antes).filter((i) => !(i in despues))),
    ...de('entra', Object.keys(despues).filter((i) => !(i in antes))),
    ...de('peso', Object.keys(despues).filter((i) => i in antes && antes[i] !== despues[i])),
  ]
}

/** Los guardados (del más antiguo al más reciente) juntos por días, sin los del día en que se creó la cartera (o se llenó por
 *  primera vez), que son borradores, ni los días que acaban como empezaron. `creada`: el día de ese primer reparto. */
export function porDias(cambios: Cambio[], creada: string): { creada: string; dias: Dia[] } {
  const dias: Dia[] = []
  for (const c of cambios) {
    if (!c.antes || !c.despues || c.fecha <= creada) continue // sin pesos: anotados antes de guardarlos
    if (!Object.keys(c.antes).length) { creada = c.fecha; continue }
    const d = dias.at(-1)?.fecha === c.fecha ? dias.at(-1)! : null
    if (d) { d.ids.push(c.id); d.despues = c.despues; if (c.motivo && !d.motivo.split(' · ').includes(c.motivo)) d.motivo = [d.motivo, c.motivo].filter(Boolean).join(' · ') }
    else dias.push({ fecha: c.fecha, ids: [c.id], motivo: c.motivo ?? '', antes: c.antes, despues: c.despues })
  }
  return { creada, dias: dias.filter((d) => movimientos(d.antes, d.despues).length) }
}

export type Resultado = { con: number; sin: number; hasta: string }

/** Rentabilidad (tanto por uno) desde cada cambio con el reparto nuevo y con el que había, y la de todos los cambios
 *  encadenados frente a no haber tocado la cartera desde el primero. null si aún no hay precios comunes posteriores. */
export function resultados(dias: Dia[], series: Map<string, Punto[]>, reb: Rebalanceo, bandas: Bandas): { dias: (Resultado | null)[]; total: Resultado | null } {
  // Los dos repartos se miden en los mismos días: los de `mismosDias` con los fondos de ambos (el que no está pesa 0).
  const mide = (repartos: PesosDe[], desde: string) => {
    const isins = [...new Set(repartos.flatMap((r) => Object.keys(r)))]
    const alineadas = mismosDias(isins.map((i) => (series.get(i) ?? []).filter((p) => p.fecha >= desde))) // antes de cortar por tramos
    const valor = (r: PesosDe, a: string, b = '9999') =>
      simularCartera(isins.map((i, k) => ({ peso: r[i] ?? 0, serie: alineadas[k].filter((p) => p.fecha >= a && p.fecha <= b) })), reb, bandas).valor
    return { valor, dias: valor(repartos[0], desde).map((p) => p.fecha) }
  }
  const gana = (v: Punto[]) => (v.length > 1 ? v.at(-1)!.valor / v[0].valor : 1)
  const uno = (d: Dia): Resultado | null => {
    const { valor, dias: ds } = mide([d.antes, d.despues], d.fecha)
    return ds.length > 1 ? { con: gana(valor(d.despues, d.fecha)) - 1, sin: gana(valor(d.antes, d.fecha)) - 1, hasta: ds.at(-1)! } : null
  }
  const todos = () => {
    const { valor, dias: ds } = mide(dias.flatMap((d) => [d.antes, d.despues]), dias[0].fecha)
    if (ds.length < 2) return null
    const cortes = dias.map((d) => ds.find((f) => f >= d.fecha) ?? ds.at(-1)!)
    const con = dias.reduce((t, d, k) => t * gana(valor(d.despues, cortes[k], cortes[k + 1])), 1)
    return { con: con - 1, sin: gana(valor(dias[0].antes, cortes[0])) - 1, hasta: ds.at(-1)! }
  }
  return { dias: dias.map(uno), total: dias.length > 1 ? todos() : null }
}
