import { useEffect, useRef } from 'react'
import Icono from './Icono'
import Toast from './Toast'

/** En el móvil, el detalle de lo que se toca en una lista: sube desde abajo y la lista se queda donde estaba. Es un `dialog` modal: Esc, tocar
 *  fuera o el aspa lo cierran y el foco vuelve a la fila. `rotulo`, lo que es; `etiqueta`, de qué fondo (al cambiar, vuelve arriba). */
export default function PanelInferior({ rotulo, etiqueta, cerrar, children }: { rotulo: string; etiqueta: string; cerrar: () => void; children: React.ReactNode }) {
  const caja = useRef<HTMLDialogElement>(null)
  useEffect(() => { caja.current!.showModal(); caja.current!.focus() }, []) // el foco, al panel y no a su aspa
  useEffect(() => { caja.current!.scrollTop = 0 }, [etiqueta])
  return (
    <dialog ref={caja} tabIndex={-1} aria-label={etiqueta} onClose={cerrar} onClick={(e) => e.target === e.currentTarget && caja.current!.close()}
      className="sube-panel flota panel fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-b-none text-texto outline-none backdrop:bg-fondo/80">
      <div className="sticky top-0 z-2 flex items-center justify-between border-b border-borde bg-panel pr-1 pl-4">
        <p className="rotulo">{rotulo}</p>
        <button onClick={() => caja.current!.close()} aria-label="Cerrar" className="dedo grid min-h-11 min-w-11 place-items-center text-suave hover:text-texto"><Icono n="cerrar" /></button>
      </div>
      <div className="pb-[env(safe-area-inset-bottom)]">{children}</div>
      {/* con el panel abierto, lo de fuera no se puede tocar: el aviso, también aquí dentro */}
      <Toast />
    </dialog>
  )
}
