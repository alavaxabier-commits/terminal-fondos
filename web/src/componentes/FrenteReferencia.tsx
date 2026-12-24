/** `bien`: si la diferencia es a mejor o a peor; sin él, no se tiñe. */
export type FilaReferencia = { etiqueta: string; v: string; ref: string; dif: string; bien: boolean | null }

/** Una cartera frente a su referencia, cifra a cifra, con lo que las separa. */
export default function FrenteReferencia({ filas }: { filas: FilaReferencia[] }) {
  return (
    <table className="w-full tabular">
      <thead><tr className="text-right text-xs text-suave [&>th]:font-normal"><th><span className="sr-only">Cifra</span></th><th>Cartera</th><th className="pl-3">Ref.</th><th className="pl-3" title="En puntos; el Sharpe, tal cual">Diferencia</th></tr></thead>
      <tbody>
        {filas.map(({ etiqueta, v, ref, dif, bien }) => (
          <tr key={etiqueta} className="text-right whitespace-nowrap">
            <th scope="row" className="py-0.5 text-left text-sm font-normal">{etiqueta}</th>
            <td className="cifra">{v}</td>
            <td className="pl-3 text-sm text-suave">{ref}</td>
            <td className={`cifra pl-3 ${bien == null ? 'text-suave' : bien ? 'text-sube' : 'text-baja'}`}>{dif}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
