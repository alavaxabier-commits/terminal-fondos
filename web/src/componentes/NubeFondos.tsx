import { useEffect, useMemo, useRef, useState } from 'react'
import { cifra } from '../calculo/formato'
import { cuantil, limites, marcas, puntosDe, type Eje, type Mapa } from '../calculo/mapa'
import type { Puntuado } from '../calculo/screener'

/** El color de cada tramo de nota; en la ficha de al lado (`sobre`), la tinta del texto más o menos fuerte. */
const TRAMOS = [[90, 'nota 90 o más', 'var(--color-sube)', 1], [75, '75 a 89', 'color-mix(in srgb, var(--color-sube) 58%, var(--color-panel))', 0.75],
  [50, '50 a 74', 'color-mix(in srgb, var(--color-sube) 26%, var(--color-panel))', 0.45], [0, 'menos de 50', 'color-mix(in srgb, var(--color-baja) 28%, var(--color-panel))', 0.25]] as const
const tramo = (nota: number | null) => TRAMOS.find(([desde]) => nota != null && nota >= desde)

export function LeyendaNube({ notas = true }: { notas?: boolean }) {
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      {notas && TRAMOS.map(([, t, c]) => <span key={t} className="flex items-center gap-1"><i className="inline-block size-2.5 rounded-full" style={{ background: c }} />{t}</span>)}
      <span className="flex items-center gap-1"><i className="inline-block size-2.5 rounded-full border-2 border-texto" />en tus carteras</span>
    </span>
  )
}

/** Un punto por fondo, con las dos cifras del mapa: al pulsar se elige el más cercano. Las líneas de puntos son las medianas de lo
 *  que se ve. `className` pone el alto; `notas`: el color, por la nota; `sobre`: en pequeño, dentro de la ficha de al lado, sin esquinas, medianas ni títulos de los ejes. */
export default function NubeFondos({ filas, mapa, sel, tuyos, elegir, sobre = false, notas = true, className }: {
  filas: Puntuado[]; mapa: Mapa; sel: string | null; tuyos?: { has: (isin: string) => boolean }; elegir: (isin: string) => void; sobre?: boolean; notas?: boolean; className: string
}) {
  const caja = useRef<HTMLDivElement>(null)
  const [[W, H], setTam] = useState([0, 0])
  const [cerca, setCerca] = useState<string | null>(null)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setTam([Math.round(e.contentRect.width), Math.round(e.contentRect.height)]))
    o.observe(caja.current!)
    return () => o.disconnect()
  }, [])
  const ps = useMemo(() => {
    const todos = puntosDe(filas, mapa), el = todos.find((p) => p.f.isin === sel)
    const [x0, x1] = limites(todos.map((p) => p.x), mapa.x, el && [el.x]), [y0, y1] = limites(todos.map((p) => p.y), mapa.y, el && [el.y])
    const IZQ = sobre ? 34 : 54, ABAJO = sobre ? 24 : 44, ALTO = 8, DER = 10
    const px = (v: number) => IZQ + ((v - x0) / (x1 - x0)) * (W - IZQ - DER), py = (v: number) => H - ABAJO - ((v - y0) / (y1 - y0)) * (H - ABAJO - ALTO)
    // los mejores, encima
    const vistos = todos.filter((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1).sort((a, b) => (a.f.nota ?? -1) - (b.f.nota ?? -1)).map((p) => ({ f: p.f, cx: px(p.x), cy: py(p.y) }))
    return { vistos, px, py, IZQ, ABAJO, ALTO, DER, mx: cuantil(todos.map((p) => p.x), 0.5), my: cuantil(todos.map((p) => p.y), 0.5),
      enX: marcas(x0, x1, W < 500 ? 5 : 8), enY: marcas(y0, y1, H < 260 ? 4 : 8) }
  }, [filas, mapa, sel, sobre, W, H])
  const { vistos, px, py, IZQ, ABAJO, ALTO, DER } = ps
  const r = sobre ? 4 : vistos.length < 150 ? 5 : W < 500 ? 2.6 : 3.4

  const masCerca = (e: React.PointerEvent | React.MouseEvent, max: number) => {
    const b = caja.current!.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top
    let mejor: string | null = null, d = max
    for (const p of vistos) { const q = Math.hypot(p.cx - x, p.cy - y); if (q <= d) { d = q; mejor = p.f.isin } }
    return mejor
  }
  const num = (v: number, e: Eje) => cifra(v, Number.isInteger(v) || e.de100 ? 0 : 2)
  const halo = sobre ? {} : { stroke: 'var(--color-panel)', strokeWidth: 4, paintOrder: 'stroke' as const, strokeLinejoin: 'round' as const }
  const relleno = (f: Puntuado) => (sobre ? { fill: 'currentColor', opacity: tramo(f.nota)?.[3] ?? 0.5 } : { fill: notas ? tramo(f.nota)?.[2] ?? 'var(--color-gris)' : TRAMOS[1][2] })
  const nombre = (isin: string | null) => {
    const p = vistos.find((q) => q.f.isin === isin)
    if (!p) return null
    const izq = p.cx > W * 0.55, texto = p.f.nombre.length > 34 ? `${p.f.nombre.slice(0, 33)}…` : p.f.nombre
    return <text x={p.cx + (izq ? -1 : 1) * (r + 9)} y={Math.max(14, p.cy + 4)} textAnchor={izq ? 'end' : 'start'} fontWeight={700} fontSize={13} fill={sobre ? 'currentColor' : 'var(--color-texto)'} {...halo}>{texto}</text>
  }
  const esquina = ([t, lado]: Mapa['bueno'], arriba: boolean) => (
    <text x={lado === 'izq' ? IZQ + 6 : W - DER - 6} y={arriba ? ALTO + 16 : H - ABAJO - 8} textAnchor={lado === 'izq' ? 'start' : 'end'} fontWeight={700} fontSize={13}
      fill={arriba ? 'var(--color-sube)' : 'var(--color-baja)'} {...halo}>{t}</text>
  )

  return (
    <div ref={caja} className={`relative ${className}`}>
      {W > 0 && (vistos.length < 2 ? <p className={`grid h-full place-items-center text-sm ${sobre ? '' : 'text-suave'}`}>No hay bastantes fondos con estos datos.</p> : (
        <svg width={W} height={H} role="img" aria-label={`${mapa.y.texto} y ${mapa.x.texto} de ${vistos.length} fondos`} className="absolute inset-0 cursor-pointer" fontSize={12} fill={sobre ? 'currentColor' : 'var(--color-suave)'}
          onPointerMove={(e) => { if (e.pointerType === 'mouse') setCerca(masCerca(e, 12)) }} onPointerLeave={() => setCerca(null)}
          onClick={(e) => { const i = masCerca(e, 24); if (i) elegir(i) }}>
          {ps.enY.map((v) => <g key={v}>{sobre && <line x1={IZQ} x2={W - DER} y1={py(v)} y2={py(v)} stroke="currentColor" opacity={0.22} />}<text x={IZQ - 6} y={py(v) + 4} textAnchor="end">{num(v, mapa.y)}</text></g>)}
          {ps.enX.map((v) => <text key={v} x={px(v)} y={H - ABAJO + 18} textAnchor="middle">{num(v, mapa.x)}</text>)}
          {!sobre && <>
            <g textAnchor="middle" fontWeight={600} fill="var(--color-texto)">
              <text x={(IZQ + W - DER) / 2} y={H - 6}>{mapa.x.texto[0].toUpperCase() + mapa.x.texto.slice(1)}</text>
              <text transform={`translate(13 ${(ALTO + H - ABAJO) / 2}) rotate(-90)`}>{mapa.y.texto}</text>
            </g>
            <rect x={IZQ} y={ALTO} width={W - IZQ - DER} height={H - ABAJO - ALTO} fill="none" stroke="var(--color-borde)" />
            <g stroke="var(--color-gris)" strokeDasharray="4 4"><line x1={px(ps.mx)} x2={px(ps.mx)} y1={ALTO} y2={H - ABAJO} /><line x1={IZQ} x2={W - DER} y1={py(ps.my)} y2={py(ps.my)} /></g>
          </>}
          {vistos.map(({ f, cx, cy }) => <circle key={f.isin} cx={cx} cy={cy} r={r} {...relleno(f)} {...(!sobre && { stroke: 'var(--color-panel)', strokeWidth: 0.7 })} />)}
          {tuyos && vistos.filter((p) => tuyos.has(p.f.isin)).map(({ f, cx, cy }) => <circle key={f.isin} cx={cx} cy={cy} r={r + 2} {...relleno(f)} stroke={sobre ? 'currentColor' : 'var(--color-texto)'} strokeWidth={2} />)}
          {!sobre && <>{esquina(mapa.bueno, true)}{esquina(mapa.malo, false)}</>}
          {vistos.filter((p) => p.f.isin === sel).map(({ f, cx, cy }) => <g key={f.isin}><circle cx={cx} cy={cy} r={r + 5.5} fill="none" stroke={sobre ? 'currentColor' : 'var(--color-texto)'} strokeWidth={2.5} />{sobre && <circle cx={cx} cy={cy} r={r} fill="currentColor" />}</g>)}
          {!sobre && nombre(sel)}
          {cerca !== sel && nombre(cerca)}
        </svg>
      ))}
    </div>
  )
}
