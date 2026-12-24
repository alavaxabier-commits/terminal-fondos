import { SIN_CARTERA } from '../calculo/jornada'

/** El color de una cartera (`tinta`, de `tintas()`) en un cuadradito, delante de un nombre: de qué cartera es. Gris si no hay ninguna.
 *  Con `nombre`, lo dice también a quien no lo ve. */
export function MiniTarjeta({ tinta = SIN_CARTERA, nombre, className = '' }: { tinta?: string; nombre?: string; className?: string }) {
  return <i {...(nombre ? { role: 'img', title: `En la cartera ${nombre}`, 'aria-label': `En la cartera ${nombre}` } : { 'aria-hidden': true })}
    className={`inline-block h-2.5 w-2.5 shrink-0 rounded-[2px] ${className}`} style={{ background: tinta }} />
}
