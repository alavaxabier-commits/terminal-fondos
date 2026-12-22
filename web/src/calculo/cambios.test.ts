import { describe, expect, it } from 'vitest'
import { probar, textoCambios } from './cambios'

const actual = new Map([['A', 60], ['B', 40]])
const m = (o: Record<string, number>) => new Map(Object.entries(o))
const de = (x: { propuesta: Map<string, number> }) => Object.fromEntries(x.propuesta)

describe('probar un cambio en el simulador', () => {
  it('pasa el peso de la propuesta y, en el mismo hueco, sustituye al que se probaba', () => {
    const uno = probar({ propuesta: m({ A: 55, B: 45 }), probados: new Map() }, actual, 'A', 'X')
    expect(de(uno)).toEqual({ A: 0, B: 45, X: 55 })
    expect(de(probar(uno, actual, 'A', 'Y'))).toEqual({ A: 0, B: 45, X: 0, Y: 55 })
  })
  it('un fondo que pasa a otro hueco deja de contar en el primero', () => {
    const uno = probar({ propuesta: m({ A: 60, B: 40 }), probados: new Map() }, actual, 'A', 'X')
    const dos = probar({ ...uno, propuesta: m({ A: 60, B: 40, X: 0 }) }, actual, 'B', 'X') // deshecho a mano y probado en B
    expect(de(dos)).toEqual({ A: 60, B: 0, X: 40 })
    expect(de(probar(dos, actual, 'A', 'Y'))).toEqual({ A: 0, B: 0, X: 40, Y: 60 })
  })
  it('si el fondo ya se había quitado a mano, entra con su peso guardado', () => {
    expect(de(probar({ propuesta: m({ A: 0, B: 40 }), probados: new Map() }, actual, 'A', 'X'))).toEqual({ A: 0, B: 40, X: 60 })
  })
  it('el motivo nombra todos los cambios que siguen en la propuesta', () => {
    const probados = new Map([['A', 'X'], ['B', 'Z']])
    const n = (i: string) => `«${i}»`
    expect(textoCambios(m({ A: 0, B: 0, X: 60, Z: 40 }), probados, n)).toBe('Cambio de «A» por «X»; Cambio de «B» por «Z»')
    expect(textoCambios(m({ A: 0, B: 40, X: 60, Z: 0 }), probados, n)).toBe('Cambio de «A» por «X»')
  })
})
