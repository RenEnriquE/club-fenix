import { supabase } from './supabase'

// Trae todas las filas de una consulta, de a 1000 (limite por defecto de Supabase)
async function traerTodo(construir) {
  let todo = []
  let desde = 0
  for (;;) {
    const { data, error } = await construir().range(desde, desde + 999)
    if (error) throw error
    todo = todo.concat(data || [])
    if (!data || data.length < 1000) break
    desde += 1000
  }
  return todo
}

const esCierre = m => /cierre contable/i.test(m.item || '')
const sumar = (lista) => lista.reduce((a, x) => a + (x.monto || 0), 0)

// Resultado de un anio calculado igual que la pagina Egresos:
// ingresos manuales (sin cierre contable) + cuotas de adultos y ninos + torneos + actividades unicas - egresos
export async function flujoAnio(anio) {
  const desde = `${anio}-01-01`
  const hasta = `${anio}-12-31`
  const { data: acts } = await supabase.from('actividades').select('id_actividad').eq('tipo_cobro', 'unico').neq('id_actividad', 999)
  const idsUnicas = (acts || []).map(a => a.id_actividad)
  const [movs, cuotas, torneos, unicas] = await Promise.all([
    traerTodo(() => supabase.from('movimientos').select('id_movimiento,item,tipo,monto').eq('anio', anio).order('id_movimiento')),
    traerTodo(() => supabase.from('pagos').select('monto,personas(atleta)').eq('id_actividad', 0).gte('fecha_pago', desde).lte('fecha_pago', hasta)),
    traerTodo(() => supabase.from('pagos').select('monto').eq('id_actividad', 999).gte('fecha_pago', desde).lte('fecha_pago', hasta)),
    idsUnicas.length
      ? traerTodo(() => supabase.from('pagos').select('monto').in('id_actividad', idsUnicas).gte('fecha_pago', desde).lte('fecha_pago', hasta))
      : Promise.resolve([])
  ])
  const ingManual = sumar(movs.filter(m => m.tipo === 'ingreso' && !esCierre(m)))
  const egresos = sumar(movs.filter(m => m.tipo === 'egreso' && !esCierre(m)))
  const pagos = sumar(cuotas.filter(p => p.personas?.atleta === 'Atleta Adulto' || (p.personas?.atleta || '').includes('Ni'))) + sumar(torneos) + sumar(unicas)
  return { ingManual, pagos, egresos, neto: ingManual + pagos - egresos }
}

// Saldo con que parte un anio: el cierre contable (saldo de apertura) mas el resultado de cada anio cerrado despues de el.
// El cierre contable vale para el anio de su fecha; si cae del 20 al 31 de diciembre vale para el anio siguiente.
export async function saldoAnterior(anioVista) {
  const cierres = await traerTodo(() => supabase.from('movimientos').select('id_movimiento,item,tipo,monto,fecha').ilike('item', '%cierre contable%'))
  if (!cierres.length) return { saldo: 0, cierres: [], anioCierre: null, arrastres: [] }
  const apertura = cierres.filter(c => c.tipo === 'ingreso').reduce((a, c) => a + c.monto, 0) - cierres.filter(c => c.tipo === 'egreso').reduce((a, c) => a + c.monto, 0)
  const f0 = cierres.map(c => c.fecha).filter(Boolean).sort()[0]
  let anioCierre = f0 ? Number(f0.slice(0, 4)) : anioVista
  if (f0 && Number(f0.slice(5, 7)) === 12 && Number(f0.slice(8, 10)) >= 20) anioCierre++
  if (anioVista < anioCierre) return { saldo: 0, cierres, anioCierre, arrastres: [] }
  let saldo = apertura
  const arrastres = []
  for (let y = anioCierre; y < anioVista; y++) {
    const f = await flujoAnio(y)
    // Cierre contable al 31/12/y, igual que el registrado a mano: total de ingresos (incluye el saldo con que partio el anio) y total de egresos
    const ingresos = saldo + f.ingManual + f.pagos
    arrastres.push({ anio: y, ingresos, egresos: f.egresos, neto: f.neto })
    saldo = ingresos - f.egresos
  }
  return { saldo, apertura, cierres, anioCierre, arrastres }
}

// Saldo en caja al cierre del anio indicado (sirve para el Dashboard)
export async function saldoCaja(anio) {
  const [ant, flujo] = await Promise.all([saldoAnterior(anio), flujoAnio(anio)])
  return { ...ant, flujo, anterior: ant.saldo, saldo: ant.saldo + flujo.neto }
}
