// Formato de cifras en español (sin red).

/** Fecha de hoy, 'AAAA-MM-DD'. */
export const hoy = () => new Date().toISOString().slice(0, 10)

export const num = (dec: number) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec })

/** 0.1234 → '+12,3 %'; null → '—'. */
export function pct(v: number | null | undefined, dec = 1, signo = true): string {
  if (v == null || !isFinite(v)) return '—'
  const t = num(dec).format(v * 100).replace(/^-(?=0(,0+)?$)/, '') // sin «-0,0»
  return `${signo && v > 0 ? '+' : ''}${t} %`
}

/** 1.234 → '1,23'; null → '—'. */
export function cifra(v: number | null | undefined, dec = 2): string {
  if (v == null || !isFinite(v)) return '—'
  return num(dec).format(v)
}

/** Un cambio con su signo y sin unidad: 1,24 → '+1,2'; lo que redondea a cero, '0'. */
export const delta = (v: number, dec: number) => pct(Number(v.toFixed(dec)) / 100, dec).replace(/\s%$/, '')
/** «1 año», «3 años». */
export const enAnos = (n: number) => `${n} ${n === 1 ? 'año' : 'años'}`

/** Texto ajeno (nombres de Morningstar) escapado para los tooltips de ECharts, que pintan como HTML lo que devuelve un formatter. */
export const html = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Lo que se teclea en un campo de número: con coma o con punto; vacío, 0. null si no es un número (o es negativo). */
export const leerDecimal = (t: string): number | null => (/^\d*[.,]?\d*$/.test(t.trim()) ? Number(t.trim().replace(',', '.')) || 0 : null)

/** 1536.31 (millones) → '1.536 M€'. */
export function millones(v: number | null | undefined): string {
  if (v == null || !isFinite(v)) return '—'
  return `${num(0).format(v)} M€`
}

/** '2026-11-06' → '06/11/2026'. */
export function fecha(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

/** Zona del percentil, la misma en toda la web (como el mapa de métricas): mejor cuarto en azul (sube), peor cuarto en teja (baja), en medio neutro. */
export function colorPercentil(p: number | null | undefined): string {
  if (p == null) return 'text-suave'
  if (p >= 75) return 'text-sube'
  if (p < 25) return 'text-baja'
  return 'text-suave'
}
/** Barra del percentil: el color de su zona; en medio, gris. */
export const barraPercentil = (p: number) => (p >= 75 ? 'bg-sube' : p < 25 ? 'bg-baja' : 'bg-gris')

/** El único tinte de las celdas: azul a mejor (positivo), teja a peor (negativo), nada en medio. Sin grados: la cifra ya dice cuánto. */
export const tinte = (d: number | null | undefined) => (d ? { background: `var(--color-tinte-${d > 0 ? 'sube' : 'baja'})` } : undefined)
/** El tinte de un percentil, o de un bloque de la nota: solo en el mejor y en el peor cuarto. */
export const tintePercentil = (p: number | null | undefined) => tinte(p == null ? 0 : p >= 75 ? 1 : p < 25 ? -1 : 0)

/** Las métricas de las tablas de fondos: como `tintePercentil`, con un tono más intenso en el mejor y el peor 10 %, porque la celda no dice el percentil. */
export const tinteMetrica = (p: number | null | undefined) =>
  (p != null && (p >= 90 || p < 10) ? { background: `var(--color-tinte-${p >= 90 ? 'sube' : 'baja'}-fuerte)` } : tintePercentil(p))

/** Flecha de la zona del percentil: ▲ el mejor cuarto, ▼ el peor, nada en medio (va con colorPercentil). */
export const flechaPercentil = (p: number) => (p >= 75 ? '▲ ' : p < 25 ? '▼ ' : '')
