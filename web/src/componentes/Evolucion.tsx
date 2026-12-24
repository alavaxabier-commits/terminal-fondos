import { useState } from 'react'
import { cifra, fecha, pct } from '../calculo/formato'
import type { Punto } from '../calculo/series'
import { cercano, marcasFecha, marcasValor, separar } from '../calculo/ejes'
import { TablaLineas } from './Grafico'

/** Cómo ha ido una cartera (o un fondo), con el color de su cartera, y su referencia en una línea fina gris, en tanto por uno desde el
 *  principio del periodo, con el eje a la derecha y los meses debajo. `escala` y `cursor` los pone quien enseña varios a la vez, para que
 *  compartan los dos. `finRef`: la cifra de la referencia al final, si se calcula de otra forma (cierres de mes). `grande`: con las cifras
 *  del último día (o del que señala el cursor) en el eje y el botón «Tabla», para no depender del ratón; sin él, las del cursor, junto a su
 *  día. `className` pone el alto (el mínimo, si es `grande`: llena su bloque). */
export default function Evolucion({ serie, referencia, tinta, escala, cursor: deFuera, alMover, finRef, grande = false, etiqueta, className }: {
  serie: Punto[]; referencia: Punto[]; tinta: string; escala?: [number, number]; cursor?: string | null; alMover?: (fecha: string | null) => void
  finRef?: number | null; grande?: boolean; etiqueta: string; className: string
}) {
  const [propio, setPropio] = useState<string | null>(null)
  const [tabla, setTabla] = useState(false)
  const cursor = alMover ? deFuera ?? null : propio, mover = alMover ?? setPropio
  const todos = [...serie, ...referencia].map((p) => p.valor)
  const [mn, mx] = escala ?? [Math.min(0, ...todos), Math.max(0, ...todos)]
  const t = (f: string) => Date.parse(f)
  const t0 = t(serie[0].fecha), t1 = t(serie.at(-1)!.fecha)
  const x = (f: string) => Math.min(1, Math.max(0, (t(f) - t0) / (t1 - t0))) * 100
  const y = (v: number) => 96 - ((v - mn) / (mx - mn || 1)) * 92
  const linea = (s: Punto[]) => 'M' + s.map((p) => `${x(p.fecha).toFixed(2)},${y(p.valor).toFixed(2)}`).join('L')
  const punto = cursor ? cercano(serie, cursor) : serie.at(-1)!
  const ref = referencia.length > 1 ? (cursor ? cercano(referencia, punto.fecha) : referencia.at(-1)!) : null
  const vRef = ref && (cursor == null && finRef != null ? finRef : ref.valor)
  const hueco = 8
  const [yp, yr] = separar(y(punto.valor), ref && y(ref.valor), hueco)
  const libre = (v: number) => !grande || Math.min(Math.abs(y(v) - yp), yr == null ? 99 : Math.abs(y(v) - yr)) > hueco
  const marcas = marcasValor(mn, mx)
  const dibujo = (
    <div className={`flex flex-col text-xs text-suave ${grande ? 'absolute inset-0' : className}`} aria-label={etiqueta} role="img">
      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1 cursor-crosshair touch-pan-y" onPointerLeave={() => mover(null)}
          onPointerMove={(e) => {
            const c = e.currentTarget.getBoundingClientRect(), k = Math.min(1, Math.max(0, (e.clientX - c.left) / c.width))
            mover(new Date(t0 + k * (t1 - t0)).toISOString().slice(0, 10))
          }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            {marcas.map((v) => <line key={v} x1="0" x2="100" y1={y(v)} y2={y(v)} stroke={`var(--color-${v ? 'borde' : 'regla'})`} vectorEffect="non-scaling-stroke" />)}
            {ref && <path d={linea(referencia)} fill="none" stroke="var(--color-gris)" strokeWidth={1.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
            <path d={linea(serie)} fill="none" stroke={tinta} strokeWidth={2.25} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {cursor && <>
            <span className="absolute inset-y-0 w-px bg-regla" style={{ left: `${x(punto.fecha)}%` }} />
            <span className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${x(punto.fecha)}%`, top: `${y(punto.valor)}%`, background: tinta }} />
            <span className="absolute top-0 bg-panel px-1.5 py-0.5 whitespace-nowrap" style={x(punto.fecha) < 50 ? { left: `${x(punto.fecha)}%` } : { right: `${100 - x(punto.fecha)}%` }}>{fecha(punto.fecha)}{!grande && <><b className="cifra text-texto"> {pct(punto.valor)}</b>{ref && ` · ref. ${pct(vRef)}`}</>}</span>
          </>}
        </div>
        <div className={`relative shrink-0 whitespace-nowrap ${grande ? 'w-17' : 'w-13'}`}>
          {grande && <b className="cifra absolute left-2 -translate-y-1/2 text-sm" style={{ top: `${yp}%`, color: tinta }}>{pct(punto.valor)}</b>}
          {grande && ref && <span className="absolute left-2 -translate-y-1/2 text-sm text-texto" style={{ top: `${yr}%` }}><span className="sr-only">referencia </span>{pct(vRef)}</span>}
          {marcas.filter(libre).map((v) => <span key={v} className="absolute left-2 -translate-y-1/2" style={{ top: `${y(v)}%` }}>{v > 0 && '+'}{cifra(v * 100, 0)} %</span>)}
        </div>
      </div>
      <div className={`relative h-5 ${grande ? 'mr-17' : 'mr-13'}`}>
        {marcasFecha(serie[0].fecha, serie.at(-1)!.fecha).map(([f, texto], i, xs) => x(f) < 96 && <span key={f} className={`absolute bottom-0 ${xs.length > 6 && i % 2 ? (grande ? 'max-sm:hidden' : 'hidden') : ''}`} style={{ left: `${x(f)}%` }}>{texto}</span>)}
      </div>
    </div>
  )
  if (!grande) return dibujo
  const enPct = (s: Punto[]) => s.map((p) => ({ fecha: p.fecha, valor: p.valor * 100 }))
  return (
    <div className={`relative grow ${className}`}>
      {tabla ? <div className="absolute inset-0 pb-6"><TablaLineas alto="h-full" decimales={1}
        lineas={[{ nombre: 'Ganado, en %', serie: enPct(serie), color: '' }, ...(ref ? [{ nombre: 'Referencia, en %', serie: enPct(referencia), color: '' }] : [])]} /></div> : dibujo}
      <button type="button" onClick={() => setTabla(!tabla)} aria-pressed={tabla} className="enlace absolute right-0 bottom-0 text-xs">{tabla ? 'Gráfico' : 'Tabla'}</button>
    </div>
  )
}
