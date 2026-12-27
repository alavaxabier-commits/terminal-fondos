/** La nota (0–100) en una caja, de color más fuerte cuanto más alta; en teja por debajo de 50. `className` pone el tamaño de la caja y el de la cifra. */
export default function CajaNota({ nota, className = 'h-8 w-9 text-lg' }: { nota: number; className?: string }) {
  const n = Math.round(nota)
  return <span className={`cifra inline-grid rounded-celda shrink-0 place-items-center leading-none ${n >= 90 ? 'bg-nota1' : n >= 75 ? 'bg-nota2' : n >= 50 ? 'bg-nota3' : 'bg-nota4 text-baja'} ${className}`}>{n}</span>
}
