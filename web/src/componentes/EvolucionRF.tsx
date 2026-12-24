import { cifra, fecha } from '../calculo/formato'
import type { HistorialRf } from '../datos/consultas'
import Grafico from './Grafico'
import Tarjeta from './Tarjeta'

const MAGNITUDES = [['tir', 'TIR', '%', 2], ['duracion', 'Duración', 'años', 1]] as const

/** TIR y duración de cada cartera publicada: con 2 fechas, una frase; desde 3, un gráfico por magnitud (no comparten unidad). */
export default function EvolucionRF({ historial, color }: { historial: HistorialRf[]; color: string }) {
  const con = MAGNITUDES.map(([clave, nombre, unidad, dec]) => ({
    nombre, unidad, dec, serie: historial.flatMap((h) => (h[clave] == null ? [] : [{ fecha: h.fecha, valor: h[clave] }])),
  })).filter((m) => m.serie.length > 1)
  if (!con.length) return null
  return (
    <Tarjeta titulo="Evolución de la renta fija" extra={<span className="text-xs text-suave">un dato por cartera publicada, más o menos al mes</span>}>
      <div className={`grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-5 ${con.length > 1 ? '@min-[58rem]:grid-cols-2' : ''}`}>
        {con.map(({ nombre, unidad, dec, serie }) => {
          const [a, z] = [serie[0], serie.at(-1)!]
          return (
            <div key={nombre} className="min-w-0">
              <p className="tabular"><span className="font-medium">{nombre}</span> {cifra(a.valor, dec)} → {cifra(z.valor, dec)} {unidad}
                <span className="block text-xs text-suave">del {fecha(a.fecha)} al {fecha(z.fecha)}</span></p>
              {serie.length > 2 && <Grafico lineas={[{ nombre: `${nombre} (${unidad})`, serie, color }]} alto="h-56" decimales={dec} />}
            </div>
          )
        })}
      </div>
    </Tarjeta>
  )
}
