// Formato de cifras en español (sin red).

/** Fecha de hoy, 'AAAA-MM-DD'. */
export const hoy = () => new Date().toISOString().slice(0, 10)

const num = (dec: number) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec })

/** 0.1234 → '+12,3 %'; null → '—'. */
export function pct(v: number | null | undefined, dec = 1, signo = true): string {
  if (v == null || !isFinite(v)) return '—'
  const t = num(dec).format(v * 100)
  return `${signo && v > 0 ? '+' : ''}${t} %`
}

/** 1.234 → '1,23'; null → '—'. */
export function cifra(v: number | null | undefined, dec = 2): string {
  if (v == null || !isFinite(v)) return '—'
  return num(dec).format(v)
}

/** Texto ajeno (nombres de Morningstar) escapado para los tooltips de ECharts, que pintan como HTML lo que devuelve un formatter. */
export const html = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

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

/** Zona del percentil, la misma en toda la web (como el mapa de métricas): mejor cuarto en verde azulado (sube), peor cuarto en coral (baja), en medio neutro. */
export function colorPercentil(p: number | null | undefined): string {
  if (p == null) return 'text-suave'
  if (p >= 75) return 'text-sube'
  if (p < 25) return 'text-baja'
  return 'text-suave'
}
/** Filete de 3 px a la izquierda en la zona del percentil (sube el mejor cuarto, baja el peor); en medio, nada. La celda no lleva fondo. */
export const filetePercentil = (p: number | null | undefined) => (p == null ? '' : p >= 75 ? FILETE_SUBE : p < 25 ? FILETE_BAJA : '')
export const FILETE_SUBE = 'shadow-[inset_3px_0_0_var(--color-sube)]'
export const FILETE_BAJA = 'shadow-[inset_3px_0_0_var(--color-baja)]'
