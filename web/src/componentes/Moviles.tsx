import { useMemo, useState } from 'react'
import { gana, movil, type Punto } from '../calculo/series'
import Grafico from './Grafico'
import Tarjeta from './Tarjeta'

const PLAZOS = [1, 2, 3, 5, 10]

/** Rentabilidad móvil (anualizada, en %) de cada línea al plazo elegido: cómo le ha ido a quien entró en cada fecha y
 *  aguantó ese tiempo. Se calcula con las mismas series que el gráfico de valor; solo salen los plazos para los que la
 *  primera línea tiene historia. `cuenta`: en qué parte de las fechas ha ganado a la segunda línea. */
export default function Moviles({ lineas, inicial = 3, alto = 'h-56 sm:h-72', cuenta = false }: { lineas: { nombre: string; serie: Punto[]; color: string }[]; inicial?: number; alto?: string; cuenta?: boolean }) {
  const [elegido, setElegido] = useState(inicial)
  const plazos = useMemo(() => PLAZOS.filter((n) => movil(lineas[0]?.serie ?? [], n).length > 1), [lineas])
  const anos = plazos.includes(elegido) ? elegido : plazos.at(-1)
  const moviles = useMemo(() => (anos ? lineas.map((l) => ({ ...l, serie: movil(l.serie, anos) })).filter((l) => l.serie.length) : []), [lineas, anos])
  const veces = cuenta && moviles[1] ? gana(moviles[0].serie, moviles[1].serie) : null
  return (
    <Tarjeta titulo="Rentabilidad móvil" extra={plazos.length > 1 && <div role="group" aria-label="Plazo de la rentabilidad móvil" className="pestanas">
      {plazos.map((n) => <button key={n} type="button" onClick={() => setElegido(n)} aria-pressed={anos === n} className="pestana">{n === 1 ? '1 año' : `${n} años`}</button>)}
    </div>}>
      {anos ? <>
        <Grafico lineas={moviles} alto={alto} />
        <p className="mt-2 text-xs text-suave">En cada fecha, la rentabilidad {anos === 1 ? 'del año anterior' : `anual de los ${anos} años anteriores`}, en % y en euros.{veces != null && <> Ha ganado a su referencia en el <strong className="text-texto">{Math.round(veces * 100)} %</strong> de las fechas.</>}</p>
      </> : <p className="text-suave">Hace falta más de un año de historia.</p>}
    </Tarjeta>
  )
}
