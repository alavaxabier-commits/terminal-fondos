import { describe, expect, it } from 'vitest'
import { escenarios, GOLPES, type FondoGolpe } from './escenarios'
import type { Composicion } from './exposicion'

const dia = (k: number) => new Date(Date.UTC(2020, 0, 6) + k * 7 * 864e5).toISOString().slice(0, 10)
const serie = (beta: number, n = 80) => { let v = 100; return Array.from({ length: n }, (_, k) => ({ fecha: dia(k), valor: k ? (v *= 1 + beta * 0.02 * Math.sin(k)) : v })) }
const mundo = new Map(serie(1).map((p) => [p.fecha, p.valor]))
const bonos: Composicion = { activos: { neto: { '3': 100 } } }
const eeuu: Composicion = { activos: { neto: { '1': 100 } }, regiones: { '1': 100 } }
const f = (x: Partial<FondoGolpe>): FondoGolpe => ({ isin: 'A', nombre: 'A', peso: 100, categoria: 'Global Equity', serie: serie(1), c: eeuu, duracion: null, ...x })
const rf = (x: Partial<FondoGolpe>) => f({ isin: 'B', nombre: 'B', categoria: 'EUR Corporate Bond', serie: serie(0.1), c: bonos, ...x })

describe('escenarios', () => {
  it('bolsa: peso × beta × golpe', () => {
    const e = escenarios([f({ peso: 60 }), rf({ peso: 40, serie: serie(0) })], mundo, GOLPES).bolsa
    expect(e.fondos[0].efecto).toBeCloseTo(-12, 8)
    expect(e.total).toBeCloseTo(-12, 8)
    expect(e.sinDato).toBe(0)
  })
  it('bolsa: con menos de un año común, sin dato', () => {
    const e = escenarios([f({ peso: 60 }), rf({ peso: 40, serie: serie(0.1, 30) })], mundo, GOLPES).bolsa
    expect(e.fondos[1].efecto).toBeNull()
    expect(e.sinDato).toBe(40)
  })
  it('tipos: solo la parte en bonos, por su duración', () => {
    const e = escenarios([f({ peso: 60 }), rf({ peso: 40, duracion: 5 })], mundo, GOLPES).tipos
    expect(e.fondos.map((x) => x.efecto)).toEqual([0, -2])
    expect(e.total).toBeCloseTo(-2, 8)
    const conX = { ...bonos, estadisticas_rf: { ModifiedDuration: 3 } }
    expect(escenarios([rf({ c: conX })], mundo, GOLPES).tipos.total).toBeCloseTo(-3, 8) // sin la efectiva, la modificada
  })
  it('tipos: bonos sin duración, sin dato; un monetario o cuatro bonos sueltos, cero', () => {
    const e = escenarios([f({ peso: 60 }), rf({ peso: 40 })], mundo, GOLPES).tipos
    expect(e.fondos[1].efecto).toBeNull()
    expect(e.sinDato).toBe(40)
    expect(escenarios([rf({ categoria: 'EUR Money Market', c: null })], mundo, GOLPES).tipos).toMatchObject({ total: 0, sinDato: 0 })
    expect(escenarios([f({ c: { activos: { neto: { '1': 98, '3': 2 } } } })], mundo, GOLPES).tipos).toMatchObject({ total: 0, sinDato: 0 })
    expect(escenarios([rf({ c: null })], mundo, GOLPES).tipos.sinDato).toBe(100)
  })
  it('dólar: acciones de EE. UU. sin cubrir; cubierta, cero; divisa desconocida, sin dato', () => {
    expect(escenarios([f({ peso: 50 }), rf({ peso: 50 })], mundo, GOLPES).dolar.total).toBeCloseTo(-5, 8)
    expect(escenarios([f({ nombre: 'Fondo EUR Hedged' })], mundo, GOLPES).dolar.total).toBeCloseTo(0, 10)
    const e = escenarios([rf({ categoria: 'Global Flexible Bond' })], mundo, GOLPES).dolar
    expect(e.fondos[0].efecto).toBeNull()
    expect(e.sinDato).toBe(100)
  })
  it('bonos y liquidez de una categoría en dólares son dólar, salvo la clase cubierta', () => {
    const caja: Composicion = { activos: { neto: { '4': 100 } } }
    expect(escenarios([rf({ categoria: 'USD Money Market', c: caja })], mundo, GOLPES).dolar).toMatchObject({ total: -10, sinDato: 0 })
    expect(escenarios([rf({ categoria: 'USD Corporate Bond' })], mundo, GOLPES).dolar).toMatchObject({ total: -10, sinDato: 0 })
    expect(escenarios([rf({ categoria: 'USD Corporate Bond', nombre: 'Fondo EUR Hedged' })], mundo, GOLPES).dolar.total).toBeCloseTo(0, 10)
  })
  it('tipos: los convertibles cuentan como bonos y los bonos en negativo sin duración no pasan por cero', () => {
    const conv: Composicion = { activos: { neto: { '6': 100 } } }
    expect(escenarios([rf({ c: conv, duracion: 2 })], mundo, GOLPES).tipos.total).toBeCloseTo(-2, 8)
    expect(escenarios([rf({ c: { activos: { neto: { '3': -30, '4': 130 } } } })], mundo, GOLPES).tipos).toMatchObject({ sinDato: 30, fondos: [{ efecto: null }] })
  })
  it('los pesos se reparten sobre su suma', () => {
    expect(escenarios([f({ peso: 30 })], mundo, GOLPES).bolsa.total).toBeCloseTo(-20, 8)
  })
})
