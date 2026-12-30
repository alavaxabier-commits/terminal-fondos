// Caché en el navegador (IndexedDB) de lo que solo escriben los scripts (screener, series, métricas, composiciones…): ni cambiar de
// pantalla ni recargar lo vuelven a pedir a Supabase (egress). Todo se borra cuando cambia la versión, que es la hora de la última escritura de los scripts.

let db: Promise<IDBDatabase> | null = null
const abrir = () =>
  (db ??= new Promise((ok, ko) => {
    const r = indexedDB.open('terminal-fondos', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('datos')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => ko(r.error)
  }))

async function op<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const s = (await abrir()).transaction('datos', modo).objectStore('datos')
  return new Promise((ok, ko) => {
    const r = f(s)
    r.onsuccess = () => ok(r.result as T)
    r.onerror = () => ko(r.error)
  })
}

// Si la versión guardada no es la de ahora, se vacía la caché (al entrar o, con la página abierta, cuando cambia).
let lista: { version: string; hecha: Promise<void> } | null = null
const preparar = (version: string) => {
  if (lista?.version !== version) lista = { version, hecha: (async () => {
    if ((await op<string | undefined>('readonly', (s) => s.get('_version'))) === version) return
    await op('readwrite', (s) => s.clear())
    await op('readwrite', (s) => s.put(version, '_version'))
  })() }
  return lista.hecha
}

/** Guarda si los datos siguen siendo de la versión con la que se pidieron. */
const guardar = (clave: string, version: string, datos: unknown) => {
  if (lista?.version === version) op('readwrite', (s) => s.put(datos, clave)).catch(() => {})
}

/** El dato de la caché si es de esta versión; si no, lo lee y lo guarda. Sin IndexedDB (o si falla), lee sin caché. */
export async function enCache<T>(clave: string, version: () => Promise<string>, leer: () => Promise<T>): Promise<T> {
  let v: string
  try {
    v = await version()
    await preparar(v)
    const g = await op<T | undefined>('readonly', (s) => s.get(clave))
    if (g !== undefined) return g
  } catch {
    return leer()
  }
  const datos = await leer()
  guardar(clave, v, datos)
  return datos
}

/** Lo mismo con una entrada por clave (un fondo, una categoría…): solo se leen, de una vez, las que faltan. Las que no tienen
 *  datos se guardan como null y no salen en el resultado. */
export async function enCacheVarios<T>(prefijo: string, claves: string[], version: () => Promise<string>, leer: (faltan: string[]) => Promise<Map<string, T>>): Promise<Map<string, T>> {
  const unicas = [...new Set(claves)], out = new Map<string, T>()
  if (!unicas.length) return out
  let v: string, guardados: (T | null | undefined)[]
  try {
    v = await version()
    await preparar(v)
    guardados = await Promise.all(unicas.map((k) => op<T | null | undefined>('readonly', (s) => s.get(`${prefijo}|${k}`))))
  } catch {
    return leer(unicas)
  }
  const faltan = unicas.filter((_, i) => guardados[i] === undefined)
  const nuevos = faltan.length ? await leer(faltan) : new Map<string, T>()
  for (const k of faltan) guardar(`${prefijo}|${k}`, v, nuevos.get(k) ?? null)
  unicas.forEach((k, i) => { const x = guardados[i] ?? nuevos.get(k); if (x != null) out.set(k, x) })
  return out
}
