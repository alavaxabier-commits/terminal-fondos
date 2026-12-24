/** Una cartera frente a su referencia, cifra a cifra, con su diferencia (`bien`: si es mejor o peor; sin él, no se tiñe). */
export type FilaReferencia = { etiqueta: string; v: string; ref?: string | null; dif?: string | null; bien?: boolean | null; ayuda?: string }
export default function FrenteReferencia({ filas }: { filas: FilaReferencia[] }) {
  return (
    <table className="w-full tabular">
      <thead><tr className="border-b border-regla text-right text-xs text-suave [&>th]:pb-1 [&>th]:font-medium"><th><span className="sr-only">Cifra</span></th><th>Cartera</th><th className="pl-3">Ref.</th><th className="pl-3">Dif.</th></tr></thead>
      <tbody>
        {filas.map(({ etiqueta, v, ref, dif, bien, ayuda }) => (
          <tr key={etiqueta} title={ayuda} className="border-b border-borde text-right whitespace-nowrap">
            <th scope="row" className="py-1.25 text-left font-normal whitespace-normal">{etiqueta}</th>
            <td className="cifra">{v}</td>
            <td className="pl-3 text-suave">{ref}</td>
            <td className={`cifra pl-3 ${bien == null ? 'text-suave' : bien ? 'text-sube' : 'text-baja'}`}>{dif}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
