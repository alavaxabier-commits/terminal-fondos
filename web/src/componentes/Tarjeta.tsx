/** Bloque de contenido: panel con borde y esquinas y, si lo lleva, título (rótulo) y algo a la derecha. */
export default function Tarjeta({ titulo, extra, children, className = '' }: { titulo?: string; extra?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-md border border-borde bg-panel p-4 ${className}`}>
      {titulo && <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3"><h2 className="rotulo">{titulo}</h2>{extra}</div>}
      {children}
    </section>
  )
}
