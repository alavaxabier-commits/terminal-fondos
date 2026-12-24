/** Las cifras clave de una pantalla, en una franja a todo el ancho separadas por filetes; `compacta`: cifra más pequeña y
 *  el pie a su derecha, para que ocupe menos alto. */
export default function Franja({ cifras, compacta = false }: { cifras: { etiqueta: string; valor: string; clase?: string; pie?: React.ReactNode }[]; compacta?: boolean }) {
  return (
    <dl className="grid grid-cols-2 border-y border-borde sm:grid-cols-3 @min-[58rem]:grid-cols-5">
      {cifras.map((c) => (
        <div key={c.etiqueta} className={`${compacta ? 'flex flex-wrap items-baseline gap-x-2 py-2' : 'flex flex-col gap-0.5 py-3'} border-borde @max-[58rem]:border-t @max-[58rem]:first:border-t-0 @min-[58rem]:border-l @min-[58rem]:px-4 @min-[58rem]:first:border-l-0 @min-[58rem]:first:pl-0 max-sm:[&:nth-child(2)]:border-t-0 sm:@max-[58rem]:[&:nth-child(-n+3)]:border-t-0`}>
          <dt className={`text-xs text-suave ${compacta ? 'basis-full' : ''}`}>{c.etiqueta}</dt>
          <dd className={`cifra ${compacta ? 'text-xl' : 'text-2xl'} leading-tight ${c.clase ?? ''}`}>{c.valor}</dd>
          {c.pie != null && <dd className="text-xs text-suave">{c.pie}</dd>}
        </div>
      ))}
    </dl>
  )
}
