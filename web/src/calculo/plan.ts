// Planes de cartera: el reparto por índices (huecos) antes de elegir fondos. Sin red.
import type { RefSerie } from './cartera'
import { anosDeMeses, combinarRend, metricasFondo, rendimientos, rendMeses, serieDeRendimientos, VENTANAS, type Metricas } from './metricas'
import type { Punto } from './series'

/** La serie del plan: los índices combinados con sus pesos (normalizados) y constantes, semanal y de cierre de mes, en niveles.
 *  Sin huecos o si alguno no tiene serie, null. */
export function seriePlan(huecos: [RefSerie, number][]): RefSerie | null {
  const total = huecos.reduce((s, [, p]) => s + p, 0)
  if (!huecos.length || !(total > 0)) return null
  const semanal = serieDeRendimientos(combinarRend(huecos.map(([r, p]) => [rendimientos(r.semanal), p / total])))
  const meses = serieDeRendimientos(combinarRend(huecos.map(([r, p]) => [rendMeses(r.meses), p / total])))
  return semanal.size > 1 ? { semanal, meses } : null
}

/** Métricas del plan como las de la referencia de una cartera (periodos con la serie semanal, años naturales con la de
 *  meses) y la serie semanal fechada el viernes, para el gráfico y el Montecarlo. */
export function calcularPlan(ref: RefSerie, rf: Map<string, number>, hoy: string): { metricas: Metricas; serie: Punto[] } {
  const periodos = metricasFondo(ref.semanal, null, rf, hoy)
  return {
    metricas: { ...Object.fromEntries(VENTANAS.filter(([v]) => periodos[v]).map(([v]) => [v, periodos[v]])), ...anosDeMeses(rendMeses(ref.meses), hoy) },
    serie: [...ref.semanal].map(([k, v]) => ({ fecha: new Date(Date.parse(k) + 4 * 864e5).toISOString().slice(0, 10), valor: v })),
  }
}

/** El índice combinado que más se parece a un plan por volatilidad a 3 años; sin ella, el 60/40. `vols`: índice → volatilidad. */
export function mixtoParecido(vol: number | undefined, vols: Map<string, number | undefined>): string {
  const con = vol == null ? [] : [...vols].filter((x): x is [string, number] => x[1] != null)
  return con.sort((a, b) => Math.abs(a[1] - vol!) - Math.abs(b[1] - vol!))[0]?.[0] ?? 'mixto-60-40'
}

/** La cartera frente a su plan: por hueco, el peso planificado y el de los fondos que lo cubren (su índice es el del hueco
 *  o su versión cubierta o sin cubrir), y los fondos que no caen en ningún hueco. El índice de un fondo es el propio, que solo
 *  se guarda si difiere del de su categoría, o el de su categoría (`cats`). `cubierto`: índice → su versión cubierta. */
export function frentePlan(huecos: { indice_id: string; peso: number }[], fondos: { isin: string; peso: number; indice_id: string | null; categoria: string | null }[],
  cats: Map<string, { indice_id: string | null }>, cubierto: Map<string, string>) {
  const de = (f: (typeof fondos)[number], h: string) => {
    const i = f.indice_id ?? cats.get(f.categoria ?? '')?.indice_id
    return !!i && (i === h || cubierto.get(h) === i || cubierto.get(i) === h)
  }
  return {
    huecos: huecos.map((h) => ({ indice_id: h.indice_id, plan: h.peso, actual: fondos.filter((f) => de(f, h.indice_id)).reduce((s, f) => s + f.peso, 0) })),
    fuera: fondos.filter((f) => !huecos.some((h) => de(f, h.indice_id))).map((f) => f.isin),
  }
}

/** Categorías cuyos fondos cubren un hueco: las que tienen ese índice o, si el hueco es una versión cubierta, el índice
 *  del que lo es (Morningstar no separa las clases cubiertas en otra categoría). */
export function categoriasDe(indice: string, cats: Map<string, { indice_id: string | null }>, indices: { id: string; cubierto: string | null }[]) {
  const base = indices.find((i) => i.cubierto === indice)?.id
  return [...cats].filter(([, c]) => c.indice_id && (c.indice_id === indice || c.indice_id === base)).map(([k]) => k).sort()
}
