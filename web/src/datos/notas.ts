import { notasDe } from './consultas'

/** La nota más reciente de cada fondo que la tiene. */
export async function ultimasNotas(isins: string[]): Promise<Map<string, number>> {
  const ns = await notasDe(isins) // ordenadas por fondo y fecha: la última de cada uno manda
  return new Map(ns.map((n) => [n.isin, n.nota]))
}
