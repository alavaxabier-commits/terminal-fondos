// Lo que se está editando y aún no se ha guardado (cartera, propuesta del simulador, plan): se queda en la pestaña para no perderlo al cambiar de pantalla.
// shortcut: vive en la pestaña (sessionStorage), se pierde al cerrarla; pasar a localStorage si hace falta conservarlo

const clave = (que: string) => `borrador-${que}`

/** El borrador de `que`, si se hizo sobre lo que hay guardado ahora (`base`): si lo guardado ha cambiado, aplicarlo lo pisaría. */
export function leerBorrador<T>(que: string, base: unknown): T | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(clave(que)) ?? 'null') as { base: string; valor: T } | null
    return x?.base === JSON.stringify(base) ? x.valor : null
  } catch { return null }
}

/** `valor` null: no hay nada sin guardar. */
export function ponerBorrador(que: string, base: unknown, valor: unknown) {
  try {
    if (valor == null) sessionStorage.removeItem(clave(que))
    else sessionStorage.setItem(clave(que), JSON.stringify({ base: JSON.stringify(base), valor }))
  } catch { /* sin almacenamiento: se pierde al salir */ }
}

/** Lo que identifica una cartera guardada: sus ajustes y pesos (las fichas de sus fondos cambian solas; con pesos iguales, el orden también). */
export const baseCartera = (x: { cartera: object } & ConFondos) => [x.cartera, basePesos(x)]
/** Solo sus pesos: lo único que cambia el simulador. */
export const basePesos = (x: ConFondos) => x.fondos.map((l) => `${l.fondo.isin} ${l.peso}`).sort()
type ConFondos = { fondos: { fondo: { isin: string }; peso: number }[] }
