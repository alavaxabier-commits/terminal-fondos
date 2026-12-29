// Barra de órdenes: qué pantallas y carteras casan con lo escrito (los fondos los da la búsqueda en la base).
export const PANTALLAS = [['#/', 'inicio'], ['#/screener', 'screener'], ['#/seguimiento', 'seguimiento'], ['#/revision', 'revisión'], ['#/carteras', 'comparar carteras'], ['#/plan', 'planes'], ['#/comparar', 'comparar'], ['#/mercado', 'mercado'], ['#/ajustes', 'ajustes']] as const

// Menú: tres grupos; Fondos y Carteras tienen una segunda fila con sus secciones.
export type Grupo = 'inicio' | 'fondos' | 'carteras'
export const SUB_FONDOS = PANTALLAS.filter(([r]) => ['#/screener', '#/seguimiento', '#/comparar', '#/mercado'].includes(r))

/** A qué grupo del menú pertenece una ruta (la ficha va con Fondos; el simulador, los planes y la comparación de carteras, con Carteras). */
export function grupo(ruta: string): Grupo {
  if (/^#\/(carteras?|simular|revision|plan)\b/.test(ruta)) return 'carteras'
  if (/^#\/(fondo|screener|seguimiento|comparar|mercado)\b/.test(ruta)) return 'fondos'
  return 'inicio'
}

/** Lo que dice la pestaña del navegador y el historial: la pantalla o la cartera. */
export function tituloRuta(ruta: string, carteras: { id: number; nombre: string }[]): string {
  const [, pantalla, id] = ruta.split('/'), cartera = carteras.find((c) => c.id === Number(id))?.nombre
  if (pantalla === 'cartera') return cartera ?? 'Cartera'
  if (pantalla === 'simular') return cartera ? `Simular ${cartera}` : 'Simular'
  if (pantalla === 'fondo') return 'Fondo'
  const nombre = PANTALLAS.find(([r]) => r === `#/${pantalla ?? ''}`)?.[1] ?? 'inicio'
  return nombre[0].toUpperCase() + nombre.slice(1)
}
export const ponerTitulo = (t: string) => { document.title = t ? `${t} · Terminal de fondos` : 'Terminal de fondos' }

export type Orden = { tipo: 'pantalla' | 'cartera'; nombre: string; ruta: string }

export const llano = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim() // «revision» encuentra «revisión»

/** Primero las pantallas y luego las carteras cuyo nombre contiene lo escrito. */
export function ordenes(texto: string, carteras: { id: number; nombre: string }[]): Orden[] {
  const t = llano(texto)
  if (!t) return []
  return [
    ...PANTALLAS.map(([ruta, nombre]): Orden => ({ tipo: 'pantalla', nombre, ruta })),
    ...carteras.map((c): Orden => ({ tipo: 'cartera', nombre: c.nombre, ruta: `#/cartera/${c.id}` })),
  ].filter((o) => llano(o.nombre).includes(t))
}
