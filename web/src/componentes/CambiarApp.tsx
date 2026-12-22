/** Paso entre las dos apps, igual en ambas: sustituye al nombre de la cabecera si se conoce la dirección de Finanzas. */
export default function CambiarApp({ finanzas }: { finanzas: string }) {
  const app = 'flex items-center rounded-sm px-3 text-base'
  return (
    <nav aria-label="Aplicaciones" className="flex h-9 shrink-0 rounded-md bg-segmento p-0.5">
      <a href={finanzas} className={`${app} opacity-75 hover:opacity-100`}>Finanzas</a>
      <a href="#/" aria-current="page" className={`${app} bg-panel font-semibold`}>Fondos</a>
    </nav>
  )
}
