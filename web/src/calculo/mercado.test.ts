import { describe, expect, it } from 'vitest'
import { alternar, cifrasIndice, tramoSemanas, type Elegido, type SerieIndice } from './mercado'

const lunes = (i: number) => new Date(Date.UTC(2024, 0, 1) + i * 7 * 864e5).toISOString().slice(0, 10)
const serie = (n: number, v: (i: number) => number): SerieIndice => Array.from({ length: n }, (_, i) => [lunes(i), v(i)])

describe('Mercado', () => {
  it('rentabilidad por semanas, 3 años al año y caída desde el máximo', () => {
    const c = cifrasIndice(serie(157, (i) => (i === 156 ? 133.1 : i === 155 ? 150 : i === 152 ? 121 : 100)))
    expect(c.m1).toBeCloseTo(0.1)
    expect(c.a1).toBeCloseTo(0.331)
    expect(c.a3).toBeCloseTo(0.1)
    expect(c.caida).toBeCloseTo(133.1 / 150 - 1)
  })
  it('sin historia bastante no inventa el plazo', () => {
    expect(cifrasIndice(serie(40, () => 100))).toMatchObject({ m3: 0, a1: null, a3: null })
    expect(cifrasIndice([])).toEqual({ m1: null, m3: null, a1: null, a3: null, caida: null })
  })
  it('con semanas sin dato cuenta por fecha, no por posición', () => {
    const s = serie(20, (i) => i + 1).filter((_, i) => i !== 15 && i !== 17)
    expect(tramoSemanas(s, 4)[0]).toEqual([lunes(14), 15])
  })
  it('poner y quitar índices: cada uno conserva su color y como mucho cinco', () => {
    let e: Elegido[] = []
    for (const id of ['a', 'b', 'c', 'd', 'e']) e = alternar(e, id)
    e = alternar(e, 'b')
    expect(e.map((x) => x.color)).toEqual(['serie1', 'serie3', 'serie4', 'serie5'])
    e = alternar(e, 'f')
    expect(e.at(-1)).toEqual({ id: 'f', color: 'serie2' })
    e = alternar(e, 'g')
    expect(e.map((x) => x.id)).toEqual(['c', 'd', 'e', 'f', 'g'])
    expect(new Set(e.map((x) => x.color)).size).toBe(5)
  })
})
