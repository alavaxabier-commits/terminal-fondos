import { SIN_CARTERA } from '../calculo/jornada'

/** El relleno del gráfico de una cartera, de su tinta. */
export const relleno = (tinta: string) => tinta.replace(')', '-b)')

/** El bloque de una cartera (o de un fondo), con el filo de arriba de su color (`tinta`, de `tintas()`); gris si no hay ninguna. */
export default function TarjetaCartera({ tinta = SIN_CARTERA, className = '', children }: { tinta?: string; className?: string; children: React.ReactNode }) {
  return <div className={`-mt-[3px] border-t-[3px] bg-panel ${className}`} style={{ borderColor: tinta }}>{children}</div>
}

/** El mismo color en un cuadrito, delante de un nombre: de qué cartera es. Con `nombre`, lo dice también a quien no lo ve. */
export function MiniTarjeta({ tinta = SIN_CARTERA, nombre, className = '' }: { tinta?: string; nombre?: string; className?: string }) {
  return <i {...(nombre ? { role: 'img', title: `En la cartera ${nombre}`, 'aria-label': `En la cartera ${nombre}` } : { 'aria-hidden': true })}
    className={`inline-block h-3 w-3 shrink-0 ${className}`} style={{ background: tinta }} />
}
