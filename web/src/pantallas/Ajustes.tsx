import { useEffect, useState } from 'react'
import { aPesosTipo, BLOQUES, BLOQUES_NOTA, GRUPOS_PESOS, NOMBRE_BLOQUE, PESOS_TIPO_DEFECTO, type PesosTipo } from '../calculo/nota'
import type { Estado } from '../App'
import { cifra, fecha } from '../calculo/formato'
import Avisos from '../componentes/Avisos'
import CambiarContrasena from '../componentes/CambiarContrasena'
import FiabilidadNota from '../componentes/FiabilidadNota'
import Fallo from '../componentes/Fallo'
import * as q from '../datos/consultas'
import { guardarFinanzas } from '../datos/finanzas'

const texto = (v: number) => String(v).replace('.', ',')

/** Ajustes, en una página: estado de los datos, umbrales de los avisos con su efecto, si la nota acierta y los pesos del Screener. */
export default function Ajustes({ estado, finanzas, releerRevision }: { estado: Estado; finanzas: string | null; releerRevision: () => Promise<void> }) {
  const [contrasena, setContrasena] = useState(false)
  const [direccion, setDireccion] = useState(false)
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto">Ajustes</h1>
        <button onClick={() => setContrasena(true)} className="boton text-sm">Contraseña</button>
        <button onClick={() => setDireccion(!direccion)} aria-expanded={direccion} className="boton text-sm"><span className="max-sm:hidden">Dirección de</span>Finanzas</button>
      </div>
      {direccion && <DireccionFinanzas key={finanzas} actual={finanzas ?? ''} />}
      <div className="hoja">
      <EstadoDatos estado={estado} />
      <div className="hoja xl:grid-cols-[minmax(0,1fr)_33rem] 2xl:grid-cols-[minmax(0,1fr)_36rem]">
        <Avisos revision={estado.revision} releer={releerRevision} />
        <FiabilidadNota />
      </div>
      <Pesos />
      </div>
      {contrasena && <CambiarContrasena cerrar={() => setContrasena(false)} />}
    </div>
  )
}

/** Con la dirección, el nombre de la cabecera pasa a ser el selector «Finanzas · Fondos». */
function DireccionFinanzas({ actual }: { actual: string }) {
  const [url, setUrl] = useState(actual)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    setOcupado(true)
    setError('')
    try { await guardarFinanzas(url) } catch (x) { setError((x as Error).message) } finally { setOcupado(false) }
  }
  return (
    <form onSubmit={guardar} className="panel space-y-1 px-4.5 py-3">
      <label htmlFor="finanzas" className="text-sm">Dirección de Finanzas</label>
      <div className="flex max-w-xl gap-2">
        <input id="finanzas" value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" placeholder="https://…" aria-describedby="finanzas-nota" aria-invalid={!!error}
          className="min-w-0 flex-1 border border-borde bg-panel px-3 py-1.5 outline-none focus:border-acento" />
        <button disabled={ocupado || url.trim() === actual} className="boton-pri">Guardar</button>
      </div>
      <p id="finanzas-nota" role="status" className={`text-sm ${error ? 'text-baja' : 'text-suave'}`}>{error || 'Pone arriba el paso a Finanzas. Vacía, lo quita.'}</p>
    </form>
  )
}

/** Los perfiles del Screener: pesos por tipo de fondo. Solo cuenta la proporción: al lado de cada peso, lo que es de verdad de la nota. */
function Pesos() {
  const [perfiles, setPerfiles] = useState<q.Perfil[] | null>(null)
  const [error, setError] = useState('')
  const [elegido, setElegido] = useState('')
  const leer = () => q.perfiles().then(setPerfiles).catch((e: Error) => setError(e.message))
  useEffect(() => { leer() }, [])
  const actual = perfiles?.find((p) => p.nombre === elegido) ?? perfiles?.find((p) => p.nombre === 'Por defecto') ?? perfiles?.[0]
  return (
    <section className="panel min-w-0 px-4.5 py-3 max-sm:px-3">
      {error ? <Fallo>No se han podido leer los pesos: {error}</Fallo>
        : !perfiles ? <p className="text-suave">Cargando los pesos…</p>
        : !actual ? <p className="text-suave">No hay pesos guardados: guárdalos desde el Screener.</p>
        : perfiles.map((p) => ( // todos montados: al cambiar de perfil no se pierde lo que se estaba escribiendo
          <div key={`${p.id}${JSON.stringify(p.pesos)}`} hidden={p !== actual}>
            <EditorPerfil p={p} hecho={leer}>
              {perfiles.length === 1 ? <span className="text-sm text-suave">«{p.nombre}»</span> : (
                <div role="group" aria-label="Perfil" className="casillas">{perfiles.map((x) => <button key={x.id} onClick={() => setElegido(x.nombre)} aria-pressed={x === actual} className="pestana">{x.nombre}</button>)}</div>)}
            </EditorPerfil>
          </div>
        ))}
    </section>
  )
}

function EditorPerfil({ p, hecho, children }: { p: q.Perfil; hecho: () => void; children: React.ReactNode }) {
  const [pesos, setPesos] = useState<PesosTipo>(() => aPesosTipo(p.pesos))
  const [error, setError] = useState('')
  const falla = (e: Error) => setError(e.message)
  const cambiado = JSON.stringify(pesos) !== JSON.stringify(aPesosTipo(p.pesos))
  const deFabrica = GRUPOS_PESOS.every((g) => BLOQUES.every((b) => pesos[g][b] === PESOS_TIPO_DEFECTO[g][b]))
  const guardar = () => { setError(''); q.guardarPerfil({ nombre: p.nombre, pesos, filtros: p.filtros, modo: p.modo }).then(hecho).catch(falla) }
  const borrar = () => confirm(`¿Borrar el perfil «${p.nombre}»?`) && q.borrarPerfil(p.id).then(hecho).catch(falla)
  const pon = (g: (typeof GRUPOS_PESOS)[number], b: (typeof BLOQUES)[number], t: string) => {
    const v = Number(t.replace(',', '.'))
    if (t.trim() !== '' && isFinite(v) && v >= 0) setPesos((x) => ({ ...x, [g]: { ...x[g], [b]: v } }))
  }
  const suma = (g: (typeof GRUPOS_PESOS)[number]) => BLOQUES.reduce((s, b) => s + pesos[g][b], 0)
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-lg">Pesos del Screener</h2>
        {children}
        <span className="text-xs text-suave">Cuenta la proporción (el %). Los avisos y la nota guardada usan siempre los de fábrica.</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {p.nombre !== 'Por defecto' && <button onClick={borrar} className="boton text-sm">Borrar perfil</button>}
          <button onClick={() => setPesos(PESOS_TIPO_DEFECTO)} disabled={deFabrica} className="boton text-sm">Pesos de fábrica</button>
          <button onClick={guardar} disabled={!cambiado} className="boton-pri text-sm">Guardar</button>
        </div>
      </div>
      {error && <p role="alert" className="mt-1 text-sm text-baja">No se ha podido guardar: {error}</p>}
      <div className="relative mt-1 overflow-x-auto">
        <table className="w-full min-w-[46rem] table-fixed text-right tabular">
          <colgroup><col className="w-[10.5rem] max-sm:w-[8rem]" /></colgroup>
          <thead className="text-xs text-suave">
            <tr className="border-b border-borde"><th scope="col" className="sticky left-0 z-1 bg-panel py-1 text-left font-normal">Bloque</th>{GRUPOS_PESOS.map((g) => <th key={g} scope="col" className="font-normal first-letter:uppercase">{g}</th>)}</tr>
          </thead>
          <tbody>
            {/* la TIR no puntúa: su fila sale solo si el perfil le da peso */}
            {BLOQUES_NOTA.filter((b) => b !== 'tir' || GRUPOS_PESOS.some((g) => aPesosTipo(p.pesos)[g].tir > 0)).map((b) => (
              <tr key={b} className="border-b border-borde last:border-0">
                <th scope="row" className="sticky left-0 z-1 bg-panel text-left font-normal max-sm:text-sm">{NOMBRE_BLOQUE[b]}</th>
                {GRUPOS_PESOS.map((g) => {
                  const parte = suma(g) ? pesos[g][b] / suma(g) : 0
                  return (
                    <td key={g} className="py-0.5">
                      <input key={pesos[g][b]} defaultValue={texto(pesos[g][b])} inputMode="decimal" aria-label={`${p.nombre}: peso de ${NOMBRE_BLOQUE[b]} en ${g}`}
                        onBlur={(e) => pon(g, b, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                        className="w-11 border border-gris bg-panel px-1.5 py-0.5 text-right text-sm text-suave outline-none focus:border-foco focus:text-texto" />
                      <span className={`ml-1.5 inline-block w-12 rounded-celda whitespace-nowrap px-1 py-0.5 text-sm ${parte ? 'font-semibold' : 'text-suave'}`}
                        style={{ background: parte ? `color-mix(in srgb, var(--color-cantidad) ${Math.min(45, 5 + parte * 60)}%, var(--color-panel))` : undefined }}>{cifra(parte * 100, 0)} %</span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** Cuándo pasó, en corto: «hoy 08:10», «ayer 19:02», «dom 20 11:18». */
function cuando(ts: string) {
  const d = new Date(ts), dias = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 864e5)
  const dia = dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : dias < 7 ? d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }).replace(',', '') : fecha(ts)
  return `${dia} ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`
}
const mb = (bytes: number) => cifra(bytes / 2 ** 20, 0)
const LIMITE_BASE = 500 // MB del plan gratuito de Supabase

/** Solo lectura: última ejecución de cada tarea con sus alarmas, cuántos fondos hay y lo que ocupa la base. */
function EstadoDatos({ estado: { descargas, base, error } }: { estado: Estado }) {
  const [fondos, setFondos] = useState<{ universo: number; fichas: number } | null>(null)
  const [fallo, setFallo] = useState('')
  useEffect(() => { q.cuentaFondos().then(setFondos).catch((e: Error) => setFallo(e.message)) }, [])
  const mal = (descargas ?? []).filter((t) => t.atrasada || t.alarmas.length)
  return (
    <section aria-label="Estado de los datos" className="panel px-4.5 py-2.5 max-sm:px-3">
      {(error || fallo) && <Fallo>No se ha podido leer el estado: {error || fallo}</Fallo>}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 tabular sm:grid-cols-4 xl:grid-cols-[repeat(5,minmax(0,1fr))_minmax(0,1.3fr)_minmax(0,1.3fr)]">
        {!descargas ? <div className="text-suave">Leyendo…</div> : !descargas.length ? <div className="text-suave">Sin descargas en los últimos 15 días.</div> : descargas.map((t) => (
          <div key={t.tarea}>
            <dt className="text-xs text-suave first-letter:uppercase">{t.tarea}</dt>
            <dd className="whitespace-nowrap">{mal.includes(t) ? <span className="text-baja" title="con alarmas">▲<span className="sr-only"> con alarmas</span></span> : <span title="bien"><i aria-hidden="true" className="inline-block size-2 rounded-full bg-sube" /><span className="sr-only">bien</span></span>} {cuando(t.ts)}</dd>
          </div>
        ))}
        {fondos && <div><dt className="text-xs text-suave">Fondos en el universo</dt><dd className="whitespace-nowrap"><strong>{cifra(fondos.universo, 0)}</strong> <span className="text-suave">de {cifra(fondos.fichas, 0)}</span></dd></div>}
        {base && <div title={`Lo que más ocupa: ${base.tablas.map((t) => `${t.tabla} ${mb(t.bytes)} MB`).join(', ')}`}>
          <dt className="text-xs text-suave">Base de datos</dt>
          <dd className="flex items-center gap-2 whitespace-nowrap"><strong>{mb(base.total)}</strong><span className="text-suave">de {LIMITE_BASE} MB</span>
            <span aria-hidden="true" className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-borde"><span className={`block h-full ${base.total / 2 ** 20 > LIMITE_BASE * 0.8 ? 'bg-baja' : 'bg-texto'}`} style={{ width: `${Math.min(100, (base.total / 2 ** 20 / LIMITE_BASE) * 100)}%` }} /></span></dd>
        </div>}
      </dl>
      {mal.map((t) => <p key={t.tarea} className="mt-1.5 text-sm text-baja"><strong className="font-semibold">{t.tarea[0].toUpperCase() + t.tarea.slice(1)}:</strong> {[...(t.atrasada ? ['atrasada, no ha pasado cuando tocaba'] : []), ...t.alarmas].join('; ')}</p>)}
    </section>
  )
}
