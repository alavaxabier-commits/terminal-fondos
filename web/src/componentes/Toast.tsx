import { deshacerAviso, pararAviso, soltarAviso, useAviso } from '../datos/aviso'

/** Lo que se acaba de hacer y su «Deshacer», sobre la barra de abajo. La región está siempre, para que el lector de pantalla lo lea al llegar. */
export default function Toast() {
  const a = useAviso()
  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 bottom-22 z-30 flex justify-center md:bottom-12 print:hidden">
      {a && (
        <p onMouseEnter={pararAviso} onMouseLeave={soltarAviso} onFocus={pararAviso} onBlur={soltarAviso}
          className="aparece flota pointer-events-auto flex min-h-11 items-center gap-4 rounded-panel bg-acento px-4 py-1 text-sm text-sobre-acento">
          <span>{a.texto}</span>
          {a.deshacer && <button onClick={deshacerAviso} className="dedo min-h-8 font-semibold underline underline-offset-3">Deshacer</button>}
        </p>
      )}
    </div>
  )
}
