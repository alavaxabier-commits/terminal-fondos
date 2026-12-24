// Revisión de las carteras: señales de cada fondo y sus mejores alternativas. Junta consultas y cálculo
// (calculo/senales.ts), pesos de hoy (para las bandas) y novedades de sus fondos; lo usan Revisión, Cartera, Inicio y la barra
// de estado, que cuentan lo pendiente con calculo/pendientes.ts.
import { riesgo, rendimientos, semanal, simularCartera } from '../calculo/metricas'
import { novedades, umbralesNovedades, type FondoNovedades, type Novedad } from '../calculo/novedades'
import { alternativas, evolucion, medidas, senalCopia, senales, senalesAntes, senalesCatalogo, ventajaIndice, type Medidas, type NotaSemanal, type Par, type Senal, type Umbrales } from '../calculo/senales'
import type { Punto } from '../calculo/series'
import { serieEur } from './series'
import * as q from './consultas'
import { hoy } from '../calculo/formato'

export type Alternativa = Par & { myinvestor: boolean; ventaja: number | null | undefined } // ventaja: ventajaIndice
export type FondoRevisado = {
  fondo: q.Fondo; peso: number; nota: ReturnType<typeof evolucion>; senales: Senal[]; alternativas: Alternativa[]
  /** Las cifras que miran las señales, avisen o no, y las mejores alternativas aunque no haya señal (`alternativas`, solo si la hay). */
  medidas: Medidas; opciones: Alternativa[]
  /** Señales comparables (`COMPARABLES`) que tenía la semana anterior. */
  antes: Senal['tipo'][]
}
export type Revision = {
  /** pesosHoy: peso de cada fondo hoy en la simulación; novedades de sus fondos. */
  carteras: { cartera: q.Cartera; fondos: FondoRevisado[]; pesosHoy: Map<string, number>; novedades: Novedad[] }[]
  umbrales: Awaited<ReturnType<typeof q.umbrales>>
  /** Si ya hay flujos a 3 meses de algún fondo: sin ellos, no puede avisar de entradas ni salidas. */
  conFlujos: boolean
  /** Patrimonio, flujos y cambios de gestor de sus fondos, avisen o no (Ajustes). */
  datosNovedades: FondoNovedades[]
}

// Los que podrían sustituir a un fondo: sus pares con su misma gestión (las notas de activos e indexados no van en la misma
// escala), solo de MyInvestor o de su divisa si los umbrales lo piden.
const candidatosDe = (f: { divisa: string | null; gestion?: string | null }, pares: Par[], u: Umbrales, mi: Set<string>) =>
  pares.filter((p) => (p.gestion === 'indexada') === (f.gestion === 'indexada')
    && (!u.solo_myinvestor || mi.has(p.isin)) && (!(u.misma_divisa ?? 1) || p.divisa === f.divisa))

/** Las mejores alternativas a un fondo; si copia al índice, primero lo que haría lo mismo por menos: los indexados de su categoría. */
function alternativasDe(f: { isin: string; fund_id: string | null; divisa: string | null; gestion?: string | null; ter: number | null }, pares: Par[], u: Umbrales, mi: Set<string>, copia: boolean, n = 3) {
  const indexados = copia ? alternativas(f, candidatosDe({ ...f, gestion: 'indexada' }, pares, u, mi).filter((p) => p.ter != null && p.ter < f.ter!), 2) : []
  return [...indexados, ...alternativas(f, candidatosDe(f, pares, u, mi), n)]
}

/** Cómo van frente a su índice los fondos dados y, si alguno es indexado, los indexados de su categoría, que podrían sustituirlo. */
async function indicesDe(fondos: { isin: string; categoria: string | null; gestion?: string | null }[], pares: Par[]) {
  const cats = new Set(fondos.filter((f) => f.gestion === 'indexada').map((f) => f.categoria))
  return q.frenteAlIndice([...new Set([...fondos.map((f) => f.isin), ...pares.filter((p) => p.gestion === 'indexada' && cats.has(p.categoria)).map((p) => p.isin)])])
}

/** Correlación semanal a 3 años de dos series en euros. */
export const correlacion = (a: Punto[], b: Punto[]) => riesgo([rendimientos(semanal(a)), rendimientos(semanal(b))], [1, 1])?.matriz[0][1] ?? null

/** Revisa las carteras dadas (todas las no archivadas si no se dan). */
export async function revisar(ids?: number[]): Promise<Revision> {
  const [lista, umbrales] = await Promise.all([q.carteras(), q.umbrales()])
  const u = Object.fromEntries(umbrales.map((x) => [x.clave, x.valor])) as Umbrales
  const detalles = (await Promise.all(lista.filter((c) => !ids || ids.includes(c.id)).map((c) => q.cartera(c.id)))).filter((d) => d != null)
  const fondos = new Map(detalles.flatMap((d) => d.fondos.map((x) => [x.fondo.isin, x.fondo] as const)))
  const isins = [...fondos.keys()]
  const categorias = [...new Set([...fondos.values()].map((f) => f.categoria).filter((c): c is string => !!c))]
  const un = umbralesNovedades(umbrales)
  const [notas, todosPares, datosNov] = await Promise.all([q.notasDe(isins), q.pares(categorias),
    q.datosNovedades(isins, new Date(Date.now() - un.novedad_dias * 864e5).toISOString().slice(0, 10))])
  const nov = novedades(datosNov, un)
  const [mi, indice] = await Promise.all([q.enMyinvestor([...new Set([...isins, ...todosPares.map((p) => p.isin)])]), indicesDe([...fondos.values()], todosPares)])
  const series = new Map(await Promise.all([...fondos.values()].map(async (f) => [f.isin, await serieEur(f.isin, f.divisa)] as const)))
  const rend = new Map([...series].map(([i, s]) => [i, rendimientos(semanal(s))]))

  const carteras = detalles.map(({ cartera, fondos: fs }) => {
    const r = riesgo(fs.map((x) => rend.get(x.fondo.isin)!), fs.map((x) => x.peso))
    const sim = simularCartera(fs.map((x) => ({ serie: series.get(x.fondo.isin)!, peso: x.peso })), cartera.rebalanceo, { banda: cartera.banda || 5, tipo: cartera.banda_tipo, revision: cartera.revision })
    return {
      cartera,
      pesosHoy: new Map(sim.pesosHoy.map((p, k) => [fs[k].fondo.isin, p])),
      novedades: nov.filter((n) => fs.some((x) => x.fondo.isin === n.isin)),
      fondos: fs.map(({ fondo, peso }, i): FondoRevisado => {
        const pares = todosPares.filter((p) => p.categoria === fondo.categoria)
        const candidatos = candidatosDe(fondo, pares, u, mi)
        const suyas = notas.filter((n) => n.isin === fondo.isin)
        const corr = fs.map((x, j) => ({ nombre: x.fondo.nombre, c: j === i ? null : r?.matriz[i][j] ?? null }))
        const f = { isin: fondo.isin, ter: fondo.ter == null ? null : Number(fondo.ter), fund_id: fondo.fund_id ?? null }
        const copia = senalCopia(f.ter, indice.get(fondo.isin), u)
        const s = [...senalesCatalogo(mi.has(fondo.isin), series.get(fondo.isin)!.at(-1)?.fecha ?? null, hoy()), ...senales(f, suyas, pares, u, corr, candidatos, indice), ...copia]
        const opciones = alternativasDe({ ...f, divisa: fondo.divisa, gestion: fondo.gestion }, pares, u, mi, copia.length > 0).map((a) => ({ ...a, myinvestor: mi.has(a.isin), ventaja: ventajaIndice(indice.get(fondo.isin), indice.get(a.isin)) }))
        return { fondo, peso, nota: evolucion(suyas, u.empeora_meses), senales: s, alternativas: s.length ? opciones : [], opciones,
          medidas: medidas(f, suyas, pares, u, corr, candidatos, indice),
          antes: senalesAntes(f, suyas, pares, u, indice) }
      }),
    }
  })
  return { carteras, umbrales, conFlujos: datosNov.some((x) => x.flujoPct3m != null), datosNovedades: datosNov }
}

type FondoSuelto = { isin: string; categoria: string | null; divisa: string | null; gestion?: string | null; ter: number | null; fund_id: string | null }

/** Señales de unos fondos con sus notas, sin «Redundante» (se miran sueltos, no en una cartera), y sus cuatro mejores alternativas. */
export async function revisarFondos(fondos: FondoSuelto[], notas: NotaSemanal[]): Promise<Map<string, { senales: Senal[]; alternativas: Par[] }>> {
  const categorias = [...new Set(fondos.map((f) => f.categoria).filter((c): c is string => !!c))]
  const [umbrales, todosPares] = await Promise.all([q.umbrales(), q.pares(categorias)])
  const u = Object.fromEntries(umbrales.map((x) => [x.clave, x.valor])) as Umbrales
  const [mi, indice] = await Promise.all([u.solo_myinvestor ? q.enMyinvestor(todosPares.map((p) => p.isin)) : new Set<string>(), indicesDe(fondos, todosPares)])
  return new Map(fondos.map((f) => {
    const pares = todosPares.filter((p) => p.categoria === f.categoria)
    const ter = f.ter == null ? null : Number(f.ter)
    const copia = senalCopia(ter, indice.get(f.isin), u)
    return [f.isin, { senales: [...senales({ isin: f.isin, ter, fund_id: f.fund_id }, notas.filter((n) => n.isin === f.isin), pares, u, [], candidatosDe(f, pares, u, mi), indice), ...copia],
      alternativas: alternativasDe({ ...f, ter }, pares, u, mi, copia.length > 0, 4) }]
  }))
}

/** Solo las señales, para la lista de seguimiento. */
export const senalesSeguidos = async (fondos: FondoSuelto[], notas: NotaSemanal[]): Promise<Map<string, Senal[]>> =>
  new Map([...await revisarFondos(fondos, notas)].map(([isin, r]) => [isin, r.senales]))
