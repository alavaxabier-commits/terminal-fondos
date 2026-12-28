import { expect, it } from 'vitest'
import { enEspanol } from './errores'

it('traduce lo conocido y deja tal cual lo demás', () => {
  expect(enEspanol('TypeError: Failed to fetch')).toMatch(/conexión/)
  expect(enEspanol('Failed to fetch dynamically imported module: https://x/a.js')).toMatch(/versión nueva/)
  expect(enEspanol('JWT expired')).toMatch(/sesión/)
  expect(enEspanol('canceling statement due to statement timeout')).toMatch(/tardado/)
  expect(enEspanol('Ya hay muchas carteras con ese nombre')).toBe('Ya hay muchas carteras con ese nombre')
})
