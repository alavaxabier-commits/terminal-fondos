// Mapas del Screener: qué dos cifras compara cada uno, y su escala (sin red ni pantalla).
import { enAnos } from './formato'
import { cifraDe, type Puntuado } from './screener'
import type { Plazo } from './nota'

export type Eje = { texto: string; v: (f: Puntuado) => number | null; de100?: boolean }
type Esquina = [string, 'izq' | 'der']
/** `fuera`: quién no sale, si no es solo por falta de datos. `bueno`: lo que significa la esquina de arriba que interesa; `malo`: la de abajo de la que huir. */
export type Mapa = { nombre: string; pregunta: string; x: Eje; y: Eje; bueno: Esquina; malo: Esquina; fuera?: string }
export type ClaveMapa = 'riesgo' | 'constancia' | 'precio' | 'caracter'

const enPct = (clave: string) => (f: Puntuado) => { const v = cifraDe(f, clave); return v == null ? null : v * 100 }

export const mapaRiesgo = (p: Plazo): Mapa => ({ nombre: 'Riesgo', pregunta: '¿Cuánto gana por lo que se mueve?',
  x: { texto: `volatilidad a ${enAnos(parseInt(p))}, %`, v: enPct(`${p}|volatilidad`) }, y: { texto: 'Rentabilidad anual, %', v: enPct(`${p}|rentabilidad`) },
  bueno: ['más con menos riesgo', 'izq'], malo: ['menos con más riesgo', 'der'] })

/** Sharpe y caída máxima no tienen mapa: frente a la rentabilidad dicen casi lo mismo que ella o que la volatilidad. */
export const mapas = (plazo: Plazo): Record<ClaveMapa, Mapa> => ({
  riesgo: mapaRiesgo(plazo),
  constancia: { nombre: 'Constancia', pregunta: '¿Es una racha o viene de lejos?',
    x: { texto: 'rentabilidad anual a 5 años, %', v: enPct('5a|rentabilidad') }, y: { texto: 'Rentabilidad a 1 año, %', v: enPct('1a|rentabilidad') },
    bueno: ['bien ahora y de lejos', 'der'], malo: ['mal en los dos', 'izq'] },
  precio: { nombre: 'Precio', pregunta: '¿Vale lo que cobra?',
    x: { texto: 'TER, %', v: (f) => f.ter }, y: { texto: 'Nota', v: (f) => f.nota, de100: true },
    bueno: ['bueno y barato', 'izq'], malo: ['caro y flojo', 'der'] },
  caracter: { nombre: 'Carácter', pregunta: '¿Gana subiendo o aguantando?',
    x: { texto: 'protección en caídas, 0–100', v: (f) => f.bloques.proteccion ?? null, de100: true },
    y: { texto: 'Rentabilidad frente a su índice, 0–100', v: (f) => f.bloques.rentabilidad ?? null, de100: true },
    bueno: ['gana y aguanta', 'der'], malo: ['ni gana ni aguanta', 'izq'] },
})
/** El de los monetarios: no tienen nota y su riesgo es casi cero. Solo los de euros: en los demás manda el cambio de la divisa. */
export const MAPA_MONETARIOS: Mapa = { nombre: 'Rendimiento', pregunta: '¿Rinde lo que cobra?',
  x: { texto: 'TER, %', v: (f) => f.ter }, y: { texto: 'Lo que rinde a 3 meses, % anual', v: (f) => (/^EUR /.test(f.categoria ?? '') ? enPct('3m|rentabilidad')(f) : null) },
  bueno: ['rinde más y cobra menos', 'izq'], malo: ['rinde menos y cobra más', 'der'], fuera: 'los de otras divisas no salen, porque en ellos manda el cambio' }

export type PuntoMapa = { f: Puntuado; x: number; y: number }
export const puntosDe = (filas: Puntuado[], m: Mapa): PuntoMapa[] => filas.flatMap((f) => {
  const x = m.x.v(f), y = m.y.v(f)
  return x == null || y == null ? [] : [{ f, x, y }]
})

/** El valor que deja debajo la fracción `q` de la lista. */
export const cuantil = (vs: number[], q: number) => { const o = [...vs].sort((a, b) => a - b); return o[Math.min(o.length - 1, Math.floor(o.length * q))] ?? 0 }

/** Extremos de un eje, con aire; con muchos fondos deja fuera el 1 % de cada lado, que encogería a los demás, salvo los de `siempre`. */
export function limites(vs: number[], eje: Eje, siempre: number[] = []): [number, number] {
  if (eje.de100) return [-3, 103]
  const recorta = vs.length >= 200 ? 0.01 : 0
  const a = Math.min(cuantil(vs, recorta), ...siempre), b = Math.max(cuantil(vs, 1 - recorta), ...siempre), aire = (b - a) * 0.06 || 1
  return [a >= 0 ? Math.max(0, a - aire) : a - aire, b + aire]
}

/** Números redondos para un eje, unos `n` como mucho. */
export function marcas(a: number, b: number, n = 7): number[] {
  const paso = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 25].find((p) => (b - a) / p <= n) ?? 50
  return Array.from({ length: Math.max(0, Math.floor(b / paso) - Math.ceil(a / paso) + 1) }, (_, i) => +((Math.ceil(a / paso) + i) * paso).toFixed(2))
}
