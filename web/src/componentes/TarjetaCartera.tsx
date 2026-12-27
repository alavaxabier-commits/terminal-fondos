import { SIN_CARTERA } from '../calculo/jornada'

/** Una parte de la tinta de una cartera: `a`, el fondo de su panel; `b`, el relleno de su gráfico; `t`, el texto encima. */
export const parte = (tinta: string, p: 'a' | 'b' | 't') => tinta.replace(')', `-${p})`)

/** Panel de color liso y esquinas redondas: el color es el de la cartera (`tinta`, de `tintas()`); gris si no hay ninguna. `claro`: sobre blanco y con el
 *  color solo en el filo de arriba, para un fondo. */
export default function TarjetaCartera({ tinta = SIN_CARTERA, claro, className = '', children }: { tinta?: string; claro?: boolean; className?: string; children: React.ReactNode }) {
  return <div className={`overflow-hidden rounded-panel ${claro ? 'text-texto ' : ''}${className}`} style={claro ? { background: `linear-gradient(${tinta}, ${tinta}) top / 100% 4px no-repeat, var(--color-panel)` } : { background: parte(tinta, 'a'), color: parte(tinta, 't') }}>{children}</div>
}

/** El mismo color en un cuadrito, delante de un nombre: de qué cartera es. Con `nombre`, lo dice también a quien no lo ve. El
 *  filo, de la tinta de su línea, lo separa del panel en los dos temas. */
export function MiniTarjeta({ tinta = SIN_CARTERA, nombre, className = '' }: { tinta?: string; nombre?: string; className?: string }) {
  return <i {...(nombre ? { role: 'img', title: `En la cartera ${nombre}`, 'aria-label': `En la cartera ${nombre}` } : { 'aria-hidden': true })}
    className={`inline-block h-3 w-3 shrink-0 rounded-[4px] ${className}`} style={{ background: parte(tinta, 'a'), boxShadow: `inset 0 0 0 1.5px ${tinta}` }} />
}
