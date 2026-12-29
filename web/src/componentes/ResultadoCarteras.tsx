import { useMemo, useState } from 'react'
import type { Columna } from '../calculo/columnas'
import { extremos } from '../calculo/comparar'
import type { Exposicion } from '../calculo/exposicion'
import { cifra, enAnos, fecha, tinte } from '../calculo/formato'
import { CRISIS, rendimientos, riesgo, semanal } from '../calculo/metricas'
import { base100, haceAnos, inicioComun } from '../calculo/series'
import CompararExposicion from './CompararExposicion'
import CompararMetricas from './CompararMetricas'
import { Selector } from './EnCategoria'
import Grafico from './Grafico'
import { cambio } from './TablaCambio'
import { CabeceraFondos } from './TablaComparar'
import Tarjeta from './Tarjeta'

/** Una fila: el dato de cada cartera, sus decimales y si más es mejor (1), peor (-1) o ni una cosa ni otra (0). */
export type FilaDato = { nombre: string; de: (c: Columna) => number | null | undefined; dec: number; signo: 1 | -1 | 0; ayuda?: string }

const m = (ventana: string, k: string, por = 100) => (c: Columna) => { const v = c.calc?.metricas[ventana]?.[k]; return v == null ? null : v * por }
const activo = (n: string) => (c: Columna) => (c.x ? c.x.activos.find(([k]) => k === n)?.[1] ?? 0 : null)
// con menos de un 5 % en acciones o en bonos, su media no dice nada de la cartera (igual que en Exposición)
const estad = (parte: string, de: (x: Exposicion) => [string, number | null, string][], n: string) => (c: Columna) => ((activo(parte)(c) ?? 0) >= 5 ? de(c.x!).find(([k]) => k === n)?.[1] : null)
const rv = (x: Exposicion) => x.estadisticasRv, rf = (x: Exposicion) => x.estadisticasRf

export const TER: FilaDato = { nombre: 'TER, %', de: (c) => c.ter, dec: 2, signo: -1 }
/** Lo principal en un plazo: lo que se ve bajo los pesos del simulador. */
export const principales = (v: string): FilaDato[] => [
  { nombre: 'Rentabilidad, % anual', de: m(v, 'rentabilidad'), dec: 1, signo: 1 }, { nombre: 'Volatilidad, %', de: m(v, 'volatilidad'), dec: 1, signo: -1 },
  { nombre: 'Mayor caída, %', de: m(v, 'max_caida'), dec: 1, signo: 1 }, { nombre: 'Sharpe', de: m(v, 'sharpe', 1), dec: 2, signo: 1 }, TER,
]
const plazos = (k: string, por: number, dec: number, signo: 1 | -1, vs: [string, string][]): FilaDato[] => vs.map(([v, nombre]) => ({ nombre, de: m(v, k, por), dec, signo }))
const LARGOS: [string, string][] = [['3a', '3 años'], ['5a', '5 años'], ['10a', '10 años']]
const PASADO: [string, FilaDato[]][] = [
  ['Rentabilidad, % anual', plazos('rentabilidad', 100, 1, 1, [['ytd', 'Este año'], ['1a', '1 año'], ...LARGOS])],
  ['Volatilidad, %', plazos('volatilidad', 100, 1, -1, [['1a', '1 año'], ...LARGOS])],
  ['Mayor caída, %', plazos('max_caida', 100, 1, 1, [['1a', '1 año'], ...LARGOS])],
  ['Sharpe', plazos('sharpe', 1, 2, 1, LARGOS)],
  ['Caída en los malos momentos, %', CRISIS.map(([k, nombre]) => ({ nombre, de: (c) => { const v = c.calc?.crisis[k]?.propia; return v ? v[0] * 100 : null }, dec: 1, signo: 1 }))],
  ['Sus fondos', [
    TER, { nombre: 'Nota media', de: (c) => c.nota, dec: 0, signo: 1 },
    { nombre: 'Correlación media', de: (c) => c.correlacion, dec: 2, signo: -1, ayuda: 'Entre los fondos, a 3 años: cuanto más baja, más diversifica' }]],
]
const DENTRO: [string, FilaDato[]][] = [
  ['En qué invierte, %', [
    { nombre: 'Acciones', de: activo('Acciones'), dec: 1, signo: 0 }, { nombre: 'Bonos', de: activo('Bonos'), dec: 1, signo: 0 }, { nombre: 'Liquidez', de: activo('Liquidez'), dec: 1, signo: 0 }]],
  ['Sus acciones', [
    { nombre: 'PER medio', de: estad('Acciones', rv, 'PER'), dec: 1, signo: 0, ayuda: 'Lo que se paga por cada euro de beneficio esperado (media armónica, como Morningstar)' },
    { nombre: 'Precio / valor contable', de: estad('Acciones', rv, 'Precio / valor contable'), dec: 1, signo: 0 },
    { nombre: 'Dividendo, %', de: estad('Acciones', rv, 'Rentabilidad por dividendo'), dec: 1, signo: 0 }]],
  ['Sus bonos', [
    { nombre: 'TIR, %', de: estad('Bonos', rf, 'TIR'), dec: 1, signo: 0 }, { nombre: 'Duración, años', de: estad('Bonos', rf, 'Duración efectiva'), dec: 1, signo: 0 }]],
]

/** Las celdas de una fila. Con `base`, cada una lleva su diferencia con ella, teñida según mejore o empeore; sin base, la mejor y la peor. */
export function Celdas({ fila: { de, dec, signo }, cols, base, clase }: { fila: FilaDato; cols: Columna[]; base?: Columna | null; clase?: (c: Columna) => string }) {
  const vs = cols.map((c) => de(c) ?? null), b = base ? de(base) ?? null : null
  const { mejor, peor } = base || !signo ? { mejor: null, peor: null } : extremos(vs, signo < 0)
  return cols.map((c, i) => {
    const v = vs[i], d = base && c !== base ? cambio(b, v, dec) : null
    const es = d ? Math.sign(d.d) * signo : v == null ? 0 : v === mejor ? 1 : v === peor ? -1 : 0
    return (
      <td key={c.f.isin} style={tinte(es)} className={`whitespace-nowrap ${clase?.(c) ?? ''} ${v == null || c === base ? 'text-suave' : base || es > 0 ? 'font-bold' : ''}`}>
        {v == null ? '—' : cifra(Number(v.toFixed(dec)) || 0, dec)}{d && <span className="ml-1.5 text-xs font-normal">{d.t}</span>}
        {es !== 0 && <span className="sr-only">, {base ? (es > 0 ? 'mejor' : 'peor') : es > 0 ? 'la mejor' : 'la peor'}</span>}
      </td>
    )
  })
}

function Tabla({ grupos, cols, base }: { grupos: [string, FilaDato[]][]; cols: Columna[]; base?: Columna | null }) {
  const con = grupos.map(([n, fs]) => [n, fs.filter((f) => cols.some((c) => f.de(c) != null))] as const).filter(([, fs]) => fs.length)
  return (
    <div role="group" aria-label="Cifras de cada cartera" tabIndex={0} className="overflow-x-auto">
      <table className="w-full table-fixed text-center text-sm tabular" style={{ minWidth: `${7 + cols.length * (base ? 5 : 3.3)}rem` }}>
        <CabeceraFondos filas={cols} />
        {con.map(([n, fs]) => (
          <tbody key={n}>
            <tr><th scope="rowgroup" colSpan={cols.length + 1} className="pt-2.5 pb-1 text-left text-xs font-normal text-suave">{n}</th></tr>
            {fs.map((f) => <tr key={f.nombre} className="h-7.5 border-t border-borde/60">
              <th scope="row" title={f.ayuda} className="sticky left-0 z-1 bg-panel pr-1 text-left leading-tight font-normal">{f.nombre}</th><Celdas fila={f} cols={cols} base={base} /></tr>)}
          </tbody>
        ))}
      </table>
    </div>
  )
}

/** Lo ganado por cada una desde el mismo día, en el plazo elegido o en todo lo que tienen en común. */
export function LineasCarteras({ cols }: { cols: Columna[] }) {
  const [plazo, setPlazo] = useState('todo')
  const { lineas, corta } = useMemo(() => {
    const con = cols.filter((c) => c.sim.length)
    if (!con.length) return { lineas: [], corta: null }
    const ultima = con.map((c) => c.sim.at(-1)!.fecha).sort()[0]
    const desde = inicioComun(con.map((c) => c.sim), plazo === 'todo' ? '' : haceAnos(ultima, Number(plazo)))
    return {
      lineas: con.map((c) => ({ nombre: c.f.nombre, corto: c.columna, color: c.color, serie: base100(c.sim, desde).map((p) => ({ ...p, valor: p.valor - 100 })) })),
      corta: con.length > 1 && con.some((c) => c.sim[0].fecha < desde) ? con.find((c) => c.sim[0].fecha === desde) ?? null : null, // la que empieza más tarde manda
    }
  }, [cols, plazo])
  return (
    <Tarjeta titulo="Lo ganado, %" extra={<Selector opciones={[['1', '1 año'], ['3', '3 años'], ['5', '5 años'], ['todo', 'Todo']]} valor={plazo} cambiar={setPlazo} etiqueta="Plazo del gráfico" />}>
      {lineas.length ? <><Grafico lineas={lineas} alFinal alto="h-64 sm:h-72" />
        <p className="mt-1 text-xs text-suave">Desde el {fecha(lineas[0].serie[0]?.fecha)}{corta && `, cuando empieza ${corta.f.nombre}`}.</p></> : <p className="text-suave">Sin historia para dibujarlas.</p>}
    </Tarjeta>
  )
}

export const PESTANAS_RESULTADO = ['resumen', 'métricas', 'exposición'] as const
export const PLAZOS_RESULTADO = [1, 3, 5, 10].map((n) => [String(n), enAnos(n)] as const)

/** Varias carteras lado a lado. `base`: aquella con la que se comparan las demás; sin ella, se señalan la mejor y la peor. */
export default function ResultadoCarteras({ cols, base, pestana, rango, conLineas = true }: {
  cols: Columna[]; base?: Columna | null; pestana: (typeof PESTANAS_RESULTADO)[number]; rango: number; conLineas?: boolean
}) {
  const lineas = useMemo(() => {
    const con = cols.filter((c) => c.sim.length)
    const desde = con.length ? inicioComun(con.map((c) => c.sim), haceAnos(con.map((c) => c.sim.at(-1)!.fecha).sort()[0], rango)) : ''
    return con.map((c) => ({ nombre: c.f.nombre, corto: c.columna, color: c.color, serie: base100(c.sim, desde) }))
  }, [cols, rango])
  const series = useMemo(() => cols.filter((c) => c.sim.length).map((c) => ({ nombre: c.f.nombre, corto: c.columna, color: c.color, serie: c.sim })), [cols])
  const corr = useMemo(() => {
    const rs = cols.map((c) => rendimientos(semanal(c.sim)))
    return rs.map((a, i) => rs.map((b, j) => (i === j ? 1 : riesgo([a, b], [1, 1], rango)?.matriz[0][1] ?? null)))
  }, [cols, rango])
  const parcial = cols.filter((c) => c.x && c.x.cobertura < 99)
  const aviso = parcial.length > 0 && <p className="px-4.5 py-2.5 text-xs text-aviso">Algún fondo no tiene composición: la exposición es de {parcial.map((c) => `el ${cifra(c.x!.cobertura, 0)} % de ${c.columna}`).join(' y ')}.</p>

  if (pestana === 'métricas') return <><CompararMetricas filas={cols} lineas={lineas} series={series} rango={rango} />
    <p className="px-4.5 py-2.5 text-xs text-suave">Lo que se mide frente a una referencia, cada cartera con la suya.</p></>
  if (pestana === 'exposición') return <>{aviso}<CompararExposicion fondos={cols} corr={corr} rango={rango} /></>
  return (
    <>
      <div className="hoja xl:grid-cols-2">
        <Tarjeta titulo="Cómo le ha ido y qué cuesta">
          <Tabla grupos={PASADO} cols={cols} base={base} />
          <p className="mt-2 text-xs text-suave">«—»: no tiene historia para ese plazo.{base && ` En pequeño, la diferencia con ${base.columna}.`}</p>
        </Tarjeta>
        <div className="hoja grid-rows-[auto_1fr]">
          {conLineas && <LineasCarteras cols={cols} />}
          <Tarjeta titulo="Qué lleva dentro"><Tabla grupos={DENTRO} cols={cols} base={base} /></Tarjeta>
        </div>
      </div>
      {aviso}
    </>
  )
}
