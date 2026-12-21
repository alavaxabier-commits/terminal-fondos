import { SIN_CARTERA } from '../calculo/jornada'

/** Tarjeta de color, como la de un banco: el color es el de la cartera (`tinta`, de `tintas()`); gris si no hay ninguna. */
export default function TarjetaCartera({ tinta = SIN_CARTERA, className = '', children }: { tinta?: string; className?: string; children: React.ReactNode }) {
  const parte = (p: string) => tinta.replace(')', `-${p})`)
  return <div className={`rounded-lg ${className}`} style={{ background: `linear-gradient(115deg, ${parte('a')} 45%, ${parte('b')})`, color: parte('t') }}>{children}</div>
}

/** La misma tarjeta en pequeño, delante de un nombre: de qué cartera es. Con `nombre`, lo dice también a quien no la ve. */
export function MiniTarjeta({ tinta = SIN_CARTERA, nombre, className = '' }: { tinta?: string; nombre?: string; className?: string }) {
  return <i {...(nombre ? { role: 'img', title: `En la cartera ${nombre}`, 'aria-label': `En la cartera ${nombre}` } : { 'aria-hidden': true })}
    className={`inline-block h-3 w-[1.125rem] shrink-0 rounded-xs ${className}`} style={{ background: tinta.replace(')', '-a)') }} />
}
