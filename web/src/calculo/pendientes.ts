// Lo que pide revisar una cartera, contado igual en la barra de estado, Inicio, la cartera y Revisión: señales de sus
// fondos, fondos fuera de la banda de rebalanceo (solo si rebalancea por bandas) y novedades (calculo/novedades.ts).
import { cifra, pct } from './formato'
import { fueraDeBanda, type Bandas, type Rebalanceo } from './metricas'
import type { Novedad } from './novedades'

export type Pendiente = { isin: string; nombre: string; tipo: 'señal' | 'banda' | 'novedad'; titulo: string; texto: string; enlace: string }
/** Una cartera revisada (datos/revision.ts): pesos de hoy de la simulación (vacíos si no rebalancea por bandas). */
export type CarteraRevisada = {
  cartera: { id: number; rebalanceo: Rebalanceo; banda: number; banda_tipo: Bandas['tipo']; revision: Bandas['revision'] }
  fondos: { fondo: { isin: string; nombre: string }; peso: number; senales: { tipo: string; motivo: string }[] }[]
  pesosHoy: Map<string, number>; novedades: Novedad[]
}

/** La banda en pocas palabras: «±5 pts» o «±3 % del peso». */
export const textoBanda = (b: Pick<Bandas, 'banda' | 'tipo'>) => `±${cifra(b.banda, 1)} ${b.tipo === 'relativa' ? '% del peso' : 'pts'}`

export function pendientes({ cartera: c, fondos, pesosHoy, novedades }: CarteraRevisada): Pendiente[] {
  const total = fondos.reduce((s, f) => s + f.peso, 0) || 1
  const bandas: Bandas = { banda: c.banda || 5, tipo: c.banda_tipo, revision: c.revision }
  return [
    ...fondos.flatMap(({ fondo: f, senales }) => senales.map((s): Pendiente =>
      ({ isin: f.isin, nombre: f.nombre, tipo: 'señal', titulo: s.tipo, texto: s.motivo, enlace: '#/revision' }))),
    // con rebalanceo de calendario o ninguno, alejarse del peso no pide nada
    ...(c.rebalanceo !== 'bandas' ? [] : fondos.flatMap(({ fondo: f, peso }): Pendiente[] => {
      const hoy = pesosHoy.get(f.isin), objetivo = peso / total
      return hoy != null && fueraDeBanda(hoy, objetivo, bandas)
        ? [{ isin: f.isin, nombre: f.nombre, tipo: 'banda', titulo: 'Fuera de banda', enlace: `#/cartera/${c.id}`,
          texto: `Pesa ${pct(hoy, 1, false)} frente a ${pct(objetivo, 1, false)}: se sale de la banda de ${textoBanda(bandas)}.` }]
        : []
    })),
    ...novedades.map((n): Pendiente => ({ isin: n.isin, nombre: n.nombre, tipo: 'novedad', titulo: n.titulo, texto: n.texto, enlace: `#/fondo/${n.isin}` })),
  ]
}

/** Fondos distintos con algo pendiente: el «N a revisar» de todas partes. */
export const aRevisar = (ps: Pendiente[]) => new Set(ps.map((p) => p.isin)).size
