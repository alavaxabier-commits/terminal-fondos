import Icono from './componentes/Icono'
import type { Session } from '@supabase/supabase-js'
import { Fragment, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { grupo, SUB_FONDOS, ponerTitulo, tituloRuta } from './calculo/ordenes'
import { estadoDescargas, type Tarea } from './calculo/vigilancia'
import Buscador from './componentes/Buscador'
import CambiarApp from './componentes/CambiarApp'
import { escribiendo } from './componentes/teclas'
import { leerTema, ponerTema, type Tema } from './componentes/tema'
import { aRevisar, pendientes } from './calculo/pendientes'
import { rutaCon, useBandeja, vaciarBandeja } from './datos/bandeja'
import { carteras as leerCarteras, nuevaCartera, tamanoBase, vigilancia } from './datos/consultas'
import { urlFinanzas } from './datos/finanzas'
import { revisar, type Revision as DatosRevision } from './datos/revision'
import { supabase } from './datos/supabase'
import Entrar from './pantallas/Entrar'
import Inicio from './pantallas/Inicio'
import Cargando from './componentes/Cargando'
import { Barrera } from './componentes/Fallo'
import Toast from './componentes/Toast'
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
const CompararCarteras = lazy(() => import('./pantallas/CompararCarteras'))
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
  ['1, 2, 3, 4, r', 'inicio, carteras, screener, seguimiento, revisión'],
  ['c', 'comparador (con la ficha de un fondo abierta, lo añade)'],
  ['m', 'simulador (con una cartera abierta)'],
  ['a', 'añadir fondos en el comparador (filtros y nota del screener)'],
  ['j, k o ↓ ↑', 'mover la selección en screener y seguimiento'],
  ['Intro, s, b', 'abrir la ficha, seguir, poner o quitar del comparador'],
  ['← →', 'pestañas de la ficha y del comparador'],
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
  const [carteras, setCarteras] = useState<{ id: number; nombre: string }[]>([])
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

  // Las carteras del menú se releen al entrar en su grupo (pueden haberse creado, renombrado o archivado).
  const enCarteras = g === 'carteras'
  useEffect(() => {
    if (usuario) leerCarteras().then(setCarteras).catch(() => setCarteras([]))
  }, [usuario, enCarteras, ruta])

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

  // la ficha pone el nombre del fondo cuando lo lee
  const titulo = tituloRuta(ruta, carteras)
  useEffect(() => { ponerTitulo(sesion ? titulo : '') }, [ruta, titulo, !!sesion]) // eslint-disable-line react-hooks/exhaustive-deps

  if (sesion === undefined) return <p className="p-6 text-suave">Cargando…</p>
  if (!sesion) return <Entrar />

  const finanzas = urlFinanzas(sesion.user.user_metadata.finanzas_url)
  const fondo = ruta.match(/^#\/fondo\/([A-Z0-9]{12})$/)?.[1]
  const cartera = ruta.match(/^#\/cartera\/(\d+)$/)?.[1]
  const plan = ruta.match(/^#\/plan(?:\/(\d+))?$/)
  const simular = ruta.match(/^#\/simular\/(\d+)(?:\/([A-Z0-9]{12})\/([A-Z0-9]{12}))?$/)
  const comparar = ruta.match(/^#\/comparar(?:\/([A-Z0-9,]*))?$/)
  // Inicio, la ficha, la cartera y el Screener ponen varios paneles lado a lado: usan hasta 96 rem (cabecera, contenido y pie, alineados)
  const ancho = ruta === '#/screener' || ruta === '#/seguimiento' || ruta === '#/mercado' || ruta === '#/revision' || ruta === '#/carteras' || simular || plan || comparar || fondo || cartera || g === 'inicio' ? 'max-w-[96rem]' : 'max-w-7xl'
  return (
    <div className="flex min-h-full flex-col">
      {/* Cabecera del color del fondo a todo el ancho; la pantalla actual, en una píldora de tinta. */}
      {/* En el móvil, las pantallas van en una barra que flota abajo, al alcance del pulgar; al bajar, lo de encima (44 px, u 88 con el buscador en su fila) se va con la página y queda la fila de las subpantallas. Su alto en --alto-cabecera: lo usan las cabeceras pegadas. */}
      <header className={`sticky top-0 z-10 max-md:z-20 bg-cabecera print:hidden text-sobre-cabecera max-md:has-focus-visible:top-0 ${finanzas ? 'max-md:pointer-coarse:-top-22' : 'max-md:pointer-coarse:-top-11'}`} ref={(el) => {
        if (!el) return
        const o = new ResizeObserver(() => document.documentElement.style.setProperty('--alto-cabecera', `${el.offsetHeight + (parseFloat(getComputedStyle(el).top) || 0)}px`))
        o.observe(el)
        return () => o.disconnect()
      }}>
        <div className={`mx-auto flex min-h-14 max-md:pointer-coarse:min-h-11 ${ancho} flex-wrap items-center gap-x-5 gap-y-1 pointer-coarse:gap-y-0 px-4 lg:px-8`}>
          {finanzas ? <CambiarApp finanzas={finanzas} /> : <a href="#/" className="shrink-0 text-xl font-extrabold leading-none">
            <span className="hidden sm:inline">Terminal de fondos</span><span className="sm:hidden">Fondos</span>
          </a>}
          <nav aria-label="Pantallas" className="flex gap-1 max-md:fixed max-md:inset-x-3 max-md:bottom-3 max-md:rounded-full max-md:bg-panel max-md:p-1.5 max-md:text-texto max-md:flota">
            {([['inicio', '#/', 'Inicio'], ['fondos', '#/screener', 'Fondos'], ['carteras', primera, 'Carteras']] as const).map(([k, h, t]) => (
              <a key={k} href={h} aria-current={g === k && ruta !== '#/ajustes' ? 'page' : undefined}
                className={`flex min-h-9 items-center justify-center rounded-full px-3.5 whitespace-nowrap text-base max-md:min-h-11 max-md:flex-1 ${g === k && ruta !== '#/ajustes' ? 'bg-acento font-semibold text-sobre-acento' : 'text-suave hover:text-texto'}`}>{t}</a>
            ))}
          </nav>
          {/* en el móvil, el selector de apps ocupa el sitio del buscador, que baja a su propia fila */}
          <div className={`ml-auto min-w-0 flex-1 md:max-w-sm ${finanzas ? 'max-md:order-last max-md:basis-full' : ''}`}><Buscador /></div>
          <button onClick={() => { const t = tema === 'claro' ? 'oscuro' : 'claro'; setTema(t); ponerTema(t, true) }}
            aria-label={tema === 'claro' ? 'Pasar a tema oscuro' : 'Pasar a tema claro'} title={tema === 'claro' ? 'Tema oscuro' : 'Tema claro'}
            className="grid h-8 w-8 pointer-coarse:h-11 pointer-coarse:w-9 shrink-0 place-items-center opacity-75 max-md:ml-auto hover:opacity-100">
            {/* En claro, la luna (lleva al oscuro); en oscuro, el sol. */}
            <Icono n={tema === 'claro' ? 'luna' : 'sol'} />
          </button>
          <a href="#/ajustes" aria-label="Ajustes" aria-current={ruta === '#/ajustes' ? 'page' : undefined} title="Pesos del screener, umbrales y cuenta"
            className={`grid min-h-8 min-w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-9 shrink-0 place-items-center text-sm hover:opacity-100 ${ruta === '#/ajustes' ? 'font-semibold' : 'opacity-75'}`}>
            {/* en el móvil, iconos: el buscador necesita el sitio */}
            <span className="hidden sm:inline">Ajustes</span>
            <Icono n="ajustes" className="size-4 sm:hidden" />
          </a>
          <button onClick={() => supabase.auth.signOut()} aria-label="Salir" className="grid min-h-8 min-w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-9 shrink-0 place-items-center text-sm opacity-75 hover:opacity-100" title="Cerrar sesión">
            <span className="hidden sm:inline">Salir</span>
            <Icono n="salir" className="size-4 sm:hidden" />
          </button>
        </div>
        {g !== 'inicio' && (
          <nav aria-label={g === 'fondos' ? 'Fondos' : 'Carteras'} className="pb-1.5 pointer-coarse:pb-0">
            <div className={`pantallas mx-auto flex min-h-8 pointer-coarse:min-h-11 ${ancho} items-stretch gap-0.5 overflow-x-auto px-4 text-sm lg:px-8 [&>a:first-child]:-ml-3`}>
              {(g === 'fondos'
                ? SUB_FONDOS.map(([h, t]) => [h, t[0].toUpperCase() + t.slice(1), ruta === h || (h === '#/comparar' && !!comparar)] as const)
                : [...carteras.map((c) => [`#/cartera/${c.id}`, c.nombre, c.id === Number(cartera ?? simular?.[1])] as const), ['#/carteras', 'Comparar', ruta === '#/carteras'] as const, ['#/plan', 'Planes', !!plan] as const, ['#/revision', 'Revisión', ruta === '#/revision'] as const]
              ).map(([h, t, actual]) => (
                <a key={h} href={h} aria-current={actual ? 'page' : undefined}
                  className={`flex items-center whitespace-nowrap px-3 ${actual ? 'font-extrabold' : 'text-suave hover:text-texto'}`}>{t}</a>
              ))}
              {g === 'carteras' && (
                <button onClick={() => nuevaCartera().then((id) => (location.hash = `#/cartera/${id}`)).catch((e: Error) => alert(`No se ha podido crear la cartera: ${e.message}`))}
                  className="whitespace-nowrap px-3 text-suave hover:text-texto">+ nueva</button>
              )}
            </div>
          </nav>
        )}
      </header>
      <main className={`mx-auto w-full flex-1 space-y-6 px-4 pt-2 pb-4 lg:px-8 print:max-w-none print:p-0 ${ancho} ${g === 'inicio' ? 'flex flex-col' : ''}`}>
        <Barrera key={comparar ? 'comparar' : ruta}>{/* al cambiar la lista, el comparador sigue en su pestaña y plazo */}<Suspense fallback={<Cargando pagina />}>
        {fondo ? <Ficha key={fondo} isin={fondo} /> : cartera ? <Cartera key={cartera} id={+cartera} />
          : plan ? <Plan key={plan[0]} id={plan[1] ? +plan[1] : undefined} />
          : simular ? <Simular key={simular[0]} id={+simular[1]} sale={simular[2]} entra={simular[3]} />
          : comparar ? <Comparar isins={comparar[1] ? [...new Set(comparar[1].split(',').filter((i) => /^[A-Z0-9]{12}$/.test(i)))].slice(0, 5) : bandeja.map((x) => x.isin)} /> : ruta === '#/screener' ? <Screener /> : ruta === '#/seguimiento' ? <Seguimiento /> : ruta === '#/carteras' ? <CompararCarteras /> : ruta === '#/mercado' ? <Mercado /> : ruta === '#/revision' ? <Revision /> : ruta === '#/ajustes' ? <Ajustes estado={estado} finanzas={finanzas} releerRevision={releerRevision} /> : <Inicio estado={estado} />}
        </Suspense></Barrera>
      </main>
      <Barrera sin={null}><BarraEstado estado={estado} ancho={ancho} inicio={g === 'inicio' && ruta !== '#/ajustes'} comparando={comparar ? [] : bandeja} abrirAyuda={() => setAyuda(true)} /></Barrera>
      <Toast />
      {ayuda && (
        <div role="dialog" aria-modal="true" aria-label="Ayuda" onClick={() => setAyuda(false)} className="velo fixed inset-0 z-30 flex items-center justify-center bg-fondo/80 p-4">
          <section onClick={(e) => e.stopPropagation()} className="w-full max-w-lg flota panel p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-lg">Colores</h2>
              <button onClick={() => setAyuda(false)} aria-label="Cerrar la ayuda" className="dedo min-h-7 min-w-7 pointer-coarse:min-w-11 text-suave hover:text-texto"><Icono n="cerrar" /></button>
            </div>
            <dl className="mb-4 grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1">
              <dt><span className="rounded-celda bg-tinte-sube px-1.5 text-sube">▲ azul</span></dt><dd>El mejor cuarto de su categoría (pNN es el percentil: 100, el mejor). Entre varios, el mejor, o lo que mejora al de referencia más de un 5 %.</dd>
              <dt><span className="rounded-celda bg-tinte-baja px-1.5 text-baja">▼ teja</span></dt><dd>Lo mismo, a peor.</dd>
              <dt className="flex gap-1">{['sube', 'baja'].map((c) => <i key={c} className="inline-block h-4 w-6 rounded-celda" style={{ background: `var(--color-tinte-${c}-fuerte)` }} />)}</dt><dd>Más intenso, en las tablas de fondos: el mejor o el peor 10 %.</dd>
            </dl>
            <h2 className="mb-2 text-lg">Atajos</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              {ATAJOS.map(([k, v]) => <Fragment key={k}><dt className="estrecha font-semibold text-acento">{k}</dt><dd>{v}</dd></Fragment>)}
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

/** Barra de estado al pie (en el móvil, fija solo con alarmas o con algo que comparar): descargas (o sus alarmas, que se detallan en Inicio), espacio de la base, fondos a revisar (salvo en Inicio, que los lista) y los
 *  fondos del comparador (fuera de su pantalla, que ya los lista). */
function BarraEstado({ estado: { descargas, base, revision, error }, ancho, inicio, comparando, abrirAyuda }: { estado: Estado; ancho: string; inicio: boolean; comparando: { isin: string }[]; abrirAyuda: () => void }) {
  const mal = descargas?.some((t) => t.alarmas.length || t.atrasada)
  const ultima = descargas?.reduce((m, t) => (t.ts > m ? t.ts : m), '')
  const uso = base ? mb(base.total) / LIMITE_MB : 0
  const tono = uso >= 0.9 ? 'text-baja' : uso >= 0.8 ? 'text-aviso' : 'text-sube' // ámbar desde el 80 %, teja desde el 90 %
  const nRevisar = revision ? aRevisar(revision.carteras.flatMap(pendientes)) : 0
  return (
    <footer className={`sticky bottom-0 z-10 print:hidden max-md:pb-19 bg-cabecera text-xs text-suave ${mal || comparando.length ? '' : 'max-sm:static'}`}>
      <div className={`mx-auto flex ${ancho} flex-wrap items-center gap-x-4 px-4 py-1.5 lg:px-8`}>
      {mal ? <a href="#/" className="text-baja hover:underline">▲ alarmas en las descargas</a>
        : ultima ? <span title={descargas!.map((t) => `${t.tarea} ${cuando(t.ts)}`).join(' · ')}><i aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full bg-sube" />descargas {cuando(ultima)}</span>
        : <span>{descargas ? 'sin registro de descargas' : 'descargas …'}</span>}
      {base && (
        <span className={uso < 0.8 ? 'max-sm:hidden' : ''} title={`${base.tablas.map((t) => `${t.tabla} ${mb(t.bytes)}`).join(', ')} MB`}>
          base <span className={tono}>{mb(base.total)}</span>/{LIMITE_MB} MB
        </span>
      )}
      {!inicio && nRevisar > 0 && <a href="#/revision" className="text-aviso hover:underline">▲ {nRevisar} a revisar</a>}
      {comparando.length > 0 && (
        <span className="flex items-center gap-2">
          <a href={`#/comparar/${comparando.map((f) => f.isin).join(',')}`} className="font-medium underline">Comparando {comparando.length}<Icono n="derecha" className="size-3.5" /></a>
          <button onClick={vaciarBandeja} aria-label="Vaciar el comparador" className="hover:text-baja">vaciar</button>
        </span>
      )}
      {error && <span className="text-baja" title={error}>▲ estado sin leer</span>}
      {/* la única leyenda de los colores: vale para todas las tablas */}
      <button onClick={abrirAyuda} title="Qué dicen los colores y atajos (?)" className="toque ml-auto flex items-center gap-1.5 hover:text-texto">
        <span className="rounded-celda bg-tinte-sube px-1.5 text-sube">▲ mejor</span><span className="rounded-celda bg-tinte-baja px-1.5 text-baja">▼ peor</span><span className="ml-1.5">Ayuda</span>
      </button>
      </div>
    </footer>
  )
}
