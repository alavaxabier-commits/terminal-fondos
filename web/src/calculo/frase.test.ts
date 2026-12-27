import { expect, test } from 'vitest'
import { fraseExposicion, textoDif, titular } from './frase'

const c = (nombre: string, r: number | null, ref: number | null) => ({ nombre, r, ref })

test('titular de Inicio', () => {
  expect(titular([c('A', 0.1, 0.1), c('B', 0.1, 0.05), c('C', 0.04, 0.05)])).toBe('Las tres carteras suben; solo B bate a su referencia')
  expect(titular([c('A', -0.1, 0), c('B', -0.1, 0)])).toBe('Las dos carteras bajan; ninguna bate a su referencia')
  expect(titular([c('A', 0.1, 0), c('B', -0.1, -0.2), c('C', -0.1, 0)])).toBe('Una de tres carteras sube; dos baten a su referencia')
  expect(titular([c('A', 0.1, 0), c('B', 0.1, 0)])).toBe('Las dos carteras suben; todas baten a su referencia')
  expect(titular([c('A', 0.1, null), c('B', null, null)])).toBe('A sube')
  expect(titular([c('A', 0.1, 0.2)])).toBe('A sube y no bate a su referencia')
  expect(titular([c('A', null, null)])).toBe('')
})
test('la diferencia en palabras', () => {
  expect(textoDif(0.0004)).toBe('Igual que su referencia')
  expect(textoDif(0.025)).toBe('2,5 pts más que su referencia')
  expect(textoDif(-0.005)).toBe('0,5 pts menos que su referencia')
})

test('frase de Exposición', () => {
  const comun = (pct: number) => ({ a: 'A', b: 'B', pct, comunes: [], completo: true })
  expect(fraseExposicion([['Japón', 20], ['Estados Unidos', 50.6]], [['Tecnología', 19.3]], comun(7.6), true)?.join('').replace(/\u00a0/g, ' '))
    .toBe('La mitad de tus acciones son de Estados Unidos. Ningún sector pasa del 20 % y tus fondos apenas se repiten.')
  expect(fraseExposicion([['Zona euro', 95]], [['Servicios financieros', 25.6]], undefined, false)?.join('').replace(/\u00a0/g, ' '))
    .toBe('El 95 % de sus acciones es de la zona euro. El mayor sector es servicios financieros, con el 26 %.')
  expect(fraseExposicion([['Japón', 60]], [], comun(41), true)?.join('').replace(/\u00a0/g, ' ')).toBe('El 60 % de tus acciones es de Japón. Los dos fondos que más se repiten comparten el 41 %.')
  expect(fraseExposicion([], [], undefined, true)).toBeNull()
})
