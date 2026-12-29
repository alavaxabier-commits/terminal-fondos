// El aviso que confirma lo que se acaba de hacer, con su «Deshacer»: uno a la vez, y se va solo.
import { useSyncExternalStore } from 'react'

export type Aviso = { texto: string; deshacer?: () => Promise<unknown> }
export const DURA_MS = 8000
const oyentes = new Set<() => void>()
let actual: Aviso | null = null
let reloj: ReturnType<typeof setTimeout> | undefined

export const aviso = () => actual
export function avisar(a: Aviso | null) {
  actual = a
  soltarAviso()
  oyentes.forEach((f) => f())
}
/** Con el ratón o el foco encima no se va; al soltarlo, vuelve a contar. */
export const pararAviso = () => clearTimeout(reloj)
export function soltarAviso() {
  clearTimeout(reloj)
  if (actual) reloj = setTimeout(() => avisar(null), DURA_MS)
}
/** Lo quita al momento (no se deshace dos veces); si falla, lo dice. */
export async function deshacerAviso() {
  const a = actual
  avisar(null)
  try { await a?.deshacer?.() } catch (e) { avisar({ texto: `No se ha podido deshacer: ${(e as Error).message}` }) }
}

export const useAviso = () => useSyncExternalStore((f) => { oyentes.add(f); return () => { oyentes.delete(f) } }, aviso)
