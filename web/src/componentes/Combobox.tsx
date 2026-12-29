import { useEffect, useId, useRef, useState } from 'react'
import { llano } from '../calculo/ordenes'
import Icono from './Icono'

/** Elegir de una lista larga escribiendo: un botón con lo elegido que abre un campo y la lista filtrada, por encima de todo (los paneles
 *  recortan). ↑↓ mueven, Intro elige; Esc o fuera, cierra. */
export default function Combobox({ opciones, valor, elegir, etiqueta, texto, disabled, className = '' }: {
  opciones: { id: string; nombre: string }[]; valor?: string; elegir: (id: string) => void; etiqueta: string; texto: string; disabled?: boolean; className?: string
}) {
  const id = useId()
  const boton = useRef<HTMLButtonElement>(null), caja = useRef<HTMLDivElement>(null), campo = useRef<HTMLInputElement>(null), lista = useRef<HTMLUListElement>(null)
  const [abierto, setAbierto] = useState(false)
  const [busca, setBusca] = useState('')
  const [activa, setActiva] = useState(0)
  const filas = opciones.filter((o) => llano(o.nombre).includes(llano(busca)))
  const i = Math.min(activa, filas.length - 1)
  useEffect(() => { if (abierto) lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [abierto, i])

  const alAbrir = (e: React.ToggleEvent<HTMLDivElement>) => {
    const abre = e.newState === 'open'
    setAbierto(abre)
    if (!abre) return
    setBusca('')
    setActiva(Math.max(0, opciones.findIndex((o) => o.id === valor)))
    // bajo el botón, sin salirse de la pantalla (20 rem de ancho y, como mucho, 20 de alto)
    const b = boton.current!.getBoundingClientRect(), s = caja.current!.style, rem = 16
    s.left = `${Math.max(rem, Math.min(b.left, innerWidth - 21 * rem))}px`
    s.top = `${Math.max(rem, Math.min(b.bottom + 4, innerHeight - 21 * rem))}px`
  }
  const pon = (o: string) => { caja.current!.hidePopover(); boton.current!.focus(); elegir(o) }

  return (
    <>
      <button ref={boton} type="button" popoverTarget={id} disabled={disabled} aria-haspopup="dialog" aria-label={`${etiqueta}: ${texto}`} title={texto} className={`dedo inline-flex items-center gap-1 text-left ${className}`}>
        <span className="min-w-0 flex-1 truncate">{texto}</span><Icono n="abajo" className="size-3.5 shrink-0" />
      </button>
      <div ref={caja} id={id} popover="auto" role="dialog" aria-label={etiqueta} onBeforeToggle={alAbrir} onToggle={(e) => { if (e.newState === 'open') campo.current?.focus() }}
        className="flota panel fixed right-auto bottom-auto w-80 max-w-[calc(100vw-2rem)] p-1.5 text-sm font-normal text-texto">
        {abierto && <>
          <input ref={campo} value={busca} onChange={(e) => { setBusca(e.target.value); setActiva(0) }} placeholder="Escribe para filtrar" aria-label={`Buscar: ${etiqueta}`}
            role="combobox" aria-expanded="true" aria-controls={`${id}-lista`} aria-activedescendant={filas[i] ? `${id}-${i}` : undefined} autoComplete="off"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setActiva(Math.max(0, Math.min(filas.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))) }
              if (e.key === 'Enter' && filas[i]) { e.preventDefault(); pon(filas[i].id) }
            }}
            className="min-h-9 w-full border border-gris bg-panel px-3 outline-none focus:border-foco" />
          <ul ref={lista} id={`${id}-lista`} role="listbox" aria-label={etiqueta} className="mt-1 max-h-64 overflow-y-auto overscroll-contain">
            {filas.map((o, k) => (
              <li key={o.id} id={`${id}-${k}`} role="option" aria-selected={k === i} onMouseDown={(e) => e.preventDefault()} onClick={() => pon(o.id)} onMouseMove={() => k !== i && setActiva(k)}
                className={`flex min-h-8 cursor-pointer items-center gap-2 rounded-control px-3 py-1 pointer-coarse:min-h-11 ${k === i ? 'bg-borde' : ''} ${o.id === valor ? 'font-semibold' : ''}`}>{o.nombre}</li>
            ))}
          </ul>
          {!filas.length && <p role="status" className="px-3 py-2 text-suave">Ninguno contiene «{busca}».</p>}
        </>}
      </div>
    </>
  )
}
