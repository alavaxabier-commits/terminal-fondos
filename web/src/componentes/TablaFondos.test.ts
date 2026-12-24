import { expect, test } from 'vitest'
import { COLS, pisos, textoCifra } from './TablaFondos'

const de = (ks: string[]) => pisos(ks.map((k) => COLS[k]))

test('la cabecera junta las columnas seguidas del mismo grupo; una suelta va sin rótulo', () => {
  expect(de(['nota', '3a|rentabilidad', '5a|rentabilidad', '3a|volatilidad', '3a|max_caida', '3a|sharpe', 'ter']))
    .toEqual([{ n: 1 }, { grupo: 'Rentabilidad anual', n: 2 }, { grupo: 'Riesgo a 3 años', n: 3 }, { n: 1 }])
  expect(de(['3a|volatilidad', '5a|volatilidad', '3a|rentabilidad', 'ter', '5a|rentabilidad'])).toEqual([{ n: 1 }, { n: 1 }, { n: 1 }, { n: 1 }, { n: 1 }])
})

test('la mediana de cada columna, con el formato de sus celdas', () => {
  expect(['nota', 'ter', '3a|rentabilidad', '3a|volatilidad', '3a|sharpe', 'm3', 'dif', 'srri', 'patrimonio'].map((k) => textoCifra(k, { nota: 56.6, ter: 1.1, '3a|rentabilidad': 0.135, '3a|volatilidad': 0.136, '3a|sharpe': 0.79, m3: 0.0213, dif: 0.001, srri: 4, patrimonio: 1234.5 }[k]!)))
    .toEqual(['57', '1,10', '+13,5', '13,6', '0,79', '2,13', '+0,10', '4', '1235'])
})
