/** Bloque de contenido: su título con una línea debajo (y algo a la derecha) y el contenido, sin caja. */
export default function Tarjeta({ titulo, extra, children, className = '' }: { titulo?: string; extra?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 ${className}`}>
      {titulo && <div className="titulo"><h2 className="text-lg">{titulo}</h2>{extra}</div>}
      {children}
    </section>
  )
}
