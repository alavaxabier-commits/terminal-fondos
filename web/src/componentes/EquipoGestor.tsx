import { cifra, fecha, pct } from '../calculo/formato'
import { salientes } from '../calculo/novedades'
import { ganadoDesde, type Punto } from '../calculo/series'
import type { CambioGestor, Fondo } from '../datos/consultas'
import Tarjeta from './Tarjeta'

const anos = (desde: string) => (Date.now() - Date.parse(desde)) / (365.25 * 864e5)
const VISIBLES = 5

/** Quién lleva el fondo y qué ha ganado frente a su referencia desde que está el más antiguo del equipo. */
export default function EquipoGestor({ fondo: f, cambios, serie, serieRef, nombreRef }: { fondo: Fondo; cambios: CambioGestor[]; serie: Punto[]; serieRef: Punto[]; nombreRef: string }) {
  const equipo = f.gestores ?? []
  const llegada = equipo.flatMap((g) => g.desde ?? []).sort()[0]
  const x = llegada ? ganadoDesde(serie, serieRef, llegada) : null
  const cifras: [string, number | null, string][] = x ? [
    [`Fondo${x.anual ? ', al año' : ''}`, x.a, ''], [nombreRef, x.b, 'text-suave'],
    ['Diferencia', x.b == null ? null : x.a - x.b, x.b != null && x.a < x.b ? 'text-baja' : 'text-sube'],
  ] : []
  const fila = (g: (typeof equipo)[number]) => (
    <li key={g.nombre} className="flex justify-between gap-4 border-t border-borde/60 py-1.5">
      <span className="min-w-0 truncate font-medium" title={g.nombre}>{g.nombre}</span>
      {g.desde && <span className="tabular shrink-0 text-suave">desde {fecha(g.desde)} · <span className="font-semibold text-texto">{cifra(anos(g.desde), 1)} años</span></span>}
    </li>
  )
  return (
    <Tarjeta titulo="Equipo gestor" extra={x && <span className="text-xs text-suave">{x.desde > llegada && anos(llegada) - anos(x.desde) > 0.1 ? 'desde el primer dato' : 'desde que llegó el más antiguo'}, {fecha(x.desde)}{f.distribucion && ' · sin dividendos'}</span>}>
      {x && (
        <dl className="mb-3 grid grid-cols-3 gap-x-4 sm:flex sm:gap-x-8">
          {cifras.filter(([, v]) => v != null).map(([t, v, color]) => (
            <div key={t} className="min-w-0"><dt className="truncate text-xs text-suave" title={t}>{t}</dt><dd className={`cifra text-xl sm:text-2xl ${color}`}>{pct(v!)}</dd></div>
          ))}
        </dl>
      )}
      {equipo.length ? (
        <div className="text-sm">
          <ul>{equipo.slice(0, VISIBLES).map(fila)}</ul>
          {equipo.length > VISIBLES && <details><summary className="cursor-pointer border-t border-borde/60 py-1.5 text-suave">y {equipo.length - VISIBLES} más</summary><ul>{equipo.slice(VISIBLES).map(fila)}</ul></details>}
        </div>
      ) : <p className="text-sm text-suave">Sin equipo gestor en la ficha de Morningstar.</p>}
      {cambios.length ? (
        <ul className="mt-2 text-xs">
          {cambios.map((c) => (
            <li key={c.fecha}><span className="text-suave">{fecha(c.fecha)}</span> {[c.entran.length && `entra ${c.entran.join(', ')}`, c.salen.length && `sale ${salientes(c)}`].filter(Boolean).join(' · ')}</li>
          ))}
        </ul>
      ) : <p className="mt-2 text-xs text-suave">Sin cambios desde noviembre de 2026, cuando se empezó a registrar.</p>}
    </Tarjeta>
  )
}
