/** Los errores de la red y de Supabase llegan en inglés: lo que pasa y qué hacer. Lo que no se reconoce sale tal cual. */
const FRASES: [RegExp, string][] = [
  [/dynamically imported module|importing a module|preload css/i, 'hay una versión nueva de la web: vuelve a cargar la página'],
  [/failed to fetch|networkerror|load failed|network request failed/i, 'no hay conexión con el servidor'],
  [/jwt|refresh token|session.*(missing|expired)/i, 'la sesión ha caducado: sal y vuelve a entrar'],
  [/statement timeout|canceling statement|timed? ?out/i, 'la base ha tardado demasiado: prueba en un momento'],
  [/row-level security|permission denied/i, 'esta cuenta no tiene permiso'],
  [/duplicate key/i, 'ya existe'],
  [/rate limit|for security purposes/i, 'demasiados intentos seguidos: espera un poco'],
]
export const enEspanol = (mensaje: string) => FRASES.find(([r]) => r.test(mensaje))?.[1] ?? mensaje
