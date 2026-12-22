// Lo que pide revisar una cartera, contado igual en la barra de estado, Inicio, la cartera y Revisión: señales de sus
// fondos, fondos fuera de la banda de rebalanceo (solo si rebalancea por bandas) y novedades (calculo/novedades.ts).
import { cifra, pct } from './formato'
import { fueraDeBanda, type Bandas, type Rebalanceo } from './metricas'
import type { Novedad } from './novedades'
import { COMPARABLES, type Senal } from './senales'

export type Pendiente = { isin: string; nombre: string; tipo: 'señal' | 'banda' | 'novedad'; titulo: string; texto: string; corto: string; enlace: string }
/** Una cartera revisada (datos/revision.ts): pesos de hoy de la simulación (vacíos si no rebalancea por bandas). */
export type CarteraRevisada = {
  cartera: { id: number; nombre: string; rebalanceo: Rebalanceo; banda: number; banda_tipo: Bandas['tipo']; revision: Bandas['revision'] }
  fondos: { fondo: { isin: string; nombre: string }; peso: number; senales: Senal[]; antes: Senal['tipo'][] }[]
  pesosHoy: Map<string, number>; novedades: Novedad[]
}

/** La banda en pocas palabras: «±5 pts» o «±3 % del peso». */
export const textoBanda = (b: Pick<Bandas, 'banda' | 'tipo'>) => `±${cifra(b.banda, 1)} ${b.tipo === 'relativa' ? '% del peso' : 'pts'}`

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
