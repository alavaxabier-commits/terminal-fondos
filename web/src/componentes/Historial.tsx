import { useEffect, useMemo, useState } from 'react'
import { fecha, hoy, pct, cifra } from '../calculo/formato'
import { movimientos, porDias, resultados, type PesosDe } from '../calculo/historial'
import type { Bandas, Rebalanceo } from '../calculo/metricas'
import { haceAnos, type Punto } from '../calculo/series'
import * as q from '../datos/consultas'
import { serieEur } from '../datos/series'
import Tarjeta from './Tarjeta'

const TIPO = { sale: ['Sale', 'text-baja'], entra: ['Entra', 'text-sube'], peso: ['Peso', 'text-suave'] } as const
const REJILLA = '@min-[58rem]:grid @min-[58rem]:grid-cols-[6.5rem_minmax(0,1.5fr)_minmax(0,1fr)_16rem_2rem] @min-[58rem]:gap-x-4'

/** Diferencia entre dos rentabilidades, en puntos y con signo; de las cifras ya redondeadas, para que cuadre con las que se ven. */
function Puntos({ con, sin, clase }: { con: number; sin: number; clase: string }) {
  const d = (Math.round(con * 1000) - Math.round(sin * 1000)) / 10
  return <span className={`cifra tabular ${clase} ${d ? (d > 0 ? 'text-sube' : 'text-baja') : 'text-suave'}`}>{d ? (d > 0 ? '+' : '−') : ''}{cifra(Math.abs(d), 1)}</span>
}

/** Los cambios de fondos y pesos de una cartera, uno por día, con lo que ha rendido desde entonces frente a no haberlo hecho.
 *  Se pueden quitar del historial: la cartera no cambia. `pesos`: los de ahora, por si nunca se ha cambiado. */
export default function Historial({ historial, pesos, reb, bandas, quitar, ocupado }: {
  historial: q.HistorialCartera; pesos: PesosDe; reb: Rebalanceo; bandas: Bandas; quitar: (ids: number[]) => void; ocupado: boolean
}) {
  const { creada, dias } = useMemo(() => porDias(historial.cambios, historial.creada), [historial])
  const primero = dias[0]?.antes ?? pesos
  const isins = [...new Set([primero, ...dias.map((d) => d.despues)].flatMap((r) => Object.keys(r)))].sort().join()
  const [fondos, setFondos] = useState<Map<string, { nombre: string; serie: Punto[] }> | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let vigente = true
    q.nombresYDivisas(isins.split(',').filter(Boolean))
      .then((fs) => Promise.all(fs.map(async (f) => [f.isin, { nombre: f.nombre, serie: dias.length ? await serieEur(f.isin, f.divisa) : [] }] as const)))
      .then((x) => vigente && setFondos(new Map(x))).catch((e: Error) => vigente && setError(e.message))
    return () => { vigente = false }
  }, [isins, dias.length > 0]) // eslint-disable-line react-hooks/exhaustive-deps
  const r = useMemo(() => fondos && resultados(dias, new Map([...fondos].map(([i, f]) => [i, f.serie])), reb, bandas), [fondos, dias, reb, bandas])
  const nombre = (i: string) => fondos?.get(i)?.nombre ?? i
  const atraso = (hasta: string) => (Date.parse(hoy()) - Date.parse(hasta)) / 864e5 > 14 // un fondo que salió puede no tener precio reciente

  return (
    <Tarjeta titulo="Tus cambios" extra={dias.length > 0 && <span className="text-xs text-suave">rentabilidad desde cada cambio, frente a haberlo dejado como estaba</span>}>
      {error && <p className="mb-2 text-sm text-baja">No se han podido leer los fondos: {error}</p>}
      {r?.total && (
        <dl className="mb-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          <div className="border-t border-borde pt-1.5"><dt className="text-xs text-suave">Cambios</dt><dd className="cifra text-xl">{dias.length}</dd></div>
          <div className="border-t border-borde pt-1.5"><dt className="text-xs text-suave">Con todos ellos</dt><dd className="cifra tabular text-xl">{pct(r.total.con)}</dd></div>
          <div className="border-t border-borde pt-1.5"><dt className="text-xs text-suave">Sin tocarla desde el {fecha(dias[0].fecha)}</dt><dd className="cifra tabular text-xl">{pct(r.total.sin)}</dd></div>
          <div className="border-t border-borde pt-1.5"><dt className="text-xs text-suave">Te han aportado, en puntos</dt><dd><Puntos {...r.total} clase="text-xl" /></dd></div>
        </dl>
      )}
      {dias.length > 0 && (
        <div aria-hidden="true" className={`hidden pb-1.5 text-xs text-suave ${REJILLA}`}>
          <span>Fecha</span><span>Qué cambió</span><span>Motivo</span>
          <span className="grid grid-cols-3 text-right"><span>Con el cambio</span><span>Sin él</span><span>Diferencia</span></span>
        </div>
      )}
      <ol className="text-sm">
        {dias.map((d, k) => {
          const x = r?.dias[k]
          return (
            <li key={d.fecha} className={`relative border-t border-borde py-2 ${REJILLA}`}>
              <b className="block tabular">{fecha(d.fecha)}</b>
              <ul className="mt-1 @min-[58rem]:mt-0">
                {movimientos(d.antes, d.despues).map((m) => (
                  <li key={m.isin} className="flex gap-2 py-0.5">
                    <span className={`w-10 shrink-0 ${TIPO[m.tipo][1]}`}>{TIPO[m.tipo][0]}</span>
                    <span className="w-20 shrink-0 tabular">{m.tipo === 'peso' ? `${cifra(m.antes, m.antes % 1 ? 1 : 0)} → ${cifra(m.despues, m.despues % 1 ? 1 : 0)}` : cifra(m.antes || m.despues, (m.antes || m.despues) % 1 ? 1 : 0)} %</span>
                    <a href={`#/fondo/${m.isin}`} className="min-w-0 truncate hover:text-acento hover:underline" title={nombre(m.isin)}>{nombre(m.isin)}</a>
                  </li>
                ))}
              </ul>
              <p className="py-0.5 text-suave">{d.motivo}</p>
              {x ? (
                <div className="mt-1 @min-[58rem]:mt-0">
                  <dl className="grid grid-cols-3 tabular @min-[58rem]:text-right">
                    <div><dt className="text-xs text-suave @min-[58rem]:sr-only">Con el cambio</dt><dd className="py-0.5">{pct(x.con)}</dd></div>
                    <div><dt className="text-xs text-suave @min-[58rem]:sr-only">Sin él</dt><dd className="py-0.5">{pct(x.sin)}</dd></div>
                    <div><dt className="text-xs text-suave @min-[58rem]:sr-only">Diferencia</dt><dd><Puntos {...x} clase="text-lg" /></dd></div>
                  </dl>
                  {atraso(x.hasta) && <p className="text-xs text-aviso @min-[58rem]:text-right">solo hasta el {fecha(x.hasta)}, último precio de todos</p>}
                </div>
              ) : <p className="py-0.5 text-xs text-suave @min-[58rem]:text-right">{r ? 'Aún sin precios para comparar' : !error && 'Calculando…'}</p>}
              <button type="button" disabled={ocupado} aria-label={`Quitar del historial el cambio del ${fecha(d.fecha)}`} title="Quitar del historial"
                onClick={() => confirm(`¿Quitar del historial el cambio del ${fecha(d.fecha)}? Los fondos y pesos de la cartera no cambian. No se puede deshacer.`) && quitar(d.ids)}
                className="absolute right-0 top-1 min-h-8 min-w-8 text-suave hover:text-baja @min-[58rem]:static @min-[58rem]:-mt-1 @min-[58rem]:self-start">✕</button>
            </li>
          )
        }).reverse()}
        <li className={`border-t border-borde py-2 ${REJILLA}`}>
          <b className="block tabular">{fecha(creada)}</b>
          <p className="@min-[58rem]:col-span-3"><span className="text-suave">{dias.length ? 'Reparto inicial' : 'Creada'}, {Object.keys(primero).length} fondos: </span>
            {Object.entries(primero).sort((a, b) => b[1] - a[1]).map(([i, p], k) => <span key={i}>{k > 0 && ' · '}{nombre(i)} <b className="whitespace-nowrap">{cifra(p, p % 1 ? 1 : 0)} %</b></span>)}</p>
        </li>
      </ol>
      <p className="mt-1 text-xs text-suave">
        {!dias.length ? 'Sin cambios desde entonces. Cuando cambies un fondo o un peso y lo guardes, aquí verás si te ha compensado.'
          : dias.at(-1)!.fecha > haceAnos(hoy(), 1) ? 'Con menos de un año, la diferencia es sobre todo azar: no juzgues un cambio por ella.' : ''}
      </p>
    </Tarjeta>
  )
}
