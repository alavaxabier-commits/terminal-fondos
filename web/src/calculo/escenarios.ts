// Cuánto movería la cartera un golpe de la bolsa, los tipos o el dólar: estimación lineal con lo que se sabe de cada fondo.
import { divisas, type Composicion } from './exposicion'
import { regresion, rendimientos, semanal, type Semanal } from './metricas'
import { tipoActivo } from './nota'
import { cubierta } from './screener'
import type { Punto } from './series'

/** Bolsa mundial y dólar en %; tipos en puntos. */
export type Golpes = { bolsa: number; tipos: number; dolar: number }
export const GOLPES: Golpes = { bolsa: -20, tipos: 1, dolar: -10 }
export type FondoGolpe = { isin: string; nombre: string; peso: number; categoria: string | null; serie: Punto[]; c: Composicion | null; duracion: number | null }
/** total y efecto: puntos de rentabilidad de la cartera; efecto null = no se puede estimar. sinDato: % de la cartera sin estimar. */
export type Efecto = { total: number; fondos: { isin: string; efecto: number | null }[]; sinDato: number }

const SIN_DIVISA = ['Bonos sin divisa conocida', 'Acciones sin región', 'Sin composición']
const POCOS_BONOS = 5 // % de bonos por debajo del cual no hace falta su duración

/** [efecto en % del fondo o null, % del fondo sin dato] */
type Parcial = [number | null, number]

function bolsa(f: FondoGolpe, mundo: Map<string, number>, golpe: number): Parcial {
  const r = rendimientos(semanal(f.serie))
  const ks = [...r.keys()].filter((k) => mundo.has(k)).slice(-156)
  const beta = ks.length < 52 ? null : regresion(ks.map((k) => r.get(k)!), ks.map((k) => mundo.get(k)!))[1]
  return beta == null ? [null, 100] : [beta * golpe, 0]
}

/** Bonos y convertibles (códigos 3 y 6) por su duración. */
function tipos(f: FondoGolpe, golpe: number): Parcial {
  if (tipoActivo(f.categoria) === 'monetario') return [0, 0]
  const neto = f.c?.activos?.neto
  if (!neto) return [null, 100]
  const bonos = (neto['3'] ?? 0) + (neto['6'] ?? 0), modificada = f.c?.estadisticas_rf?.ModifiedDuration
  const duracion = f.duracion ?? (typeof modificada === 'number' ? modificada : null)
  if (duracion == null) return Math.abs(bonos) < POCOS_BONOS ? [0, 0] : [null, Math.min(Math.abs(bonos), 100)]
  return [bonos ? (-bonos / 100) * duracion * golpe : 0, 0]
}

function dolar(f: FondoGolpe, golpe: number): Parcial {
  const d = new Map(divisas([{ ...f, peso: 100 }]))
  // en una categoría en dólares sin cubrir, los bonos y la liquidez también lo son (`divisas` no se atreve o los pone en euros)
  const neto = f.c?.activos?.neto
  if (neto && /\bUSD\b/.test(f.categoria ?? '') && !cubierta(f.nombre)) {
    const rv = neto['1'] ?? 0, sinRegion = d.get('Acciones sin región') ?? 0
    return [(((d.get('Dólar') ?? 0) + Math.max(0, 100 - rv)) / 100) * golpe, sinRegion]
  }
  const sin = SIN_DIVISA.reduce((s, k) => s + (d.get(k) ?? 0), 0), en = d.get('Dólar') ?? 0
  return [!en && sin >= 50 ? null : (en / 100) * golpe, sin]
}

/** Efecto de cada golpe por separado (no se suman: la bolsa mundial en euros ya lleva dentro parte del dólar). `mundo`: serie semanal del MSCI World en euros. */
export function escenarios(fondos: FondoGolpe[], mundo: Semanal, g: Golpes): Record<keyof Golpes, Efecto> {
  const total = fondos.reduce((s, f) => s + f.peso, 0) || 1
  const rMundo = rendimientos(mundo)
  const reunir = (de: (f: FondoGolpe) => Parcial): Efecto => {
    const ps = fondos.map((f) => ({ isin: f.isin, w: f.peso / total, p: de(f) }))
    const efectos = ps.map(({ isin, w, p: [e] }) => ({ isin, efecto: e == null ? null : w * e }))
    return { total: efectos.reduce((s, x) => s + (x.efecto ?? 0), 0), fondos: efectos, sinDato: ps.reduce((s, { w, p }) => s + w * p[1], 0) }
  }
  return { bolsa: reunir((f) => bolsa(f, rMundo, g.bolsa)), tipos: reunir((f) => tipos(f, g.tipos)), dolar: reunir((f) => dolar(f, g.dolar)) }
}
