// Estadísticas de una cartera modelo, calculadas en la web con el port del motor (metricas.ts): se ven al momento al editarla.
import {
  anosDeMeses, caidaEn, combinarRend, contribuciones, CRISIS, metricasFondo, rendimientos, rendMeses, riesgo,
  semanal, serieDeRendimientos, simularCartera, VENTANAS, type Bandas, type Metricas, type Rebalanceo, type Semanal,
} from './metricas'
import { tramo } from './ejes'
import { haceAnos, type Punto } from './series'

/** Serie de referencia ya hecha (la escribe Python): semanal, con clave el lunes, y de cierre de mes, con clave el día 1. */
export type RefSerie = { semanal: Semanal; meses: Map<string, number> }
export type FondoCartera = { isin: string; peso: number; serie: Punto[]; ref: RefSerie | null; vol3: number | null }

export type CalculoCartera = {
  desde: string
  hasta: string
  ultimoRebalanceo: string | null
  metricas: Metricas
  referencia: Metricas | null // periodos con la serie semanal; años naturales de cierre a cierre de mes
  meses: { mes: string; cartera: number; referencia: number | null }[] // los 12 últimos (AAAA-MM), con el que va a medias
  referenciaSerie: Punto[] // la referencia combinada, semanal (fechada el viernes), para la gráfica
  crisis: Record<string, { propia: [number, number] | null; referencia: [number, number] | null }>
  volatilidadMedia: number | null // media ponderada de las volatilidades a 3 años de los fondos
  correlacion: { semanas: number; matriz: (number | null)[][] } | null
  fondos: { isin: string; pesoHoy: number; riesgo: number | null; aporta: Record<string, number> }[] // puntos por periodo ('ytd', este año)
}

/**
 * La cartera simulada con su rebalanceo y sus métricas (las mismas que las de un fondo) frente a la combinación de las
 * referencias de sus fondos (o frente a `refFija`, el índice elegido para la cartera); aportación y peso de hoy de cada fondo y correlaciones. `rf`: €STR semanal.
 */
export function calcularCartera(fondos: FondoCartera[], rebalanceo: Rebalanceo, rf: Map<string, number>, hoy: string, bandas?: Bandas,
  refFija?: RefSerie | null): CalculoCartera | null {
  if (!fondos.length || fondos.some((f) => f.serie.length < 2)) return null
  const sim = simularCartera(fondos, rebalanceo, bandas)
  if (sim.valor.length < 2) return null
  const total = fondos.reduce((s, f) => s + f.peso, 0)
  const s = semanal(sim.valor)
  // un índice elegido para la cartera o, si no, la referencia de cada fondo combinada con sus pesos
  const refs: [RefSerie, number][] | null = refFija ? [[refFija, 1]] : fondos.every((f) => f.ref) ? fondos.map((f) => [f.ref!, f.peso / total]) : null
  const ref = refs ? serieDeRendimientos(combinarRend(refs.map(([r, p]) => [rendimientos(r.semanal), p]))) : null
  let referencia: Metricas | null = null, mesesRef = new Map<string, number>()
  if (refs && ref) {
    const periodos = metricasFondo(ref, null, rf, hoy)
    mesesRef = combinarRend(refs.map(([r, p]) => [rendMeses(r.meses), p]))
    referencia = { ...Object.fromEntries(VENTANAS.filter(([v]) => periodos[v]).map(([v]) => [v, periodos[v]])), ...anosDeMeses(mesesRef, hoy) }
  }
  const hasta = sim.valor.at(-1)!.fecha
  const cierre = sim.valor.filter((p) => p.fecha < `${hasta.slice(0, 4)}-01-01`).at(-1)?.fecha // el del año pasado
  const aporta = [...VENTANAS.map(([v, n]) => [v, contribuciones(sim, haceAnos(hasta, n))] as const), ['ytd', cierre ? contribuciones(sim, cierre) : null] as const]
  const meses = [...rendMeses(new Map(sim.valor.map((p) => [`${p.fecha.slice(0, 7)}-01`, p.valor])))].slice(-12)
  const semanales = fondos.map((f) => semanal(f.serie))
  const r = riesgo(semanales.map(rendimientos), fondos.map((f) => f.peso))
  return {
    desde: sim.valor[0].fecha,
    hasta,
    ultimoRebalanceo: sim.ultimoRebalanceo,
    metricas: metricasFondo(s, ref, rf, hoy, sim.valor),
    referencia,
    meses: meses.map(([k, v]) => ({ mes: k.slice(0, 7), cartera: v, referencia: mesesRef.get(k) ?? null })),
    referenciaSerie: ref ? [...ref].map(([k, v]) => ({ fecha: new Date(Date.parse(k) + 4 * 864e5).toISOString().slice(0, 10), valor: v })) : [],
    crisis: Object.fromEntries(CRISIS.map(([k, , d, h]) => [k, { propia: caidaEn(s, d, h), referencia: ref ? caidaEn(ref, d, h) : null }])),
    volatilidadMedia: fondos.every((f) => f.vol3 != null) ? fondos.reduce((acc, f) => acc + f.peso * f.vol3!, 0) / total : null,
    correlacion: r && { semanas: r.semanas, matriz: r.matriz },
    fondos: fondos.map((f, k) => ({
      isin: f.isin,
      pesoHoy: sim.pesosHoy[k],
      riesgo: r?.partes[k] ?? null,
      aporta: Object.fromEntries(aporta.filter(([, a]) => a).map(([v, a]) => [v, a![k]])),
    })),
  }
}

/** Lectura del riesgo de una cartera calculada (pesos en el orden de calc.fondos): lo que quita diversificar (volatilidad media
 *  de los fondos menos la de la cartera, a 3 años), el fondo que más riesgo pone, la pareja más parecida y, de cada fondo, su
 *  correlación media con los demás ponderada por sus pesos (cerca de 0, diversifica). */
export function lecturaRiesgo(calc: CalculoCartera, pesos: number[]) {
  const vol = calc.metricas['3a']?.volatilidad ?? null
  const quita = calc.volatilidadMedia != null && vol != null ? calc.volatilidadMedia - vol : null
  let mayor: number | null = null
  calc.fondos.forEach((f, i) => { if (f.riesgo != null && (mayor == null || f.riesgo > calc.fondos[mayor].riesgo!)) mayor = i })
  const m = calc.correlacion?.matriz
  let pareja: { a: number; b: number; c: number } | null = null
  const parecido = calc.fondos.map((_, i) => {
    if (!m) return null
    let s = 0, t = 0
    m[i].forEach((c, j) => {
      if (j === i || c == null) return
      s += pesos[j] * c; t += pesos[j]
      if (j > i && (!pareja || c > pareja.c)) pareja = { a: i, b: j, c }
    })
    return t ? s / t : null
  })
  return { vol, quita, mayor, pareja: pareja as { a: number; b: number; c: number } | null, parecido }
}

/** Rentabilidades mensuales de una serie diaria (cierre de cada mes), sin el mes en curso, que va a medias. */
export function rendMensuales(serie: Punto[]): number[] {
  const fin = new Map<string, number>()
  for (const p of serie) fin.set(p.fecha.slice(0, 7) + '-01', p.valor)
  fin.delete([...fin.keys()].at(-1)!)
  return [...rendMeses(fin).values()]
}

/** Mejor y peor periodo de `meses` meses seguidos (ventanas móviles de cierre a cierre de mes, sin el mes en curso) y el
 *  % de ventanas en positivo. Rentabilidad anualizada desde 12 meses. `desde` y `hasta`: primer y último mes (AAAA-MM). */
export function periodos(serie: Punto[], meses: number) {
  const fin = new Map<string, number>()
  for (const p of serie) fin.set(p.fecha.slice(0, 7), p.valor)
  fin.delete([...fin.keys()].at(-1)!)
  const ks = [...fin.keys()], vs = [...fin.values()]
  const v = ks.slice(meses).map((hasta, k) => {
    const r = vs[k + meses] / vs[k] - 1
    return { desde: ks[k + 1], hasta, r: meses >= 12 ? (1 + r) ** (12 / meses) - 1 : r }
  })
  if (!v.length) return null
  const orden = [...v].sort((a, b) => a.r - b.r)
  return { mejor: orden.at(-1)!, peor: orden[0], positivos: v.filter((x) => x.r > 0).length / v.length }
}

/** Meses buenos y malos: cuántas rentabilidades mensuales caen en cada tramo de 1 punto, de −`tope` a +`tope` %; los de
 *  los extremos recogen todo lo que se pasa. */
export function repartoMeses(rends: number[], tope = 6): { desde: number; n: number }[] {
  const tramos = Array.from({ length: 2 * tope }, (_, i) => ({ desde: i - tope, n: 0 }))
  for (const r of rends) tramos[Math.min(2 * tope - 1, Math.max(0, Math.floor(r * 100) + tope))].n++
  return tramos
}

/** Rentabilidad anual compuesta de una serie de rendimientos mensuales. */
export const anualDe = (rends: number[]) => rends.reduce((p, x) => p * (1 + x), 1) ** (12 / rends.length) - 1

/** Los mismos meses, con sus subidas y bajadas, corridos por igual hasta que rindan `anual` al año. */
export function conRentabilidad(rends: number[], anual: number): number[] {
  const k = ((1 + anual) / (1 + anualDe(rends))) ** (1 / 12)
  return rends.map((x) => (1 + x) * k - 1)
}

/** Montecarlo: `caminos` futuros de `meses` meses hechos con tramos de `bloque` meses seguidos de la historia, elegidos al
 *  azar (bootstrap por bloques: conserva rachas y correlaciones entre fondos, porque son los meses de la cartera entera).
 *  Se empieza con `inicial` y `aportes[m]` entra al empezar el mes m + 1 (0 = sin aportación ese mes). Devuelve, para cada
 *  mes (0 = hoy), los percentiles 5, 25, 50, 75 y 95 del valor, lo aportado hasta entonces y la probabilidad de tener menos
 *  de lo aportado. Semilla fija: el mismo resultado cada vez. */
export const PERCENTILES_MC = [5, 25, 50, 75, 95]
export function montecarlo(rends: number[], meses: number, { inicial = 100, aportes = [] as number[] } = {}, caminos = 2000, bloque = 12, semilla = 1) {
  let t = semilla
  const azar = () => { // mulberry32
    t = (t + 0x6d2b79f5) | 0
    let x = Math.imul(t ^ (t >>> 15), 1 | t)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  const valores = Array.from({ length: meses + 1 }, () => new Float64Array(caminos))
  for (let c = 0; c < caminos; c++) {
    let v = inicial, i = 0
    valores[0][c] = v
    for (let m = 1; m <= meses; m++) {
      if ((m - 1) % bloque === 0) i = Math.floor(azar() * rends.length)
      v = (v + (aportes[m - 1] ?? 0)) * (1 + rends[i++ % rends.length]) // el tramo sigue por el principio si se sale de la historia
      valores[m][c] = v
    }
  }
  const bandas = valores.map((xs) => { xs.sort(); return PERCENTILES_MC.map((p) => xs[Math.round((p / 100) * (caminos - 1))]) })
  const aportado = [inicial]
  for (let m = 1; m <= meses; m++) aportado.push(aportado[m - 1] + (aportes[m - 1] ?? 0))
  const perdida = valores.map((xs, m) => { const n = xs.findIndex((x) => x >= aportado[m]); return (n < 0 ? caminos : n) / caminos }) // ya ordenados
  return { bandas, aportado, perdida }
}

/** Los plazos del selector de Inicio. */
export const PLAZOS_INICIO = [['Este año', 'ytd'], ['1 año', '1a'], ['3 años', '3a'], ['5 años', '5a'], ['Todo', 'todo']] as const
export type PlazoInicio = (typeof PLAZOS_INICIO)[number][1]
export type EnPlazo = { linea: Punto[]; lineaRef: Punto[]; r: number | null; ref: number | null }

/** Una cartera y su referencia en un plazo: sus líneas desde el mismo día y lo ganado en total (sin anualizar), de sus métricas; con
 *  «todo», desde que la cartera tiene precios, el final de cada línea. Sin historia para todo el plazo, vacío: no se enseña otro más corto. */
export function enPlazo(plazo: PlazoInicio, sim: Punto[], serieRef: Punto[], m: Metricas, mRef: Metricas | null, hoy: string): EnPlazo {
  const desde = plazo === 'todo' ? sim[0].fecha : plazo === 'ytd' ? `${+hoy.slice(0, 4) - 1}-12-31` : haceAnos(sim.at(-1)!.fecha, parseInt(plazo))
  const linea = tramo(sim, desde)
  if (linea.length < 2) return { linea: [], lineaRef: [], r: null, ref: null }
  const lineaRef = tramo(serieRef, desde)
  const total = (x: Metricas | null, l: Punto[]) => (plazo === 'todo' ? l.at(-1)?.valor : x?.[plazo]?.[plazo === 'ytd' ? 'rentabilidad' : 'acumulada']) ?? null
  return { linea, lineaRef, r: total(m, linea), ref: total(mRef, lineaRef) }
}
