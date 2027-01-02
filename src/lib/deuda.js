import { supabase } from './supabase'
import { setPagosAnioAnterior } from './helpers'

// Carga las cuotas pagadas del anio anterior para que el estado de cada socio (al dia / parcial / moroso)
// tambien considere lo que quedo sin pagar al cierre del anio anterior.
export async function cargarDeudaAnioAnterior() {
  const prev = new Date().getFullYear() - 1
  let todo = []
  let desde = 0
  for (;;) {
    const { data, error } = await supabase.from('pagos').select('id_socio,mes,monto').eq('anio', prev).eq('id_actividad', 0).order('id_pago', { ascending: true }).range(desde, desde + 999)
    if (error) throw error
    todo = todo.concat(data || [])
    if (!data || data.length < 1000) break
    desde += 1000
  }
  setPagosAnioAnterior(prev, todo)
}
