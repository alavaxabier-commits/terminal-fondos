/** La nota (0–100) dentro de un anillo que se llena con ella. `className` pone el tamaño, el grosor del anillo (padding) y el de la cifra; `color`, una tinta. */
export default function AnilloNota({ nota, color = 'var(--color-acento)', className = 'h-11 w-11 p-1 text-lg' }: { nota: number; color?: string; className?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-full ${className}`} style={{ background: `conic-gradient(${color} ${nota}%, var(--color-segmento) 0)` }}>
      <span className="cifra grid h-full w-full place-items-center rounded-full bg-panel text-texto">{Math.round(nota)}</span>
    </span>
  )
}
