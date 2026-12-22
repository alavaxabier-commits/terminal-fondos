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
