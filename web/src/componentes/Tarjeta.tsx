/** Bloque de contenido: un panel (dentro de una `hoja`, una de sus celdas) y, si lo lleva, título y algo a la derecha. */
export default function Tarjeta({ titulo, extra, children, className = '' }: { titulo?: string; extra?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`panel px-4.5 py-4 ${className}`}>
      {titulo && <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3"><h2 className="text-lg">{titulo}</h2>{extra}</div>}
      {children}
    </section>
  )
}
