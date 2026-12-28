/** La nota (0–100) en una caja: azul desde 75, gris desde 50 y teja por debajo. `className` pone el tamaño de la caja y el de la cifra. */
export default function CajaNota({ nota, className = 'h-8 w-9 text-lg' }: { nota: number; className?: string }) {
  const n = Math.round(nota)
  return <span className={`cifra inline-grid rounded-celda shrink-0 place-items-center leading-none ${n >= 75 ? 'bg-tinte-sube' : n >= 50 ? 'bg-segmento' : 'bg-tinte-baja text-baja'} ${className}`}>{n}</span>
}
