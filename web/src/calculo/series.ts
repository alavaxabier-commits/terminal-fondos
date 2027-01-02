// Series de precios para los gráficos (sin red). Fechas en ISO 'AAAA-MM-DD', que se ordenan como texto.

export type Punto = { fecha: string; valor: number }

/** Quita lo que no puede ser rentabilidad (como `sin_saltos` en fondos/validacion.py): un día suelto disparatado se descarta; un
 *  cambio de peniques a libras (×100 justo) se pasa a la unidad de ahora, y con cualquier otro salto imposible (×5 o −90 % de un
 *  dato al siguiente: otra serie o otra divisa) se empieza de nuevo ahí. */
export function sinSaltos(serie: Punto[]): Punto[] {
  const raro = (r: number) => r >= 5 || r <= 0.1
  const lejos = (r: number) => r >= 3 || r <= 1 / 3
  if (!serie.some((p, i) => i && lejos(p.valor / serie[i - 1].valor))) return serie
  const s = serie.filter((p, i) => !(i && i < serie.length - 1 && lejos(p.valor / serie[i - 1].valor)
    && lejos(serie[i + 1].valor / p.valor) && !lejos(serie[i + 1].valor / serie[i - 1].valor)))
  let out: Punto[] = []
  for (const p of s) {
    const r = out.length ? p.valor / out.at(-1)!.valor : 1
    if (raro(r)) {
      const f = r > 1 ? 100 : 0.01
      out = Math.abs(r / f - 1) < 0.05 ? out.map((x) => ({ ...x, valor: x.valor * f })) : []
    }
    out.push(p)
  }
  return out
}

/** Pasa a EUR con el tipo del BCE (unidades por 1 EUR) del día o del último día anterior con tipo. */
export function aEur(serie: Punto[], tipos: Punto[]): Punto[] {
  if (!tipos.length) return []
  const out: Punto[] = []
  let j = 0
  for (const p of serie) {
    while (j + 1 < tipos.length && tipos[j + 1].fecha <= p.fecha) j++
    if (tipos[j].fecha <= p.fecha) out.push({ fecha: p.fecha, valor: p.valor / tipos[j].valor })
  }
  return out
}

/** La serie desde `desde`, reescalada para que su primer valor sea 100. */
export function base100(serie: Punto[], desde: string): Punto[] {
  const tramo = serie.filter((p) => p.fecha >= desde)
  if (!tramo.length) return []
  const v0 = tramo[0].valor
  return tramo.map((p) => ({ fecha: p.fecha, valor: (p.valor / v0) * 100 }))
}

/** Cuánto más o menos tendrías con `serie` que con `base`, en %, en sus fechas comunes (0 en la primera). */
export function ventaja(serie: Punto[], base: Punto[]): Punto[] {
  const otra = new Map(base.map((p) => [p.fecha, p.valor])), comunes = serie.filter((p) => otra.has(p.fecha))
  if (!comunes.length) return []
  const r = (p: Punto) => p.valor / otra.get(p.fecha)!, r0 = r(comunes[0])
  return comunes.map((p) => ({ fecha: p.fecha, valor: (r(p) / r0 - 1) * 100 }))
}

/** Caída desde el máximo anterior, en % (0 en los máximos, negativa por debajo). */
export function caidas(serie: Punto[]): Punto[] {
  let max = -Infinity
  return serie.map((p) => { max = Math.max(max, p.valor); return { fecha: p.fecha, valor: (p.valor / max - 1) * 100 } })
}

/** Parte de las fechas comunes en que la primera serie queda por encima de la segunda (0–1), o null si no comparten ninguna. */
export function gana(a: Punto[], b: Punto[]): number | null {
  const otra = new Map(b.map((p) => [p.fecha, p.valor])), comunes = a.filter((p) => otra.has(p.fecha))
  return comunes.length ? comunes.filter((p) => p.valor > otra.get(p.fecha)!).length / comunes.length : null
}

/** Una serie semanal (clave, el lunes) como puntos, fechada el viernes: las referencias en los gráficos. */
export const enViernes = (s: Map<string, number>): Punto[] =>
  [...s].map(([k, valor]) => ({ fecha: new Date(Date.parse(k) + 4 * 864e5).toISOString().slice(0, 10), valor }))

/** Índice puro: la serie del fondo sustituto con su TER (% anual) devuelto día a día (como `sin_gastos` en Python). */
export function sinGastos(serie: Punto[], ter: number | null | undefined): Punto[] {
  if (!ter || !serie.length) return serie
  const t0 = Date.parse(serie[0].fecha + 'T00:00:00Z')
  return serie.map((p) => ({ fecha: p.fecha, valor: p.valor * (1 + ter / 100) ** ((Date.parse(p.fecha + 'T00:00:00Z') - t0) / (365.25 * 864e5)) }))
}

/** Índice combinado (p. ej. 60/40) rebalanceado en cada fecha común a todos sus componentes. */
export function combinar(componentes: { serie: Punto[]; peso: number }[]): Punto[] {
  if (!componentes.length || componentes.some((c) => !c.serie.length)) return []
  const mapas = componentes.map((c) => new Map(c.serie.map((p) => [p.fecha, p.valor])))
  const comunes = [...mapas[0].keys()].filter((f) => mapas.every((m) => m.has(f))).sort()
  const out: Punto[] = []
  let v = 100
  comunes.forEach((f, i) => {
    if (i > 0) {
      const prev = comunes[i - 1]
      v *= 1 + componentes.reduce((s, c, k) => s + c.peso * (mapas[k].get(f)! / mapas[k].get(prev)! - 1), 0)
    }
    out.push({ fecha: f, valor: v })
  })
  return out
}

/** Fecha ISO de hace `anos` años respecto a `hoy`. */
export function haceAnos(hoy: string, anos: number): string {
  const d = new Date(hoy + 'T00:00:00Z')
  d.setUTCFullYear(d.getUTCFullYear() - anos)
  return d.toISOString().slice(0, 10)
}

/** Fondo frente a su referencia a `anos` años, en las semanas de la referencia (con el último valor del fondo de cada una)
 *  y en base 100 al principio; sin referencia, el fondo cada cinco valores. `desde`: dónde empieza de verdad (más tarde
 *  si el fondo o la referencia tienen menos historia). Ficha del Screener. */
export function distancia(serie: Punto[], ref: Punto[], anos: number): { fechas: string[]; fondo: number[]; ref: number[]; desde: string } | null {
  if (!serie.length) return null
  const ultima = serie.at(-1)!.fecha
  const desde = [haceAnos(ultima, anos), serie[0].fecha, ref[0]?.fecha ?? ''].sort().at(-1)!
  const pasos = ref.length ? ref.filter((p) => p.fecha >= desde && p.fecha <= ultima) : serie.filter((p, i) => p.fecha >= desde && i % 5 === 0)
  const fechas: string[] = [], f: number[] = [], r: number[] = []
  let j = 0
  for (const p of pasos) {
    while (j + 1 < serie.length && serie[j + 1].fecha <= p.fecha) j++
    if (serie[j].fecha > p.fecha) continue
    fechas.push(p.fecha); f.push(serie[j].valor); if (ref.length) r.push(p.valor)
  }
  if (fechas.length < 2) return null
  return { fechas, fondo: f.map((v) => (100 * v) / f[0]), ref: r.map((v) => (100 * v) / r[0]), desde: fechas[0] }
}

/** Fecha ISO de hace `dias` días respecto a `hoy`. */
export const haceDias = (hoy: string, dias: number) => new Date(Date.parse(hoy + 'T00:00:00Z') - dias * 864e5).toISOString().slice(0, 10)

/** Variación del último valor frente al último dato en o antes de `desde` (serie ordenada); null si no llega tan atrás. */
export function variacion(serie: Punto[], desde: string): number | null {
  let base: Punto | undefined
  for (const p of serie) {
    if (p.fecha > desde) break
    base = p
  }
  const ultimo = serie.at(-1)
  return base && ultimo && base !== ultimo ? ultimo.valor / base.valor - 1 : null
}

/** Lo que han ganado `a` y `b` desde `desde` (o desde su primer dato común) hasta su último dato común; al año si es más de uno. */
export function ganadoDesde(a: Punto[], b: Punto[], desde: string): { desde: string; a: number; b: number | null; anual: boolean } | null {
  const inicio = inicioComun([a, b], desde)
  const fin = [a, b].flatMap((s) => s.at(-1)?.fecha ?? []).sort()[0]
  const anos = fin ? (Date.parse(fin) - Date.parse(inicio)) / (365.25 * 864e5) : 0
  if (!a.length || !(anos > 0)) return null
  const de = (s: Punto[]) => {
    const v = variacion(s.filter((p) => p.fecha <= fin), inicio)
    return v != null && anos > 1 ? (1 + v) ** (1 / anos) - 1 : v
  }
  const va = de(a)
  return va == null ? null : { desde: inicio, a: va, b: de(b), anual: anos > 1 }
}

/** Serie semanal de una referencia (fechada por lunes) en puntos fechados el viernes, como las carteras. */
export const refSemanal = (s: Map<string, number>): Punto[] => [...s].map(([k, v]) => ({ fecha: new Date(Date.parse(k) + 4 * 864e5).toISOString().slice(0, 10), valor: v }))

/** Lo que ha ganado un fondo desde que se sigue y su diferencia con la referencia. Como ella es semanal, la diferencia va del
 *  último cierre de semana hasta el alta al último que tienen los dos. */
export function desdeAlta(serie: Punto[], ref: Punto[], alta: string): { a: number | null; dif: number | null } {
  const ultimo = serie.at(-1)?.fecha ?? ''
  const antes = (f: string) => ref.filter((p) => p.fecha <= f).at(-1)?.fecha
  const de = antes(alta), a = antes(ultimo)
  if (!de || !a || de >= a) return { a: variacion(serie, alta), dif: null }
  const [x, y] = [serie, ref].map((s) => variacion(s.filter((p) => p.fecha <= a), de))
  return { a: variacion(serie, alta), dif: x == null || y == null ? null : x - y }
}

/** Primera fecha en que hay dato en todas las series (para que fondo e índice empiecen juntos). */
export function inicioComun(series: Punto[][], desde: string): string {
  const firsts = series.filter((s) => s.length).map((s) => s.find((p) => p.fecha >= desde)?.fecha ?? '9999')
  return firsts.length ? firsts.sort().at(-1)! : desde
}

/** Cartera y su referencia para la gráfica, en la misma escala: la referencia arranca al nivel de la cartera el día de
 *  su primer dato común (si empieza más tarde, como una referencia con el €STR, que empieza en octubre de 2019). */
export function lineasCartera(nombre: string, sim: Punto[], ref: Punto[], color = 'acento') {
  const out = [{ nombre, serie: sim, color }]
  const r0 = sim.length ? ref.find((p) => p.fecha >= sim[0].fecha) : undefined
  const base = r0 && sim.filter((p) => p.fecha <= r0.fecha).at(-1)
  if (r0 && base) {
    const tramo = ref.filter((p) => p.fecha >= r0.fecha)
    out.push({ nombre: 'Referencia', serie: tramo.map((p) => ({ fecha: p.fecha, valor: (p.valor / r0.valor) * base.valor })), color: 'suave' })
  }
  return out
}

/** Rentabilidad móvil: en cada fecha, la anualizada de los últimos `anos` años, en % ((v / v hace N años)^(1/N) − 1).
 *  Solo donde hay un valor como mucho 10 días antes de esa fecha de hace N años (si no, la serie tiene un hueco). */
export function movil(serie: Punto[], anos: number): Punto[] {
  const out: Punto[] = []
  let j = 0
  for (const p of serie) {
    const desde = haceAnos(p.fecha, anos)
    while (j + 1 < serie.length && serie[j + 1].fecha <= desde) j++
    const a = serie[j]
    if (a.fecha <= desde && haceDias(desde, 10) <= a.fecha) out.push({ fecha: p.fecha, valor: ((p.valor / a.valor) ** (1 / anos) - 1) * 100 })
  }
  return out
}
