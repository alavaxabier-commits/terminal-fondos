import { cifra } from '../calculo/formato'
import type { Punto } from '../calculo/series'
import { cercano, marcasFecha, marcasValor } from '../calculo/ejes'

/** Una cartera frente a su referencia (a trazos), en tanto por uno desde el principio del periodo, en la `escala` (mínimo y máximo)
 *  que comparten las líneas que se miran juntas. `className` pone el alto. El cursor (una fecha) lo pone
 *  quien la usa, para que varias líneas señalen el mismo día a la vez. */
export default function LineaTarjeta({ serie, referencia, tinta, escala: [mn, mx], cursor, alMover, etiqueta, className }: {
  serie: Punto[]; referencia: Punto[]; tinta: string; escala: [number, number]; cursor: string | null; alMover: (fecha: string | null) => void; etiqueta: string; className: string
}) {
  const t = (f: string) => Date.parse(f)
  const t0 = t(serie[0].fecha), t1 = t(serie.at(-1)!.fecha)
  const alto = mx - mn || 1
  const x = (f: string) => ((t(f) - t0) / (t1 - t0)) * 100
  const y = (v: number) => 96 - ((v - mn) / alto) * 90
  const linea = (s: Punto[]) => 'M' + s.map((p) => `${x(p.fecha).toFixed(2)},${y(p.valor).toFixed(2)}`).join('L')
  const punto = cursor ? cercano(serie, cursor) : serie.at(-1)!
  const id = `relleno-${tinta.replace(/\W/g, '')}`
  return (
    <div className={`flex text-xs text-suave ${className}`} aria-label={etiqueta} role="img">
      <div className="relative mb-6 w-12 shrink-0">
        {marcasValor(mn, mx).map((v) => <span key={v} className="absolute right-2 -translate-y-1/2 whitespace-nowrap" style={{ top: `${y(v)}%` }}>{v > 0 ? '+' : ''}{cifra(v * 100, 0)} %</span>)}
      </div>
      <div className="relative min-w-0 flex-1 cursor-crosshair touch-pan-y" onPointerLeave={() => alMover(null)}
        onPointerMove={(e) => {
          const c = e.currentTarget.getBoundingClientRect(), k = Math.min(1, Math.max(0, (e.clientX - c.left) / c.width))
          alMover(new Date(t0 + k * (t1 - t0)).toISOString().slice(0, 10))
        }}>
        <div className="absolute inset-x-0 top-0 bottom-6">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="block h-full w-full overflow-visible">
            <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={tinta} stopOpacity=".24" /><stop offset="1" stopColor={tinta} stopOpacity="0" /></linearGradient></defs>
            {marcasValor(mn, mx).map((v) => <line key={v} x1="0" x2="100" y1={y(v)} y2={y(v)} stroke={v ? 'var(--color-borde)' : 'var(--color-regla)'} vectorEffect="non-scaling-stroke" />)}
            <path d={`${linea(serie)}L100,100L0,100Z`} fill={`url(#${id})`} />
            {referencia.length > 1 && <path d={linea(referencia)} fill="none" stroke="var(--color-gris)" strokeWidth={1.75} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />}
            <path d={linea(serie)} fill="none" stroke={tinta} strokeWidth={3} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="absolute inset-y-0 w-px bg-texto" style={{ left: `${x(punto.fecha)}%` }} />
          <span className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel" style={{ left: `${x(punto.fecha)}%`, top: `${y(punto.valor)}%`, background: tinta }} />
        </div>
        {marcasFecha(serie[0].fecha, serie.at(-1)!.fecha).map(([f, texto], i, xs) => <span key={f} className={`absolute bottom-0 -translate-x-1/2 ${xs.length > 6 && i % 2 ? 'max-sm:hidden' : ''}`} style={{ left: `${x(f)}%` }}>{texto}</span>)}
      </div>
    </div>
  )
}
