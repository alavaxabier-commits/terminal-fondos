// Qué fondos de las carteras avisarían con unos umbrales dados (Ajustes): las mismas cifras y cortes que `senales` y `novedades`,
// para ver el efecto de un umbral mientras se escribe.
import { novedades, UMBRALES_NOVEDADES, type FondoNovedades, type Novedad } from './novedades'
import type { Medidas, Senal } from './senales'

export type FondoMedido = { fondo: { isin: string; nombre: string; ter: number | null }; senales: Senal[]; medidas: Medidas }
export type Punto = { isin: string; nombre: string; v: number; avisa: boolean }
/** `puntos`: la cifra de cada fondo, primero el más cerca de avisar. `n`: cuántos avisan (con los indexados que se miran frente a su índice). */
export type Aviso = { puntos: Punto[]; n: number }
export type TipoSenal = 'nota' | 'empeora' | 'mejor' | 'caro' | 'redundante' | 'copia'
export type Valores = Record<string, number>

/** Avisa por debajo del umbral (si no, por encima). */
export const porDebajo = (t: TipoSenal) => t === 'nota' || t === 'empeora'
/** Dónde cae el corte de cada señal en la escala de su cifra. */
export const corte = (t: TipoSenal, u: Valores): number => ({ nota: u.nota_baja_percentil, empeora: -u.empeora_puntos, mejor: u.mejor_puntos,
  caro: u.caro_puntos_ter, redundante: u.redundante_correlacion, copia: u.indice_r2 })[t]

export function avisosSenales(fondos: FondoMedido[], u: Valores): Record<TipoSenal, Aviso> {
  // un fondo en varias carteras cuenta una vez, con su correlación más alta
  const unicos = new Map<string, FondoMedido>()
  for (const f of fondos) {
    const x = unicos.get(f.fondo.isin)
    if (!x || (f.medidas.correlacion.v ?? -2) > (x.medidas.correlacion.v ?? -2)) unicos.set(f.fondo.isin, f)
  }
  const de = (t: TipoSenal, valor: (f: FondoMedido) => number | null, frenteAlIndice?: (f: FondoMedido) => boolean): Aviso => {
    const c = corte(t, u), s = porDebajo(t) ? 1 : -1
    const puntos = [...unicos.values()].flatMap((f): Punto[] => {
      const v = frenteAlIndice && f.medidas.sigue ? null : valor(f)
      return v == null ? [] : [{ isin: f.fondo.isin, nombre: f.fondo.nombre, v, avisa: t === 'nota' ? v < c : s * v <= s * c + 1e-9 }]
    }).sort((a, b) => s * (a.v - b.v))
    return { puntos, n: puntos.filter((p) => p.avisa).length + (frenteAlIndice ? [...unicos.values()].filter((f) => f.medidas.sigue && frenteAlIndice(f)).length : 0) }
  }
  return {
    nota: de('nota', (f) => f.medidas.puesto.v, () => false),
    empeora: de('empeora', (f) => f.medidas.cambio.v, (f) => (f.medidas.cambio.parte ?? 0) >= 1),
    mejor: de('mejor', (f) => f.medidas.mejor.v, (f) => f.senales.some((s) => s.tipo === 'Hay algo claramente mejor')),
    caro: de('caro', (f) => f.medidas.ter.v),
    redundante: de('redundante', (f) => f.medidas.correlacion.v),
    copia: de('copia', (f) => (Number(f.fondo.ter ?? 0) >= u.indice_ter ? f.medidas.copia : null)),
  }
}

/** Cuántos fondos tienen cada novedad con esos umbrales (los cambios de gestor, desde `novedad_dias` antes de `hoy`). */
export function avisosNovedades(fondos: FondoNovedades[], u: Valores, hoy: string): Record<Novedad['tipo'], number> {
  const desde = new Date(Date.parse(hoy) - u.novedad_dias * 864e5).toISOString().slice(0, 10)
  const ns = novedades(fondos.map((f) => ({ ...f, cambios: f.cambios.filter((c) => c.fecha >= desde) })), { ...UMBRALES_NOVEDADES, ...u })
  const n = (t: Novedad['tipo']) => new Set(ns.filter((x) => x.tipo === t).map((x) => x.isin)).size
  return { gestor: n('gestor'), patrimonio: n('patrimonio'), salidas: n('salidas'), entradas: n('entradas') }
}
