import { describe, expect, it } from 'vitest'
import { grupo, ordenes, tituloRuta } from './ordenes'

describe('ordenes', () => {
  it('pantallas y carteras que contienen lo escrito, sin acentos ni mayúsculas', () => {
    const cs = [{ id: 1, nombre: 'Indexada 70/30' }, { id: 2, nombre: 'Revisión anual' }]
    expect(ordenes('', cs)).toEqual([])
    expect(ordenes('REVISION', cs).map((o) => `${o.tipo}:${o.ruta}`)).toEqual(['pantalla:#/revision', 'cartera:#/cartera/2'])
    expect(ordenes('70/30', cs).map((o) => o.nombre)).toEqual(['Indexada 70/30'])
  })

  it('título de la pestaña del navegador', () => {
    const cs = [{ id: 3, nombre: 'Indexada' }]
    expect(['', '#/', '#/cartera/3', '#/cartera/9', '#/simular/3/A/B', '#/plan/2', '#/comparar/A,B', '#/revision', '#/fondo/A', '#/carteras'].map((r) => tituloRuta(r, cs)))
      .toEqual(['Inicio', 'Inicio', 'Indexada', 'Cartera', 'Simular Indexada', 'Planes', 'Comparar', 'Revisión', 'Fondo', 'Comparar carteras'])
  })

  it('grupo del menú de cada ruta', () => {
    expect(['', '#/', '#/fondo/LU0000000000', '#/comparar/A,B', '#/cartera/3', '#/simular/3/A/B', '#/revision', '#/mercado', '#/carteras'].map(grupo))
      .toEqual(['inicio', 'inicio', 'fondos', 'fondos', 'carteras', 'carteras', 'carteras', 'fondos', 'carteras'])
  })
})
