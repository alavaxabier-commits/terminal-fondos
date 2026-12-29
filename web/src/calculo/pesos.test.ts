import { describe, expect, it } from 'vitest'
import { explicar, proponer } from './pesos'

const cov = [[0.01, 0], [0, 0.04]] // volatilidades 10 % y 20 %, sin correlación
const uno = ['a', 'a']
const con3 = [[0.01, 0, 0], [0, 0.04, 0], [0, 0, 0.0004]]
const suma = (p: number[]) => p.reduce((s, x) => s + x, 0)

describe('propuesta de pesos', () => {
  it('mínima volatilidad y riesgo igualado', () => {
    expect(proponer(cov, [50, 50], uno, 'volatilidad', 100, true)).toEqual({ pesos: [80, 20], topado: false })
    expect(proponer(cov, [50, 50], uno, 'riesgo', 100, true)).toEqual({ pesos: [66.5, 33.5], topado: false })
  })
  it('respeta el tope y, si es imposible, lo sube lo justo y lo dice', () => {
    expect(proponer(cov, [50, 50], uno, 'volatilidad', 60, true)).toEqual({ pesos: [60, 40], topado: false })
    expect(proponer(cov, [50, 50], uno, 'riesgo', 40, true)).toEqual({ pesos: [50, 50], topado: true })
  })
  it('mantiene el peso de cada tipo de activo', () => {
    const g = ['rv', 'rv', 'rf']
    expect(proponer(con3, [30, 30, 40], g, 'volatilidad', 100, true).pesos).toEqual([48, 12, 40])
    expect(proponer(con3, [30, 30, 40], g, 'riesgo', 100, true).pesos).toEqual([40, 20, 40])
    expect(proponer(con3, [30, 30, 40], g, 'volatilidad', 100, false).pesos[2]).toBeGreaterThan(90) // sin mantenerlo, casi todo al tranquilo
  })
  it('siempre suma 100, sin negativos, aunque los pesos no sumen 100 ni sean múltiplos de 0,5', () => {
    for (const metodo of ['volatilidad', 'riesgo'] as const) {
      const p = proponer(con3, [33.3, 33.3, 33.4], ['rv', 'rv', 'rf'], metodo, 40, true).pesos
      expect(suma(p)).toBeCloseTo(100, 9)
      expect(p[2]).toBeCloseTo(33.4, 9)
      expect(suma(proponer(con3, [10, 10, 10], ['x', 'x', 'x'], metodo, 40, true).pesos)).toBeCloseTo(100, 9)
      expect(suma(proponer(con3, [10, 10, 10], ['x', 'x', 'x'], metodo, 33, true).pesos)).toBeCloseTo(100, 9)
    }
  })
  it('llega al mínimo aunque convivan un monetario y bolsa muy parecida, desde cualquier peso', () => {
    const vol = [0.003, 0.006, 0.17, 0.18, 0.19, 0.18, 0.17, 0.16].map((x) => x / Math.sqrt(52))
    const s = vol.map((a, i) => vol.map((b, j) => a * b * (i === j ? 1 : i > 1 && j > 1 ? 0.95 : 0)))
    const g = vol.map(() => 'x')
    const a = proponer(s, vol.map(() => 12.5), g, 'volatilidad', 100, false).pesos
    expect(a.slice(0, 2)).toEqual([80, 20]) // 0,6² : 0,3² = 4 : 1; la bolsa no llega a medio punto
    expect(proponer(s, [0, 0, 0, 0, 0, 0, 0, 100], g, 'volatilidad', 100, false).pesos).toEqual(a)
  })
  it('el redondeo no pasa del tope si cabe', () => {
    expect(Math.max(...proponer(con3, [10, 45, 45], ['x', 'x', 'x'], 'volatilidad', 40.3, false).pesos)).toBeLessThanOrEqual(40.3)
    const p = proponer(con3, [33.333, 33.334, 33.333], ['rv', 'rv', 'rf'], 'volatilidad', 40, true)
    expect(Math.max(...p.pesos)).toBeLessThanOrEqual(40)
    expect(suma(p.pesos)).toBeCloseTo(100, 6)
  })
  it('un solo fondo, todo para él', () => {
    expect(proponer([[0.01]], [100], ['a'], 'riesgo', 40, true)).toEqual({ pesos: [100], topado: true })
  })
  it('fondos muy correlacionados: la mínima volatilidad deja el peor a cero, no en corto', () => {
    const p = proponer([[0.01, 0.019], [0.019, 0.04]], [50, 50], uno, 'volatilidad', 100, true).pesos
    expect(p).toEqual([100, 0])
  })
})

describe('explicación del reparto', () => {
  it('sin nada que repartir lo dice y no culpa al máximo', () => {
    const t = explicar([45, 55], ['rv', 'rf'], 'riesgo', 40, true, true)
    expect(t).toMatch(/^No hay nada que repartir/)
    expect(t).not.toContain('40 %')
    expect(explicar([45, 55], ['rv', 'rf'], 'riesgo', 60, false, false)).toBe('Todos los fondos ponen un riesgo parecido.')
    expect(explicar([100], ['rv'], 'riesgo', 40, false, true)).toBe('Solo hay un fondo: no hay nada que repartir.')
  })
  it('el máximo solo impide igualar si lo toca un fondo con otros de su tipo', () => {
    expect(explicar([45, 30, 25], ['rf', 'rv', 'rv'], 'riesgo', 40, true, true)).toMatch(/^Los fondos de un mismo tipo.*Algún tipo de activo pesa demasiado/)
    expect(explicar([20, 40, 40], ['rf', 'rv', 'rv'], 'riesgo', 40, true, false)).toBe('El máximo del 40 % impide igualar del todo el riesgo.')
  })
})
