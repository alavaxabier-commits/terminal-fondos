import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { avisar, aviso, deshacerAviso, DURA_MS, pararAviso, soltarAviso } from './aviso'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { avisar(null); vi.useRealTimers() })

test('se va solo, salvo mientras se mira; uno nuevo empieza a contar de cero', () => {
  avisar({ texto: 'a' })
  vi.advanceTimersByTime(DURA_MS - 1)
  avisar({ texto: 'b' })
  vi.advanceTimersByTime(DURA_MS - 1)
  expect(aviso()?.texto).toBe('b')
  pararAviso()
  vi.advanceTimersByTime(DURA_MS * 2)
  expect(aviso()?.texto).toBe('b')
  soltarAviso()
  vi.advanceTimersByTime(DURA_MS)
  expect(aviso()).toBeNull()
})
test('deshacer: una sola vez, y si falla lo dice', async () => {
  const deshacer = vi.fn(() => Promise.resolve())
  avisar({ texto: 'a', deshacer })
  await Promise.all([deshacerAviso(), deshacerAviso()])
  expect(deshacer).toHaveBeenCalledTimes(1)
  expect(aviso()).toBeNull()
  avisar({ texto: 'a', deshacer: () => Promise.reject(new Error('sin red')) })
  await deshacerAviso()
  expect(aviso()?.texto).toBe('No se ha podido deshacer: sin red')
})
