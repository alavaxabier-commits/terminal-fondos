// El fondo frente a los demás de su categoría: qué clase cuenta de cada fondo y cómo se lee su sitio en la dispersión.

// Como en nucleo/metricas.py: dónde menos es mejor y qué no tiene mejor ni peor.
export const MENOS = new Set(['volatilidad', 'volatilidad_mensual', 'tracking_error', 'captura_bajista'])
export const NEUTRAS = new Set(['beta', 'acumulada', 'r2'])
/** 1 si más es mejor, −1 si menos es mejor, 0 si no hay mejor ni peor. */
export const sentido = (nombre: string) => (NEUTRAS.has(nombre) ? 0 : MENOS.has(nombre) ? -1 : 1)

type Clase = { isin: string; fund_id?: string | null; distribucion?: boolean | null; ter: number | null }
/** Una clase por fondo, con el orden de `fondos.distribucion_categoria` (acumulación, menor TER, ISIN); la clase que se
 *  está mirando sustituye a la de su fondo para que se vea ella misma. */
export function unaClasePorFondo<T extends Clase>(clases: T[], propio: string): T[] {
  const orden = [...clases].sort((a, b) => Number(a.distribucion === true) - Number(b.distribucion === true)
    || Number(a.ter == null) - Number(b.ter == null) || (a.ter ?? 0) - (b.ter ?? 0) || (a.isin < b.isin ? -1 : a.isin > b.isin ? 1 : 0))
  const out = new Map<string, T>()
  const yo = clases.find((c) => c.isin === propio)
  if (yo) out.set(yo.fund_id ?? yo.isin, yo)
  for (const c of orden) if (!out.has(c.fund_id ?? c.isin)) out.set(c.fund_id ?? c.isin, c)
  return [...out.values()]
}

export function mediana(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b), n = s.length
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2
}

export type PuntoCat = { isin: string; x: number; y: number }
/** Dónde queda el fondo frente a las medianas (1 mejor o más alto, −1 peor o más bajo) y cuántos de los demás le ganan
 *  en el eje vertical y, de esos, también en el horizontal (en las neutras, «ganar» es tener la cifra más alta). */
export function lectura(puntos: PuntoCat[], propio: string, kx: string, ky: string) {
  const yo = puntos.find((p) => p.isin === propio)
  if (!yo || puntos.length < 2) return null
  // Medianas de los demás, sin el fondo: con pocos fondos, contarlo lo deja en su propia mediana.
  const otros = puntos.filter((p) => p.isin !== propio)
  const medX = mediana(otros.map((p) => p.x)), medY = mediana(otros.map((p) => p.y))
  const sx = sentido(kx) || 1, sy = sentido(ky) || 1
  const ganaY = otros.filter((p) => sy * (p.y - yo.y) > 0)
  return { medX, medY, n: otros.length, ganaY: ganaY.length, ganaAmbos: ganaY.filter((p) => sx * (p.x - yo.x) > 0).length,
           ladoX: Math.sign(sx * (yo.x - medX)), ladoY: Math.sign(sy * (yo.y - medY)) }
}
