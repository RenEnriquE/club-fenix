// Finanzas personales (solo admin). Los datos viven en la tabla fin_movimientos (ver supabase_finanzas.sql)
// y solo se acceden con funciones que validan el token de un admin.
import { supabase } from './supabase'
import { getSession } from './auth'

async function rpc(fn, params) {
  const s = getSession()
  if (!s) throw new Error('Sesion expirada')
  const { data, error } = await supabase.rpc(fn, { p_token: s.token, ...params })
  if (error) throw new Error(error.message)
  return data
}

export const finListar = () => rpc('fin_listar', {})
export const finGuardar = fila => rpc('fin_guardar', { p_fila: fila })
export const finBorrar = id => rpc('fin_borrar', { p_id: id })
