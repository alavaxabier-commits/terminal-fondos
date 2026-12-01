import { useEffect, useState } from 'react'
import { aPesosTipo, BLOQUES, GRUPOS_PESOS, NOMBRE_BLOQUE, PESOS_TIPO_DEFECTO, type PesosTipo } from '../calculo/nota'
import CambiarContrasena from '../componentes/CambiarContrasena'
import Fallo from '../componentes/Fallo'
import * as q from '../datos/consultas'

// Interruptores de la tabla ajuste (1 sí, 0 no); el resto son números.
const SI_NO = ['solo_myinvestor', 'misma_divisa']
const celda = 'w-16 border border-borde bg-panel px-1 py-1 text-right outline-none focus:border-acento'
const texto = (v: number) => String(v).replace('.', ',')

/** Ajustes: perfiles del screener (pesos por grupo), umbrales de señales y novedades, y la cuenta. */
export default function Ajustes() {
  const [perfiles, setPerfiles] = useState<q.Perfil[] | null>(null)
  const [umbrales, setUmbrales] = useState<Awaited<ReturnType<typeof q.umbrales>> | null>(null)
  const [error, setError] = useState('')
  const [contrasena, setContrasena] = useState(false)
  const falla = (e: Error) => setError(e.message)
  const leerPerfiles = () => q.perfiles().then(setPerfiles).catch(falla)
  const leerUmbrales = () => q.umbrales().then(setUmbrales).catch(falla)
  useEffect(() => { leerPerfiles(); leerUmbrales() }, [])

  const guardarUmbral = (clave: string, t: string) => {
    const v = Number(t.replace(',', '.'))
    if (t.trim() === '' || !isFinite(v)) return
    q.guardarUmbral(clave, v).then(leerUmbrales).catch(falla)
  }
  const grupos: [string, NonNullable<typeof umbrales>][] = umbrales
    ? [['Señales de revisión', umbrales.filter((u) => !u.clave.startsWith('novedad_'))], ['Novedades (Inicio y ficha)', umbrales.filter((u) => u.clave.startsWith('novedad_'))]]
    : []

  return (
    <div className="space-y-8">
      <h1 className="text-3xl! sm:text-4xl!">Ajustes</h1>
      {error && <Fallo>No se ha podido leer o guardar: {error}</Fallo>}

      <section className="space-y-3">
        <h2 className="rotulo">Perfiles del screener</h2>
        <p className="max-w-[75ch] text-[13px] text-suave">
          Peso de cada bloque de la nota por grupo (cada fondo usa el de su tipo de activo; los indexados, el suyo). Solo cuenta la proporción: se reparten sobre la suma.
          «Por defecto» es el que carga el Screener en una pestaña nueva. Los filtros de cada perfil se cambian en el Screener (guardándolo con el mismo nombre).
          La nota guardada de cada semana y las señales usan siempre los pesos fijos del cálculo, no estos.
        </p>
        {!perfiles ? <p className="text-suave">Cargando perfiles…</p>
          : perfiles.length === 0 ? <p className="text-suave">No hay perfiles: guárdalos desde el Screener.</p>
          : perfiles.map((p) => <EditorPerfil key={`${p.id}${JSON.stringify(p.pesos)}`} p={p} hecho={leerPerfiles} falla={falla} />)}
      </section>

      {grupos.map(([titulo, filas]) => (
        <section key={titulo} className="max-w-3xl space-y-2">
          <h2 className="rotulo">{titulo}</h2>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[30rem] tabular">
              <tbody>
                {filas.map((u) => (
                  <tr key={u.clave} className="border-b border-borde/50">
                    <td className="py-1 pr-4">{u.descripcion || u.clave}</td>
                    <td className="w-24 text-right">
                      {SI_NO.includes(u.clave)
                        ? <input type="checkbox" checked={!!u.valor} aria-label={u.descripcion} onChange={(e) => guardarUmbral(u.clave, e.target.checked ? '1' : '0')} className="accent-acento" />
                        : <input key={u.valor} defaultValue={texto(u.valor)} inputMode="decimal" aria-label={u.descripcion || u.clave}
                          onBlur={(e) => e.target.value !== texto(u.valor) && guardarUmbral(u.clave, e.target.value)} className={`${celda} w-20`} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[13px] text-suave">Se guarda al salir del campo.</p>
        </section>
      ))}

      <section className="space-y-2">
        <h2 className="rotulo">Cuenta</h2>
        <button onClick={() => setContrasena(true)} className="boton">Poner o cambiar la contraseña</button>
      </section>
      {contrasena && <CambiarContrasena cerrar={() => setContrasena(false)} />}
    </div>
  )
}

function EditorPerfil({ p, hecho, falla }: { p: q.Perfil; hecho: () => void; falla: (e: Error) => void }) {
  const [pesos, setPesos] = useState<PesosTipo>(() => aPesosTipo(p.pesos))
  const cambiado = JSON.stringify(pesos) !== JSON.stringify(aPesosTipo(p.pesos))
  const guardar = () => q.guardarPerfil({ nombre: p.nombre, pesos, filtros: p.filtros, modo: p.modo }).then(hecho).catch(falla)
  const borrar = () => confirm(`¿Borrar el perfil «${p.nombre}»?`) && q.borrarPerfil(p.id).then(hecho).catch(falla)
  const pon = (g: (typeof GRUPOS_PESOS)[number], b: (typeof BLOQUES)[number], t: string) => {
    const v = Number(t.replace(',', '.'))
    if (isFinite(v) && v >= 0) setPesos((x) => ({ ...x, [g]: { ...x[g], [b]: v } }))
  }
  return (
    <div className="space-y-2 border-t border-borde pt-3">
      <h3 className="text-[17px] font-semibold">{p.nombre}</h3>
      <div className="relative overflow-x-auto">
        <table className="tabular text-[13px] [&_td]:py-0.5 [&_tr>*+*]:pl-2">
          <thead className="rotulo">
            <tr className="text-right"><th className="text-left font-normal">Bloque</th>{GRUPOS_PESOS.map((g) => <th key={g} className="font-normal">{g}</th>)}</tr>
          </thead>
          <tbody>
            {BLOQUES.map((b) => (
              <tr key={b}>
                <td className="whitespace-nowrap">{NOMBRE_BLOQUE[b]}</td>
                {GRUPOS_PESOS.map((g) => (
                  <td key={g} className="text-right">
                    <input key={pesos[g][b]} defaultValue={texto(pesos[g][b])} inputMode="decimal" aria-label={`${p.nombre}: peso de ${NOMBRE_BLOQUE[b]} en ${g}`}
                      onBlur={(e) => pon(g, b, e.target.value)} className={celda} />
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t border-borde text-suave">
              <td>Suma</td>{GRUPOS_PESOS.map((g) => <td key={g} className="pr-1 text-right">{BLOQUES.reduce((s, b) => s + pesos[g][b], 0)}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={guardar} disabled={!cambiado} className="boton-pri">Guardar pesos</button>
        <button onClick={() => setPesos(PESOS_TIPO_DEFECTO)} className="boton">Pesos de fábrica</button>
        {p.nombre !== 'Por defecto' && <button onClick={borrar} className="boton">Borrar perfil</button>}
      </div>
    </div>
  )
}
