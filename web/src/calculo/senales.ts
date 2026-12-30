// Evolución de la nota semanal y señales de revisión (especificación, sección 6). Sin red.

export type NotaSemanal = { isin: string; fecha: string; nota: number; percentil: number | null }

const restarMeses = (iso: string, meses: number) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() - meses)
  return d.toISOString().slice(0, 10)
}

/** Notas de un fondo (cualquier orden) → la última, su percentil y cuánto ha cambiado en la semana y en `meses` meses
 * (frente a la nota más antigua dentro de ese plazo). Sin notas, null. */
export function evolucion(notas: NotaSemanal[], meses = 12) {
  if (!notas.length) return null
  const s = [...notas].sort((a, b) => a.fecha.localeCompare(b.fecha))
  const ultima = s.at(-1)!
  const hace7 = new Date(Date.parse(`${ultima.fecha}T00:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10)
  const semana = s.find((x) => x.fecha === hace7)
  const desde = restarMeses(ultima.fecha, meses)
  const inicio = s.find((x) => x.fecha >= desde && x.fecha < ultima.fecha)
  return {
    fecha: ultima.fecha, nota: ultima.nota, percentil: ultima.percentil,
    semana: semana ? ultima.nota - semana.nota : null,
    periodo: inicio ? ultima.nota - inicio.nota : null,
  }
}

// ------------------------------------------------------------------ señales de revisión
export type Umbrales = {
  nota_baja_percentil: number; empeora_puntos: number; empeora_meses: number
  mejor_puntos: number; caro_puntos_ter: number; redundante_correlacion: number; solo_myinvestor?: number; misma_divisa?: number
  indice_r2?: number; indice_ter?: number
}
/** Un fondo con su nota de la última semana (los de su categoría son los «pares»). */
export type Par = { isin: string; nombre: string; categoria: string | null; divisa?: string | null; gestion?: 'activa' | 'indexada' | null; ter: number | null; fund_id: string | null; nota: number; percentil: number | null }
/** `corto`: el motivo en pocas palabras, para la lista de Inicio. */
export type Senal = { tipo: 'Nota baja' | 'Empeora' | 'Hay algo claramente mejor' | 'Caro' | 'Redundante' | 'Copia al índice' | 'Fuera de MyInvestor' | 'Sin valores'; motivo: string; corto: string }

const n0 = (x: number) => Math.round(x)
const n2 = (x: number) => x.toFixed(2).replace('.', ',')
const conSigno = (x: number) => `${x < 0 ? '−' : '+'}${n2(Math.abs(x))}`

export function mediana(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Las mejores alternativas de su categoría por nota (sin otras clases del mismo fondo y, de cada otro fondo, solo su mejor clase). */
export function alternativas(f: { isin: string; fund_id: string | null }, pares: Par[], n = 3): Par[] {
  return pares.filter((p) => p.isin !== f.isin && !(f.fund_id && p.fund_id === f.fund_id))
    .sort((a, b) => b.nota - a.nota)
    .filter((p, i, xs) => !p.fund_id || xs.findIndex((x) => x.fund_id === p.fund_id) === i).slice(0, n)
}

/** Señales de un fondo de una cartera. `notas`: su nota semanal; `pares`: los fondos de su categoría con su nota de la
 * última semana (para la mediana del TER); `candidatos`: los que podrían sustituirlo (por defecto, los mismos pares);
 * `correlaciones`: con cada uno de los otros fondos de la cartera; `indices`: cómo va cada uno frente a su índice. En un
 * indexado que sigue a su índice la nota es un puesto entre muy pocos fondos casi iguales y salta por unas décimas:
 * «Nota baja» no avisa, «Empeora» mira si lo sigue peor que antes y «algo mejor» pide además `MARGEN_INDICE` de ventaja al año. */
export function senales(f: { isin: string; ter: number | null; fund_id: string | null }, notas: NotaSemanal[], pares: Par[], u: Umbrales,
  correlaciones: { nombre: string; c: number | null }[], candidatos: Par[] = pares, indices?: Map<string, FrenteIndice>): Senal[] {
  const out: Senal[] = []
  const x = indices?.get(f.isin), sigue = sigueIndice(x)
  const e = evolucion(notas, u.empeora_meses)
  if (!sigue && e?.percentil != null && e.percentil < u.nota_baja_percentil)
    out.push({ tipo: 'Nota baja', motivo: `Nota ${n0(e.nota)}: percentil ${n0(e.percentil)} de su categoría (umbral ${u.nota_baja_percentil}).`,
      corto: `percentil ${n0(e.percentil)} (umbral ${u.nota_baja_percentil})` })
  if (sigue && x?.exceso1a != null) {
    const pierde = (x.exceso! - x.exceso1a) * 100
    if (pierde >= MARGEN_INDICE) out.push({ tipo: 'Empeora', motivo: `Sigue peor a su índice: el último año, ${conSigno(x.exceso1a * 100)} puntos frente a él; en los 3 últimos, ${conSigno(x.exceso! * 100)} al año.`,
      corto: `${conSigno(x.exceso1a * 100)} frente al índice, 1 año` })
  } else if (e?.periodo != null && e.periodo <= -u.empeora_puntos)
    out.push({ tipo: 'Empeora', motivo: `Ha perdido ${n0(-e.periodo)} puntos de nota en ${u.empeora_meses} meses (umbral ${u.empeora_puntos}).`,
      corto: `−${n0(-e.periodo)} puntos en ${u.empeora_meses} meses` })
  if (e && f.ter != null) {
    const mejores = alternativas(f, candidatos, Infinity).filter((p) => p.nota >= e.nota + u.mejor_puntos && p.ter != null && p.ter <= f.ter!
      && (!sigue || (sigueIndice(indices!.get(p.isin)) && (indices!.get(p.isin)!.exceso! - x!.exceso!) * 100 >= MARGEN_INDICE)))
    if (mejores.length)
      out.push({ tipo: 'Hay algo claramente mejor', motivo: `${mejores[0].nombre} tiene ${n0(mejores[0].nota - e.nota)} puntos más de nota y un TER de ${n2(mejores[0].ter!)} %` +
        (mejores.length > 1 ? `; en total, ${mejores.length} fondos de su categoría con ${u.mejor_puntos} puntos más o más y TER igual o menor.` : '.'),
        corto: `otro con +${n0(mejores[0].nota - e.nota)} de nota` })
  }
  const med = mediana(pares.map((p) => p.ter).filter((t): t is number => t != null))
  if (f.ter != null && med != null && f.ter - med >= u.caro_puntos_ter - 1e-9)
    out.push({ tipo: 'Caro', motivo: `TER ${n2(f.ter)} % frente a una mediana de ${n2(med)} % en su categoría: +${n2(f.ter - med)} puntos (umbral ${n2(u.caro_puntos_ter)}).`,
      corto: `+${n2(f.ter - med)} puntos de TER` })
  const juntos = correlaciones.filter((x) => x.c != null && x.c >= u.redundante_correlacion)
  if (juntos.length)
    out.push({ tipo: 'Redundante', motivo: `Correlación de ${juntos.map((x) => `${n2(x.c!)} con ${x.nombre}`).join(' y ')} (umbral ${n2(u.redundante_correlacion)}).`,
      corto: `se mueve como ${juntos.map((x) => x.nombre).join(' y ')}` })
  return out
}

/** Cómo va un fondo frente a su referencia a 3 años: R² (0–100) y exceso anual (`exceso1a`, el del último año). conIndice: es un índice, no la media. */
export type FrenteIndice = { r2: number | null; exceso: number | null; exceso1a?: number | null; conIndice: boolean; gestion: string | null; distribucion: boolean | null }

/** Puntos al año a partir de los cuales dos indexados no van igual. */
const MARGEN_INDICE = 0.25
/** Indexado que se mueve como su referencia (R² ≥ 98): si no, esa referencia no es su índice y la diferencia no dice si lo sigue bien. */
const sigueIndice = (x: FrenteIndice | undefined) => x?.gestion === 'indexada' && x.conIndice && !x.distribucion && x.r2 != null && x.r2 >= 98 && x.exceso != null

/** Entre indexados que siguen a su índice, los puntos al año (3 años) que `b` saca a `a`: su nota no lo dice, salta por unas décimas.
 *  null si `b` no lo sigue; undefined si `a` no es uno de ellos y se comparan por la nota. */
export const ventajaIndice = (a: FrenteIndice | undefined, b: FrenteIndice | undefined) =>
  !sigueIndice(a) ? undefined : sigueIndice(b) ? (b!.exceso! - a!.exceso!) * 100 : null

/** Fondo activo con un índice que no ha batido a 3 años (el que puede ser una copia cara). */
const noLoBate = (x: FrenteIndice | undefined) => !!x?.conIndice && x.gestion !== 'indexada' && !x.distribucion && x.r2 != null && x.exceso != null && x.exceso <= 0

/** Lo que mide un aviso (`v`, null si no se puede medir) y qué parte de su umbral lleva gastada (`parte`: desde 1, avisa). */
export type Medida = { v: number | null; parte: number | null }
export type Medidas = { puesto: Medida; cambio: Medida; mejor: Medida; ter: Medida; correlacion: Medida & { con: string | null }; copia: number | null; sigue: boolean }

/** Las cifras que miran `senales`, avisen o no, para enseñar cuánto falta. `sigue`: indexado que sigue a su índice; ahí la nota no
 *  avisa: el puesto se enseña sin umbral (`parte` null) y `cambio` lleva solo la parte de lo que pierde frente al índice. `copia`: el R² de un activo que no bate a su índice. */
export function medidas(f: { isin: string; ter: number | null; fund_id: string | null }, notas: NotaSemanal[], pares: Par[], u: Umbrales,
  correlaciones: { nombre: string; c: number | null }[], candidatos: Par[] = pares, indices?: Map<string, FrenteIndice>): Medidas {
  const e = evolucion(notas, u.empeora_meses), x = indices?.get(f.isin), sigue = sigueIndice(x)
  const mejor = e && f.ter != null && !sigue ? alternativas(f, candidatos.filter((p) => p.ter != null && p.ter <= f.ter!), 1)[0] : undefined
  const med = mediana(pares.map((p) => p.ter).filter((t): t is number => t != null))
  const ter = f.ter != null && med != null ? f.ter - med : null
  const junto = correlaciones.filter((c) => c.c != null).sort((a, b) => b.c! - a.c!)[0]
  const de = (v: number | null | undefined, umbral: number): Medida => ({ v: v ?? null, parte: v == null ? null : v / umbral })
  return {
    puesto: { v: e?.percentil ?? null, parte: sigue || e?.percentil == null ? null : (100 - e.percentil) / (100 - u.nota_baja_percentil || 1) },
    cambio: sigue ? { v: null, parte: x?.exceso1a == null ? null : ((x.exceso! - x.exceso1a) * 100) / MARGEN_INDICE } : de(e?.periodo, -u.empeora_puntos),
    mejor: de(mejor && mejor.nota > e!.nota ? mejor.nota - e!.nota : null, u.mejor_puntos),
    ter: de(ter, u.caro_puntos_ter),
    correlacion: { ...de(junto?.c, u.redundante_correlacion), con: junto?.nombre ?? null },
    copia: noLoBate(x) ? x!.r2 : null,
    sigue,
  }
}

/** Fondo activo que cobra como tal, apenas se separa de su índice y no lo bate. Las clases de reparto no cuentan: su serie
 *  va sin dividendos y siempre saldrían por detrás. */
export function senalCopia(ter: number | null, x: FrenteIndice | undefined, u: Umbrales): Senal[] {
  if (!noLoBate(x) || ter == null || u.indice_r2 == null || u.indice_ter == null || x!.r2! < u.indice_r2 || ter < u.indice_ter) return []
  const detras = (-x!.exceso! * 100).toFixed(1).replace('.', ',')
  return [{ tipo: 'Copia al índice', motivo: `Se mueve casi igual que su índice (R² ${n0(x!.r2!)} a 3 años), cobra un ${n2(ter)} % y `
    + `${detras === '0,0' ? 'no lo ha batido' : `ha quedado ${detras} puntos al año por detrás`} (umbrales: R² ${u.indice_r2} y TER ${n2(u.indice_ter)} %).`, corto: `R² ${n0(x!.r2!)} y TER ${n2(ter)} %` }]
}

/** Días naturales sin valor liquidativo a partir de los cuales avisa (los fondos de las carteras se descargan cada día hábil). */
export const DIAS_SIN_VALOR = 10

/** Señales de un fondo de una cartera que ya no se puede comprar (dejó el catálogo de MyInvestor o la clase está cerrada)
 *  o que ha dejado de publicar valores (liquidado, fusionado o la descarga falla). `ultimo`: fecha de su último valor. */
export function senalesCatalogo(enMyinvestor: boolean, ultimo: string | null, hoy: string): Senal[] {
  const out: Senal[] = []
  if (!enMyinvestor) out.push({ tipo: 'Fuera de MyInvestor', motivo: 'Ya no está en el catálogo de MyInvestor o su clase está cerrada: no se puede comprar.', corto: 'ya no se puede comprar' })
  const dias = ultimo ? Math.round((Date.parse(hoy) - Date.parse(ultimo)) / 864e5) : null
  if (dias == null || dias >= DIAS_SIN_VALOR)
    out.push({ tipo: 'Sin valores', motivo: ultimo ? `Último valor del ${ultimo.split('-').reverse().join('/')}: ${dias} días sin publicar (¿liquidado o fusionado?).` : 'No tiene valores.',
      corto: ultimo ? `${dias} días sin publicar` : 'ninguno' })
  return out
}

/** Señales que se pueden comparar con la semana anterior: solo dependen de las notas del propio fondo. «Algo mejor»
 *  depende de la nota de los demás y «Caro», «Redundante» y «Copia al índice» del TER, las correlaciones y las métricas de hoy, que no se guardan por semana. */
export const COMPARABLES: Senal['tipo'][] = ['Nota baja', 'Empeora']

/** Las señales comparables que tenía el fondo la semana anterior (con sus notas sin la última semana). `indices` es el de hoy: así
 *  un «Empeora» por el índice, que no se guarda por semana, no sale como nuevo cada vez. */
export function senalesAntes(f: { isin: string; ter: number | null; fund_id: string | null }, notas: NotaSemanal[], pares: Par[], u: Umbrales, indices?: Map<string, FrenteIndice>): Senal['tipo'][] {
  const ultima = notas.reduce((m, x) => (x.fecha > m ? x.fecha : m), '')
  return senales(f, notas.filter((x) => x.fecha < ultima), pares, u, [], pares, indices).map((s) => s.tipo).filter((t) => COMPARABLES.includes(t))
}
