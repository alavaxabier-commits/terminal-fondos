import { useMemo, useState } from 'react'
import { repetidas } from '../calculo/comparar'
import { CALIDAD, ESTILOS, exposicion, solapamiento, type Composicion, type Exposicion, type Fila, type FichaExposicion } from '../calculo/exposicion'
import { cifra } from '../calculo/formato'
import { Selector } from './EnCategoria'
import { CabeceraFondos, Raya, type EnColumna } from './TablaComparar'
import Tarjeta from './Tarjeta'

type Fondo = EnColumna & { c: Composicion | null; ficha: FichaExposicion & { duracion_efectiva?: number | null } }
/** Una cartera: su exposición ya calculada y sus posiciones juntas en `c`. */
export type CarteraExpuesta = EnColumna & { c: Composicion | null; x: Exposicion | null; divisas: Fila[] }
/** Una fila de la matriz: null si el fondo no tiene esa parte o no la desglosa. */
type Linea = { nombre: string; valores: (number | null)[]; texto?: (v: number) => string }
type Bloque = { nombre?: string; filas: Linea[] }

const MINIMO = 5 // % en acciones o en bonos para enseñar su reparto: con menos, no dice nada del fondo
const REPETIDAS = 8
/** Las cifras de valoración que da Morningstar y su rótulo. */
const VALORACION = [['PER', 'PER'], ['Precio / valor contable', 'Precio / valor contable'], ['Precio / flujo de caja', 'Precio / flujo de caja'],
  ['Rentabilidad por dividendo', 'Dividendo, %'], ['ROE', 'ROE, %'], ['Crecimiento esperado del beneficio', 'Beneficio, % anual']]
const CALIDADES = Object.values(CALIDAD) // de AAA hacia abajo
const suma = (d: Record<string, number>, ks: string[]) => ks.reduce((s, k) => s + (d[k] ?? 0), 0)

/** Pestaña Exposición del comparador: cuánto pesa cada cosa en cada fondo (o en cada cartera), en matrices al modo del X-Ray, y cuánto se parecen entre sí. */
export default function CompararExposicion({ fondos, corr, rango }: { fondos: (Fondo | CarteraExpuesta)[]; corr: (number | null)[][]; rango: number }) {
  const xs = useMemo(() => fondos.map((d) => ('x' in d ? d.x : d.c?.activos?.neto ? exposicion([{ peso: 100, nombre: d.f.isin, c: d.c, duracion: d.ficha.duracion_efectiva, ficha: d.ficha }]) : null)), [fondos])
  const rep = useMemo(() => repetidas(fondos.map((d) => d.c)).slice(0, REPETIDAS), [fondos])
  const comun = useMemo(() => solapamiento(fondos.map((d) => ({ nombre: d.f.isin, c: d.c }))), [fondos])
  const carteras = fondos.some((d) => 'x' in d)
  const [entera, setEntera] = useState(false) // % de toda la cartera, no de su parte en acciones o en bonos
  const parte = (x: Exposicion | null, k: string) => x?.activos.find(([n]) => n === k)?.[1] ?? 0
  const rv = xs.some((x) => parte(x, 'Acciones') >= MINIMO), rf = xs.some((x) => parte(x, 'Bonos') >= MINIMO)

  /** Filas de un desglose: de más a menos, o en su orden si lo tiene (`orden`). Se quitan las que no llegan al 1 % en ninguno. */
  const lineas = (de: (x: Exposicion) => Fila[], clase: 'Acciones' | 'Bonos' | null, orden = false, peso = (x: Exposicion) => parte(x, clase!)): Linea[] => {
    const ms = xs.map((x) => {
      const f = x && (!clase || parte(x, clase) >= MINIMO) ? de(x) : []
      return f.length ? new Map(entera && clase ? f.map(([n, v]): Fila => [n, (v * peso(x!)) / 100]) : f) : null
    })
    const out = [...new Set(ms.flatMap((m) => [...(m?.keys() ?? [])]))].map((nombre) => ({ nombre, valores: ms.map((m) => (m ? m.get(nombre) ?? 0 : null)) }))
      .filter((l) => l.valores.some((v) => Math.abs(v ?? 0) >= 1))
    return orden ? out : out.sort((a, b) => Math.max(...b.valores.map((v) => v ?? 0)) - Math.max(...a.valores.map((v) => v ?? 0)))
  }
  const dato = (nombre: string, de: (x: Exposicion) => number | null | undefined, clase: 'Acciones' | 'Bonos', texto: (v: number) => string): Linea[] => {
    const valores = xs.map((x) => (x && parte(x, clase) >= MINIMO ? de(x) ?? null : null))
    return valores.some((v) => v != null) ? [{ nombre, valores, texto }] : []
  }
  const activos: Bloque = { nombre: 'Tipo de activo', filas: lineas((x) => x.activos, null) }
  const divisa: Linea[] = [...new Set(fondos.flatMap((d) => ('x' in d ? d.divisas.map(([n]) => n) : [])))]
    .map((nombre) => ({ nombre, valores: fondos.map((d) => ('x' in d && d.x ? d.divisas.find(([n]) => n === nombre)?.[1] ?? 0 : null)) })).filter((l) => l.valores.some((v) => (v ?? 0) >= 1))
  const estadRf = (n: string) => (x: Exposicion) => x.estadisticasRf.find(([k]) => k === n)?.[1]

  if (xs.every((x) => !x)) return <Tarjeta><p className="text-suave">Sin composición todavía: se descarga los domingos.</p></Tarjeta>
  const varios = fondos.length > 1
  return (
    <>
      {carteras && <div className="flex flex-wrap items-center gap-3 px-4.5 py-2.5 text-xs text-suave">Regiones, sectores y calidad, en % de
        <Selector opciones={[['parte', 'sus acciones o bonos'], ['entera', 'toda la cartera']]} valor={entera ? 'entera' : 'parte'} cambiar={(v) => setEntera(v === 'entera')} etiqueta="Sobre qué se mide" /></div>}
      <div className="hoja md:grid-cols-2 xl:grid-cols-3">
        {carteras && <>
          <Matriz titulo="Tipo de activo" de="% de la cartera" filas={fondos} bloques={[{ filas: activos.filas }]} />
          <Matriz titulo="Divisa" de="% de la cartera, estimada" filas={fondos} bloques={[{ filas: divisa }]} />
        </>}
        {rv && <Matriz titulo="Valoración de las acciones" de="media" filas={fondos} bloques={[{ filas: VALORACION.flatMap(([n, t]) => dato(t, (x) => x.estadisticasRv.find(([k]) => k === n)?.[1], 'Acciones', (v) => cifra(v, 1))) }]} />}
        {rv && <>
          <Matriz titulo="Regiones" de={entera ? '% de la cartera' : '% de las acciones'} filas={fondos} bloques={[{ filas: lineas((x) => x.regiones.flatMap((g) => g.filas), 'Acciones') }]} />
          <Matriz titulo="Sectores" de={entera ? '% de la cartera' : '% de las acciones'} filas={fondos} bloques={[{ filas: lineas((x) => x.sectores.flatMap((g) => g.filas), 'Acciones') }]} />
          <Matriz titulo={rf || carteras ? 'Estilo y tamaño' : 'Estilo, tamaño y activos'} de={entera ? '% de la cartera' : rf || carteras ? '% de las acciones' : '%'} filas={fondos} bloques={[
            { nombre: 'Estilo', filas: lineas((x) => (Object.keys(x.estiloRv).length ? ESTILOS.map(([n, ks]): Fila => [n, suma(x.estiloRv, ks)]) : []), 'Acciones', true) },
            { nombre: 'Tamaño de las empresas', filas: [...lineas((x) => x.capitalizacion, 'Acciones', true), ...dato('Media, miles de M€', (x) => x.capitalizacionMedia, 'Acciones', (v) => cifra(v / 1000, v < 10000 ? 1 : 0))] },
            ...(rf || carteras ? [] : [activos])]} />
        </>}
        {rf && <>
          <Matriz titulo="Calidad crediticia" de={entera ? '% de la cartera' : '% de los bonos'} filas={fondos} bloques={[{ filas: lineas((x) => (x.calidad.length ? x.calidad : x.calidadNeta), 'Bonos').sort((a, b) => CALIDADES.indexOf(a.nombre) - CALIDADES.indexOf(b.nombre)) }]} />
          <Matriz titulo="Vencimiento y tipos" de={entera ? '% de la cartera' : '% de los bonos'} filas={fondos} bloques={[{ filas: lineas((x) => x.vencimientos, 'Bonos', true) },
            { nombre: 'Lo que rinde y cuánto le afectan los tipos', filas: [...dato('TIR, %', estadRf('TIR'), 'Bonos', (v) => cifra(v)), ...dato('Duración, años', estadRf('Duración efectiva'), 'Bonos', (v) => cifra(v, 1))] }]} />
          <Matriz titulo={carteras ? 'Quién emite los bonos' : 'Emisores y activos'} de={entera ? '% de la cartera' : carteras ? '% de bonos y liquidez' : '%'} filas={fondos} bloques={[{ nombre: carteras ? undefined : 'Quién emite los bonos', filas: lineas((x) => x.sectoresRf, 'Bonos', false, (x) => parte(x, 'Bonos') + parte(x, 'Liquidez')) }, ...(carteras ? [] : [activos])]} />
        </>}
        {!rv && !rf && !carteras && <Matriz titulo="Tipo de activo" de="%" filas={fondos} bloques={[{ filas: activos.filas }]} />}
        {varios && <>
          <Parejas titulo="Cómo se mueven juntos" de={`correlación a ${rango === 1 ? '1 año' : `${rango} años`}`} filas={fondos}
            valor={(i, j) => { const v = corr[i][j]; return v == null ? null : { fuerza: Math.max(0, v) * 55, texto: cifra(v) } }}
            pie={`Por encima de ${cifra(0.9)}, ${carteras ? 'suben y bajan casi a la vez' : 'es casi el mismo fondo'}.${corr.some((f, i) => f.some((v, j) => i !== j && v == null)) ? ' «—»: menos de un año de historia común.' : ''}`} />
          <Parejas titulo="Cuánto comparten" de="% de cartera igual" filas={fondos}
            valor={(i, j) => { const s = comun.find((x) => [x.a, x.b].includes(fondos[i].f.isin) && [x.a, x.b].includes(fondos[j].f.isin)); return s ? { fuerza: Math.min(55, s.pct * 1.5), texto: `${s.completo ? '' : '≥ '}${cifra(s.pct, 1)}` } : null }}
            pie={comun.some((s) => !s.completo) ? '«≥»: al menos, porque falta alguna posición de uno de los dos.' : 'La suma de lo que coincide en los dos, con el menor de sus pesos.'} />
          <Matriz titulo="Posiciones que repiten" de={`las ${REPETIDAS} mayores, % ${carteras ? 'de la cartera' : 'del fondo'}`} filas={fondos} sinColor
            bloques={[{ filas: rep.map((r) => ({ nombre: r.nombre, valores: r.pesos.map((p, i) => (fondos[i].c?.posiciones?.length ? p : null)) })) }]} vacio="No comparten ninguna posición." />
        </>}
      </div>
      <p className="px-4.5 py-2.5 text-xs text-suave">Según la última cartera de Morningstar. «·»: nada; «—»: no tiene esa parte (menos de un {MINIMO} %) o Morningstar no la desglosa.</p>
    </>
  )
}

const Titulo = ({ titulo, de }: { titulo: string; de: string }) => <h2 className="mb-1 text-lg">{titulo} <span className="text-xs font-normal text-suave">{de}</span></h2>

/** Una fila por cada cosa y una columna por fondo, más oscura cuanto más pesa. */
function Matriz({ titulo, de, filas, bloques, sinColor, vacio = 'Morningstar no lo desglosa.' }: { titulo: string; de: string; filas: EnColumna[]; bloques: Bloque[]; sinColor?: boolean; vacio?: string }) {
  const con = bloques.filter((b) => b.filas.length)
  return (
    <Tarjeta>
      <Titulo titulo={titulo} de={de} />
      {!con.length ? <p className="text-suave">{vacio}</p> : (
        <table className="w-full table-fixed text-center text-sm tabular max-sm:text-xs">
          <CabeceraFondos filas={filas} />
          {con.map((b, i) => (
            <tbody key={b.nombre ?? i}>
              {b.nombre && <tr><th scope="rowgroup" colSpan={filas.length + 1} className={`pb-1 text-left text-xs font-normal text-suave ${i ? 'pt-2.5' : 'pt-1'}`}>{b.nombre}</th></tr>}
              {b.filas.map((l) => {
                const redondos = l.valores.map((v) => (v ?? 0).toFixed(1)), alto = Math.max(...redondos.map(Number)).toFixed(1)
                const mayor = redondos.every((v) => v === alto) ? null : alto // si a la vista son iguales, ninguno destaca
                return (
                  <tr key={l.nombre} className="h-7.5 border-t max-sm:h-6.5 border-borde/60">
                    <th scope="row" className="truncate pr-1 text-left font-normal" title={l.nombre}>{l.nombre}</th>
                    {l.valores.map((v, k) => {
                      const nada = v == null || (!l.texto && Math.abs(v) < 0.05)
                      return <td key={filas[k].f.isin} className={`${nada ? 'text-suave' : !l.texto && !sinColor && v.toFixed(1) === mayor ? 'font-bold' : ''}`}
                        style={nada || l.texto || sinColor ? undefined : { background: `color-mix(in srgb, var(--color-cantidad) ${Math.round(Math.min(50, Math.max(0, v) * 0.6))}%, var(--color-panel))` }}>
                        {v == null ? '—' : l.texto ? l.texto(v) : nada ? <>·<span className="sr-only">0</span></> : cifra(v, 1)}</td>
                    })}
                  </tr>
                )
              })}
            </tbody>
          ))}
        </table>
      )}
    </Tarjeta>
  )
}

/** Cada fondo con cada uno de los demás. */
function Parejas({ titulo, de, filas, valor, pie }: { titulo: string; de: string; filas: EnColumna[]; valor: (i: number, j: number) => { fuerza: number; texto: string } | null; pie: string }) {
  return (
    <Tarjeta>
      <Titulo titulo={titulo} de={de} />
      <table className="w-full table-fixed text-center text-sm tabular max-sm:text-xs">
        <CabeceraFondos filas={filas} />
        <tbody>
          {filas.map((x, i) => (
            <tr key={x.f.isin} className="h-9 border-t border-borde/60">
              <th scope="row" className="text-left font-normal" title={x.f.nombre}><span className="flex items-center gap-2"><Raya color={x.color} /><span className="truncate">{x.columna}</span></span></th>
              {filas.map((y, j) => {
                const v = i === j ? null : valor(i, j)
                return <td key={y.f.isin} title={i === j ? undefined : `${x.f.nombre} · ${y.f.nombre}`} className={`${v ? 'font-semibold' : 'text-suave'}`}
                  style={v ? { background: `color-mix(in srgb, var(--color-cantidad) ${Math.round(v.fuerza)}%, var(--color-panel))` } : undefined}>{v ? v.texto : i === j ? '' : '—'}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-suave">{pie}</p>
    </Tarjeta>
  )
}
