/** Minigráfico de línea, sin ejes: solo la forma de la serie y, si se pasa, la de su referencia a trazos en la misma
 *  escala. `color`: token de estilos.css (acento, sube, baja…) o un var(…) ya hecho (la tinta de una cartera). */
export default function Mini({ valores, referencia = [], color = 'acento', className = 'h-6 w-20' }: { valores: number[]; referencia?: number[]; color?: string; className?: string }) {
  if (valores.length < 2) return <span className={`inline-block ${className}`} />
  const todos = referencia.length > 1 ? valores.concat(referencia) : valores
  const mn = Math.min(...todos), mx = Math.max(...todos), r = mx - mn || 1
  // Margen de 6 arriba y abajo para que el trazo no se corte en los extremos.
  const d = (vs: number[]) => 'M' + vs.map((v, i) => `${((i / (vs.length - 1)) * 100).toFixed(2)},${(94 - ((v - mn) / r) * 88).toFixed(2)}`).join('L')
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className={`block ${className}`} style={{ color: color.startsWith('var(') ? color : `var(--color-${color})` }}>
      {referencia.length > 1 && <path d={d(referencia)} fill="none" stroke="var(--color-gris)" strokeWidth={1.25} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
      <path d={d(valores)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
