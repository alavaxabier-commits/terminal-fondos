// Lo que pide revisar una cartera, contado igual en la barra de estado, Inicio, la cartera y Revisión: señales de sus
// fondos, fondos fuera de la banda de rebalanceo (solo si rebalancea por bandas) y novedades (calculo/novedades.ts).
import { cifra, pct } from './formato'
import { fueraDeBanda, type Bandas, type Rebalanceo } from './metricas'
import type { Novedad } from './novedades'
import { COMPARABLES, type Senal } from './senales'

export type Pendiente = { isin: string; nombre: string; tipo: 'señal' | 'banda' | 'novedad'; titulo: string; texto: string; corto: string; enlace: string }
/** Una cartera revisada (datos/revision.ts): pesos de hoy de la simulación. */
export type CarteraRevisada = {
  cartera: { id: number; nombre: string; rebalanceo: Rebalanceo; banda: number; banda_tipo: Bandas['tipo']; revision: Bandas['revision'] }
  fondos: { fondo: { isin: string; nombre: string }; peso: number; senales: Senal[]; antes: Senal['tipo'][] }[]
  pesosHoy: Map<string, number>; novedades: Novedad[]
}

/** La banda en pocas palabras: «±5 pts» o «±3 % del peso». */
export const textoBanda = (b: Pick<Bandas, 'banda' | 'tipo'>) => `±${cifra(b.banda, 1)} ${b.tipo === 'relativa' ? '% del peso' : 'pts'}`

/** Cuánto se ha alejado un fondo de su peso (puntos) y, si la cartera rebalancea por bandas, qué parte de la banda es; null sin simulación. */
export function desvio({ cartera: c, fondos, pesosHoy }: CarteraRevisada, isin: string): { v: number; parte: number | null } | null {
  const total = fondos.reduce((s, f) => s + f.peso, 0) || 1
  const hoy = pesosHoy.get(isin), objetivo = (fondos.find((f) => f.fondo.isin === isin)?.peso ?? 0) / total
  if (hoy == null) return null
  const v = (hoy - objetivo) * 100, banda = c.banda || 5
  return { v, parte: c.rebalanceo === 'bandas' ? Math.abs(v) / (c.banda_tipo === 'relativa' ? objetivo * banda : banda) : null }
}

/** Cuándo vuelve la cartera a sus pesos: «trimestral, el 31/12» (el último día del periodo de `hoy`) o su banda. */
export function textoRebalanceo(c: CarteraRevisada['cartera'], hoy: string): string {
  if (c.rebalanceo === 'ninguno') return 'sin rebalanceo'
  if (c.rebalanceo === 'bandas') return `rebalanceo por bandas de ${textoBanda({ banda: c.banda || 5, tipo: c.banda_tipo })}`
  const n = { mensual: 1, trimestral: 3, semestral: 6, anual: 12 }[c.rebalanceo], mes = Math.ceil(+hoy.slice(5, 7) / n) * n
  return `rebalanceo ${c.rebalanceo}, el ${new Date(Date.UTC(+hoy.slice(0, 4), mes, 0)).getUTCDate()}/${String(mes).padStart(2, '0')}`
}

export function pendientes({ cartera: c, fondos, pesosHoy, novedades }: CarteraRevisada): Pendiente[] {
  const total = fondos.reduce((s, f) => s + f.peso, 0) || 1
  const bandas: Bandas = { banda: c.banda || 5, tipo: c.banda_tipo, revision: c.revision }
  return [
    ...fondos.flatMap(({ fondo: f, senales }) => senales.map((s): Pendiente =>
      ({ isin: f.isin, nombre: f.nombre, tipo: 'señal', titulo: s.tipo, texto: s.motivo, corto: s.corto, enlace: '#/revision' }))),
    // con rebalanceo de calendario o ninguno, alejarse del peso no pide nada
    ...(c.rebalanceo !== 'bandas' ? [] : fondos.flatMap(({ fondo: f, peso }): Pendiente[] => {
      const hoy = pesosHoy.get(f.isin), objetivo = peso / total
      return hoy != null && fueraDeBanda(hoy, objetivo, bandas)
        ? [{ isin: f.isin, nombre: f.nombre, tipo: 'banda', titulo: 'Fuera de banda', enlace: `#/cartera/${c.id}`,
          texto: `Pesa ${pct(hoy, 1, false)} frente a ${pct(objetivo, 1, false)}: se sale de la banda de ${textoBanda(bandas)}.`,
          corto: `pesa ${pct(hoy, 1, false)}, objetivo ${pct(objetivo, 1, false)}` }]
        : []
    })),
    ...novedades.map((n): Pendiente => ({ isin: n.isin, nombre: n.nombre, tipo: 'novedad', titulo: n.titulo, texto: n.texto, corto: n.corto, enlace: `#/fondo/${n.isin}` })),
  ]
}

/** Fondos distintos con algo pendiente: el «N a revisar» de todas partes. */
export const aRevisar = (ps: Pendiente[]) => new Set(ps.map((p) => p.isin)).size

/** Lo pendiente de todas las carteras, un fondo una sola vez y en el orden de Revisión: primero las señales nuevas de la semana,
 *  después los que tienen más cosas y los que más pesan. */
export type PorRevisar = { isin: string; nombre: string; carteras: { id: number; nombre: string }[]; peso: number; nuevas: number; motivos: Pendiente[] }
export function porRevisar(carteras: CarteraRevisada[]): PorRevisar[] {
  const m = new Map<string, PorRevisar>()
  for (const c of carteras) {
    const ps = pendientes(c)
    for (const { fondo: f, peso, senales, antes } of c.fondos) {
      const suyos = ps.filter((p) => p.isin === f.isin)
      const x = m.get(f.isin) ?? { isin: f.isin, nombre: f.nombre, carteras: [], peso: 0, nuevas: 0, motivos: [] }
      m.set(f.isin, {
        ...x, carteras: [...x.carteras, { id: c.cartera.id, nombre: c.cartera.nombre }], peso: x.peso + peso,
        nuevas: senales.filter((s) => COMPARABLES.includes(s.tipo) && !antes.includes(s.tipo)).length, // dependen solo del fondo: iguales en todas
        motivos: [...x.motivos, ...suyos.filter((p) => !x.motivos.some((o) => o.titulo === p.titulo && o.texto === p.texto))],
      })
    }
  }
  return [...m.values()].filter((x) => x.motivos.length).sort((a, b) => b.nuevas - a.nuevas || b.motivos.length - a.motivos.length || b.peso - a.peso)
}
