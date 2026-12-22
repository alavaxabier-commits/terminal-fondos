import { cifra } from './formato'

/** Diferencia con la referencia, en palabras; por debajo de media décima de punto son iguales. */
export const IGUAL = 0.0005
export const textoDif = (d: number) => Math.abs(d) < IGUAL ? 'Igual que su referencia' : `${cifra(Math.abs(d) * 100, 1)} pts ${d > 0 ? 'más' : 'menos'} que su referencia`

const N = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve']
const n = (x: number) => N[x] ?? String(x)
const may = (s: string) => s[0].toUpperCase() + s.slice(1)

/** El titular de Inicio: cuántas carteras suben en el periodo y cuáles baten a su referencia. '' sin ninguna calculada. */
export function titular(cs: { nombre: string; r: number | null; ref: number | null }[]): string {
  const con = cs.filter((c) => c.r != null)
  if (!con.length) return ''
  const suben = con.filter((c) => c.r! >= 0).length
  const comparables = con.filter((c) => c.ref != null)
  const baten = comparables.filter((c) => c.r! - c.ref! >= IGUAL)
  if (con.length === 1) return `${con[0].nombre} ${suben ? 'sube' : 'baja'}${comparables.length ? ` y ${baten.length ? 'bate' : 'no bate'} a su referencia` : ''}`
  const todas = `Las ${n(con.length)} carteras`
  const una = suben === con.length ? `${todas} suben` : !suben ? `${todas} bajan` : `${may(n(suben))} de ${n(con.length)} carteras ${suben === 1 ? 'sube' : 'suben'}`
  if (!comparables.length) return una
  return `${una}; ${!baten.length ? 'ninguna bate a su referencia' : baten.length === con.length ? 'todas baten a su referencia'
    : baten.length === 1 ? `solo ${baten[0].nombre} bate a su referencia` : `${n(baten.length)} baten a su referencia`}`
}
