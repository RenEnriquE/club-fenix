export const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
export const MESES_SHORT = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
// Fecha de nacimiento con dia y mes 01-01: se uso como valor provisional cuando no se conoce la fecha real
export function fechaNacPorConfirmar(fechaNac) {
  return !!fechaNac && String(fechaNac).slice(5, 10) === '01-01'
}
export const AÑOS = [2024, 2025, 2026, 2027]

// Sedes de entrenamiento (columna personas.sede, ver supabase_sede.sql)
export const SEDES = ['Recoleta', 'Independencia', 'Renca']

// Cuotas pagadas del anio anterior (las carga src/lib/deuda.js o la pagina que ya tiene todos los pagos).
// Asi lo que quedo debiendo al cierre del anio anterior sigue contando como mora en el anio nuevo.
let PAGOS_ANT = null // { anio, porSocio: { id: { mes: monto } } }
export function setPagosAnioAnterior(anio, filas) {
  const porSocio = {}
  ;(filas || []).forEach(p => {
    if (!porSocio[p.id_socio]) porSocio[p.id_socio] = {}
    porSocio[p.id_socio][p.mes] = (porSocio[p.id_socio][p.mes] || 0) + (p.monto || 0)
  })
  PAGOS_ANT = { anio, porSocio }
}
function deudaAnioAnterior(idSocio, atleta, persona) {
  const res = { moroso: false, parcial: false, meses: 0 }
  const anioPrev = new Date().getFullYear() - 1
  if (!PAGOS_ANT || PAGOS_ANT.anio !== anioPrev || !persona) return res
  const mesDesde = mesDesdeCobro(persona, anioPrev)
  const pagado = PAGOS_ANT.porSocio[idSocio] || {}
  for (let m = mesDesde; m <= 12; m++) {
    const p = pagado[m] || 0
    if (p === 0) { res.moroso = true; res.meses++ }
    else if (p < cuotaEsperada(atleta, anioPrev, m)) res.parcial = true
  }
  return res
}

// Cuota esperada segun tipo de atleta y periodo
export function cuotaEsperada(atleta, anio, mes) {
  const esNino = atleta && atleta.includes('Ni')
  const periodo = anio * 100 + mes
  if (periodo >= 202601) {
    // Desde enero 2026: $3.000 todos
    return 3000
  } else if (periodo >= 202507) {
    // Jul 2025 - Dic 2025: nino $2.000, adulto $3.000
    return esNino ? 2000 : 3000
  } else {
    // Antes de jul 2025: nino $1.000, adulto $3.000
    return esNino ? 1000 : 3000
  }
}

// Desde qué mes se debe cobrar en un año dado (segun f_reingreso o f_ini_vig)
function mesDesdeCobro(persona, anio) {
  const fechaRef = persona?.f_reingreso || persona?.f_ini_vig
  if (!fechaRef) return 1
  const d = new Date(fechaRef + 'T12:00:00-04:00')
  const anioRef = d.getFullYear()
  const mesRef = d.getMonth() + 1
  if (anioRef === anio) return mesRef
  if (anioRef < anio) return 1
  return 13 // no corresponde cobrar en este año
}

// Mes hasta el cual se debe cobrar (considerando periodo de gracia de 5 dias)
function mesHastaCobro() {
  const hoy = new Date()
  const dia = hoy.getDate()
  const mes = hoy.getMonth() + 1
  const anio = hoy.getFullYear()
  // Si estamos en los primeros 5 dias del mes, el mes actual aun no vence
  if (dia <= 5) {
    // Del 1 al 5 de enero aun no vence ninguna cuota del anio en curso: mes 0 (todos al dia).
    // (antes devolvia 12, y se exigian los 12 meses del anio nuevo: todos quedaban morosos)
    if (mes === 1) return { mes: 0, anio }
    return { mes: mes - 1, anio }
  }
  return { mes, anio }
}

// Mora de un socio: meses de cuota sin pagar (anio anterior + anio actual hasta el mes vigente),
// descontando los meses pagados por adelantado (meses posteriores al vigente), que cubren esos atrasos.
function calcMora(idSocio, pagos, atleta, persona) {
  const anioActual = new Date().getFullYear()
  const { mes: mesVigente } = mesHastaCobro()
  const ant = deudaAnioAnterior(idSocio, atleta, persona)
  let sinPagar = ant.meses
  let parcial = ant.parcial

  const pagosSocio = pagos.filter(p =>
    p.id_socio === idSocio &&
    p.anio === anioActual &&
    Number(p.id_actividad) === 0
  )
  const porMes = {}
  pagosSocio.forEach(p => { porMes[p.mes] = (porMes[p.mes] || 0) + (p.monto || 0) })

  const mesDesde = mesDesdeCobro(persona, anioActual)
  if (mesVigente >= 1 && mesDesde <= mesVigente) {
    for (let m = mesDesde; m <= mesVigente; m++) {
      const pagadoMes = porMes[m] || 0
      if (pagadoMes === 0) sinPagar++
      else if (pagadoMes < cuotaEsperada(atleta, anioActual, m)) parcial = true
    }
  }

  // Meses pagados por adelantado
  const adelantados = Object.keys(porMes).filter(m => Number(m) > mesVigente && porMes[m] > 0).length
  const pendientes = Math.max(0, sinPagar - adelantados)
  return { pendientes, parcial }
}

export function estadoSocio(idSocio, pagos, atleta, persona) {
  if (atleta === 'Apoderado') return 'al-dia'
  const r = calcMora(idSocio, pagos, atleta, persona)
  if (r.pendientes > 0) return 'moroso'
  if (r.parcial) return 'parcial'
  return 'al-dia'
}

export function mesesPendientes(idSocio, pagos, persona) {
  return calcMora(idSocio, pagos, persona?.atleta, persona).pendientes
}

export function mesesAlDia(idSocio, anio, pagos) {
  return pagos.filter(p =>
    p.id_socio === idSocio &&
    p.anio === anio &&
    Number(p.id_actividad) === 0
  ).length
}

export function estadoLabel(estado) {
  return { 'al-dia': 'Al dia', 'moroso': 'Moroso', 'parcial': 'Parcial' }[estado] || estado
}

export function formatMoney(n) {
  return '$' + Math.round(n).toLocaleString('es-CL')
}

export function pagosPorSocioAnio(idSocio, anio, pagos) {
  return pagos.filter(p => p.id_socio === idSocio && p.anio === anio)
}

export function nombreMostrar(s) {
  if (!s) return ''
  const nombreComp = [s.nombre, s.seg_nombre, s.apellido, s.ap_mat].filter(Boolean).join(' ')
  const apodo = (s.apodo || '').trim()
  const nombre = (s.nombre || '').trim()
  if (apodo && apodo.toLowerCase() !== nombre.toLowerCase()) {
    return `${apodo} - ${nombreComp}`
  }
  return nombreComp
}

// Fecha en formato DD-MM-AAAA. Acepta "AAAA-MM-DD" (o timestamp ISO) o un objeto Date.
// Los textos no pasan por Date para evitar desfases de zona horaria. Devuelve '' si no hay fecha valida.
export function fmtFechaDMA(v) {
  if (!v) return ''
  if (v instanceof Date) {
    if (isNaN(v)) return ''
    return String(v.getDate()).padStart(2, '0') + '-' + String(v.getMonth() + 1).padStart(2, '0') + '-' + v.getFullYear()
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v))
  return m ? m[3] + '-' + m[2] + '-' + m[1] : ''
}
