import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { formatMoney, fmtFechaDMA } from '../lib/helpers'
import { saldoAnterior as calcSaldoAnterior } from '../lib/saldo'

const MESES_ES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
const METODOS = ['Transferencia','Efectivo','Cheque']
const TIPOS = ['ingreso','egreso']

function generarAnios() {
  const anios = []
  for (let a = 2024; a <= new Date().getFullYear(); a++) anios.push(a)
  return anios
}

export default function Egresos({ isAdmin = true }) {
  const [vista, setVista] = useState('resumen') // 'resumen' | 'detalle' | 'categorias'
  const anioActual = new Date().getFullYear()
  const [anio, setAnio] = useState(anioActual)
  const [mes, setMes] = useState(null) // null = todos
  const [movimientos, setMovimientos] = useState([])
  const [categorias, setCategorias] = useState([])
  const [loading, setLoading] = useState(true)
  const [editando, setEditando] = useState(null)
  const [alert, setAlert] = useState(null)
  const [modalCat, setModalCat] = useState(false)
  const [editandoCat, setEditandoCat] = useState(null)
  const [formCat, setFormCat] = useState({ nombre: '', tipo: 'egreso', activa: true, orden: 99 })
  const [savingCat, setSavingCat] = useState(false)
  const [catExpandida, setCatExpandida] = useState(null)
  const [cuotas, setCuotas] = useState([])
  const [torneos, setTorneos] = useState([])
  const [pagosActUnicas, setPagosActUnicas] = useState([])
  const [saldoAnterior, setSaldoAnterior] = useState(0)
  const [arrastres, setArrastres] = useState([]) // resultado de los anios cerrados que se arrastran al saldo
  const [movCierre, setMovCierre] = useState([]) // pagos de actividades unicas (no cuotas, no torneos)
  const [actividadesUnicas, setActividadesUnicas] = useState([]) // actividades tipo 'unico' que no son torneos

  useEffect(() => { cargarCategorias() }, [])
  useEffect(() => { cargar() }, [anio, mes])

  async function cargarCategorias() {
    const { data } = await supabase.from('categorias_movimiento').select('*').order('orden').order('nombre')
    setCategorias(data || [])
  }

  async function cargar() {
    setLoading(true)
    let q = supabase.from('movimientos').select('*').eq('anio', anio).order('fecha').order('id_movimiento')
    if (mes) q = q.eq('mes', mes)
    // Cargar cuotas con tipo de atleta
    // Filtrar cuotas y torneos por año/mes de fecha_pago (no del mes de la cuota)
    const fechaDesde = mes ? `${anio}-${String(mes).padStart(2,'0')}-01` : `${anio}-01-01`
    const fechaHasta = mes
      ? new Date(anio, mes, 0).toISOString().split('T')[0]  // ultimo dia del mes
      : `${anio}-12-31`
    let qc = supabase.from('pagos')
      .select('id_socio,mes,anio,monto,id_actividad,fecha_pago,personas(atleta)')
      .eq('id_actividad', 0)
      .gte('fecha_pago', fechaDesde)
      .lte('fecha_pago', fechaHasta)
    // Cargar pagos de torneos (id_actividad=999)
    let qt = supabase.from('pagos')
      .select('id_socio,mes,anio,monto,id_actividad,fecha_pago')
      .eq('id_actividad', 999)
      .gte('fecha_pago', fechaDesde)
      .lte('fecha_pago', fechaHasta)
    // Cargar actividades unicas (no cuotas ni torneos)
    const { data: dataActUnicas } = await supabase.from('actividades')
      .select('id_actividad,nombre,tipo_cobro')
      .eq('tipo_cobro', 'unico')
      .neq('id_actividad', 999)
    const idsUnicas = (dataActUnicas || []).map(a => a.id_actividad)
    let qau = supabase.from('pagos').select('id_socio,mes,anio,monto,id_actividad,fecha_pago')
      .gte('fecha_pago', fechaDesde).lte('fecha_pago', fechaHasta)
    if (idsUnicas.length > 0) qau = qau.in('id_actividad', idsUnicas)
    else qau = qau.eq('id_actividad', -1) // no traer nada si no hay actividades
    // Calcular saldo anterior: solo el resultado del cierre contable registrado
    const { data: cierreData } = await supabase.from('movimientos')
      .select('*')
      .ilike('item', '%cierre contable%')
    const ingCierre = (cierreData||[]).filter(m=>m.tipo==='ingreso').reduce((a,m)=>a+m.monto,0)
    const egrCierre = (cierreData||[]).filter(m=>m.tipo==='egreso').reduce((a,m)=>a+m.monto,0)
    // Saldo de apertura + resultado de los anios anteriores (antes solo se sumaba el cierre contable)
    let saldoPrev = ingCierre - egrCierre
    let arr = []
    try { const sa = await calcSaldoAnterior(anio); saldoPrev = sa.saldo; arr = sa.arrastres } catch (e) { /* si falla, queda solo el cierre contable */ }
    setSaldoAnterior(saldoPrev)
    setArrastres(arr)
    setMovCierre(cierreData || [])

    const [{ data }, { data: dataCuotas }, { data: dataTorneos }, { data: dataPageActU }] = await Promise.all([q, qc, qt, qau])
    setMovimientos(data || [])
    setCuotas(dataCuotas || [])
    setTorneos(dataTorneos || [])
    setActividadesUnicas(dataActUnicas || [])
    setPagosActUnicas(dataPageActU || [])
    setLoading(false)
  }

  function mostrarAlert(type, msg) {
    setAlert({ type, msg })
    setTimeout(() => setAlert(null), 4000)
  }

  async function eliminar(id) {
    if (!confirm('Eliminar este movimiento?')) return
    await supabase.from('movimientos').delete().eq('id_movimiento', id)
    mostrarAlert('success', 'Movimiento eliminado.')
    cargar()
  }

  // Calculos torneos
  const totalTorneos = torneos.reduce((a, p) => a + (p.monto || 0), 0)

  // Calculos cuotas
  const cuotasAdultos = cuotas.filter(p => p.personas?.atleta === 'Atleta Adulto')
  const cuotasNinos = cuotas.filter(p => p.personas?.atleta && p.personas.atleta.includes('Ni'))
  const totalCuotasAdultos = cuotasAdultos.reduce((a, p) => a + (p.monto || 0), 0)
  const totalCuotasNinos = cuotasNinos.reduce((a, p) => a + (p.monto || 0), 0)
  const totalCuotas = totalCuotasAdultos + totalCuotasNinos

  // Calculos resumen
  const totalActUnicas = pagosActUnicas.reduce((a, p) => a + (p.monto || 0), 0)
  const idsCierre = movCierre.map(m => m.id_movimiento)
  const totalIngresos = movimientos.filter(m => m.tipo === 'ingreso' && !idsCierre.includes(m.id_movimiento)).reduce((a, m) => a + m.monto, 0) + totalCuotas + totalTorneos + totalActUnicas + saldoAnterior
  const totalEgresos = movimientos.filter(m => m.tipo === 'egreso' && !idsCierre.includes(m.id_movimiento)).reduce((a, m) => a + m.monto, 0)
  const saldo = totalIngresos - totalEgresos

  // Agrupar por categoria para resumen
  // IDs de categorias a excluir del resumen normal (se muestran combinadas con ingresos)
  const catTorneosId = categorias.find(c => c.nombre.toLowerCase().includes('orneo'))?.id_categoria

  const porCategoria = categorias.map(cat => {
    const movsCat = movimientos.filter(m => m.id_categoria === cat.id_categoria && !(cat.id_categoria === catTorneosId && m.tipo === 'egreso' && totalTorneos > 0) && !idsCierre.includes(m.id_movimiento))
    const ing = movsCat.filter(m => m.tipo === 'ingreso').reduce((a, m) => a + m.monto, 0)
    const egr = movsCat.filter(m => m.tipo === 'egreso').reduce((a, m) => a + m.monto, 0)
    return { ...cat, ingresos: ing, egresos: egr, saldo: ing - egr, movs: movsCat.length }
  }).filter(c => c.movs > 0)

  // Agrupar por mes para vista mensual (movimientos + cuotas + torneos por fecha_pago)
  const idsCierreArr = movCierre.map(m => m.id_movimiento)
  const porMes = MESES_ES.map((nombre, i) => {
    const mesNum = i + 1
    // Movimientos manuales filtrados por mes de fecha (excluyendo cierre contable)
    const movsMes = movimientos.filter(m => {
      if (idsCierreArr.includes(m.id_movimiento)) return false
      const fp = m.fecha ? new Date(m.fecha + 'T12:00:00-04:00') : null
      return fp ? fp.getMonth() + 1 === mesNum : m.mes === mesNum
    })
    const ingMov = movsMes.filter(m => m.tipo === 'ingreso').reduce((a, m) => a + m.monto, 0)
    const egrMov = movsMes.filter(m => m.tipo === 'egreso').reduce((a, m) => a + m.monto, 0)
    // Cuotas por mes de fecha_pago
    const cuotasMes = cuotas.filter(p => {
      const fp = p.fecha_pago ? new Date(p.fecha_pago + 'T12:00:00-04:00') : null
      return fp ? fp.getMonth() + 1 === mesNum : p.mes === mesNum
    })
    const ingCuotas = cuotasMes.reduce((a, p) => a + (p.monto || 0), 0)
    // Torneos por mes de fecha_pago
    const torneosMes = torneos.filter(p => {
      const fp = p.fecha_pago ? new Date(p.fecha_pago + 'T12:00:00-04:00') : null
      return fp ? fp.getMonth() + 1 === mesNum : p.mes === mesNum
    })
    const ingTorneos = torneosMes.reduce((a, p) => a + (p.monto || 0), 0)
    // Actividades unicas (rifa, fonda, etc) por mes de fecha_pago
    const actUnicasMes = pagosActUnicas.filter(p => {
      const fp = p.fecha_pago ? new Date(p.fecha_pago + 'T12:00:00-04:00') : null
      return fp ? fp.getMonth() + 1 === mesNum : p.mes === mesNum
    })
    const ingActUnicas = actUnicasMes.reduce((a, p) => a + (p.monto || 0), 0)
    // El cierre contable no es un movimiento del mes: va como fila de saldo anterior al inicio de la tabla
    const ing = ingMov + ingCuotas + ingTorneos + ingActUnicas
    const egr = egrMov
    const total = movsMes.length + cuotasMes.length + torneosMes.length + actUnicasMes.length
    return { mes: mesNum, nombre, ingresos: ing, egresos: egr, saldo: ing - egr, movs: total }
  }).filter(m => m.movs > 0)

  // Calcular saldo acumulado mes a mes
  let acumulado = saldoAnterior // el saldo acumulado parte del cierre contable
  const porMesConAcumulado = porMes.map(m => {
    acumulado += m.saldo
    return { ...m, saldoAcumulado: acumulado }
  })

  function abrirNuevaCat() {
    setEditandoCat(null)
    setFormCat({ nombre: '', tipo: 'egreso', activa: true })
    setModalCat(true)
  }

  function abrirEditarCat(cat) {
    setEditandoCat(cat)
    setFormCat({ nombre: cat.nombre, tipo: cat.tipo, activa: cat.activa, orden: cat.orden ?? 99 })
    setModalCat(true)
  }

  async function guardarCat() {
    if (!formCat.nombre.trim()) { mostrarAlert('error', 'El nombre es obligatorio.'); return }
    setSavingCat(true)
    try {
      if (editandoCat) {
        await supabase.from('categorias_movimiento').update(formCat).eq('id_categoria', editandoCat.id_categoria)
      } else {
        await supabase.from('categorias_movimiento').insert([formCat])
      }
      setModalCat(false)
      cargarCategorias()
      mostrarAlert('success', editandoCat ? 'Categoria actualizada.' : 'Categoria creada.')
    } catch(e) { mostrarAlert('error', 'Error: ' + e.message) }
    finally { setSavingCat(false) }
  }

  async function toggleActivaCat(cat) {
    await supabase.from('categorias_movimiento').update({ activa: !cat.activa }).eq('id_categoria', cat.id_categoria)
    cargarCategorias()
  }

  async function eliminarCat(cat) {
    const { count } = await supabase.from('movimientos').select('*', { count: 'exact', head: true }).eq('id_categoria', cat.id_categoria)
    if (count > 0) { mostrarAlert('error', `No se puede eliminar: tiene ${count} movimiento${count!==1?'s':''} asociado${count!==1?'s':''}.`); return }
    if (!confirm(`Eliminar "${cat.nombre}"?`)) return
    await supabase.from('categorias_movimiento').delete().eq('id_categoria', cat.id_categoria)
    cargarCategorias()
    mostrarAlert('success', 'Categoria eliminada.')
  }

  return (
    <div className="content">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Selector anio */}
          {isAdmin ? (
            <select value={anio} onChange={e => setAnio(Number(e.target.value))}
              style={{ padding: '6px 10px', border: '0.5px solid #e2e8f0', borderRadius: 8, fontSize: 13, fontFamily: 'inherit', background: '#fff' }}>
              {generarAnios().map(a => <option key={a}>{a}</option>)}
            </select>
          ) : (
            <span style={{padding:'6px 10px',fontWeight:600,color:'#1a5e3a',fontSize:13}}>{anioActual}</span>
          )}
          {/* Selector mes */}
          <select value={mes || ''} onChange={e => setMes(e.target.value ? Number(e.target.value) : null)}
            style={{ padding: '6px 10px', border: '0.5px solid #e2e8f0', borderRadius: 8, fontSize: 13, fontFamily: 'inherit', background: '#fff' }}>
            <option value="">Todos los meses</option>
            {MESES_ES.map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
          </select>
          {/* Tabs vista */}
          <div style={{ display: 'flex', gap: 4 }}>
            {[
              { key: 'resumen', icon: 'ti-chart-bar', label: 'Resumen' },
              { key: 'detalle', icon: 'ti-list', label: 'Detalle' },
              ...(isAdmin ? [{ key: 'categorias', icon: 'ti-tag', label: 'Categorias' }] : []),
            ].map(t => (
              <button key={t.key} className={`btn ${vista === t.key ? 'primary' : ''}`}
                onClick={() => setVista(t.key)} style={{ fontSize: 12, padding: '6px 12px' }}>
                <i className={`ti ${t.icon}`}></i>{t.label}
              </button>
            ))}
          </div>
        </div>
        {isAdmin && (
          <button className="btn primary" onClick={() => setEditando({})}>
            <i className="ti ti-plus"></i>Nuevo movimiento
          </button>
        )}
      </div>

      {alert && <div className={`alert ${alert.type}`} style={{ marginBottom: 12 }}>{alert.msg}</div>}

      {/* KPIs */}
      {!loading && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, marginBottom: 16 }}>
          {[
            { label: 'Total ingresos', val: formatMoney(totalIngresos), color: '#16a34a', bg: '#f0fdf4', border: '#a7f3d0' },
            { label: 'Total egresos', val: formatMoney(totalEgresos), color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
            { label: 'Saldo', val: formatMoney(saldo), color: saldo >= 0 ? '#1d4ed8' : '#dc2626', bg: saldo >= 0 ? '#eff6ff' : '#fef2f2', border: saldo >= 0 ? '#bfdbfe' : '#fecaca' },

            { label: 'Movimientos', val: movimientos.length + cuotas.length + torneos.length, color: '#64748b', bg: '#f8fafc', border: '#e2e8f0' },
          ].map((k, i) => (
            <div key={i} style={{ background: k.bg, border: `0.5px solid ${k.border}`, borderRadius: 10, padding: '10px 14px' }}>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: 4 }}>{k.label}</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: k.color }}>{k.val}</div>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="loading-center"><div className="spinner"></div></div>
      ) : movimientos.length === 0 && cuotas.length === 0 && torneos.length === 0 ? (
        <div className="card"><div className="empty"><i className="ti ti-receipt-off"></i>Sin movimientos en este periodo</div></div>
      ) : (
        <>
          {/* VISTA RESUMEN */}
          {vista === 'resumen' && (
            <div style={{ display: 'grid', gap: 16 }}>
              {/* Resumen por categoria */}
              <div className="card">
                <div className="card-title"><i className="ti ti-layout-list"></i>Por categoria</div>
                <div>
                <div style={{ display:'grid', gridTemplateColumns:'minmax(0,1fr) minmax(180px,240px)', gap:8, padding:'0 12px 6px', fontSize:10, fontWeight:700, color:'#94a3b8', textTransform:'uppercase' }}>
                  <div></div>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:6, textAlign:'right' }}>
                    <span>Ingresos</span><span>Egresos</span><span>Saldo</span>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {/* Cuotas adultos */}
                  {totalCuotasAdultos > 0 && (
                    <div style={{background:'#f0fdf4',border:'0.5px solid #a7f3d0',borderRadius:8,padding:'10px 12px',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(180px,240px)',gap:8,alignItems:'center'}}>
                      <div style={{fontWeight:600,color:'#1a5e3a',display:'flex',alignItems:'center',gap:6,minWidth:0,wordBreak:'break-word'}}>
                        <i className="ti ti-users" style={{fontSize:14,flexShrink:0}}></i>Ingresos Cuotas Socios Adultos
                      </div>
                      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6,textAlign:'right',fontSize:12}}>
                        <span style={{color:'#16a34a',fontWeight:600}}>{formatMoney(totalCuotasAdultos)}</span>
                        <span style={{color:'#94a3b8'}}>-</span>
                        <span style={{color:'#1d4ed8',fontWeight:700}}>{formatMoney(totalCuotasAdultos)}</span>
                      </div>
                    </div>
                  )}
                  {/* Cuotas ninos */}
                  {totalCuotasNinos > 0 && (
                    <div style={{background:'#f0fdf4',border:'0.5px solid #a7f3d0',borderRadius:8,padding:'10px 12px',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(180px,240px)',gap:8,alignItems:'center'}}>
                      <div style={{fontWeight:600,color:'#1a5e3a',display:'flex',alignItems:'center',gap:6,minWidth:0,wordBreak:'break-word'}}>
                        <i className="ti ti-users" style={{fontSize:14,flexShrink:0}}></i>Ingresos Cuotas Socios Ninos
                      </div>
                      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6,textAlign:'right',fontSize:12}}>
                        <span style={{color:'#16a34a',fontWeight:600}}>{formatMoney(totalCuotasNinos)}</span>
                        <span style={{color:'#94a3b8'}}>-</span>
                        <span style={{color:'#1d4ed8',fontWeight:700}}>{formatMoney(totalCuotasNinos)}</span>
                      </div>
                    </div>
                  )}
                  {/* Torneos - fila combinada ingresos atletas + egresos organizador */}
                  {(() => {
                    const catTorneos = categorias.find(c => c.nombre.toLowerCase().includes('orneo'))
                    const egresosTorneos = catTorneos
                      ? movimientos.filter(m => m.id_categoria === catTorneos.id_categoria && m.tipo === 'egreso').reduce((a,m) => a+m.monto, 0)
                      : 0
                    const saldoTorneos = totalTorneos - egresosTorneos
                    if (totalTorneos === 0 && egresosTorneos === 0) return null
                    return (
                      <div style={{background:'#fff7ed',border:'0.5px solid #fed7aa',borderRadius:8,padding:'10px 12px',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(180px,240px)',gap:8,alignItems:'center'}}>
                        <div style={{fontWeight:600,color:'#c2410c',display:'flex',alignItems:'center',gap:6,minWidth:0,wordBreak:'break-word'}}>
                          <i className="ti ti-trophy" style={{fontSize:14,flexShrink:0}}></i>Torneos
                        </div>
                        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6,textAlign:'right',fontSize:12}}>
                          <span style={{color:totalTorneos>0?'#16a34a':'#94a3b8',fontWeight:600}}>{totalTorneos>0?formatMoney(totalTorneos):'-'}</span>
                          <span style={{color:egresosTorneos>0?'#dc2626':'#94a3b8',fontWeight:600}}>{egresosTorneos>0?formatMoney(egresosTorneos):'-'}</span>
                          <span style={{fontWeight:700,color:saldoTorneos>=0?'#1d4ed8':'#dc2626'}}>{formatMoney(saldoTorneos)}</span>
                        </div>
                      </div>
                    )
                  })()}
                  {/* Cierre Contable */}
                  {saldoAnterior !== 0 && (() => {
                    const expandidaC = catExpandida === 'cierre-contable'
                    return (
                      <div style={{background:'#fffbeb',border:'0.5px solid #fde68a',borderRadius:8,overflow:'hidden'}}>
                        <div onClick={() => setCatExpandida(expandidaC ? null : 'cierre-contable')}
                          style={{cursor:'pointer',padding:'10px 12px',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(180px,240px)',gap:8,alignItems:'center'}}>
                          <div style={{fontWeight:600,color:'#92400e',display:'flex',alignItems:'center',gap:6,minWidth:0,wordBreak:'break-word'}}>
                            <i className={`ti ti-chevron-${expandidaC?'down':'right'}`} style={{fontSize:12,color:'#94a3b8',flexShrink:0}}></i>
                            <i className="ti ti-history" style={{fontSize:14,flexShrink:0}}></i>Cierre Contable
                          </div>
                          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6,textAlign:'right',fontSize:12}}>
                            <span style={{color:saldoAnterior>=0?'#16a34a':'#94a3b8',fontWeight:600}}>{saldoAnterior>=0?formatMoney(saldoAnterior):'-'}</span>
                            <span style={{color:'#94a3b8'}}>-</span>
                            <span style={{fontWeight:700,color:saldoAnterior>=0?'#1d4ed8':'#dc2626'}}>{formatMoney(saldoAnterior)}</span>
                          </div>
                        </div>
                        {expandidaC && (
                          <div style={{borderTop:'0.5px solid #fde68a'}}>
                            {arrastres.length === 0 && movCierre.map(m => (
                              <div key={m.id_movimiento} style={{padding:'8px 12px 8px 30px',borderTop:'0.5px solid #fef3c7',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:6,fontSize:12}}>
                                <div>
                                  <div style={{color:'var(--text-2)'}}>{m.item}</div>
                                  <div style={{color:'#94a3b8',fontSize:11}}>{fmtFechaDMA(m.fecha)}</div>
                                </div>
                                <span style={{fontWeight:600,color:m.tipo==='ingreso'?'#16a34a':'#dc2626'}}>
                                  {m.tipo==='ingreso'?'+':'-'}{formatMoney(m.monto)}
                                </span>
                              </div>
                            ))}
                            {arrastres.length > 0 && (() => {
                              const u = arrastres[arrastres.length - 1]
                              const fila = (tipo, monto) => (
                                <div style={{padding:'8px 12px 8px 30px',borderTop:'0.5px solid #fef3c7',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:6,fontSize:13}}>
                                  <div>
                                    <div style={{color:'var(--text-2)'}}>Cierre Contable al 31/12/{u.anio}</div>
                                    <div style={{color:'#94a3b8',fontSize:11}}>{tipo === 'ingreso' ? 'Total ingresos ' : 'Total egresos '}{u.anio} (se actualiza solo)</div>
                                  </div>
                                  <span style={{fontWeight:600,color:tipo==='ingreso'?'#16a34a':'#dc2626'}}>{tipo==='ingreso'?'+':'-'}{formatMoney(monto)}</span>
                                </div>
                              )
                              return <>{fila('ingreso', u.ingresos)}{fila('egreso', u.egresos)}</>
                            })()}
                          </div>
                        )}
                      </div>
                    )
                  })()}
                  {/* Actividades unicas (rifa, etc) */}
                  {actividadesUnicas.map(act => {
                    const pagosAct = pagosActUnicas.filter(p => p.id_actividad === act.id_actividad)
                    const catCoincide = categorias.find(c => c.nombre.trim().toLowerCase() === act.nombre.trim().toLowerCase())
                    const movsCatAct = catCoincide
                      ? movimientos.filter(m => m.id_categoria === catCoincide.id_categoria && !idsCierre.includes(m.id_movimiento))
                      : []
                    const totalAct = pagosAct.reduce((a, p) => a + (p.monto || 0), 0)
                    const egresosAct = movsCatAct.filter(m => m.tipo === 'egreso').reduce((a,m) => a+m.monto, 0)
                    const ingresosManualesAct = movsCatAct.filter(m => m.tipo === 'ingreso').reduce((a,m) => a+m.monto, 0)
                    const totalIngAct = totalAct + ingresosManualesAct
                    if (totalIngAct === 0 && egresosAct === 0) return null
                    const saldoAct = totalIngAct - egresosAct
                    const expandidaAct = catExpandida === `act-${act.id_actividad}`
                    const movsOrdenados = movsCatAct.slice().sort((a,b) => new Date(b.fecha||0) - new Date(a.fecha||0))
                    return (
                      <div key={`act-${act.id_actividad}`} style={{background:'#faf5ff',border:'0.5px solid #e9d5ff',borderRadius:8,overflow:'hidden'}}>
                        <div onClick={() => (movsCatAct.length>0 || totalAct>0) && setCatExpandida(expandidaAct ? null : `act-${act.id_actividad}`)}
                          style={{cursor: (movsCatAct.length>0 || totalAct>0) ? 'pointer' : 'default',padding:'10px 12px',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(180px,240px)',gap:8,alignItems:'center'}}>
                          <div style={{fontWeight:600,color:'#7c3aed',display:'flex',alignItems:'center',gap:6,minWidth:0,wordBreak:'break-word'}}>
                            {(movsCatAct.length>0 || totalAct>0) && <i className={`ti ti-chevron-${expandidaAct?'down':'right'}`} style={{fontSize:12,color:'#94a3b8',flexShrink:0}}></i>}
                            <i className="ti ti-ticket" style={{fontSize:14,flexShrink:0}}></i>{act.nombre}
                          </div>
                          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6,textAlign:'right',fontSize:12}}>
                            <span style={{color:totalIngAct>0?'#16a34a':'#94a3b8',fontWeight:600}}>{totalIngAct>0?formatMoney(totalIngAct):'-'}</span>
                            <span style={{color:egresosAct>0?'#dc2626':'#94a3b8',fontWeight:600}}>{egresosAct>0?formatMoney(egresosAct):'-'}</span>
                            <span style={{fontWeight:700,color:saldoAct>=0?'#1d4ed8':'#dc2626'}}>{formatMoney(saldoAct)}</span>
                          </div>
                        </div>
                        {expandidaAct && (
                          <div style={{borderTop:'0.5px solid #e9d5ff'}}>
                            {totalAct > 0 && (
                              <div style={{padding:'8px 12px 8px 30px',borderTop:'0.5px solid #f3e8ff',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:6,fontSize:12,background:'#faf5ff'}}>
                                <div>
                                  <div style={{color:'var(--text-2)',fontWeight:600}}>Aporte socios</div>
                                  <div style={{color:'#94a3b8',fontSize:11}}>{pagosAct.length} pago{pagosAct.length!==1?'s':''} de inscripcion</div>
                                </div>
                                <span style={{fontWeight:600,color:'#16a34a'}}>+{formatMoney(totalAct)}</span>
                              </div>
                            )}
                            {movsOrdenados.map(m => {
                              const personasEquiv = (m.tipo === 'ingreso' && act.monto_default > 0)
                                ? Math.round(m.monto / act.monto_default)
                                : null
                              return (
                              <div key={m.id_movimiento} style={{padding:'8px 12px 8px 30px',borderTop:'0.5px solid #f3e8ff',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:6,fontSize:12}}>
                                <div>
                                  <div style={{color:'var(--text-2)'}}>{m.item}</div>
                                  <div style={{color:'#94a3b8',fontSize:11}}>{fmtFechaDMA(m.fecha)}{m.obs ? ` \u00b7 ${m.obs}` : ''}</div>
                                </div>
                                <div style={{textAlign:'right'}}>
                                  <div style={{fontWeight:600,color:m.tipo==='ingreso'?'#16a34a':'#dc2626'}}>
                                    {m.tipo==='ingreso'?'+':'-'}{formatMoney(m.monto)}
                                  </div>
                                  {personasEquiv > 0 && (
                                    <div style={{fontSize:10,color:'#7c3aed'}}>&asymp; {personasEquiv} asistente{personasEquiv!==1?'s':''} adicional{personasEquiv!==1?'es':''}</div>
                                  )}
                                </div>
                              </div>
                            )})}
                          </div>
                        )}
                      </div>
                    )
                  })}
                  {/* Categorias normales */}
                  {porCategoria.filter(cat => !actividadesUnicas.some(act => act.nombre.trim().toLowerCase() === cat.nombre.trim().toLowerCase())).map(cat => {
                    const expandida = catExpandida === cat.id_categoria
                    const movsCat = movimientos.filter(m => m.id_categoria === cat.id_categoria && !(cat.id_categoria === catTorneosId && m.tipo === 'egreso' && totalTorneos > 0) && !idsCierre.includes(m.id_movimiento))
                    const movsOrdenados = movsCat.slice().sort((a,b) => new Date(b.fecha||0) - new Date(a.fecha||0))
                    return (
                      <div key={cat.id_categoria} style={{background:'#fff',border:'0.5px solid #e2e8f0',borderRadius:8,overflow:'hidden'}}>
                        <div onClick={() => setCatExpandida(expandida ? null : cat.id_categoria)}
                          style={{cursor:'pointer',padding:'10px 12px',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(180px,240px)',gap:8,alignItems:'center'}}
                          className="hoverable">
                          <div style={{fontWeight:600,color:'#1e293b',display:'flex',alignItems:'center',gap:6,minWidth:0,wordBreak:'break-word'}}>
                            <i className={`ti ti-chevron-${expandida?'down':'right'}`} style={{fontSize:12,color:'#94a3b8',flexShrink:0}}></i>
                            {cat.nombre}
                          </div>
                          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6,textAlign:'right',fontSize:12}}>
                            <span style={{color:cat.ingresos>0?'#16a34a':'#94a3b8',fontWeight:600}}>{cat.ingresos>0?formatMoney(cat.ingresos):'-'}</span>
                            <span style={{color:cat.egresos>0?'#dc2626':'#94a3b8',fontWeight:600}}>{cat.egresos>0?formatMoney(cat.egresos):'-'}</span>
                            <span style={{fontWeight:700,color:cat.saldo>=0?'#1d4ed8':'#dc2626'}}>{formatMoney(cat.saldo)}</span>
                          </div>
                        </div>
                        {expandida && (
                          <div style={{borderTop:'0.5px solid #e2e8f0'}}>
                            {movsOrdenados.map(m => (
                              <div key={m.id_movimiento} style={{padding:'8px 12px 8px 30px',borderTop:'0.5px solid #f1f5f9',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:6,fontSize:12,background:'#f8fafc'}}>
                                <div>
                                  <div style={{color:'var(--text-2)'}}>{m.item}</div>
                                  <div style={{color:'#94a3b8',fontSize:11}}>{fmtFechaDMA(m.fecha)}{m.obs ? ` \u00b7 ${m.obs}` : ''}</div>
                                </div>
                                <span style={{fontWeight:600,color:m.tipo==='ingreso'?'#16a34a':'#dc2626'}}>
                                  {m.tipo==='ingreso'?'+':'-'}{formatMoney(m.monto)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                  {/* Sin categoria */}
                  {(() => {
                    const sinCat = movimientos.filter(m => !m.id_categoria)
                    const ing = sinCat.filter(m => m.tipo === 'ingreso').reduce((a,m) => a+m.monto, 0)
                    const egr = sinCat.filter(m => m.tipo === 'egreso').reduce((a,m) => a+m.monto, 0)
                    if (sinCat.length === 0) return null
                    const expandida = catExpandida === 'sin-cat'
                    const sinCatOrdenado = sinCat.slice().sort((a,b) => new Date(b.fecha||0)-new Date(a.fecha||0))
                    return (
                      <div style={{background:'#fffbeb',border:'0.5px solid #fde68a',borderRadius:8,overflow:'hidden'}}>
                        <div onClick={() => setCatExpandida(expandida ? null : 'sin-cat')}
                          style={{cursor:'pointer',padding:'10px 12px',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(180px,240px)',gap:8,alignItems:'center'}}>
                          <div style={{fontWeight:600,color:'#92400e',display:'flex',alignItems:'center',gap:6,minWidth:0,wordBreak:'break-word'}}>
                            <i className={`ti ti-chevron-${expandida?'down':'right'}`} style={{fontSize:12,color:'#94a3b8',flexShrink:0}}></i>
                            Sin categoria
                          </div>
                          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6,textAlign:'right',fontSize:12}}>
                            <span style={{color:ing>0?'#16a34a':'#94a3b8',fontWeight:600}}>{ing>0?formatMoney(ing):'-'}</span>
                            <span style={{color:egr>0?'#dc2626':'#94a3b8',fontWeight:600}}>{egr>0?formatMoney(egr):'-'}</span>
                            <span style={{fontWeight:700,color:(ing-egr)>=0?'#1d4ed8':'#dc2626'}}>{formatMoney(ing-egr)}</span>
                          </div>
                        </div>
                        {expandida && (
                          <div style={{borderTop:'0.5px solid #fde68a'}}>
                            {sinCatOrdenado.map(m => (
                              <div key={m.id_movimiento} style={{padding:'8px 12px 8px 30px',borderTop:'0.5px solid #fef3c7',display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:6,fontSize:12}}>
                                <div>
                                  <div style={{color:'var(--text-2)'}}>{m.item}</div>
                                  <div style={{color:'#94a3b8',fontSize:11}}>{fmtFechaDMA(m.fecha)}{m.obs ? ` \u00b7 ${m.obs}` : ''}</div>
                                </div>
                                <span style={{fontWeight:600,color:m.tipo==='ingreso'?'#16a34a':'#dc2626'}}>
                                  {m.tipo==='ingreso'?'+':'-'}{formatMoney(m.monto)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })()}
                  {/* TOTAL */}
                  <div style={{background:'#f1f5f9',border:'1px solid #cbd5e1',borderRadius:8,padding:'12px',display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(180px,240px)',gap:8,alignItems:'center'}}>
                    <div style={{fontWeight:700,fontSize:14}}>TOTAL</div>
                    <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:6,textAlign:'right',fontSize:13}}>
                      <span style={{color:'#16a34a',fontWeight:700}}>{formatMoney(totalIngresos)}</span>
                      <span style={{color:'#dc2626',fontWeight:700}}>{formatMoney(totalEgresos)}</span>
                      <span style={{fontWeight:700,color:saldo>=0?'#1d4ed8':'#dc2626'}}>{formatMoney(saldo)}</span>
                    </div>
                  </div>
                </div>
                </div>
              </div>

              {/* Resumen por mes */}
              {!mes && (
                <div className="card">
                  <div className="card-title"><i className="ti ti-calendar-stats"></i>Por mes</div>
                  <div style={{ overflowX: 'auto' }}>
                    <table className="tbl" style={{minWidth:420}}>
                      <thead>
                        <tr>
                          <th style={{minWidth:110}}>Mes</th>
                          <th style={{ width: 110, textAlign: 'right' }}>Ingresos</th>
                          <th style={{ width: 110, textAlign: 'right' }}>Egresos</th>
                          <th style={{ width: 110, textAlign: 'right' }}>Saldo</th>
                          <th style={{ width: 60, textAlign: 'center' }}>Movs</th>
                        </tr>
                      </thead>
                      <tbody>
                        {saldoAnterior !== 0 && (
                          <tr style={{ background: '#fffbeb' }}>
                            <td style={{ fontWeight: 500, color: '#92400e', whiteSpace:'normal' }}>Cierre Contable al 31/12/{anio - 1}</td>
                            <td style={{ textAlign: 'right', color: saldoAnterior > 0 ? '#16a34a' : '#94a3b8' }}>{saldoAnterior > 0 ? formatMoney(saldoAnterior) : '-'}</td>
                            <td style={{ textAlign: 'right', color: saldoAnterior < 0 ? '#dc2626' : '#94a3b8' }}>{saldoAnterior < 0 ? formatMoney(-saldoAnterior) : '-'}</td>
                            <td style={{ textAlign: 'right', fontWeight: 600, color: saldoAnterior >= 0 ? '#1d4ed8' : '#dc2626' }}>{formatMoney(saldoAnterior)}</td>
                            <td style={{ textAlign: 'center', color: '#64748b', fontSize: 12 }}>-</td>
                          </tr>
                        )}
                        {porMesConAcumulado.map(m => (
                          <tr key={m.mes} style={{ cursor: 'pointer' }} onClick={() => setMes(m.mes)}>
                            <td style={{ fontWeight: 500, whiteSpace:'normal', wordBreak:'break-word' }}>{m.nombre} {anio}</td>
                            <td style={{ textAlign: 'right', color: m.ingresos > 0 ? '#16a34a' : '#94a3b8' }}>
                              {m.ingresos > 0 ? formatMoney(m.ingresos) : '-'}
                            </td>
                            <td style={{ textAlign: 'right', color: m.egresos > 0 ? '#dc2626' : '#94a3b8' }}>
                              {m.egresos > 0 ? formatMoney(m.egresos) : '-'}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 600, color: m.saldoAcumulado >= 0 ? '#1d4ed8' : '#dc2626' }}>
                              {formatMoney(m.saldoAcumulado)}
                            </td>
                            <td style={{ textAlign: 'center', color: '#64748b', fontSize: 12 }}>{m.movs}</td>
                          </tr>
                        ))}
                        <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                          <td>TOTAL {anio}</td>
                          <td style={{ textAlign: 'right', color: '#16a34a' }}>{formatMoney(totalIngresos)}</td>
                          <td style={{ textAlign: 'right', color: '#dc2626' }}>{formatMoney(totalEgresos)}</td>
                          <td style={{ textAlign: 'right', color: saldo >= 0 ? '#1d4ed8' : '#dc2626' }}>{formatMoney(saldo)}</td>
                          <td style={{ textAlign: 'center', color: '#64748b' }}>{movimientos.length}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <p style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 8 }}>Haz clic en un mes para filtrar el detalle</p>
                </div>
              )}
            </div>
          )}

          {/* CUOTAS POR MES */}

          {/* VISTA DETALLE */}
          {vista === 'detalle' && (
            <div className="card">
              <div className="card-title">
                <i className="ti ti-list"></i>
                Movimientos {mes ? `${MESES_ES[mes - 1]} ${anio}` : anio}
              </div>
              <div>
                <table className="tbl" style={{ fontSize: 12, tableLayout: 'auto' }}>
                  <thead>
                    <tr>
                      <th style={{ width: 'auto' }}>Movimiento</th>
                      <th style={{ width: 90, textAlign: 'right' }}>Monto</th>
                      <th style={{ width: 90 }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Combinar movimientos + cuotas + torneos, ordenados por fecha desc */}
                    {[
                      ...movimientos.map(m => ({
                        key: `mov-${m.id_movimiento}`,
                        fecha: m.fecha,
                        mes: m.mes,
                        tipo: m.tipo,
                        item: m.item,
                        categoria: categorias.find(c => c.id_categoria === m.id_categoria)?.nombre || m.item,
                        monto: m.monto,
                        metodo: m.metodo_pago,
                        obs: [m.obs, m.obs_detalle].filter(Boolean).join(' - ') || '-',
                        editable: true,
                        id: m.id_movimiento,
                        raw: m
                      })),
                      ...(() => {
                        // Agrupar cuotas por mes y tipo
                        const grupos = {}
                        cuotas.forEach(p => {
                          const esNino = p.personas?.atleta && p.personas.atleta.includes('Ni')
                          // Agrupar por mes/anio de fecha_pago real
                          const fp = p.fecha_pago ? new Date(p.fecha_pago + 'T12:00:00-04:00') : null
                          const mesPago = fp ? fp.getMonth() + 1 : p.mes
                          const anioPago = fp ? fp.getFullYear() : p.anio
                          const key = `${anioPago}-${mesPago}-${esNino?'nino':'adulto'}`
                          if (!grupos[key]) grupos[key] = { mes: mesPago, anio: anioPago, esNino, monto: 0, cant: 0, fecha: null }
                          grupos[key].monto += p.monto || 0
                          grupos[key].cant++
                        })
                        return Object.values(grupos).map(g => ({
                          key: `cuota-${g.anio}-${g.mes}-${g.esNino?'nino':'adulto'}`,
                          fecha: g.fecha,
                          mes: g.mes,
                          anio: g.anio,
                          tipo: 'ingreso',
                          item: g.esNino ? `Cuotas Socios Ninos - ${MESES_ES[g.mes-1]} ${g.anio}` : `Cuotas Socios Adultos - ${MESES_ES[g.mes-1]} ${g.anio}`,
                          categoria: g.esNino ? 'Cuotas Socios Ninos' : 'Cuotas Socios Adultos',
                          monto: g.monto,
                          metodo: '-',
                          obs: `${g.cant} pago${g.cant!==1?'s':''}`,
                          editable: false,
                          id: null
                        }))
                      })(),
                      ...(() => {
                        // Agrupar torneos por mes
                        const grupos = {}
                        torneos.forEach(p => {
                          const fp = p.fecha_pago ? new Date(p.fecha_pago + 'T12:00:00-04:00') : null
                          const mesPago = fp ? fp.getMonth() + 1 : p.mes
                          const anioPago = fp ? fp.getFullYear() : p.anio
                          const key = `${anioPago}-${mesPago}`
                          if (!grupos[key]) grupos[key] = { mes: mesPago, anio: anioPago, monto: 0, cant: 0, fecha: null }
                          grupos[key].monto += p.monto || 0
                          grupos[key].cant++
                        })
                        return Object.values(grupos).map(g => ({
                          key: `torneo-${g.anio}-${g.mes}`,
                          fecha: g.fecha,
                          mes: g.mes,
                          anio: g.anio,
                          tipo: 'ingreso',
                          item: `Torneos - ${MESES_ES[g.mes-1]} ${g.anio}`,
                          categoria: 'Torneos',
                          monto: g.monto,
                          metodo: '-',
                          obs: `${g.cant} inscripcion${g.cant!==1?'es':''}`,
                          editable: false,
                          id: null
                        }))
                      })()
                    ].sort((a,b) => {
                      const fa = a.fecha ? new Date(a.fecha) : new Date(anio, (a.mes||1)-1, 1)
                      const fb = b.fecha ? new Date(b.fecha) : new Date(anio, (b.mes||1)-1, 1)
                      return fb - fa
                    }).map(m => (
                      <tr key={m.key}>
                        <td>
                          <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginBottom:3}}>
                            <span style={{
                              fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 4,
                              background: m.tipo === 'ingreso' ? '#f0fdf4' : '#fef2f2',
                              color: m.tipo === 'ingreso' ? '#16a34a' : '#dc2626',
                              border: `0.5px solid ${m.tipo === 'ingreso' ? '#a7f3d0' : '#fecaca'}`
                            }}>
                              {m.tipo === 'ingreso' ? 'Ingreso' : 'Egreso'}
                            </span>
                            <span style={{fontWeight:600,fontSize:13,wordBreak:'break-word'}}>{m.item}</span>
                          </div>
                          <div style={{fontSize:11,color:'var(--text-3)',display:'flex',gap:6,flexWrap:'wrap'}}>
                            <span>{m.fecha ? fmtFechaDMA(m.fecha) : `${MESES_ES[(m.mes||1)-1].substring(0,3)} ${m.anio||anio}`}</span>
                            {m.categoria && <span>&middot; {m.categoria}</span>}
                            {m.metodo && m.metodo !== '-' && <span>&middot; {m.metodo}</span>}
                          </div>
                          {m.obs && m.obs !== '-' && (
                            <div style={{fontSize:11,color:'#94a3b8',fontStyle:'italic',marginTop:2,wordBreak:'break-word'}}>{m.obs}</div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: m.tipo === 'ingreso' ? '#16a34a' : '#dc2626', whiteSpace: 'nowrap' }}>
                          {m.tipo === 'ingreso' ? '+' : '-'}{formatMoney(m.monto)}
                        </td>
                        <td style={{ overflow: 'visible', whiteSpace: 'normal', textOverflow: 'clip' }}>
                          {m.editable && isAdmin && (
                            <div style={{ display: 'flex', gap: 4, justifyContent:'flex-end' }}>
                              <button className="btn sm" onClick={() => setEditando(m.raw)} title="Editar" style={{padding:'4px 6px'}}><i className="ti ti-pencil"></i></button>
                              <button className="btn sm danger" onClick={() => eliminar(m.id)} title="Eliminar" style={{padding:'4px 6px'}}><i className="ti ti-trash"></i></button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                    <tr style={{ background: '#f8fafc', fontWeight: 700, fontSize: 13 }}>
                      <td>TOTAL</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ color: '#16a34a', fontSize: 11 }}>+{formatMoney(totalIngresos)}</div>
                        <div style={{ color: '#dc2626', fontSize: 11 }}>-{formatMoney(totalEgresos)}</div>
                        <div style={{ color: saldo >= 0 ? '#1d4ed8' : '#dc2626' }}>{formatMoney(saldo)}</div>
                      </td>
                      <td></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* VISTA CATEGORIAS */}
      {!loading && vista === 'categorias' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div className="card-title" style={{ marginBottom: 0 }}>
              <i className="ti ti-tag"></i>Categorias de movimientos
            </div>
            <button className="btn primary" onClick={abrirNuevaCat} style={{ fontSize: 12 }}>
              <i className="ti ti-plus"></i>Nueva categoria
            </button>
          </div>
          <div className="tbl-wrap">
            <table className="tbl" style={{tableLayout:'auto'}}>
              <thead>
                <tr>
                  <th style={{width:'auto'}}>Categoria</th>
                  <th style={{ width: 90 }}></th>
                </tr>
              </thead>
              <tbody>
                {categorias.map(cat => (
                  <tr key={cat.id_categoria}>
                    <td>
                      <div style={{ fontWeight: 600, fontSize:14, wordBreak:'break-word' }}>{cat.nombre}</div>
                      <div style={{ display:'flex', gap:6, alignItems:'center', flexWrap:'wrap', marginTop:4 }}>
                        <span style={{fontSize:10,color:'#94a3b8'}}>Orden {cat.orden ?? 99}</span>
                        <span style={{
                          fontSize: 10, padding: '1px 7px', borderRadius: 4, fontWeight: 600,
                          background: cat.tipo === 'ingreso' ? '#f0fdf4' : cat.tipo === 'egreso' ? '#fef2f2' : '#eff6ff',
                          color: cat.tipo === 'ingreso' ? '#16a34a' : cat.tipo === 'egreso' ? '#dc2626' : '#1d4ed8',
                          border: `0.5px solid ${cat.tipo === 'ingreso' ? '#a7f3d0' : cat.tipo === 'egreso' ? '#fecaca' : '#bfdbfe'}`
                        }}>
                          {cat.tipo === 'ingreso' ? 'Ingreso' : cat.tipo === 'egreso' ? 'Egreso' : 'Ambos'}
                        </span>
                        <button onClick={() => toggleActivaCat(cat)} style={{
                          background: cat.activa ? '#f0fdf4' : '#f8fafc',
                          border: `0.5px solid ${cat.activa ? '#a7f3d0' : '#e2e8f0'}`,
                          borderRadius: 6, padding: '1px 8px', fontSize: 10, fontWeight: 600,
                          color: cat.activa ? '#16a34a' : '#94a3b8', cursor: 'pointer', fontFamily: 'inherit'
                        }}>
                          {cat.activa ? 'Activa' : 'Inactiva'}
                        </button>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, justifyContent:'flex-end' }}>
                        <button className="btn sm" onClick={() => abrirEditarCat(cat)}><i className="ti ti-pencil"></i></button>
                        <button className="btn sm danger" onClick={() => eliminarCat(cat)}><i className="ti ti-trash"></i></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal nueva / editar categoria */}
      {modalCat && (
        <div className="modal-bg open" onClick={e => e.target === e.currentTarget && setModalCat(false)}>
          <div className="modal">
            <div className="modal-header">
              <h2>{editandoCat ? 'Editar categoria' : 'Nueva categoria'}</h2>
              <button className="modal-close" onClick={() => setModalCat(false)}>&times;</button>
            </div>
            <div className="form-group" style={{ marginBottom: 14 }}>
              <label>Nombre *</label>
              <input value={formCat.nombre} onChange={e => setFormCat(f => ({ ...f, nombre: e.target.value }))}
                placeholder="Ej: Limpieza / Articulos de aseo" autoFocus
                onKeyDown={e => e.key === 'Enter' && guardarCat()} />
            </div>
            <div className="form-group" style={{ marginBottom: 14 }}>
              <label>Tipo</label>
              <select value={formCat.tipo} onChange={e => setFormCat(f => ({ ...f, tipo: e.target.value }))}>
                <option value="egreso">Egreso</option>
                <option value="ingreso">Ingreso</option>
                <option value="ambos">Ambos</option>
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 14 }}>
              <label>Orden de visualizacion</label>
              <input type="number" value={formCat.orden} onChange={e => setFormCat(f => ({ ...f, orden: Number(e.target.value) }))}
                placeholder="Ej: 1, 2, 3..." min={1}/>
              <span style={{fontSize:11,color:'#64748b',marginTop:2,display:'block'}}>Numero menor aparece primero en el resumen</span>
            </div>
            <div className="form-group" style={{ marginBottom: 20 }}>
              <label>Estado</label>
              <select value={formCat.activa} onChange={e => setFormCat(f => ({ ...f, activa: e.target.value === 'true' }))}>
                <option value="true">Activa</option>
                <option value="false">Inactiva</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setModalCat(false)}>Cancelar</button>
              <button className="btn primary" onClick={guardarCat} disabled={savingCat}>
                {savingCat ? <><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }}></div>Guardando...</> : <><i className="ti ti-check"></i>{editandoCat ? 'Guardar' : 'Crear'}</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal nuevo / editar movimiento */}
      {editando !== null && (
        <ModalMovimiento
          movimiento={editando}
          categorias={categorias}
          movimientosTodos={movimientos}
          anio={anio}
          onClose={() => setEditando(null)}
          onSaved={() => { setEditando(null); cargar(); mostrarAlert('success', 'Movimiento guardado.') }}
        />
      )}
    </div>
  )
}

// ── Modal nuevo/editar movimiento ─────────────────────────────────────
// Monto: solo digitos (sin negativos ni decimales) y con puntos de miles al mostrarlo
function soloDigitosMonto(v) {
  return String(v ?? '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 10)
}
function fmtMilesMonto(v) {
  return soloDigitosMonto(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function itemVacio(tipo, fecha, metodo) {
  return { tipo, fecha, metodo_pago: metodo, id_categoria: '', item: '', monto: '', num_comprobante: '', obs: '', obs_detalle: '' }
}

// Reemplaza periodo YYYYMM en un texto por el periodo actual
function actualizarPeriodo(texto) {
  const hoy = new Date()
  const anioAct = hoy.getFullYear()
  const mesAct = String(hoy.getMonth() + 1).padStart(2, '0')
  const periodoAct = `${anioAct}${mesAct}`
  return texto.replace(/\d{6}/g, periodoAct)
}

function ModalMovimiento({ movimiento, categorias, movimientosTodos = [], anio, onClose, onSaved }) {
  const esNuevo = !movimiento.id_movimiento

  // Campos compartidos entre todos los items
  const [fecha, setFecha] = useState(movimiento.fecha || new Date().toISOString().split('T')[0])
  const [tipo, setTipo] = useState(movimiento.tipo || 'egreso')
  const [metodo, setMetodo] = useState(movimiento.metodo_pago || 'Transferencia')
  const [sugerencias, setSugerencias] = useState([])

  // Lista de items (para edicion solo hay uno)
  const [items, setItems] = useState(esNuevo ? [itemVacio(movimiento.tipo||'egreso', movimiento.fecha||new Date().toISOString().split('T')[0], movimiento.metodo_pago||'Transferencia')] : [{
    tipo: movimiento.tipo || 'egreso',
    fecha: movimiento.fecha || new Date().toISOString().split('T')[0],
    metodo_pago: movimiento.metodo_pago || 'Transferencia',
    id_categoria: movimiento.id_categoria || '',
    item: movimiento.item || '',
    monto: movimiento.monto || '',
    num_comprobante: movimiento.num_comprobante || '',
    obs: movimiento.obs || '',
    obs_detalle: movimiento.obs_detalle || '',
  }])

  const [saving, setSaving] = useState(false)
  const [alert, setAlert] = useState(null)

  // Sincronizar fecha/tipo/metodo a todos los items
  function cambiarFecha(v) { setFecha(v); setItems(its => its.map(i => ({...i, fecha: v}))) }
  function cambiarTipo(v) { setTipo(v); setItems(its => its.map(i => ({...i, tipo: v}))) }
  function cambiarMetodo(v) { setMetodo(v); setItems(its => its.map(i => ({...i, metodo_pago: v}))) }

  function setItem(idx, k, v) {
    setItems(its => its.map((it, i) => i === idx ? {...it, [k]: v} : it))
    // Al cambiar categoria, cargar sugerencias de items anteriores
    if (k === 'id_categoria' && v) {
      const catId = Number(v)
      const movsCat = movimientosTodos
        .filter(m => m.id_categoria === catId && m.item)
        .sort((a, b) => new Date(b.fecha||0) - new Date(a.fecha||0))
      // Deduplicar por item base (sin el periodo)
      const vistos = new Set()
      const unicas = []
      for (const m of movsCat) {
        const base = m.item.replace(/\d{6}/g, '______')
        if (!vistos.has(base)) {
          vistos.add(base)
          unicas.push(m)
        }
        if (unicas.length >= 5) break
      }
      setSugerencias(unicas)
    } else if (k === 'id_categoria' && !v) {
      setSugerencias([])
    }
  }
  function agregarItem() { setItems(its => [...its, itemVacio(tipo, fecha, metodo)]) }
  function quitarItem(idx) { setItems(its => its.filter((_, i) => i !== idx)) }

  const totalMonto = items.reduce((a, it) => a + (Number(it.monto) || 0), 0)

  async function guardar() {
    for (let i = 0; i < items.length; i++) {
      if (!fecha) { setAlert({ type: 'error', msg: 'La fecha es obligatoria.' }); return }
      if (!items[i].item.trim()) { setAlert({ type: 'error', msg: `Item ${i+1}: la descripcion es obligatoria.` }); return }
      if (!items[i].monto || Number(items[i].monto) <= 0) { setAlert({ type: 'error', msg: `Item ${i+1}: el monto debe ser mayor a 0.` }); return }
    }
    setSaving(true)
    try {
      if (esNuevo) {
        const payloads = items.map(it => ({
          fecha, tipo, metodo_pago: metodo,
          id_categoria: it.id_categoria ? Number(it.id_categoria) : null,
          item: it.item.trim(),
          monto: Number(it.monto),
          num_comprobante: it.num_comprobante || null,
          obs: it.obs || null,
          obs_detalle: it.obs_detalle || null,
        }))
        await supabase.from('movimientos').insert(payloads)
      } else {
        const it = items[0]
        await supabase.from('movimientos').update({
          fecha, tipo, metodo_pago: metodo,
          id_categoria: it.id_categoria ? Number(it.id_categoria) : null,
          item: it.item.trim(),
          monto: Number(it.monto),
          num_comprobante: it.num_comprobante || null,
          obs: it.obs || null,
          obs_detalle: it.obs_detalle || null,
        }).eq('id_movimiento', movimiento.id_movimiento)
      }
      onSaved()
    } catch (e) {
      setAlert({ type: 'error', msg: 'Error: ' + e.message })
    } finally {
      setSaving(false)
    }
  }

  const catsFiltradas = categorias.filter(c => c.activa && (c.tipo === 'ambos' || c.tipo === tipo))

  return (
    <div className="modal-bg open" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 'min(680px,95vw)', maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="modal-header">
          <h2>{esNuevo ? 'Nuevo movimiento' : 'Editar movimiento'}</h2>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </div>

        {/* Campos compartidos */}
        <div className="form-grid" style={{ marginBottom: 16 }}>
          <div className="form-group">
            <label>Tipo *</label>
            <div style={{ display: 'flex', gap: 8 }}>
              {TIPOS.map(t => (
                <button key={t} onClick={() => cambiarTipo(t)}
                  style={{
                    flex: 1, padding: '8px', borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600,
                    border: `1.5px solid ${tipo === t ? (t === 'ingreso' ? '#16a34a' : '#dc2626') : '#e2e8f0'}`,
                    background: tipo === t ? (t === 'ingreso' ? '#f0fdf4' : '#fef2f2') : '#f8fafc',
                    color: tipo === t ? (t === 'ingreso' ? '#16a34a' : '#dc2626') : '#64748b',
                  }}>
                  {t === 'ingreso' ? 'Ingreso' : 'Egreso'}
                </button>
              ))}
            </div>
          </div>
          <div className="form-group">
            <label>Fecha *</label>
            <input type="date" value={fecha} onChange={e => cambiarFecha(e.target.value)} />
          </div>
          <div className="form-group">
            <label>Metodo de pago</label>
            <select value={metodo} onChange={e => cambiarMetodo(e.target.value)}>
              {METODOS.map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
        </div>

        <div style={{ borderTop: '0.5px solid #e2e8f0', marginBottom: 12 }}></div>

        {/* Lista de items */}
        {items.map((it, idx) => (
          <div key={idx} style={{
            background: '#f8fafc', border: '0.5px solid #e2e8f0', borderRadius: 10,
            padding: '12px 14px', marginBottom: 10, position: 'relative'
          }}>
            {/* Header del item */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                Item {items.length > 1 ? idx + 1 : ''}
              </span>
              {items.length > 1 && (
                <button onClick={() => quitarItem(idx)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', fontSize: 16, padding: '0 4px' }}
                  title="Quitar item">
                  <i className="ti ti-x"></i>
                </button>
              )}
            </div>

            <div className="form-grid">
              {/* 1. Categoria */}
              <div className="form-group full">
                <label>Categoria</label>
                <select value={it.id_categoria} onChange={e => setItem(idx, 'id_categoria', e.target.value)}>
                  <option value="">Sin categoria</option>
                  {catsFiltradas.map(c => <option key={c.id_categoria} value={c.id_categoria}>{c.nombre}</option>)}
                </select>
              </div>
              {/* 2. Sugerencias (aparecen al seleccionar categoria) */}
              {sugerencias.length > 0 && idx === 0 && (
                <div className="form-group full" style={{marginBottom:0}}>
                  <label style={{fontSize:11,color:'#64748b',fontWeight:600}}>Sugerencias (clic para usar):</label>
                  <div style={{display:'flex',flexDirection:'column',gap:4}}>
                    {sugerencias.map((s, si) => (
                      <button key={si} type="button"
                        onClick={() => {
                          const itemActualizado = actualizarPeriodo(s.item)
                          setItem(idx, 'item', itemActualizado)
                          setItem(idx, 'monto', s.monto)
                        }}
                        style={{
                          textAlign:'left', padding:'6px 10px', borderRadius:6, cursor:'pointer',
                          border:'0.5px solid #e2e8f0', background:'#f8fafc', fontFamily:'inherit',
                          fontSize:12, color:'var(--text)', display:'flex', justifyContent:'space-between',
                          alignItems:'center', gap:8
                        }}>
                        <span>{actualizarPeriodo(s.item)}</span>
                        <span style={{color:'#16a34a',fontWeight:600,whiteSpace:'nowrap'}}>{formatMoney(s.monto)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {/* 3. Descripcion */}
              <div className="form-group full">
                <label>Descripcion *</label>
                <input value={it.item} onChange={e => setItem(idx, 'item', e.target.value)}
                  placeholder="Ej: Remuneracion Coach, Pago aseo..." autoFocus={idx === items.length - 1 && idx > 0} />
              </div>
              {/* 4. Monto */}
              <div className="form-group">
                <label>Monto ($) *</label>
                <input type="text" inputMode="numeric" autoComplete="off" value={fmtMilesMonto(it.monto)}
                  onChange={e => setItem(idx, 'monto', soloDigitosMonto(e.target.value))} placeholder="0" />
              </div>
              {/* 5. Comprobante */}
              <div className="form-group">
                <label>N comprobante</label>
                <input value={it.num_comprobante} onChange={e => setItem(idx, 'num_comprobante', e.target.value)} placeholder="Opcional" />
              </div>
              {/* 6. Observaciones */}
              <div className="form-group full">
                <label>Observaciones</label>
                <input value={it.obs} onChange={e => setItem(idx, 'obs', e.target.value)} placeholder="Opcional" />
              </div>
            </div>

            {/* Preview monto item */}
            {Number(it.monto) > 0 && (
              <div style={{ marginTop: 8, textAlign: 'right', fontWeight: 700, fontSize: 14,
                color: tipo === 'ingreso' ? '#16a34a' : '#dc2626' }}>
                {tipo === 'ingreso' ? '+' : '-'}{formatMoney(Number(it.monto))}
              </div>
            )}
          </div>
        ))}

        {/* Boton agregar item (solo en nuevo) */}
        {esNuevo && (
          <button onClick={agregarItem}
            style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1.5px dashed #cbd5e1',
              background: '#f8fafc', color: '#475569', cursor: 'pointer', fontFamily: 'inherit',
              fontSize: 13, fontWeight: 600, marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <i className="ti ti-plus"></i>Agregar otro item
          </button>
        )}

        {/* Total si hay multiples items */}
        {items.length > 1 && totalMonto > 0 && (
          <div style={{ background: tipo === 'ingreso' ? '#f0fdf4' : '#fef2f2',
            border: `0.5px solid ${tipo === 'ingreso' ? '#a7f3d0' : '#fecaca'}`,
            borderRadius: 8, padding: '10px 14px', marginBottom: 12,
            display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: 'var(--text-2)', fontWeight: 600 }}>
              Total {items.length} items
            </span>
            <span style={{ fontWeight: 700, fontSize: 18, color: tipo === 'ingreso' ? '#16a34a' : '#dc2626' }}>
              {tipo === 'ingreso' ? '+' : '-'}{formatMoney(totalMonto)}
            </span>
          </div>
        )}

        {alert && <div className={`alert ${alert.type}`} style={{ marginBottom: 12 }}>{alert.msg}</div>}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={guardar} disabled={saving}>
            {saving
              ? <><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }}></div>Guardando...</>
              : <><i className="ti ti-check"></i>{esNuevo ? `Registrar${items.length > 1 ? ` ${items.length} movimientos` : ''}` : 'Guardar cambios'}</>
            }
          </button>
        </div>
      </div>
    </div>
  )
}
