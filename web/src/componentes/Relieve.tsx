import { useId, useState } from 'react'
import { cifra, fecha, pct } from '../calculo/formato'
import type { Punto } from '../calculo/series'
import { cercano, marcasFecha, marcasValor, separar } from '../calculo/ejes'
import { TablaLineas } from './TablaLineas'
import { parte } from './TarjetaCartera'

/** Una cartera (o un fondo) en relieve sobre su panel de color, con su referencia en una línea fina, en tanto por uno desde el principio
 *  del periodo. A la derecha, las cifras del último día o del que señala el cursor. `escala` y `cursor` los pone quien enseña varios a la
 *  vez, para que compartan los dos. `finRef`: la cifra de la referencia al final, si se calcula de otra forma (cierres de mes).
 *  `grande`: con rejilla y el botón «Tabla», para no depender del ratón; sin él, sin cifras a la derecha (las da quien lo pone) y con las del cursor junto a su día. `claro`: sobre blanco,
 *  con la línea en su tinta (los fondos). `finAparte`: la cifra final ya la da
 *  quien lo pone, así que a la derecha solo salen las del día que señala el cursor. `className` pone el alto (el mínimo, si es `grande`: llena su panel). */
export default function Relieve({ serie, referencia, tinta, escala, cursor: deFuera, alMover, finRef, grande = false, claro = false, finAparte = false, etiqueta, className }: {
  serie: Punto[]; referencia: Punto[]; tinta: string; escala?: [number, number]; cursor?: string | null; alMover?: (fecha: string | null) => void
  finRef?: number | null; grande?: boolean; claro?: boolean; finAparte?: boolean; etiqueta: string; className: string
}) {
  const degradado = useId()
  const [propio, setPropio] = useState<string | null>(null)
  const [tabla, setTabla] = useState(false)
  const cursor = alMover ? deFuera ?? null : propio, mover = alMover ?? setPropio
  const todos = [...serie, ...referencia].map((p) => p.valor)
  const [mn, mx] = escala ?? [Math.min(0, ...todos), Math.max(0, ...todos)]
  const t = (f: string) => Date.parse(f)
  const t0 = t(serie[0].fecha), t1 = t(serie.at(-1)!.fecha)
  const x = (f: string) => Math.min(1, Math.max(0, (t(f) - t0) / (t1 - t0))) * 100
  const y = (v: number) => 80 - ((v - mn) / (mx - mn || 1)) * (grande ? 68 : 76) // arriba, sitio para la cifra; abajo, para los meses
  const [fondo, relleno, texto, trazo] = claro ? ['var(--color-panel)', `color-mix(in srgb, ${tinta} 24%, var(--color-panel))`, 'var(--color-texto)', tinta]
    : [parte(tinta, 'a'), parte(tinta, 'b'), parte(tinta, 't'), 'currentColor']
  const linea = (s: Punto[]) => 'M' + s.map((p) => `${x(p.fecha).toFixed(2)},${y(p.valor).toFixed(2)}`).join('L')
  const punto = cursor ? cercano(serie, cursor) : serie.at(-1)!
  const ref = referencia.length > 1 ? (cursor ? cercano(referencia, punto.fecha) : referencia.at(-1)!) : null
  const vRef = ref && (cursor == null && finRef != null ? finRef : ref.valor)
  const hueco = grande ? 11 : 9 // en % del alto: el más bajo (`grande`, 132 px) lleva la letra mayor
  const [yp, yr] = separar(y(punto.valor), ref && y(ref.valor), hueco)
  const conFin = !finAparte || cursor != null
  const libre = (v: number) => !conFin || Math.min(Math.abs(y(v) - yp), yr == null ? 99 : Math.abs(y(v) - yr)) > hueco
  const marcas = grande ? marcasValor(mn, mx) : [0]
  const dibujo = (
    <div className={`flex text-xs ${grande ? 'absolute inset-0' : `pr-3 ${className}`}`} aria-label={etiqueta} role="img" style={{ color: texto }}>
      <div className="relative min-w-0 flex-1 cursor-crosshair touch-pan-y" onPointerLeave={() => mover(null)}
        onPointerMove={(e) => {
          const c = e.currentTarget.getBoundingClientRect(), k = Math.min(1, Math.max(0, (e.clientX - c.left) / c.width))
          mover(new Date(t0 + k * (t1 - t0)).toISOString().slice(0, 10))
        }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <linearGradient id={degradado} x2="0" y2="1"><stop stopColor={relleno} /><stop offset="1" stopColor={relleno} stopOpacity="0" /></linearGradient>
          <path d={`${linea(serie)}L100,100L0,100Z`} fill={`url(#${degradado})`} />
          {marcas.map((v) => <line key={v} x1="0" x2="100" y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity={v ? .25 : .55} strokeDasharray={v ? undefined : '2 4'} vectorEffect="non-scaling-stroke" />)}
          {ref && <path d={linea(referencia)} fill="none" stroke="currentColor" strokeOpacity=".6" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
          <path d={linea(serie)} fill="none" stroke={trazo} strokeWidth={2.25} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {cursor && <span className="absolute inset-y-0 w-px bg-current" style={{ left: `${x(punto.fecha)}%` }} />}
        {cursor && <span className="absolute top-0 whitespace-nowrap px-1.5 py-0.5" style={{ background: fondo, ...(x(punto.fecha) < 50 ? { left: `${x(punto.fecha)}%` } : { right: `${100 - x(punto.fecha)}%` }) }}>{fecha(punto.fecha)}{!grande && <><b className="font-extrabold"> {pct(punto.valor)}</b>{ref && ` · ref. ${pct(vRef)}`}</>}</span>}
        <span className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: trazo, left: `${x(punto.fecha)}%`, top: `${y(punto.valor)}%` }} />
        {marcasFecha(serie[0].fecha, serie.at(-1)!.fecha).map(([f, texto], i, xs) => x(f) < 96 && <span key={f} className={`absolute bottom-1 pl-1 ${xs.length > 6 && i % 2 ? 'hidden' : ''}`} style={{ left: `${x(f)}%` }}>{texto}</span>)}
      </div>
      {grande && <div className="relative w-19 shrink-0 whitespace-nowrap">
        {conFin && <b className="absolute left-2.5 -translate-y-1/2 text-sm font-extrabold" style={{ top: `${yp}%` }}>{pct(punto.valor)}</b>}
        {conFin && ref && <span className="absolute left-2.5 -translate-y-1/2" style={{ top: `${yr}%` }}><span className="sr-only">referencia </span>{pct(vRef)}</span>}
        {marcas.filter(libre).map((v) => <span key={v} className="absolute left-2.5 -translate-y-1/2 opacity-85" style={{ top: `${y(v)}%` }}>{v > 0 && '+'}{cifra(v * 100, 0)} %</span>)}
      </div>}
    </div>
  )
  if (!grande) return dibujo
  const enPct = (s: Punto[]) => s.map((p) => ({ fecha: p.fecha, valor: p.valor * 100 }))
  return (
    <div className={`relative grow ${className}`}>
      {tabla ? <div className="absolute inset-0 bg-panel px-4 pb-6 text-texto"><TablaLineas alto="h-full" decimales={1}
        lineas={[{ nombre: 'Ganado, en %', serie: enPct(serie), color: '' }, ...(ref ? [{ nombre: 'Referencia, en %', serie: enPct(referencia), color: '' }] : [])]} /></div> : dibujo}
      <button type="button" onClick={() => setTabla(!tabla)} aria-pressed={tabla} className={`toque absolute! right-3 bottom-1 px-1.5 text-xs hover:underline ${tabla ? 'bg-acento text-sobre-acento' : ''}`}
        style={tabla ? undefined : { color: texto }}>{tabla ? 'Gráfico' : 'Tabla'}</button>
    </div>
  )
}
