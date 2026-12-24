import type { Session } from '@supabase/supabase-js'
import { Fragment, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { grupo, SUB_FONDOS } from './calculo/ordenes'
import { estadoDescargas, type Tarea } from './calculo/vigilancia'
import Buscador from './componentes/Buscador'
import CambiarApp from './componentes/CambiarApp'
import LateralCarteras from './componentes/LateralCarteras'
import { escribiendo } from './componentes/teclas'
import { leerTema, ponerTema, type Tema } from './componentes/tema'
import { aRevisar, pendientes } from './calculo/pendientes'
import { rutaCon, useBandeja, vaciarBandeja } from './datos/bandeja'
import { carteras as leerCarteras, nuevaCartera, tamanoBase, vigilancia, type Cartera as FichaCartera } from './datos/consultas'
import { urlFinanzas } from './datos/finanzas'
import { revisar, type Revision as DatosRevision } from './datos/revision'
import { supabase } from './datos/supabase'
import Entrar from './pantallas/Entrar'
import Inicio from './pantallas/Inicio'
import Cargando from './componentes/Cargando'
import { Barrera } from './componentes/Fallo'
// Cada pantalla (y ECharts, que solo usan algunas) se descarga al abrirla: Inicio y la entrada van en el paquete principal.
const Ajustes = lazy(() => import('./pantallas/Ajustes'))
const Cartera = lazy(() => import('./pantallas/Cartera'))
const Comparar = lazy(() => import('./pantallas/Comparar'))
const Ficha = lazy(() => import('./pantallas/Ficha'))
const Revision = lazy(() => import('./pantallas/Revision'))
const Screener = lazy(() => import('./pantallas/Screener'))
const Mercado = lazy(() => import('./pantallas/Mercado'))
const Seguimiento = lazy(() => import('./pantallas/Seguimiento'))
const Simular = lazy(() => import('./pantallas/Simular'))
const Plan = lazy(() => import('./pantallas/Plan'))

/** Ruta mínima por el hash: #/fondo/ISIN, #/cartera/N, #/plan[/N], #/simular/N[/SALE/ENTRA], #/comparar/ISIN,… y las fijas. Sin librería de rutas. */
function useRuta(): string {
  const [ruta, setRuta] = useState(location.hash)
  useEffect(() => {
    const cambia = () => setRuta(location.hash)
    addEventListener('hashchange', cambia)
    return () => removeEventListener('hashchange', cambia)
  }, [])
  return ruta
}

/** Atajos de la especificación: 1 inicio, 2 carteras (la primera), 3 screener, 4 seguimiento, r revisión, c comparador (con el fondo abierto),
 *  m simulador (con la cartera abierta). No actúan mientras se escribe en un campo. */
function useAtajos(ruta: string, primera: string) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (escribiendo(e)) return
      const fondo = ruta.match(/^#\/fondo\/([A-Z0-9]{12})$/)?.[1]
      const cartera = ruta.match(/^#\/cartera\/(\d+)$/)?.[1]
      const destino = ({ '1': '#/', '2': primera, '3': '#/screener', '4': '#/seguimiento', r: '#/revision', c: fondo ? rutaCon(fondo) : '#/comparar', m: cartera && `#/simular/${cartera}` } as Record<string, string | undefined>)[e.key]
      if (destino) location.hash = destino
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [ruta, primera])
}

// Lo que se ve con «?»: los atajos de toda la app.
const ATAJOS: [string, string][] = [
  ['/', 'barra de órdenes: fondo, cartera o pantalla (↑↓ mover, Intro abrir, Esc cerrar)'],
  ['1 · 2 · 3 · 4 · r', 'inicio · carteras · screener · seguimiento · revisión'],
  ['c', 'comparador (con la ficha de un fondo abierta, lo añade)'],
  ['m', 'simulador (con una cartera abierta)'],
  ['a', 'añadir fondos en el comparador (filtros y nota del screener)'],
  ['j / ↓ · k / ↑', 'mover la selección en screener y seguimiento'],
  ['Intro · s · b', 'abrir la ficha · seguir · poner o quitar del comparador'],
  ['← / →', 'pestañas de la ficha y del comparador'],
  ['?', 'esta ayuda (Esc la cierra)'],
]

export type Estado = { descargas: Tarea[] | null; base: Awaited<ReturnType<typeof tamanoBase>>; revision: DatosRevision | null; error: string }

export default function App() {
  const [sesion, setSesion] = useState<Session | null | undefined>(undefined)
  const [estado, setEstado] = useState<Estado>({ descargas: null, base: null, revision: null, error: '' })
  const [ayuda, setAyuda] = useState(false)
  const [tema, setTema] = useState<Tema>(leerTema)
  const ruta = useRuta()
  const bandeja = useBandeja()
  const [carteras, setCarteras] = useState<FichaCartera[]>([])
  const g = grupo(ruta)
  // «Carteras» lleva a la primera; sin carteras, a Revisión
  const primera = carteras.length ? `#/cartera/${carteras[0].id}` : '#/revision'
  useAtajos(ruta, primera)

  // Estado de las descargas, de la base y de las revisiones: una vez por visita, para la barra de estado y para Inicio.
  const usuario = sesion?.user.id
  useEffect(() => {
    if (!usuario) return
    const pon = (x: Partial<Estado>) => setEstado((e) => ({ ...e, ...x }))
    const falla = (e: Error) => pon({ error: e.message })
    vigilancia().then((l) => pon({ descargas: estadoDescargas(l, new Date()) })).catch(falla)
    tamanoBase().then((base) => pon({ base })).catch(falla)
    revisar().then((revision) => pon({ revision })).catch(falla)
  }, [usuario])

  // Al cambiar un umbral en Ajustes; si se cambian varios seguidos, vale la última lectura.
  const vuelta = useRef(0)
  const releerRevision = () => {
    const v = ++vuelta.current
    return revisar().then((revision) => { if (v === vuelta.current) setEstado((e) => ({ ...e, revision })) })
  }

  // Las carteras del menú y del lateral se releen al cambiar de pantalla y al guardar un cambio en alguna (evento «carteras»).
  useEffect(() => {
    if (!usuario) return
    // solo si han cambiado: con la misma lista, el lateral no recalcula nada
    const leer = (e?: Event) => { leerCarteras().then((cs) => setCarteras((a) => (!e && JSON.stringify(a) === JSON.stringify(cs) ? a : cs))).catch(() => setCarteras([])) }
    leer()
    addEventListener('carteras', leer)
    return () => removeEventListener('carteras', leer)
  }, [usuario, ruta])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAyuda(false)
      else if (e.key === '?' && !escribiendo(e)) setAyuda((a) => !a)
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [])

  useEffect(() => {
    // Al volver del enlace del correo, la dirección trae la sesión en el hash (#access_token=…): se limpia.
    const limpiar = () => {
      if (/access_token|error_description/.test(location.hash)) history.replaceState(null, '', location.pathname + '#/')
    }
    supabase.auth.getSession().then(({ data }) => { setSesion(data.session); limpiar() })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { setSesion(s); limpiar() })
    return () => data.subscription.unsubscribe()
  }, [])

  if (sesion === undefined) return <p className="p-6 text-suave">Cargando…</p>
  if (!sesion) return <Entrar />

  const finanzas = urlFinanzas(sesion.user.user_metadata.finanzas_url)
  const fondo = ruta.match(/^#\/fondo\/([A-Z0-9]{12})$/)?.[1]
  const cartera = ruta.match(/^#\/cartera\/(\d+)$/)?.[1]
  const plan = ruta.match(/^#\/plan(?:\/(\d+))?$/)
  const simular = ruta.match(/^#\/simular\/(\d+)(?:\/([A-Z0-9]{12})\/([A-Z0-9]{12}))?$/)
  const comparar = ruta.match(/^#\/comparar(?:\/([A-Z0-9,]*))?$/)
  const nueva = () => { nuevaCartera().then((id) => (location.hash = `#/cartera/${id}`)).catch((e: Error) => alert(`No se ha podido crear la cartera: ${e.message}`)) }
  const enAjustes = ruta === '#/ajustes', deCarteras = g === 'carteras'
  return (
    <div className="flex min-h-full flex-col">
      {/* Su alto (cambia en el móvil, donde las pantallas bajan a otra fila) en --alto-cabecera: lo usan las cabeceras pegadas. */}
      <header className="sticky top-0 z-10 border-b border-borde bg-panel print:hidden" ref={(el) => {
        if (!el) return
        const o = new ResizeObserver(() => document.documentElement.style.setProperty('--alto-cabecera', `${el.offsetHeight}px`))
        o.observe(el)
        return () => o.disconnect()
      }}>
        <div className="flex min-h-13.5 flex-wrap items-center gap-x-5 gap-y-1 px-4 lg:px-7">
          {finanzas ? <CambiarApp finanzas={finanzas} /> : <a href="#/" className="shrink-0 text-lg leading-none font-bold hover:no-underline">
            <span className="hidden sm:inline">Terminal de fondos</span><span className="sm:hidden">Fondos</span>
          </a>}
          <nav aria-label="Pantallas" className={`pantallas order-last flex min-h-11 min-w-0 gap-6 self-stretch overflow-x-auto md:order-none md:w-auto ${finanzas ? 'max-md:pr-4' : 'w-full'}`}>
            {([['inicio', '#/', 'Inicio'], ['fondos', '#/screener', 'Fondos'], ['carteras', primera, 'Carteras']] as const).map(([k, h, t]) => (
              <a key={k} href={h} aria-current={g === k && !enAjustes ? 'page' : undefined}
                className={`flex items-center whitespace-nowrap text-base hover:no-underline ${g === k && !enAjustes ? 'font-semibold text-acento shadow-[inset_0_-2px_0_var(--color-acento)]' : 'text-suave hover:text-texto'}`}>{t}</a>
            ))}
          </nav>
          {/* en el móvil, el selector de apps ocupa el sitio del buscador, que baja a la fila de las pantallas */}
          <div className={`ml-auto min-w-0 flex-1 md:max-w-xs ${finanzas ? 'max-md:order-last max-md:basis-16' : ''}`}><Buscador /></div>
          <button onClick={() => { const t = tema === 'claro' ? 'oscuro' : 'claro'; setTema(t); ponerTema(t, true) }}
            aria-label={tema === 'claro' ? 'Pasar a tema oscuro' : 'Pasar a tema claro'} title={tema === 'claro' ? 'Tema oscuro' : 'Tema claro'}
            className="grid h-8 w-8 shrink-0 place-items-center text-suave max-md:ml-auto hover:text-texto">
            {/* En claro, la luna (lleva al oscuro); en oscuro, el sol. */}
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              {tema === 'claro'
                ? <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
                : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>}
            </svg>
          </button>
          <a href="#/ajustes" aria-label="Ajustes" aria-current={enAjustes ? 'page' : undefined} title="Pesos del screener, umbrales y cuenta"
            className={`grid min-h-8 min-w-8 shrink-0 place-items-center hover:no-underline ${enAjustes ? 'font-semibold text-acento' : 'text-suave hover:text-texto'}`}>
            {/* en el móvil, iconos: el buscador necesita el sitio */}
            <span className="hidden sm:inline">Ajustes</span>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 sm:hidden" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></svg>
          </a>
          <button onClick={() => supabase.auth.signOut()} aria-label="Salir" className="grid min-h-8 min-w-8 shrink-0 place-items-center text-suave hover:text-texto" title="Cerrar sesión">
            <span className="hidden sm:inline">Salir</span>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 sm:hidden" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" /></svg>
          </button>
        </div>
        {g !== 'inicio' && (
          // las carteras, en pantallas anchas, van en el lateral
          <nav aria-label={g === 'fondos' ? 'Fondos' : 'Carteras'} className={`border-t border-borde bg-cabecera ${deCarteras ? 'xl:hidden' : ''}`}>
            <div className="pantallas flex min-h-9.5 items-stretch gap-6 overflow-x-auto px-4 lg:px-7">
              {(g === 'fondos'
                ? SUB_FONDOS.map(([h, t]) => [h, t[0].toUpperCase() + t.slice(1), ruta === h || (h === '#/comparar' && !!comparar)] as const)
                : [...carteras.map((c) => [`#/cartera/${c.id}`, c.nombre, c.id === Number(cartera ?? simular?.[1])] as const), ['#/plan', 'Planes', !!plan] as const, ['#/revision', 'Revisión', ruta === '#/revision'] as const]
              ).map(([h, t, actual]) => (
                <a key={h} href={h} aria-current={actual ? 'page' : undefined}
                  className={`flex items-center whitespace-nowrap hover:no-underline ${actual ? 'font-semibold' : 'text-suave hover:text-texto'}`}>{t}</a>
              ))}
              {deCarteras && <button onClick={nueva} className="whitespace-nowrap text-acento">+ Nueva</button>}
            </div>
          </nav>
        )}
      </header>
      <div className={`flex-1 ${deCarteras ? 'xl:grid xl:grid-cols-[18.5rem_minmax(0,1fr)] print:block' : ''}`}>
      {deCarteras && <aside className="border-r border-borde bg-cabecera max-xl:hidden print:hidden">
        <LateralCarteras carteras={carteras} actual={cartera ? +cartera : simular ? +simular[1] : null} ruta={ruta} revision={estado.revision} nueva={nueva} />
      </aside>}
      {/* «contenedor»: los bloques se colocan según el sitio que hay (el lateral de Carteras quita), no según la ventana. No en las que abren paneles
          fijos a la ventana, que quedarían fijos a él. */}
      <main className={`w-full max-w-[100rem] min-w-0 px-4 pt-3 pb-6 lg:px-7 print:max-w-none print:p-0 ${enAjustes || ruta === '#/screener' || ruta === '#/seguimiento' ? '' : 'contenedor'}`}>
        <Barrera key={ruta}><Suspense fallback={<Cargando pagina />}>
        {fondo ? <Ficha key={fondo} isin={fondo} /> : cartera ? <Cartera key={cartera} id={+cartera} />
          : plan ? <Plan key={plan[0]} id={plan[1] ? +plan[1] : undefined} />
          : simular ? <Simular key={simular[0]} id={+simular[1]} sale={simular[2]} entra={simular[3]} />
          : comparar ? <Comparar isins={comparar[1] ? [...new Set(comparar[1].split(',').filter((i) => /^[A-Z0-9]{12}$/.test(i)))].slice(0, 5) : bandeja.map((x) => x.isin)} /> : ruta === '#/screener' ? <Screener /> : ruta === '#/seguimiento' ? <Seguimiento /> : ruta === '#/mercado' ? <Mercado /> : ruta === '#/revision' ? <Revision /> : enAjustes ? <Ajustes estado={estado} finanzas={finanzas} releerRevision={releerRevision} /> : <Inicio estado={estado} />}
        </Suspense></Barrera>
      </main>
      </div>
      <Barrera sin={null}><BarraEstado estado={estado} comparando={comparar ? [] : bandeja} /></Barrera>
      {ayuda && (
        <div role="dialog" aria-modal="true" aria-label="Atajos de teclado" onClick={() => setAyuda(false)} className="velo fixed inset-0 z-30 flex items-center justify-center bg-fondo/80 p-4">
          <section onClick={(e) => e.stopPropagation()} className="w-full max-w-lg flota panel p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="rotulo">Atajos</h2>
              <button onClick={() => setAyuda(false)} aria-label="Cerrar la ayuda" className="min-h-7 min-w-7 text-suave hover:text-texto">✕</button>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              {ATAJOS.map(([k, v]) => <Fragment key={k}><dt className="font-semibold text-acento">{k}</dt><dd>{v}</dd></Fragment>)}
            </dl>
            <p className="mt-2 text-suave">Las teclas de una letra no actúan mientras se escribe en un campo.</p>
          </section>
        </div>
      )}
    </div>
  )
}

const LIMITE_MB = 500 // plan gratuito de Supabase
const mb = (bytes: number) => Math.round(bytes / 2 ** 20)
const cuando = (ts: string) => {
  const d = new Date(ts)
  return `${d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`
}

/** Barra de estado al pie: descargas (o sus alarmas, que se detallan en Inicio), espacio de la base, fondos a revisar y los
 *  fondos del comparador (fuera de su pantalla, que ya los lista). */
function BarraEstado({ estado: { descargas, base, revision, error }, comparando }: { estado: Estado; comparando: { isin: string }[] }) {
  const mal = descargas?.some((t) => t.alarmas.length || t.atrasada)
  const ultima = descargas?.reduce((m, t) => (t.ts > m ? t.ts : m), '')
  const uso = base ? mb(base.total) / LIMITE_MB : 0
  const tono = uso >= 0.9 ? 'text-baja' : uso >= 0.8 ? 'text-aviso' : 'text-sube' // ámbar desde el 80 %, teja desde el 90 %
  const nRevisar = revision ? aRevisar(revision.carteras.flatMap(pendientes)) : 0
  return (
    <footer className="sticky bottom-0 z-10 print:hidden border-t border-borde bg-cabecera text-xs text-suave">
      <div className="flex min-h-7.5 flex-wrap items-center gap-x-5 px-4 py-1 lg:px-7">
      {mal ? <a href="#/" className="text-baja hover:underline">▲ Alarmas en las descargas</a>
        : ultima ? <span title={descargas!.map((t) => `${t.tarea} ${cuando(t.ts)}`).join(' · ')}><i aria-hidden="true" className="mr-1.5 inline-block h-1.75 w-1.75 rounded-full bg-sube" />Descargas {cuando(ultima)}</span>
        : <span>{descargas ? 'Sin registro de descargas' : 'Descargas…'}</span>}
      {base && (
        <span title={`${base.tablas.map((t) => `${t.tabla} ${mb(t.bytes)}`).join(', ')} MB`}>
          Base <span className={tono}>{mb(base.total)}</span> de {LIMITE_MB} MB
        </span>
      )}
      {nRevisar > 0 && <a href="#/revision" className="font-semibold text-aviso hover:underline">{nRevisar} a revisar</a>}
      {comparando.length > 0 && (
        <span className="flex items-center gap-2">
          <a href={`#/comparar/${comparando.map((f) => f.isin).join(',')}`} className="enlace font-semibold">Comparando {comparando.length}</a>
          <button onClick={vaciarBandeja} aria-label="Vaciar el comparador" className="underline hover:text-baja">vaciar</button>
        </span>
      )}
      {error && <span className="text-baja" title={error}>▲ estado sin leer</span>}
      <span className="ml-auto hidden sm:inline">/ órdenes<span className="ml-4">j k mover</span><span className="ml-4">? ayuda</span></span>
      </div>
    </footer>
  )
}
