// Caché en el navegador (IndexedDB) de lo que más pesa (screener y series): recargar la página no lo vuelve a pedir
// a Supabase (egress). Todo se borra cuando cambia la versión, que es la hora de la última escritura de los scripts.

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

// Una vez por visita: si la versión guardada no es la de ahora, se vacía la caché.
let lista: Promise<void> | null = null
const preparar = (version: string) =>
  (lista ??= (async () => {
    if ((await op<string | undefined>('readonly', (s) => s.get('_version'))) === version) return
    await op('readwrite', (s) => s.clear())
    await op('readwrite', (s) => s.put(version, '_version'))
  })())

/** El dato de la caché si es de esta versión; si no, lo lee y lo guarda. Sin IndexedDB (o si falla), lee sin caché. */
export async function enCache<T>(clave: string, version: () => Promise<string>, leer: () => Promise<T>): Promise<T> {
  try {
    await preparar(await version())
    const g = await op<T | undefined>('readonly', (s) => s.get(clave))
    if (g !== undefined) return g
  } catch {
    return leer()
  }
  const datos = await leer()
  op('readwrite', (s) => s.put(datos, clave)).catch(() => {})
  return datos
}
