import { useState } from 'react'
import { leerDecimal } from '../calculo/formato'

const escrito = (v: number) => String(v).replace('.', ',')

/** Porcentaje (0–100) con decimales, con coma o con punto. Campo de texto y no `type="number"`: ese se come el separador que no es el del idioma del navegador.
 *  Guarda lo escrito tal cual mientras valga lo mismo que `valor`; ↑ y ↓ suman y restan `paso`. */
export default function CampoNumero({ valor, cambiar, paso, ...resto }: { valor: number; cambiar: (v: number) => void; paso: number }
  & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [texto, setTexto] = useState(escrito(valor))
  return (
    <input {...resto} type="text" inputMode="decimal" autoComplete="off" value={leerDecimal(texto) === valor ? texto : escrito(valor)}
      onChange={(e) => { const v = leerDecimal(e.target.value); if (v != null) { setTexto(e.target.value); cambiar(v) } }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        cambiar(Number(Math.max(0, Math.min(100, valor + (e.key === 'ArrowUp' ? paso : -paso))).toFixed(4)))
      }}
      onBlur={() => setTexto(escrito(valor))} />
  )
}
