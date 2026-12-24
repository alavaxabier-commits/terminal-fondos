/** Paso entre las dos apps: sustituye al nombre de la cabecera si se conoce la dirección de Finanzas. */
export default function CambiarApp({ finanzas }: { finanzas: string }) {
  const base = 'rounded-control px-2.5 py-1 text-lg'
  return (
    <nav aria-label="Aplicaciones" className="-ml-2.5 flex min-h-9 shrink-0 items-center gap-1 self-center">
      <a href={finanzas} className={`${base} font-medium text-suave hover:text-texto`}>Finanzas</a>
      <a href="#/" aria-current="page" className={`${base} bg-elegido font-bold text-acento`}>Fondos</a>
    </nav>
  )
}
