/** Paso entre las dos apps, igual en ambas: sustituye al nombre de la cabecera si se conoce la dirección de Finanzas. */
export default function CambiarApp({ finanzas }: { finanzas: string }) {
  return (
    <nav aria-label="Aplicaciones" className="flex min-h-9 shrink-0 items-baseline gap-2.5 self-center py-1">
      <a href={finanzas} className="text-lg text-suave hover:text-texto">Finanzas</a>
      <a href="#/" aria-current="page" className="text-xl font-extrabold tracking-tight">Fondos</a>
    </nav>
  )
}
