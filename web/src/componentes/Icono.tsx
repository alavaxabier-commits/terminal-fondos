/** Los iconos de la web, todos con el mismo trazo. ▲ y ▼ no están aquí: son texto y dicen si algo sube o baja. */
const TRAZOS = {
  cerrar: 'M6 6l12 12M18 6 6 18', deshacer: 'M4 9h10a5.5 5.5 0 0 1 0 11h-3M8 5 4 9l4 4',
  arriba: 'm6 15 6-6 6 6', abajo: 'm6 9 6 6 6-6', izquierda: 'm15 6-6 6 6 6', derecha: 'm9 6 6 6-6 6',
  estrella: 'm12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z',
  luna: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z',
  sol: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  ajustes: 'M3 8h9M18 8h3M3 16h3M12 16h9M15 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM9 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z', // deslizadores: un engranaje a 16 px se confunde con el sol
  salir: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
}

/** Un icono junto a un texto o dentro de un botón, que es quien lleva el nombre. `lleno`, relleno (la estrella de lo que ya se sigue). */
export default function Icono({ n, lleno = false, className = 'size-4' }: { n: keyof typeof TRAZOS; lleno?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`inline-block shrink-0 align-[-0.15em] ${className}`} fill={lleno ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={TRAZOS[n]} />
    </svg>
  )
}
