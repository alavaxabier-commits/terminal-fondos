import { beforeEach, expect, it, vi } from 'vitest'
import { baseCartera, leerBorrador, ponerBorrador } from './borrador'

beforeEach(() => {
  const m = new Map<string, string>()
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) })
})

const cartera = (a: number, b: number) => ({ cartera: { id: 7 }, fondos: [{ fondo: { isin: 'A' }, peso: a }, { fondo: { isin: 'B' }, peso: b }] })

it('el borrador vuelve si lo guardado no ha cambiado; si ha cambiado, no', () => {
  ponerBorrador('cartera-7', baseCartera(cartera(50, 50)), { motivo: 'x' })
  const mismos = cartera(50, 50)
  mismos.fondos.reverse()
  expect(leerBorrador('cartera-7', baseCartera(mismos))).toEqual({ motivo: 'x' })
  expect(leerBorrador('cartera-7', baseCartera(cartera(60, 40)))).toBeNull()
  expect(leerBorrador('cartera-8', baseCartera(mismos))).toBeNull()
})

it('sin cambios pendientes, se borra', () => {
  ponerBorrador('plan-2', 1, 'x')
  ponerBorrador('plan-2', 1, null)
  expect(leerBorrador('plan-2', 1)).toBeNull()
})
