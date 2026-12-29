// Una cartera (guardada, una variante del simulador…) puesta en columna: todo lo que se compara de ella, calculado con sus pesos.
import type { Cartera, Fondo } from '../datos/consultas'
import type { DatosFondo } from '../datos/series'
import type { EnColumna } from '../componentes/TablaComparar'
import { calcularCartera, type CalculoCartera, type RefSerie } from './cartera'
import { divisas, exposicion, type Composicion, type Exposicion, type Fila } from './exposicion'
import { hoy } from './formato'
import { simularCartera } from './metricas'
import type { Punto } from './series'

export type Entrada = {
  id: string; nombre: string; columna: string; color: string
  cartera: Cartera; lineas: { fondo: Fondo; peso: number }[] // solo las que tienen peso
  datos: Map<string, DatosFondo>; refFija: RefSerie | null; rf: Map<string, number>; notas: Map<string, number>
}
export type Columna = EnColumna & {
  calc: CalculoCartera | null // null: sin fondos con peso o sin historia común
  sim: Punto[]
  ter: number | null; nota: number | null; correlacion: number | null
  c: Composicion | null; x: Exposicion | null; divisas: Fila[]
}

/** Media ponderada, o null si falta el dato de alguno. */
const media = (xs: { peso: number; v: number | null | undefined }[]) =>
  (xs.length && xs.every((x) => x.v != null) ? xs.reduce((s, x) => s + x.peso * x.v!, 0) / xs.reduce((s, x) => s + x.peso, 0) : null)

export function calcularColumna({ id, nombre, columna, color, cartera, lineas, datos, refFija, rf, notas }: Entrada): Columna {
  const fs = lineas.map((l) => { const d = datos.get(l.fondo.isin)!; return { isin: l.fondo.isin, peso: l.peso, ...d, vol3: d.metricas.get('3a|volatilidad') ?? null } })
  const bandas = { banda: cartera.banda || 5, tipo: cartera.banda_tipo, revision: cartera.revision }
  const calc = fs.length ? calcularCartera(fs, cartera.rebalanceo, rf, hoy(), bandas, refFija) : null
  const partes = lineas.map((l, i) => ({ peso: l.peso, nombre: l.fondo.nombre, categoria: l.fondo.categoria, c: fs[i].comp, duracion: l.fondo.duracion_efectiva, ficha: l.fondo }))
  const x = partes.some((p) => p.c?.activos?.neto) ? exposicion(partes) : null
  const pares = calc?.correlacion?.matriz.flatMap((fila, i) => fila.filter((v, j): v is number => j > i && v != null)) ?? []
  return {
    f: { isin: id, nombre, cifras: Object.fromEntries(Object.entries(calc?.metricas ?? {}).flatMap(([v, ms]) => Object.entries(ms).filter(([, y]) => y != null).map(([n, y]) => [`${v}|${n}`, [y, null]]))) },
    corto: columna, columna, color, calc,
    sim: calc ? simularCartera(fs, cartera.rebalanceo, bandas).valor : [],
    ter: media(lineas.map((l) => ({ peso: l.peso, v: l.fondo.ter == null ? null : Number(l.fondo.ter) }))),
    nota: media(lineas.map((l) => ({ peso: l.peso, v: notas.get(l.fondo.isin) }))),
    correlacion: pares.length ? pares.reduce((s, v) => s + v, 0) / pares.length : null,
    x, divisas: divisas(partes),
    // sus posiciones juntas, para lo que comparten y lo que repiten dos carteras
    c: x && { posiciones: [...x.acciones, ...x.otras], posiciones_todas: !x.incompletas.length && x.cobertura > 99.9 },
  }
}
