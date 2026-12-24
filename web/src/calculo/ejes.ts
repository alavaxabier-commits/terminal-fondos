import type { Punto } from './series'

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** Una serie en tanto por uno desde su último valor hasta `desde` (incluido); como mucho unos `tope` puntos, siempre con el
 *  primero y el último. Vacía si no llega tan atrás: no se compara desde otra fecha. */
export function tramo(serie: Punto[], desde: string, tope = 160): Punto[] {
  let i = -1
  while (i + 1 < serie.length && serie[i + 1].fecha <= desde) i++
  if (i < 0 || i === serie.length - 1) return []
  const s = serie.slice(i), paso = Math.ceil(s.length / tope)
  return s.filter((_, k) => k === 0 || (s.length - 1 - k) % paso === 0).map((p) => ({ fecha: p.fecha, valor: p.valor / s[0].valor - 1 }))
}

/** El punto de la serie más próximo a una fecha. */
export const cercano = (serie: Punto[], fecha: string) =>
  serie.reduce((m, p) => (Math.abs(Date.parse(p.fecha) - Date.parse(fecha)) < Math.abs(Date.parse(m.fecha) - Date.parse(fecha)) ? p : m))

/** Marcas redondas (1, 2 o 5 × 10ⁿ) entre dos tantos por uno, unas cuatro, con el 0 siempre entre ellas; nunca por debajo del 1 %. */
export function marcasValor(mn: number, mx: number): number[] {
  const crudo = Math.max(mx - mn, 0.01) / 4.5, pot = 10 ** Math.floor(Math.log10(crudo))
  const paso = Math.max(0.01, pot * ([1, 2, 5].find((k) => k * pot >= crudo * 0.999) ?? 10))
  const out: number[] = []
  for (let k = Math.ceil(mn / paso - 1e-9); k * paso <= mx + 1e-9; k++) out.push(k === 0 ? 0 : Number((k * paso).toFixed(6)))
  return out
}

/** Los meses que empiezan entre dos fechas; si son más de 13, solo los eneros, con su año. */
export function marcasFecha(desde: string, hasta: string): [string, string][] {
  const out: [string, string][] = []
  for (let a = +desde.slice(0, 4), m = +desde.slice(5, 7) + 1; ; m++) {
    if (m > 12) { m = 1; a++ }
    const f = `${a}-${String(m).padStart(2, '0')}-01`
    if (f > hasta) break
    out.push([f, MESES[m - 1]])
  }
  return out.length > 13 ? out.filter(([f]) => f.slice(5, 7) === '01').map(([f]) => [f, f.slice(0, 4)]) : out
}

/** Dos alturas (en %, 0 arriba) separadas al menos `hueco` para que sus cifras no se pisen, sin cambiar cuál va encima. */
export function separar(a: number, b: number | null, hueco: number): [number, number | null] {
  if (b == null || Math.abs(a - b) >= hueco) return [a, b]
  const m = (a + b) / 2, s = a <= b ? -1 : 1
  return [m + (s * hueco) / 2, m - (s * hueco) / 2]
}

/** Líneas en una misma escala, en tanto por uno desde el primer valor de la primera; como mucho unos `tope` puntos cada una, siempre
 *  con el primero y el último. */
export function enEvolucion(lineas: { serie: Punto[] }[], tope = 260): Punto[][] {
  const base = lineas[0]?.serie[0]?.valor
  return lineas.map(({ serie: s }) => {
    const paso = Math.ceil(s.length / tope)
    return s.filter((_, k) => k === 0 || (s.length - 1 - k) % paso === 0).map((p) => ({ fecha: p.fecha, valor: p.valor / base! - 1 }))
  })
}
