import { useEffect, useState } from 'react'
import { cifra, delta, pct } from '../calculo/formato'
import * as q from '../datos/consultas'

const PLAZOS: [number, string][] = [[13, '3 meses'], [26, '6 meses'], [52, '1 año'], [156, '3 años']]
const GRUPOS = ['renta variable', 'renta fija', 'mixto', 'monetario', 'otros', 'indexados']
const QUINTIL = ['', 'La mejor nota', '2.ª', '3.ª', '4.ª', 'La peor nota']
const POCOS = 20 // fondos por quintil y medición: con menos, el % baila mucho
type Origen = q.Fiabilidad['origen']
const mayus = (s: string) => s[0].toUpperCase() + s.slice(1)

/** ¿Acierta la nota? Por tipo de fondo y plazo, cuánto más baten a su referencia los que tenían la mejor nota que los que tenían la
 *  peor; de la casilla elegida, cada quintil. Con el pasado reconstruido y, cuando las haya, con las notas publicadas. */
export default function FiabilidadNota() {
  const [datos, setDatos] = useState<Awaited<ReturnType<typeof q.fiabilidadNota>> | null>(null)
  const [error, setError] = useState('')
  const [[grupo, semanas], elegir] = useState<[string, number]>(['renta variable', 156])
  const [origen, setOrigen] = useState<Origen>('reconstruida')
  useEffect(() => { q.fiabilidadNota().then(setDatos).catch((e: Error) => setError(e.message)) }, [])

  const filas = (datos?.filas ?? []).filter((f) => f.origen === origen && f.fotos > 0 && f.bate != null)
  const de = (g: string, s: number) => filas.filter((f) => f.grupo === g && f.semanas === s).sort((a, b) => a.quintil - b.quintil)
  const publicadas = datos?.filas.some((f) => f.origen === 'publicada' && f.fotos > 0)
  // la primera foto publicada, medida a 3 meses y con dos semanas de margen para que lleguen los precios (MARGEN en fondos/fiabilidad.py)
  const primera = datos?.primeraFoto && new Date(Date.parse(datos.primeraFoto) + 15 * 7 * 864e5).toLocaleDateString('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const casilla = (g: string, s: number) => {
    const xs = de(g, s), a = xs.find((f) => f.quintil === 1), z = xs.find((f) => f.quintil === 5)
    if (!a || !z) return null
    return { d: Math.round(a.bate! - z.bate!), a: a.bate!, z: z.bate!, pocos: Math.min(a.n / a.fotos, z.n / z.fotos) < POCOS }
  }
  const sel = de(grupo, semanas), fotos = Math.max(0, ...sel.map((f) => f.fotos))
  const n = sel.reduce((s, f) => s + f.n, 0), sinDato = sel.reduce((s, f) => s + f.sin_dato, 0)
  // un corte cada mes o cada semestre: a plazos largos se pisan y valen por menos
  const cada = origen === 'publicada' ? 52 / 12 : 26, pruebas = Math.round(((fotos - 1) * cada) / Math.max(semanas, cada) + 1)
  const dec = grupo === 'monetario' ? 2 : 1 // sus diferencias son de centésimas
  const tope = Math.max(50, ...sel.map((f) => f.bate!))
  return (
    <section className="panel min-w-0 px-4.5 py-3 max-sm:px-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-lg">¿Acierta la nota?</h2>
        <span className="text-xs text-suave">% que bate a su referencia: los de mejor nota menos los de peor</span>
        {publicadas && <div role="group" aria-label="Notas" className="casillas ml-auto flex text-xs">
          {([['reconstruida', 'Reconstruida'], ['publicada', 'Publicada']] as const).map(([o, t]) => (
            <button key={o} onClick={() => setOrigen(o)} aria-pressed={origen === o} className="px-2.5 py-1 aria-pressed:bg-acento aria-pressed:text-sobre-acento">{t}</button>))}
        </div>}
      </div>
      {error ? <p className="py-2 text-baja">No se ha podido leer: {error}</p> : !datos ? <p className="py-2 text-suave">Cargando…</p> : !filas.length ? <p className="py-2 text-suave">Aún no hay mediciones.</p> : (
        <>
          <table className="mt-1 w-full table-fixed text-center tabular">
            <colgroup><col className="w-[8.25rem] max-sm:w-[6.25rem]" /></colgroup>
            <thead className="text-xs text-suave"><tr><th scope="col" className="text-left font-normal">Pasados</th>{PLAZOS.map(([s, t]) => <th key={s} scope="col" className="font-normal">{t}</th>)}</tr></thead>
            <tbody>
              {GRUPOS.map((g) => (
                <tr key={g}>
                  <th scope="row" className="text-left font-normal max-sm:text-sm">{mayus(g)}</th>
                  {PLAZOS.map(([s, t]) => {
                    const c = casilla(g, s), on = g === grupo && s === semanas
                    if (!c) return <td key={s} className="h-9 text-suave">—</td>
                    const color = c.pocos || Math.abs(c.d) < 3 ? undefined : `color-mix(in srgb, var(--color-${c.d > 0 ? 'sube' : 'baja'}) ${Math.min(42, 10 + Math.abs(c.d) * 1.3)}%, var(--color-panel))`
                    return (
                      <td key={s} className="p-px">
                        <button onClick={() => elegir([g, s])} aria-pressed={on} style={{ background: color }}
                          aria-label={`${mayus(g)}, ${t}: ${delta(c.d, 0)} puntos (${cifra(c.a, 0)} % con la mejor nota, ${cifra(c.z, 0)} % con la peor)${c.pocos ? ', pocos fondos' : ''}`}
                          className={`h-8.5 w-full whitespace-nowrap ${c.pocos ? 'text-suave' : ''} ${on ? 'outline-2 -outline-offset-2 outline-texto' : 'hover:outline-1 hover:-outline-offset-1 hover:outline-gris'}`}>
                          <span className={c.pocos ? '' : 'font-bold'}>{delta(c.d, 0)}</span> <span className="text-xs opacity-80 max-sm:hidden">{cifra(c.a, 0)}/{cifra(c.z, 0)}</span>
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {!sel.length ? <p className="mt-3 text-sm text-suave">Aún no hay mediciones de {grupo} a {PLAZOS.find(([s]) => s === semanas)![1]}.</p> : <table className="mt-3 w-full text-right tabular">
            <thead className="text-xs text-suave"><tr className="border-b border-borde">
              <th scope="col" className="pb-1 text-left font-normal">{mayus(grupo)}, {PLAZOS.find(([s]) => s === semanas)![1]}</th><th scope="col" className="w-[38%] pb-1 text-left font-normal">Baten a su referencia</th>
              <th scope="col" className="pb-1 pl-2 font-normal" title="El del fondo del medio frente a su referencia">Exceso{semanas > 52 && ' al año'}</th><th scope="col" className="pb-1 pl-2 font-normal" title="Media de la caída máxima en el plazo">Caída</th>
            </tr></thead>
            <tbody>
              {sel.map((f) => (
                <tr key={f.quintil} className="border-b border-borde last:border-0">
                  <th scope="row" className="py-0.5 pr-2 text-left font-normal max-sm:text-sm">{QUINTIL[f.quintil]}</th>
                  <td><span className="flex items-center gap-2"><span aria-hidden="true" className="h-2 bg-texto" style={{ width: `${(f.bate! / tope) * 65}%` }} /><strong>{cifra(f.bate!, 0)} %</strong></span></td>
                  <td className="whitespace-nowrap pl-2">{pct(f.exceso!, dec)}</td><td className="whitespace-nowrap pl-2">{pct(f.caida!, grupo === 'monetario' ? 1 : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>}
          <p className="mt-2 text-xs text-suave">
            {fotos > 0 && <>{fotos} {fotos === 1 ? 'medición' : 'mediciones'}{pruebas < fotos && `, que se solapan y valen por unas ${pruebas}`}{n + sinDato > 0 && sinDato / (n + sinDato) >= 0.05 && `; el ${pct(sinDato / (n + sinDato), 0, false)} de los fondos, sin dato al final`}. </>}
            {origen === 'reconstruida' && 'Pasado reconstruido desde 2019: mejor que lo real, solo con los fondos que siguen vivos y sin Gestor ni Tamaño. '}
            {grupo === 'indexados' && 'Los indexados casi nunca baten a su índice: mira el exceso. '}
            {sel.length > 0 && casilla(grupo, semanas)?.pocos && `Sin color, menos de ${POCOS} fondos por grupo: no saques conclusiones. `}
            {!publicadas && `Con notas publicadas, la primera medida llegará${primera ? ` en ${primera}` : ' a los 3 meses'}.`}
          </p>
        </>
      )}
    </section>
  )
}
