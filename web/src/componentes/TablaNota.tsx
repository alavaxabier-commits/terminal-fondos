import { Fragment, useState } from 'react'
import { cifra } from '../calculo/formato'
import { BLOQUES, NOMBRE_BLOQUE, pesosEfectivos, queMide, type Bloque, type GrupoPesos, type Pesos } from '../calculo/nota'

/** Nombre de un bloque que, al pulsarlo, abre o cierra lo que mide (`queMide`); sin explicación, solo el nombre. */
export function NombreBloque({ k, texto, abierto, alternar, className = '' }: { k: Bloque; texto: string; abierto: boolean; alternar: () => void; className?: string }) {
  if (!texto) return <span className={className}>{NOMBRE_BLOQUE[k]}</span>
  return (
    <button type="button" onClick={alternar} aria-expanded={abierto} title="Qué mide"
      className={`text-left underline decoration-gris decoration-dotted underline-offset-3 hover:text-acento ${className}`}>{NOMBRE_BLOQUE[k]}</button>
  )
}

/** Por qué una nota: puntuación (0–100), peso efectivo y aportación de cada bloque; en aviso, los flojos (< 40). Al pulsar un
 *  bloque, debajo, qué mide y cómo se puntúa. */
export default function TablaNota({ bloques, pesos, nota, grupo }: { bloques: Partial<Record<Bloque, number>>; pesos: Pesos; nota: number; grupo: GrupoPesos }) {
  const w = pesosEfectivos(bloques, pesos)
  const texto = queMide(grupo)
  const [abierto, setAbierto] = useState<Bloque | null>(null)
  return (
    <table className="w-full text-right tabular [&_tr>*+*]:pl-2">
      <thead className="rotulo">
        <tr className="border-b border-regla"><th className="py-0.5 text-left font-normal">Bloque</th><th className="font-normal">Punt.</th><th className="font-normal">Peso</th><th className="font-normal">Pone</th></tr>
      </thead>
      <tbody>
        {BLOQUES.map((k) => (
          <Fragment key={k}>
            <tr className={`border-t border-borde ${w[k] == null ? 'text-suave' : bloques[k]! < 40 ? 'text-aviso' : ''}`}>
              <td className="py-0.5 text-left"><NombreBloque k={k} texto={texto[k]} abierto={abierto === k} alternar={() => setAbierto(abierto === k ? null : k)} /></td>
              <td>{bloques[k] == null ? '—' : Math.round(bloques[k]!)}</td>
              <td>{w[k] == null ? '0 %' : `${cifra(w[k]! * 100, 1)} %`}</td>
              <td>{w[k] == null ? '—' : cifra(w[k]! * bloques[k]!, 1)}</td>
            </tr>
            {abierto === k && <tr><td colSpan={4} className="pb-1.5 text-left text-xs text-suave">{texto[k]}</td></tr>}
          </Fragment>
        ))}
        <tr className="border-t border-borde text-acento"><td className="py-0.5 text-left">Nota</td><td /><td>100 %</td><td>{cifra(nota, 1)}</td></tr>
      </tbody>
    </table>
  )
}
