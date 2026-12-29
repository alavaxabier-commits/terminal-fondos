export type Cambios = {
  propuesta: Map<string, number> // ISIN → %
  probados: Map<string, string> // fondo de la cartera → el que se prueba en su lugar
}

/** Pasa a la propuesta el cambio de un fondo por otro con el peso que tenga; si en ese hueco ya se probaba otro, lo sustituye.
 *  Si se había quitado a mano, entra con el peso que tiene en la cartera guardada (`actual`). */
export function probar({ propuesta, probados }: Cambios, actual: Map<string, number>, sale: string, entra: string): Cambios {
  const otro = probados.get(sale)
  const origen = otro && (propuesta.get(otro) ?? 0) > 0 ? otro : sale
  const peso = propuesta.get(origen) || (actual.get(sale) ?? 0)
  return {
    propuesta: new Map(propuesta).set(origen, 0).set(entra, peso),
    probados: new Map([...probados].filter(([, e]) => e !== entra)).set(sale, entra),
  }
}

/** Motivo para el historial: los cambios probados que siguen en la propuesta. */
export const textoCambios = (propuesta: Map<string, number>, probados: Map<string, string>, nombreDe: (isin: string) => string) =>
  [...probados].filter(([, e]) => (propuesta.get(e) ?? 0) > 0).map(([s, e]) => `Cambio de ${nombreDe(s)} por ${nombreDe(e)}`).join('; ')

/** Lleva la suma a 100 moviendo en proporción los fondos que no se han tocado (los que siguen con el peso de `actual`); si no los
 *  hay o no llega con ellos, todos los que tienen peso. A décimas, y lo que falte por redondear va al mayor. */
export function cuadrar(propuesta: Map<string, number>, actual: Map<string, number>): Map<string, number> {
  const suma = (l: [string, number][]) => l.reduce((s, [, x]) => s + x, 0)
  const con = [...propuesta].filter(([, x]) => x > 0)
  if (!con.length) return propuesta
  const quietos = con.filter(([i, x]) => x === actual.get(i)), falta = 100 - suma(con)
  const mueve = quietos.length && suma(quietos) + falta >= 0 ? quietos : con
  const k = (suma(mueve) + falta) / suma(mueve)
  const nueva = new Map([...propuesta, ...mueve.map(([i, x]) => [i, Math.round(x * k * 10) / 10] as const)])
  const mayor = mueve.reduce((a, b) => (b[1] > a[1] ? b : a))[0]
  return nueva.set(mayor, Math.round((nueva.get(mayor)! + 100 - suma([...nueva])) * 10) / 10)
}
