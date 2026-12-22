import { useEffect, useState } from 'react'
import { cifra, num, pct } from '../calculo/formato'
import * as q from '../datos/consultas'

const PLAZOS: [number, string][] = [[13, '3 meses'], [26, '6 meses'], [52, '1 año'], [156, '3 años']]
const GRUPOS = ['todos', 'renta variable', 'renta fija', 'mixto', 'monetario', 'indexados', 'otros']
const QUINTIL = ['', 'El 20 % con mejor nota', 'Siguiente 20 %', 'Los del medio', 'Siguiente 20 %', 'El 20 % con peor nota']
const POCAS = 8 // periodos sin solape
const POCOS = 20 // fondos por quintil y medición: con menos, el % baila mucho

/** ¿Acierta la nota? Cómo les fue después a los fondos según la nota que tenían, con las notas publicadas y con el pasado reconstruido. */
export default function FiabilidadNota() {
  const [datos, setDatos] = useState<Awaited<ReturnType<typeof q.fiabilidadNota>> | null>(null)
  const [error, setError] = useState('')
  const [semanas, setSemanas] = useState(52)
  const [grupo, setGrupo] = useState('todos')
  useEffect(() => { q.fiabilidadNota().then(setDatos).catch((e: Error) => setError(e.message)) }, [])
  // la primera foto publicada, medida a 3 meses y con dos semanas de margen para que lleguen los precios (MARGEN en fondos/fiabilidad.py)
  const primera = datos?.primeraFoto && new Date(Date.parse(datos.primeraFoto) + 15 * 7 * 864e5).toLocaleDateString('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const dec = grupo === 'monetario' ? 2 : 1 // sus diferencias son de centésimas
  const plazo = PLAZOS.find(([s]) => s === semanas)![1]
  const bloque = (origen: q.Fiabilidad['origen'], titulo: string, nota: string, vacio: string) => {
    const filas = datos!.filas.filter((f) => f.origen === origen && f.semanas === semanas && f.grupo === grupo && f.fotos > 0).sort((a, b) => a.quintil - b.quintil)
    const fotos = Math.max(0, ...filas.map((f) => f.fotos)), sinDato = filas.reduce((s, f) => s + f.sin_dato, 0), n = filas.reduce((s, f) => s + f.n, 0)
    // un corte cada mes o cada semestre: a plazos largos se pisan y valen por menos
    const periodos = Math.round(((fotos - 1) * (origen === 'publicada' ? 52 / 12 : 26)) / Math.max(semanas, origen === 'publicada' ? 52 / 12 : 26) + 1)
    const porFoto = (f: q.Fiabilidad) => Math.round(f.n / f.fotos)
    const mejor = filas.find((f) => f.quintil === 1), peor = filas.find((f) => f.quintil === 5)
    return (
      <div className="panel min-w-0 p-5">
        <h3 className="text-base font-semibold">{titulo}</h3>
        <p className="mt-1 text-sm text-suave">{nota}</p>
        {!filas.length ? <p className="mt-4">{vacio}</p> : (
          <>
            {mejor && peor && (Math.min(porFoto(mejor), porFoto(peor)) < POCOS ? <p className="mt-4">Hay muy pocos fondos en este grupo para sacar conclusiones.</p> : <p className="mt-4">
              Con la mejor nota, batió a su referencia el <strong>{cifra(mejor.bate!, 0)} %</strong> de los fondos; con la peor, el <strong>{cifra(peor.bate!, 0)} %</strong>.
              {periodos < POCAS && ` Son pocas pruebas para sacar conclusiones${periodos < fotos ? `: las ${fotos} mediciones se solapan y equivalen a unas ${periodos}` : ''}.`}
            </p>)}
            <table className="mt-3 w-full text-right text-sm tabular [&_tr>*+*]:pl-3">
              <thead><tr className="border-b border-borde align-bottom text-xs text-suave">
                <th scope="col" className="pb-1.5 text-left font-normal">Nota de entonces</th><th scope="col" className="pb-1.5 font-normal">Baten</th>
                <th scope="col" className="pb-1.5 font-normal">Exceso</th><th scope="col" className="pb-1.5 font-normal">Caída</th>
                <th scope="col" className="pb-1.5 font-normal">Fondos</th>
              </tr></thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.quintil} className="border-b border-borde/60">
                    <th scope="row" className="py-1.5 text-left font-normal">{QUINTIL[f.quintil]}</th>
                    <td className="whitespace-nowrap font-semibold">{cifra(f.bate!, 0)} %</td>
                    <td className={`whitespace-nowrap ${Math.abs(f.exceso!) < 0.5 / 10 ** (dec + 2) ? 'text-suave' : f.exceso! > 0 ? 'text-sube' : 'text-baja'}`}>{pct(f.exceso!, dec)}</td>
                    <td className="whitespace-nowrap">{pct(f.caida!, 1)}</td>
                    <td className="text-suave">{num(0).format(porFoto(f))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-suave">Media de {fotos} {fotos === 1 ? 'medición' : 'mediciones'}{sinDato > 0 && `; sin referencia o sin datos al final del plazo, el ${pct(sinDato / (n + sinDato), 1, false)} de los fondos`}.</p>
          </>
        )}
      </div>
    )
  }
  return (
    <section className="space-y-3">
      <div className="mb-1 border-b-2 border-regla pb-1"><h2 className="estrecha text-xl font-semibold leading-tight">¿Acierta la nota?</h2></div>
      <p className="max-w-[75ch] text-sm text-suave">
        Cómo les fue a los fondos después de tener una nota, según su puesto en su categoría. Si la nota sirve, los de arriba baten más a su referencia (su índice, la media de su
        categoría o, en los monetarios, el €STR) y caen menos. Mide la nota con los pesos fijos del cálculo.
      </p>
      {error ? <p className="text-baja">No se ha podido leer: {error}</p> : !datos ? <p className="text-suave">Cargando…</p> : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Plazo después de la nota" className="pestanas">
              {PLAZOS.map(([s, t]) => <button key={s} onClick={() => setSemanas(s)} aria-pressed={semanas === s} className="pestana">{t}</button>)}
            </div>
            <label className="flex items-center gap-2 text-sm">Fondos
              <select value={grupo} onChange={(e) => setGrupo(e.target.value)} className="rounded-sm border border-gris bg-panel px-3 py-1.5 outline-none focus:border-foco">
                {GRUPOS.filter((g) => g === 'todos' || datos.filas.some((f) => f.grupo === g)).map((g) => <option key={g}>{g}</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            {bloque('publicada', 'Con notas publicadas', 'La prueba de verdad: la nota se guardó antes de saber qué pasaría. Una medición por mes.',
              datos.filas.some((f) => f.origen === 'publicada' && f.fotos > 0) ? `Aún no hay notas guardadas hace ${plazo} con fondos de este grupo.`
                : `Todavía no hay ninguna. La primera, a 3 meses, llegará${primera ? ` en ${primera}` : ' cuando haya pasado ese tiempo'}.`)}
            {bloque('reconstruida', 'Reconstrucción del pasado', 'Orientativa, y mejor de lo real: solo tiene fondos que siguen vivos, con la categoría y el índice que tienen hoy, y la nota se diseñó mirando esos mismos años. Va sin Gestor ni Tamaño, que entonces no se guardaban. Dos cortes al año desde 2019.',
              'No hay datos para este plazo y grupo.')}
          </div>
          <p className="max-w-[75ch] text-xs text-suave">
            Baten: % de fondos que superaron a su referencia. Exceso: el del fondo del medio{semanas > 52 ? ', por año' : ''}. Caída: media de la caída máxima en el plazo. Fondos: los de cada medición, de media. Un
            fondo cuya referencia es la media de su categoría lo tiene más fácil que frente a un índice. Los fondos indexados casi nunca baten al suyo: ahí mira el exceso.
          </p>
        </>
      )}
    </section>
  )
}
