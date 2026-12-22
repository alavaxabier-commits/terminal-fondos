import { useEffect, useState } from 'react'
import { cifra, fecha } from '../calculo/formato'
import { tintas } from '../calculo/jornada'
import { pendientes, type Pendiente } from '../calculo/pendientes'
import { COMPARABLES, type Senal } from '../calculo/senales'
import * as q from '../datos/consultas'
import { revisar, type FondoRevisado, type Revision as Datos } from '../datos/revision'
import Fallo from '../componentes/Fallo'
import Percentil from '../componentes/Percentil'
import { MiniTarjeta } from '../componentes/TarjetaCartera'

type EnCartera = { cartera: q.Cartera; peso: number }
/** Un fondo una sola vez, con las carteras en que está; sus señales juntas (las de cada cartera, sin repetir) y lo demás
 *  pendiente: fuera de banda y novedades (calculo/pendientes.ts). */
type Fondo = Omit<FondoRevisado, 'peso'> & { en: EnCartera[]; nuevas: Senal['tipo'][]; resueltas: Senal['tipo'][]; otros: Pendiente[] }

function porFondo(d: Datos): Fondo[] {
  const m = new Map<string, Fondo>()
  for (const c of d.carteras) {
    const { cartera, fondos } = c
    const otros = pendientes(c).filter((p) => p.tipo !== 'señal')
    for (const f of fondos) {
      const x = m.get(f.fondo.isin) ?? { ...f, senales: [], en: [], nuevas: [], resueltas: [], otros: [] }
      x.en.push({ cartera, peso: f.peso })
      // «Redundante» y la banda dependen de la cartera: si el fondo está en varias, se dice en cuál
      const propias = f.senales.map((s) => (s.tipo === 'Redundante' ? { ...s, motivo: `${cartera.nombre}: ${s.motivo}` } : s))
      for (const s of propias) if (!x.senales.some((t) => t.tipo === s.tipo && t.motivo === s.motivo)) x.senales.push(s)
      for (const p of otros.filter((p) => p.isin === f.fondo.isin).map((p) => (p.tipo === 'banda' ? { ...p, texto: `${cartera.nombre}: ${p.texto}` } : p)))
        if (!x.otros.some((o) => o.titulo === p.titulo && o.texto === p.texto)) x.otros.push(p)
      m.set(f.fondo.isin, x)
    }
  }
  for (const x of m.values()) {
    if (x.en.length === 1) {
      const sinCartera = (t: string) => t.replace(`${x.en[0].cartera.nombre}: `, '')
      x.senales = x.senales.map((s) => ({ ...s, motivo: sinCartera(s.motivo) }))
      x.otros = x.otros.map((o) => ({ ...o, texto: sinCartera(o.texto) }))
    }
    const tipos = new Set(x.senales.map((s) => s.tipo))
    x.nuevas = [...tipos].filter((t) => COMPARABLES.includes(t) && !x.antes.includes(t))
    x.resueltas = x.antes.filter((t) => !tipos.has(t))
  }
  const peso = (x: Fondo) => x.en.reduce((s, e) => s + e.peso, 0)
  const n = (x: Fondo) => x.senales.length + x.otros.length
  return [...m.values()].sort((a, b) => b.nuevas.length - a.nuevas.length || n(b) - n(a) || peso(b) - peso(a))
}

const AYUDA_NUEVA = 'Señal que la semana anterior no tenía (solo Nota baja y Empeora: el TER y las correlaciones no se guardan por semana). Salen también los fondos fuera de la banda de rebalanceo y las novedades (gestor, flujos, patrimonio).'

/** Revisión semanal: los fondos de mis carteras con algo pendiente (señal, fuera de banda o novedad; las señales nuevas primero),
 *  por qué y sus mejores alternativas. */
export default function Revision() {
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState('')
  const [seguidos, setSeguidos] = useState<Set<string>>(() => new Set())
  useEffect(() => { revisar().then(setDatos).catch((e: Error) => setError(e.message)) }, [])

  if (!datos) return error ? <Fallo>No se ha podido hacer la revisión: {error}</Fallo>
    : <p className="text-suave">Revisando las carteras (señales, correlaciones y alternativas)…</p>
  const fondos = porFondo(datos)
  const marcados = fondos.filter((f) => f.senales.length || f.otros.length)
  const sinSenal = fondos.filter((f) => !f.senales.length && !f.otros.length).sort((a, b) => b.resueltas.length - a.resueltas.length)
  const nuevas = marcados.reduce((s, f) => s + f.nuevas.length, 0)
  const resueltos = sinSenal.filter((f) => f.resueltas.length).length
  const semana = fondos.map((f) => f.nota?.fecha).filter(Boolean).sort().at(-1)
  const tinta = tintas(datos.carteras.map((c) => c.cartera.id))
  const valor = (clave: string) => datos.umbrales.find((u) => u.clave === clave)?.valor
  const seguir = (isin: string) => q.seguir(isin).then(() => setSeguidos((x) => new Set(x).add(isin))).catch((e: Error) => setError(e.message))

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1>Revisión</h1>
        <p className="text-lg">
          {semana ? <>Semana del {fecha(semana)}: </> : null}
          {marcados.length
            ? <><Num>{marcados.length}</Num> {marcados.length === 1 ? 'fondo' : 'fondos'} a revisar
              {nuevas > 0 && <>, <Num className="text-aviso">{nuevas}</Num> {nuevas === 1 ? 'señal nueva' : 'señales nuevas'}</>}</>
            : 'nada que revisar'}
          {resueltos > 0 && <> · <Num className="text-sube">{resueltos}</Num> ya sin señal</>}
          <span className="text-suave"> · {fondos.length} fondos en {datos.carteras.length} {datos.carteras.length === 1 ? 'cartera' : 'carteras'}</span>
        </p>
        <p className="text-sm text-suave">
          Nota con pesos por defecto, sin Diversificación · flecha: cambio desde la semana anterior · alternativas de su categoría{valor('solo_myinvestor') ? ', solo de MyInvestor' : ''}{(valor('misma_divisa') ?? 1) ? ', en la misma divisa' : ''}
        </p>
      </div>
      {error && <Fallo>No se ha podido leer o guardar: {error}</Fallo>}

      {datos.carteras.length === 0 && <p className="text-suave">No hay carteras que revisar. <a href="#/" className="font-medium underline">Crea una en Inicio</a>.</p>}

      {marcados.length > 0 && (
        <ol className="border-b border-borde">
          {marcados.map((f) => <Marcado key={f.fondo.isin} f={f} tinta={tinta} seguir={seguir} seguidos={seguidos} />)}
        </ol>
      )}

      {sinSenal.length > 0 && (
        <section className="space-y-2">
          <h2 className="rotulo">Sin señal</h2>
          <div className="panel relative overflow-x-auto px-4 py-2">
            <table className="w-full min-w-[36rem] tabular [&_tr>*+*]:pl-4">
              <thead className="rotulo">
                <tr className="border-b border-borde text-left">
                  <th className="py-1 font-normal">Fondo</th><th className="font-normal">Carteras</th>
                  <th className="text-right font-normal">Nota</th><th className="font-normal"><span className="sr-only">Cambio</span></th>
                </tr>
              </thead>
              <tbody>
                {sinSenal.map((f) => (
                  <tr key={f.fondo.isin} className="border-b border-borde/50">
                    <td className="py-1.5"><a href={`#/fondo/${f.fondo.isin}`} className="hover:text-acento">{f.fondo.nombre}</a></td>
                    <td><Carteras en={f.en} tinta={tinta} /></td>
                    <td className="text-right"><Nota f={f} pequena /></td>
                    <td className="text-sm text-sube">{f.resueltas.length > 0 && `ya sin ${f.resueltas.map((t) => `«${t}»`).join(' ni ')}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p className="border-t border-borde pt-4 text-sm text-suave">Los umbrales de las señales se cambian en <a href="#/ajustes" className="font-medium underline">Ajustes</a>.</p>
    </div>
  )
}

const Num = ({ children, className = '' }: { children: React.ReactNode; className?: string }) =>
  <span className={`cifra text-lg leading-none ${className}`}>{children}</span>

const Marca = ({ children, titulo }: { children: React.ReactNode; titulo?: string }) =>
  <span title={titulo} className="estrecha inline-block border border-aviso px-1 text-xs leading-[1.4] font-semibold text-aviso">{children}</span>

function Carteras({ en, tinta }: { en: EnCartera[]; tinta: Map<number, string> }) {
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-0.5">
      {en.map(({ cartera, peso }) => (
        <span key={cartera.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <MiniTarjeta tinta={tinta.get(cartera.id)} />
          <a href={`#/cartera/${cartera.id}`} className="hover:text-acento">{cartera.nombre}</a>
          <span className="text-suave">{cifra(peso, 0)} %</span>
        </span>
      ))}
    </span>
  )
}

/** Nota de la semana, su percentil y lo que ha cambiado desde la semana anterior. */
function Nota({ f, pequena }: { f: Fondo; pequena?: boolean }) {
  if (!f.nota) return <span className="text-suave">sin nota</span>
  const s = f.nota.semana == null ? null : Math.round(f.nota.semana)
  return (
    <span className="inline-flex items-baseline justify-end gap-1.5 whitespace-nowrap">
      <span className={`cifra leading-none ${pequena ? 'text-lg' : 'text-2xl font-extrabold'}`}>{Math.round(f.nota.nota)}</span>
      <Percentil p={f.nota.percentil} className="text-xs" />
      {s != null && (s === 0
        ? <span className="text-xs text-suave">= <span className="sr-only">igual que la semana anterior</span></span>
        : <span className={`estrecha text-sm font-semibold ${s > 0 ? 'text-sube' : 'text-baja'}`}>
          <span aria-hidden="true">{s > 0 ? '▲' : '▼'}</span><span className="sr-only">{s > 0 ? 'sube' : 'baja'}</span> {Math.abs(s)}
        </span>)}
    </span>
  )
}

function Marcado({ f, tinta, seguir, seguidos }: { f: Fondo; tinta: Map<number, string>; seguir: (isin: string) => void; seguidos: Set<string> }) {
  const [todas, setTodas] = useState(false)
  const alts = todas ? f.alternativas : f.alternativas.slice(0, 1)
  const ter = f.fondo.ter == null ? null : Number(f.fondo.ter)
  // diferencia con el fondo actual: más nota y menos TER son mejora
  const color = (v: number) => (v > 0 ? 'text-sube' : v < 0 ? 'text-baja' : 'text-suave')
  const signo = (v: number) => (v > 0 ? '+' : '')
  return (
    <li className="grid gap-x-10 gap-y-4 border-t border-borde py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div className="min-w-0 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <Carteras en={f.en} tinta={tinta} />
            <a href={`#/fondo/${f.fondo.isin}`} className="block text-lg leading-snug font-semibold text-balance hover:text-acento">{f.fondo.nombre}</a>
            <p className="text-sm text-suave">
              <span className="font-mono text-xs">{f.fondo.isin}</span> · {f.fondo.categoria ?? 'sin categoría'} · TER {ter == null ? '—' : `${cifra(ter)} %`}
            </p>
          </div>
          <Nota f={f} />
        </div>
        <ul className="space-y-1.5">
          {[...f.senales.map((s) => ({ titulo: s.tipo, texto: s.motivo, nueva: f.nuevas.includes(s.tipo) })),
            ...f.otros.map((o) => ({ titulo: o.titulo, texto: o.texto, nueva: false }))].map((s) => (
            <li key={`${s.titulo}${s.texto}`} className="grid gap-x-3 sm:grid-cols-[15rem_minmax(0,1fr)]">
              <span className="flex items-baseline gap-2">
                <span className="estrecha text-base font-semibold text-aviso">{s.titulo}</span>
                {s.nueva && <Marca titulo={AYUDA_NUEVA}>Nueva</Marca>}
              </span>
              <span className="max-w-[70ch]">{s.texto}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="min-w-0">
        {f.alternativas.length === 0
          ? f.senales.length > 0 && <p className="text-sm text-suave">Sin alternativas en su categoría con estos filtros.</p> /* sin señal no se buscan */
          : <>
            <h3 className="rotulo mb-1.5">{f.alternativas.length === 1 ? 'Alternativa' : todas ? 'Alternativas' : 'Mejor alternativa'}</h3>
            <ul className="divide-y divide-borde/60 border-y border-borde">
              {alts.map((a) => (
                <li key={a.isin} className="space-y-1 py-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <a href={`#/fondo/${a.isin}`} className="min-w-0 leading-snug hover:text-acento">{a.nombre}</a>
                    <span className="cifra shrink-0 text-lg leading-none">{Math.round(a.nota)}</span>
                  </div>
                  <p className="text-sm text-suave">
                    {f.nota && a.ter != null && ter != null
                      ? <>{(a.gestion === 'indexada') !== (f.fondo.gestion === 'indexada')
                          ? <span title="Su nota mide otra cosa: no se compara con la de un fondo activo">indexado</span> /* otra escala */
                          : <span className={color(Math.round(a.nota - f.nota.nota))}>{signo(Math.round(a.nota - f.nota.nota))}{Math.round(a.nota - f.nota.nota)} de nota</span>}
                        {' · '}<span className={color(ter - a.ter)}>{signo(a.ter - ter)}{cifra(a.ter - ter)} pts de TER</span></>
                      : <>TER {a.ter == null ? '—' : `${cifra(a.ter)} %`}</>} · correlación {a.c == null ? '—' : cifra(a.c)} · {a.myinvestor ? <span className="text-sube">en MyInvestor</span> : 'no está en MyInvestor'}
                  </p>
                  <p className="flex flex-wrap gap-x-4 text-sm">
                    {f.en.map(({ cartera }) => (
                      <a key={cartera.id} href={`#/simular/${cartera.id}/${f.fondo.isin}/${a.isin}`} className="font-medium underline">
                        probar en {f.en.length > 1 ? cartera.nombre : 'la cartera'}
                      </a>
                    ))}
                    {seguidos.has(a.isin)
                      ? <button disabled className="text-acento">★ siguiendo</button>
                      : <button onClick={() => seguir(a.isin)} className="text-suave hover:text-acento">+ seguir</button>}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm">
              {f.alternativas.length > 1 && (
                <button onClick={() => setTodas(!todas)} aria-expanded={todas} className="text-suave hover:text-acento">
                  {todas ? 'ver solo la mejor' : `ver ${f.alternativas.length - 1} más`}
                </button>
              )}
              <a href={`#/comparar/${[f.fondo.isin, ...f.alternativas.map((a) => a.isin)].slice(0, 5).join(',')}`} className="text-suave hover:text-acento">comparar con sus alternativas →</a>
            </p>
          </>}
      </div>
    </li>
  )
}
