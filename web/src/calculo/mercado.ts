// Pantalla Mercado: las cifras de cada índice salen de su serie semanal de 3 años (`fondos.mercado()`).
export type SerieIndice = [string, number][] // [lunes de la semana, valor]
export type Cifras = { m1: number | null; m3: number | null; a1: number | null; a3: number | null; caida: number | null }

const antes = (f: string, semanas: number) => new Date(Date.parse(f) - semanas * 7 * 864e5).toISOString().slice(0, 10)

/** La serie desde hace `semanas` semanas; vacía si no llega tan atrás. Por fecha: hay series con semanas sin dato. */
export function tramoSemanas(serie: SerieIndice, semanas: number): SerieIndice {
  if (!serie.length) return []
  const desde = antes(serie.at(-1)![0], semanas)
  const i = serie.filter(([f]) => f <= desde).length - 1
  return i < 0 ? [] : serie.slice(i)
}

/** En tanto por uno: 4, 13 y 52 semanas, 3 años (al año) y lo que está por debajo de su máximo de 3 años. */
export function cifrasIndice(serie: SerieIndice): Cifras {
  const r = (semanas: number) => { const t = tramoSemanas(serie, semanas); return t.length ? t.at(-1)![1] / t[0][1] - 1 : null }
  const a3 = r(156)
  return { m1: r(4), m3: r(13), a1: r(52), a3: a3 == null ? null : (1 + a3) ** (1 / 3) - 1,
    caida: serie.length ? serie.at(-1)![1] / Math.max(...serie.map(([, v]) => v)) - 1 : null }
}

export type Elegido = { id: string; color: string }
const COLORES = ['serie1', 'serie2', 'serie3', 'serie4', 'serie5']
/** Pone o quita un índice del gráfico, sin cambiar el color de los demás; con los cinco colores ocupados, sale el más antiguo. */
export function alternar(elegidos: Elegido[], id: string): Elegido[] {
  if (elegidos.some((e) => e.id === id)) return elegidos.filter((e) => e.id !== id)
  const quedan = elegidos.length < COLORES.length ? elegidos : elegidos.slice(1)
  return [...quedan, { id, color: COLORES.find((c) => !quedan.some((e) => e.color === c))! }]
}
