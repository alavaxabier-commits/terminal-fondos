import { expect, it } from 'vitest'
import { urlFinanzas } from './finanzas'

it('solo direcciones https', () => {
  expect(urlFinanzas(' https://ejemplo.app ')).toBe('https://ejemplo.app/')
  for (const v of ['http://ejemplo.app', 'javascript:alert(1)', 'ejemplo.app', '', undefined, 3]) expect(urlFinanzas(v)).toBeNull()
})
