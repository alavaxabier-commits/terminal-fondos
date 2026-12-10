import { BLOQUES, NOMBRE_BLOQUE, queMide, type Bloque, type GrupoPesos } from '../calculo/nota'

/** Qué mide cada bloque de la nota de un fondo (solo los que tiene) y cómo se pasa a 0–100. */
export default function ComoSeCalcula({ grupo, bloques, plazo }: { grupo: GrupoPesos; bloques: Partial<Record<Bloque, number>>; plazo?: string }) {
  const texto = queMide(grupo)
  return (
    <>
      <p className="text-[12px] text-suave">
        Cada bloque puntúa de 0 a 100 (100 es lo mejor) con las métricas {plazo ? `a ${plazo}` : 'a 5 años, o a 3 si no tiene 5'}. La nota es su media con
        los pesos; si a un bloque le falta el dato, su peso se reparte entre los demás.
      </p>
      <dl className="mt-1.5 divide-y divide-borde/50 text-[13px]">
        {BLOQUES.filter((k) => bloques[k] != null).map((k) => (
          <div key={k} className="py-1">
            <dt className="font-medium">{NOMBRE_BLOQUE[k]}</dt>
            <dd className="text-suave">{texto[k]}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
