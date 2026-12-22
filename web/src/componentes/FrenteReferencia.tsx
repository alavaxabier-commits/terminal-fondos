/** Una cartera frente a su referencia, cifra a cifra. */
export default function FrenteReferencia({ filas, className = '' }: { filas: [string, string, string | null][]; className?: string }) {
  return (
    <table className={`w-full tabular ${className}`}>
      <thead><tr className="text-right text-xs text-suave"><th><span className="sr-only">Cifra</span></th><th className="font-normal">Cartera</th><th className="pl-3 font-normal">Ref.</th></tr></thead>
      <tbody>
        {filas.map(([et, v, r]) => (
          <tr key={et} className="text-right">
            <th scope="row" className="py-0.5 text-left text-sm font-normal">{et}</th>
            <td className="cifra whitespace-nowrap">{v}</td>
            <td className="pl-3 text-sm whitespace-nowrap text-suave">{r}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
