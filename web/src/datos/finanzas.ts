import { enEspanol } from '../calculo/errores'
import { supabase } from './supabase'

/** La dirección de la app de Finanzas, que se guarda en los datos del usuario (este repositorio es público). Solo https; si no vale, null. */
export function urlFinanzas(v: unknown): string | null {
  try {
    const u = new URL(String(v ?? '').trim())
    return u.protocol === 'https:' ? u.href : null
  } catch { return null }
}

/** Guarda la dirección; vacía, la quita. App la relee sola: la sesión se refresca al guardar. */
export async function guardarFinanzas(texto: string): Promise<void> {
  const url = urlFinanzas(texto)
  if (texto.trim() && !url) throw new Error('Escribe la dirección completa, con https://')
  const { error } = await supabase.auth.updateUser({ data: { finanzas_url: url } })
  if (error) throw new Error(enEspanol(error.message))
}
