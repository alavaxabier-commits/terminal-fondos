import { describe, expect, it } from 'vitest'
import caso from './caso_metricas.json'
import { aPesosTipo, BLOQUES, bloques, GRUPOS_PESOS, grupoPesos, nota, PESOS_DEFECTO, PESOS_TIPO_DEFECTO, pesosEfectivos, queMide, papel, tipoActivo, type GrupoPesos, type Plazo } from './nota'

describe('nota del screener (bloques de Python)', () => {
  it('lee los bloques que guarda Python y da la misma nota con los pesos por defecto de su grupo', () => {
    for (const c of caso.notas) {
      const b = bloques(c.pct as unknown as Record<string, number>, (c.plazo ?? undefined) as Plazo | undefined)
      const n = b && nota(b.bloques, PESOS_TIPO_DEFECTO[c.grupo as GrupoPesos])
      if (c.nota === null) { expect(n ?? null).toBeNull(); continue } // sin bloques, o solo con bloques de peso 0
      expect(b!.solo3a).toBe(c.solo_3a)
      expect(n).toBeCloseTo(c.nota, 9)
    }
  })

  it('reparte el peso de un bloque a 0 entre los demás', () => {
    const b = { proteccion: 100, coste: 0 }
    expect(pesosEfectivos(b, { ...PESOS_DEFECTO, coste: 0 })).toEqual({ proteccion: 1 })
    expect(nota(b, PESOS_DEFECTO)).toBe(100) // Coste no cuenta en la nota
  })
})

describe('pesos por tipo de activo', () => {
  it('un juego único (perfil antiguo) vale para todos los tipos; lo que falta, por defecto', () => {
    const p = aPesosTipo({ ...PESOS_DEFECTO, coste: 0 })
    expect(p['renta fija'].coste).toBe(0)
    expect(p.mixto.riesgo).toBe(PESOS_DEFECTO.riesgo)
    const q = aPesosTipo({ 'renta fija': { coste: 5 } })
    expect(q['renta fija']).toEqual(PESOS_DEFECTO) // Coste, siempre 0 aunque el perfil lo traiga
    expect(q['renta variable']).toEqual(PESOS_DEFECTO)
    expect(aPesosTipo(null)).toEqual(PESOS_TIPO_DEFECTO)
  })

  it('tipo de activo por la categoría', () => {
    expect(tipoActivo('GBP Allocation 80%+ Equity')).toBe('mixto')
    expect(tipoActivo('EUR Money Market')).toBe('monetario')
    expect(tipoActivo(null)).toBe('otros')
    expect(['Equity Market Neutral EUR', 'Long/Short Equity - Europe', 'Long/Short Credit', 'Europe Equity', null].map(papel)).toEqual(['neutral', 'neutral', 'neutral', 'renta variable', 'otros'])
    expect(grupoPesos('EUR Corporate Bond', true)).toBe('indexados')
    expect(grupoPesos('EUR Corporate Bond', false)).toBe('renta fija')
    expect(aPesosTipo({}).indexados.consistencia).toBe(60)
  })
})

describe('cómo se calcula', () => {
  it('cada bloque que puede tener un fondo de cada grupo tiene su explicación', () => {
    for (const g of GRUPOS_PESOS) {
      const sinGestorNiTamano = g === 'indexados' || g === 'monetario' // `bloques_nota` no los calcula
      for (const k of BLOQUES.filter((b) => !(sinGestorNiTamano && (b === 'gestor' || b === 'tamano')))) expect(queMide(g)[k], `${g} · ${k}`).not.toBe('')
    }
    expect(queMide('mixto').coste).toContain('1,5 %') // tope del TER de su tipo (TOPE_TER en Python)
  })
})
