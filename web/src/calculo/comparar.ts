// Lo que calcula el comparador para poner varios fondos lado a lado (de 1 a 5).
import type { Composicion } from './exposicion'

/** El mejor y el peor valor de una fila; ninguno si no hay al menos dos o si se llevan un 5 % o menos (una diferencia mínima no se marca). */
export function extremos(valores: (number | null | undefined)[], menos = false): { mejor: number | null; peor: number | null } {
  const xs = valores.filter((v): v is number => v != null)
  const alto = Math.max(...xs), bajo = Math.min(...xs), [mejor, peor] = menos ? [bajo, alto] : [alto, bajo]
  return xs.length < 2 || alto - bajo <= Math.abs(peor) * 0.05 ? { mejor: null, peor: null } : { mejor, peor }
}

/** Nombre de columna: la primera palabra (con la segunda si es una inicial, «T. Rowe») y, si se repite en otro fondo, también la primera que los distingue. */
export function nombresColumna(nombres: string[]): string[] {
  const ps = nombres.map((n) => n.replace(/^(\S{1,2})\s+/, '$1\u00a0').split(/[^\S\u00a0]+/))
  return ps.map((p, i) => {
    const iguales = ps.filter((x, j) => j !== i && x[0] === p[0])
    if (!iguales.length) return p[0]
    const k = p.findIndex((w, n) => n > 0 && iguales.every((x) => x[n] !== w))
    return k > 0 ? `${p[0]} ${p[k]}` : `${p[0]} ${i + 1}`
  })
}

/** Posiciones (sin la liquidez) que están en dos fondos o más, con su peso en cada uno (0 si no la tiene), de más a menos
 *  compartidas: por el segundo mayor de sus pesos. */
export function repetidas(comps: (Composicion | null)[]): { nombre: string; pesos: number[] }[] {
  const m = new Map<string, { nombre: string; pesos: number[] }>()
  comps.forEach((c, i) => c?.posiciones?.forEach((p) => {
    if (p.tipo === 'C' || p.sector === 'cashAndEquivalents') return
    const k = p.isin || p.nombre, x = m.get(k) ?? { nombre: p.nombre, pesos: comps.map(() => 0) }
    x.pesos[i] += p.peso
    m.set(k, x)
  }))
  const comun = (x: { pesos: number[] }) => [...x.pesos].sort((a, b) => b - a)[1] ?? 0
  return [...m.values()].filter((x) => comun(x) > 0).sort((a, b) => comun(b) - comun(a))
}
