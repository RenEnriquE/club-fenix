import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { saldoCaja } from '../lib/saldo'
import { cargarDeudaAnioAnterior } from '../lib/deuda'
import { fechaNacPorConfirmar, estadoSocio, mesesPendientes, MESES_SHORT, formatMoney, fmtFechaDMA } from '../lib/helpers'
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend } from 'chart.js'
import { Bar, Doughnut } from 'react-chartjs-2'

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend)

const CACHE_KEY = 'club-fenix-dashboard-v2'
const CACHE_TTL = 5 * 60 * 1000

function loadCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const { data, ts } = JSON.parse(raw)
    if (Date.now() - ts > CACHE_TTL) return null
    // Descartar cache si no tiene datos utiles
    if (!data?.personas?.length) return null
    return data
  } catch { return null }
}

function saveCache(data) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ data, ts: Date.now() })) } catch {}
}

// Resumen economico de una edicion de torneo (mismas formulas que la pestana Torneos)
function resumenTorneo(t) {
  const { edicion, insc } = t
  const valor = edicion.valor_atleta || 0
  const inscritos = insc.length
  const pagaron = insc.filter(i => i.pagado).length
  const pendientes = inscritos - pagaron
  const adicional = insc.reduce((a, i) => a + (i.monto_adicional || 0), 0)
  const recaudado = pagaron * valor + adicional
  const porCobrar = pendientes * valor
  const orgPagado = !!edicion.pagado_organizador
  // Si ya se pago, valor_organizador es el total pagado; si no, es el valor por atleta
  const montoOrg = orgPagado ? (edicion.valor_organizador || 0) : (edicion.valor_organizador || 0) * inscritos
  return { inscritos, pagaron, pendientes, adicional, recaudado, porCobrar, orgPagado, montoOrg, neto: recaudado - montoOrg }
}

const MESES_ES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
const DIAS_SEMANA = ['dom','lun','mar','mie','jue','vie','sab']

export default function Dashboard({ isAdmin = true, isCoach = false }) {
  const anio = new Date().getFullYear()
  const mesActual = new Date().getMonth() + 1
  const cached = loadCache()

  const [personas, setPersonas] = useState(cached?.personas || [])
  const [pagos, setPagos] = useState(cached?.pagos || [])
  const [actDashboard, setActDashboard] = useState([])
  const [inscDashboard, setInscDashboard] = useState([])
  const [asisDashboard, setAsisDashboard] = useState([])
  const [movimientosDash, setMovimientosDash] = useState([])
  const [categoriasDash, setCategoriasDash] = useState([])
  const [todasPersonas, setTodasPersonas] = useState([])
  const [saldoMovimientos, setSaldoMovimientos] = useState(null)
  const [saldoDetalle, setSaldoDetalle] = useState(null)
  const [verSaldo, setVerSaldo] = useState(false)
  const [pagos12, setPagos12] = useState(null) // pagos de los ultimos 12 meses moviles
  const [otros12, setOtros12] = useState(null) // ingresos manuales (movimientos) de los ultimos 12 meses
  const [actSelDash, setActSelDash] = useState(null)
  const [torneosProx, setTorneosProx] = useState([]) // ediciones por venir de torneos activos
  const [torneoSelId, setTorneoSelId] = useState(null)
  const [ordenActDash, setOrdenActDash] = useState('referencia') // 'referencia' | 'nombre'
  const [ganadoresAct, setGanadoresAct] = useState([])
  const [ordenLocal, setOrdenLocal] = useState([])
  const draggingRef = useRef(null)
  const [nuevoGanadorRef, setNuevoGanadorRef] = useState('')
  const [nuevoGanadorNum, setNuevoGanadorNum] = useState('')
  const [nuevoGanadorPremio, setNuevoGanadorPremio] = useState('')
  const [savingGanador, setSavingGanador] = useState(false)
  const [loading, setLoading] = useState(!cached)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    if (!actSelDash) { setGanadoresAct([]); return }
    supabase.from('rifa_ganadores').select('*').eq('id_actividad', actSelDash.id_actividad).order('orden')
      .then(({data}) => setGanadoresAct(data || []))
  }, [actSelDash])

  // Torneos activos con edicion por venir: inscritos, pagos y saldo por cobrar
  useEffect(() => {
    if (!isAdmin && !isCoach) return
    let activo = true
    async function cargarTorneosProx() {
      try {
        const hoy = new Date()
        const hoyISO = `${hoy.getFullYear()}-${String(hoy.getMonth()+1).padStart(2,'0')}-${String(hoy.getDate()).padStart(2,'0')}`
        const { data: torneos } = await supabase.from('torneos').select('id_torneo,nombre,activo').eq('activo', true)
        const idsT = (torneos || []).map(t => t.id_torneo)
        if (idsT.length === 0) { if (activo) setTorneosProx([]); return }
        const { data: eds } = await supabase.from('ediciones_torneo').select('*')
          .in('id_torneo', idsT).gte('fecha', hoyISO).order('fecha', { ascending: true })
        const idsE = (eds || []).map(e => e.id_edicion)
        if (idsE.length === 0) { if (activo) setTorneosProx([]); return }
        const { data: insc } = await supabase.from('inscripciones_torneo').select('*').in('id_edicion', idsE)
        const idsPago = (insc || []).map(i => i.id_pago).filter(Boolean)
        let pagosT = []
        if (idsPago.length > 0) {
          const { data } = await supabase.from('pagos').select('id_pago,fecha_pago,monto').in('id_pago', idsPago)
          pagosT = data || []
        }
        const porPago = Object.fromEntries(pagosT.map(p => [p.id_pago, p]))
        const lista = (eds || []).map(e => ({
          edicion: e,
          torneo: (torneos || []).find(t => t.id_torneo === e.id_torneo),
          insc: (insc || []).filter(i => i.id_edicion === e.id_edicion).map(i => ({ ...i, pago: porPago[i.id_pago] || null })),
        }))
        if (activo) setTorneosProx(lista)
      } catch (e) {
        if (activo) setTorneosProx([])
      }
    }
    cargarTorneosProx()
    return () => { activo = false }
  }, [isAdmin, isCoach, intento])

  async function guardarGanador() {
    if (!nuevoGanadorRef.trim() || !nuevoGanadorPremio.trim()) return
    setSavingGanador(true)
    try {
      const ordenMax = ganadoresAct.reduce((m,g) => Math.max(m, g.orden||0), 0)
      await supabase.from('rifa_ganadores').insert([{
        id_actividad: actSelDash.id_actividad,
        num_referencia: nuevoGanadorRef.trim(),
        numero_sorteado: nuevoGanadorNum ? Number(nuevoGanadorNum) : null,
        premio: nuevoGanadorPremio.trim(),
        orden: ordenMax + 1
      }])
      setNuevoGanadorRef(''); setNuevoGanadorNum(''); setNuevoGanadorPremio('')
      const { data } = await supabase.from('rifa_ganadores').select('*').eq('id_actividad', actSelDash.id_actividad).order('orden')
      setGanadoresAct(data || [])
    } finally { setSavingGanador(false) }
  }

  async function eliminarGanador(id) {
    if (!confirm('Eliminar este resultado?')) return
    await supabase.from('rifa_ganadores').delete().eq('id_ganador', id)
    setGanadoresAct(prev => prev.filter(g => g.id_ganador !== id))
  }

  useEffect(() => {
    setOrdenLocal(ganadoresAct.slice().sort((a,b) => (a.orden||0) - (b.orden||0)))
  }, [ganadoresAct])

  function iniciarDrag(e, idx) {
    e.currentTarget.setPointerCapture(e.pointerId)
    draggingRef.current = idx
  }

  function moverDrag(e) {
    if (draggingRef.current === null) return
    const el = document.elementFromPoint(e.clientX, e.clientY)
    const fila = el && el.closest('[data-ganador-idx]')
    if (!fila) return
    const targetIdx = Number(fila.getAttribute('data-ganador-idx'))
    const fromIdx = draggingRef.current
    if (targetIdx === fromIdx) return
    setOrdenLocal(prev => {
      const arr = prev.slice()
      const [item] = arr.splice(fromIdx, 1)
      arr.splice(targetIdx, 0, item)
      return arr
    })
    draggingRef.current = targetIdx
  }

  async function soltarDrag() {
    if (draggingRef.current === null) return
    draggingRef.current = null
    const updates = ordenLocal.map((g, i) => ({ id_ganador: g.id_ganador, orden: i }))
    await Promise.all(updates.map(u => supabase.from('rifa_ganadores').update({ orden: u.orden }).eq('id_ganador', u.id_ganador)))
    setGanadoresAct(prev => prev.map(g => {
      const u = updates.find(x => x.id_ganador === g.id_ganador)
      return u ? { ...g, orden: u.orden } : g
    }))
  }

  // Pagos desde hace 12 meses moviles (de a 1000, limite por defecto de Supabase)
  async function traerPagos12() {
    const h = new Date()
    const ini = new Date(h.getFullYear(), h.getMonth() - 11, 1)
    const iniISO = ini.getFullYear() + '-' + String(ini.getMonth() + 1).padStart(2, '0') + '-01'
    let todo = [], desde = 0
    for (;;) {
      const { data, error } = await supabase.from('pagos').select('monto,mes,anio,fecha_pago,id_actividad')
        .or(`fecha_pago.gte.${iniISO},anio.gte.${h.getFullYear() - 1}`).range(desde, desde + 999)
      if (error) throw error
      todo = todo.concat(data || [])
      if (!data || data.length < 1000) break
      desde += 1000
    }
    return todo
  }

  // Otros ingresos: movimientos manuales de tipo ingreso (sin el cierre contable)
  async function traerOtros12() {
    const h = new Date()
    const ini = new Date(h.getFullYear(), h.getMonth() - 11, 1)
    const iniISO = ini.getFullYear() + '-' + String(ini.getMonth() + 1).padStart(2, '0') + '-01'
    let todo = [], desde = 0
    for (;;) {
      const { data, error } = await supabase.from('movimientos').select('id_movimiento,item,monto,fecha').eq('tipo', 'ingreso').gte('fecha', iniISO).order('id_movimiento').range(desde, desde + 999)
      if (error) throw error
      todo = todo.concat(data || [])
      if (!data || data.length < 1000) break
      desde += 1000
    }
    return todo.filter(m => !/cierre contable/i.test(m.item || ''))
  }

  useEffect(() => {
    if (!cached) setLoading(true)
    else setRefreshing(true)
    Promise.all([
      supabase.from('personas').select('id_caif,nombre_comp,atleta,fecha_nac,genero,f_ini_vig,f_reingreso,apodo,nombre,apellido,ap_mat,apoderado').eq('vigente', 1),
      supabase.from('pagos').select('id_socio,mes,monto,anio,id_actividad,fecha_pago').eq('anio', anio),
        supabase.from('pagos').select('monto').gte('fecha_pago', `${anio}-01-01`).lte('fecha_pago', `${anio}-12-31`),
        supabase.from('actividades').select('*').eq('mostrar_dashboard', true).eq('tipo_cobro', 'unico'),
        supabase.from('actividad_inscripciones').select('*'),
        supabase.from('actividad_asistentes').select('*'),
        supabase.from('movimientos').select('id_movimiento,item,tipo,monto,fecha,id_categoria').gte('fecha', `${anio}-01-01`).lte('fecha', `${anio}-12-31`),
        supabase.from('movimientos').select('id_movimiento,item,tipo,monto,fecha').ilike('item', '%cierre contable%'),
        supabase.from('categorias_movimiento').select('id_categoria,nombre'),
        supabase.from('personas').select('id_caif,nombre_comp,atleta,apoderado,fecha_nac,genero'),
        traerPagos12().catch(() => null),
        cargarDeudaAnioAnterior().catch(() => null),
        traerOtros12().catch(() => null)
    ]).then(([resP, resPg, resPgSaldo, resActDash, resInscDash, resAsisDash, resMov, resCierre, resCategorias, resTodasPersonas, pg12, _deuda, ot12]) => {
      setPagos12(pg12)
      setOtros12(ot12)
      const p = resP.data || []
      const pg = resPg.data || []
      setPersonas(p); setPagos(pg)
      setActDashboard(resActDash?.data || [])
      setInscDashboard(resInscDash?.data || [])
      setAsisDashboard(resAsisDash?.data || [])
      setMovimientosDash(resMov?.data || [])
      setCategoriasDash(resCategorias?.data || [])
      setTodasPersonas(resTodasPersonas?.data || [])
      // Calcular saldo = ingresos manuales + pagos con fecha_pago en el año - egresos
      const movs = resMov?.data || []
      // El cierre contable se cuenta una sola vez (como saldo anterior): se excluye de los movimientos del anio
      const idsCierre = (resCierre?.data || []).map(m => m.id_movimiento)
      const esCierre = m => idsCierre.includes(m.id_movimiento) || /cierre contable/i.test(m.item || '')
      const ingMovs = movs.filter(m=>m.tipo==='ingreso' && !esCierre(m)).reduce((a,m)=>a+m.monto,0)
      const egrMovs = movs.filter(m=>m.tipo==='egreso' && !esCierre(m)).reduce((a,m)=>a+m.monto,0)
      // Pagos filtrados por fecha_pago real del año para el saldo
      const todosPagos = (resPgSaldo?.data||[]).reduce((a,p)=>a+p.monto,0)
      const cierreData = resCierre?.data || []
      const saldoCierre = cierreData.filter(m=>m.tipo==='ingreso').reduce((a,m)=>a+m.monto,0) - cierreData.filter(m=>m.tipo==='egreso').reduce((a,m)=>a+m.monto,0)
      setSaldoMovimientos(ingMovs + todosPagos - egrMovs + saldoCierre)
      // Saldo con arrastre de anios anteriores (mismo calculo que la pagina Egresos)
      saldoCaja(anio).then(r => { setSaldoMovimientos(r.saldo); setSaldoDetalle(r) }).catch(() => {})
      // Solo guardar en cache si hay datos reales
      if (p.length > 0) saveCache({ personas: p, pagos: pg })
      setLoading(false); setRefreshing(false)
    }).catch(() => {
      if (!cached) setError(true)
      setLoading(false); setRefreshing(false)
    })
  }, [intento])

  if (loading) return (
    <div className="content">
      <div className="loading-center" style={{flexDirection:'column',gap:12}}>
        <div className="spinner" style={{width:32,height:32,borderWidth:3}}></div>
        <span style={{fontSize:14,color:'var(--text-2)'}}>Cargando datos del club...</span>
        <span style={{fontSize:12,color:'var(--text-3)'}}>Esto puede tardar unos segundos</span>
      </div>
    </div>
  )

  if (error) return (
    <div className="content">
      <div className="card" style={{textAlign:'center',padding:'2.5rem'}}>
        <i className="ti ti-wifi-off" style={{fontSize:40,color:'#94a3b8',display:'block',marginBottom:12}}></i>
        <p style={{color:'#64748b',marginBottom:20}}>No se pudieron cargar los datos</p>
        <button className="btn primary" onClick={() => { setError(null); setLoading(true); setIntento(i=>i+1) }}>
          <i className="ti ti-refresh"></i>Reintentar
        </button>
      </div>
    </div>
  )

  // KPIs - excluir apoderados
  const atletasSolos = personas.filter(p => p.atleta !== 'Apoderado')
  const alDia = atletasSolos.filter(p => estadoSocio(p.id_caif, pagos, p.atleta, p) === 'al-dia').length
  const morosos = atletasSolos.filter(p => estadoSocio(p.id_caif, pagos, p.atleta, p) === 'moroso').length
  const parcial = atletasSolos.filter(p => estadoSocio(p.id_caif, pagos, p.atleta, p) === 'parcial').length
  const ingTotal = pagos.reduce((a,p) => a+(p.monto||0), 0)
  const ingCuotas = pagos.filter(p => Number(p.id_actividad) === 0).reduce((a,p) => a+(p.monto||0), 0)
  const pagosPrev = pagos12 ? pagos12.filter(p => p.anio === anio - 1) : null
  const ingPrev = pagosPrev ? (isAdmin ? pagosPrev.reduce((a,p) => a+(p.monto||0), 0) : pagosPrev.filter(p => Number(p.id_actividad) === 0).reduce((a,p) => a+(p.monto||0), 0)) : null
  const ingrMes = MESES_SHORT.map((_,i) => {
    const mesNum = i + 1
    return pagos.filter(p => {
      if (p.fecha_pago) {
        const fp = new Date(p.fecha_pago + 'T12:00:00-04:00')
        return fp.getFullYear() === anio && fp.getMonth() + 1 === mesNum
      }
      return p.mes === mesNum && p.anio === anio
    }).reduce((a, p) => a + (p.monto || 0), 0)
  })

  // Ingresos de los ultimos 12 meses moviles (por fecha de pago; si no hay, por mes/anio del pago)
  const meses12 = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(anio, mesActual - 1 - (11 - i), 1)
    return { y: d.getFullYear(), m: d.getMonth() + 1, label: MESES_SHORT[d.getMonth()] + ' ' + String(d.getFullYear()).slice(2) }
  })
  const enMes = (x, fp, a, m) => fp ? (Number(String(fp).slice(0, 4)) === x.y && Number(String(fp).slice(5, 7)) === x.m) : (a === x.y && m === x.m)
  const sumaMes = (lista, x, fechaDe) => lista.reduce((t, p) => t + (enMes(x, fechaDe(p), p.anio, p.mes) ? (p.monto || 0) : 0), 0)
  const serie12 = pagos12 ? {
    cuotas: meses12.map(x => sumaMes(pagos12.filter(p => Number(p.id_actividad) === 0), x, p => p.fecha_pago)),
    torneos: meses12.map(x => sumaMes(pagos12.filter(p => Number(p.id_actividad) === 999), x, p => p.fecha_pago)),
    actividades: meses12.map(x => sumaMes(pagos12.filter(p => Number(p.id_actividad) !== 0 && Number(p.id_actividad) !== 999), x, p => p.fecha_pago)),
    otros: meses12.map(x => otros12 ? otros12.reduce((t, m) => t + (enMes(x, m.fecha, null, null) ? (m.monto || 0) : 0), 0) : 0)
  } : null
  const ingr12 = serie12 ? meses12.map((_, i) => serie12.cuotas[i] + serie12.torneos[i] + serie12.actividades[i] + serie12.otros[i]) : null
  const tot12 = serie12 ? Object.fromEntries(Object.entries(serie12).map(([k, v]) => [k, v.reduce((a, n) => a + n, 0)])) : null
  const total12 = ingr12 ? ingr12.reduce((a, v) => a + v, 0) : 0

  // Morosos
  const morososList = atletasSolos
    .filter(p => estadoSocio(p.id_caif,pagos,p.atleta,p) !== 'al-dia')
    .sort((a,b) => mesesPendientes(b.id_caif,pagos,b)-mesesPendientes(a.id_caif,pagos,a))
    .slice(0,8)

  // Estadisticas
  const hoy = new Date()
  const calcEdad = fn => {
    if (!fn) return null
    const d = new Date(fn+'T12:00:00-04:00')
    let e = hoy.getFullYear()-d.getFullYear()
    const m = hoy.getMonth()-d.getMonth()
    if (m<0||(m===0&&hoy.getDate()<d.getDate())) e--
    return e
  }
  const adultos = personas.filter(p=>p.atleta==='Atleta Adulto').length
  const ninos = personas.filter(p=>p.atleta&&p.atleta.includes('Ni')).length
  const mujeres = personas.filter(p=>(p.genero||'').toLowerCase().includes('fem')).length
  const hombres = personas.filter(p=>(p.genero||'').toLowerCase().includes('masc')).length
  const masters = personas.filter(p=>{ const e=calcEdad(p.fecha_nac); return e!==null&&e>=40 }).length
  const pct = (n,d) => d ? Math.round(n/d*100) : 0

  // Cumpleaneros
  const cumpleaneros = personas
    .filter(p => { if(!p.fecha_nac || fechaNacPorConfirmar(p.fecha_nac)) return false; return new Date(p.fecha_nac+'T12:00:00-04:00').getMonth()+1===mesActual })
    .map(p => { const fn=new Date(p.fecha_nac+'T12:00:00-04:00'); const mes=String(fn.getMonth()+1).padStart(2,'0'); const dia=String(fn.getDate()).padStart(2,'0'); const fnAnio=new Date(anio+'-'+mes+'-'+dia+'T12:00:00-04:00'); return {...p,dia:fn.getDate(),diaSemana:DIAS_SEMANA[fnAnio.getDay()]} })
    .sort((a,b)=>a.dia-b.dia)

  const statItems = [
    {label:'Atletas Adultos', val:adultos, pct:pct(adultos,personas.length), color:'#1d4ed8', bg:'#eff6ff', icon:'adulto', sub:'del total'},
    {label:'Atletas Ninos', val:ninos, pct:pct(ninos,personas.length), color:'#7c3aed', bg:'#fdf4ff', icon:'nino', sub:'del total'},
    {label:'Mujeres', val:mujeres, pct:pct(mujeres,personas.length), color:'#db2777', bg:'#fdf2f8', icon:'mujer', sub:'del total'},
    {label:'Hombres', val:hombres, pct:pct(hombres,personas.length), color:'#0369a1', bg:'#f0f9ff', icon:'hombre', sub:'del total'},
    {label:'Master +40 anos', val:masters, pct:pct(masters,adultos), color:'#b45309', bg:'#fffbeb', icon:'master', sub:'de adultos'},
  ]

  function nombreCorto(s) {
    const nombre = s.nombre || (s.nombre_comp || '').split(' ')[0]
    const apellido = s.apellido || ''
    const apMat = s.ap_mat || ''
    const apodo = (s.apodo || '').trim()
    let base = nombre && apellido ? `${nombre} ${apellido}${apMat ? ' ' + apMat.charAt(0) + '.' : ''}` : (s.nombre_comp || '')
    if (apodo && apodo.toLowerCase() !== nombre.toLowerCase()) {
      base = `${apodo} - ${base}`
    }
    return base
  }

  return (
    <div className="content">
      {refreshing && (
        <div style={{display:'flex',alignItems:'center',gap:8,fontSize:12,color:'var(--text-3)',marginBottom:8,justifyContent:'flex-end'}}>
          <div className="spinner" style={{width:12,height:12,borderWidth:2}}></div>Actualizando...
        </div>
      )}

      {/* KPIs */}
      <div className="kpi-grid">
        {[
          {label:'Total socios activos', val:atletasSolos.length, sub:'vigentes', icon:'ti-users', cls:''},
          {label:'Al dia', val:alDia, sub:`cuota ${anio} al corriente`, icon:'ti-circle-check', cls:'green'},
          {label:'Morosos', val:morosos, sub:`sin pago en ${anio}`, icon:'ti-alert-circle', cls:'red'},
          {label:'Pago parcial', val:parcial, sub:'meses pendientes', icon:'ti-clock', cls:'amber'},
          {label:isAdmin?`Ingresos ${anio}`:`Ingresos Cuotas ${anio}`, val:isAdmin?formatMoney(ingTotal):formatMoney(ingCuotas), sub:isAdmin?'total recaudado':'cuotas adultos y ninos', extra: ingPrev !== null ? `Ingresos ${anio-1}: ${formatMoney(ingPrev)}` : null, icon:'ti-coin', cls:'', small:true},
          ...(saldoMovimientos !== null ? [{label:'Saldo en caja', val:formatMoney(saldoMovimientos), sub:'toca para ver el detalle', onClick:()=>setVerSaldo(true), icon:'ti-wallet', cls: saldoMovimientos >= 0 ? 'green' : 'red', small:true}] : []),
        ].map((k,i) => (
          <div key={i} className={`kpi ${k.cls}`} onClick={k.onClick} style={k.onClick?{cursor:'pointer'}:undefined}>
            <div className="kpi-label">{k.label}</div>
            <div className="kpi-value" style={k.small?{fontSize:20}:{}}>{k.val}</div>
            <div className="kpi-sub">{k.sub}</div>
            {k.extra && <div style={{fontSize:11,color:'#94a3b8',marginTop:4,whiteSpace:'nowrap'}}>{k.extra}</div>}
            <i className={`ti ${k.icon} kpi-icon`}></i>
          </div>
        ))}
      </div>

      {verSaldo && saldoDetalle && (
        <div className="modal-bg open" onClick={e => e.target === e.currentTarget && setVerSaldo(false)}>
          <div className="modal" style={{width:'min(460px,95vw)'}}>
            <div className="modal-header"><h2>Como se calcula el saldo en caja</h2><button className="modal-close" onClick={()=>setVerSaldo(false)}>&times;</button></div>
            {[
              [`Cierre contable al 31/12/${anio - 1}`, saldoDetalle.anterior || 0],
              [`Cuotas, torneos y actividades cobradas en ${anio}`, saldoDetalle.flujo.pagos],
              [`Otros ingresos registrados en ${anio}`, saldoDetalle.flujo.ingManual],
              [`Egresos de ${anio}`, -saldoDetalle.flujo.egresos]
            ].map(([t,v],i) => (
              <div key={i} style={{display:'flex',justifyContent:'space-between',gap:12,padding:'7px 0',borderBottom:'0.5px solid #e2e8f0',fontSize:14}}>
                <span>{t}</span><b style={{color:v<0?'#dc2626':'inherit',whiteSpace:'nowrap'}}>{v<0?'-':''}{formatMoney(Math.abs(v))}</b>
              </div>
            ))}
            <div style={{display:'flex',justifyContent:'space-between',padding:'10px 0',fontSize:16,fontWeight:700}}><span>Saldo en caja</span><span>{formatMoney(saldoMovimientos)}</span></div>
            {saldoDetalle.cierres && saldoDetalle.cierres.length > 0 && (
              <div style={{fontSize:12,color:'var(--text-3)'}}>
                Cierre contable registrado: {saldoDetalle.cierres.map(c => `${c.tipo === 'egreso' ? '-' : ''}${formatMoney(c.monto)} (${c.fecha ? fmtFechaDMA(c.fecha) : 's/f'})`).join(', ')}.
              </div>
            )}
            <p style={{fontSize:11,color:'var(--text-3)',margin:'8px 0 0'}}>Es el mismo c&aacute;lculo de la p&aacute;gina Egresos: cierre contable, m&aacute;s el resultado de cada a&ntilde;o anterior, m&aacute;s lo recaudado y gastado este a&ntilde;o.</p>
            <div style={{display:'flex',justifyContent:'flex-end',marginTop:10}}><button className="btn" onClick={()=>setVerSaldo(false)}>Cerrar</button></div>
          </div>
        </div>
      )}

      {/* Torneos por venir (activos) */}
      {(isAdmin || isCoach) && torneosProx.length > 0 && (
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))',gap:12,marginBottom:12}}>
          {torneosProx.map(t => {
            const r = resumenTorneo(t)
            const fechaT = new Date(t.edicion.fecha + 'T12:00:00-04:00')
            const fechaOrg = t.edicion.fecha_pago_org ? new Date(t.edicion.fecha_pago_org + 'T12:00:00-04:00').toLocaleDateString('es-CL', {day:'2-digit',month:'2-digit',year:'numeric'}) : null
            return (
              <div key={t.edicion.id_edicion} className="card"
                style={{cursor:'pointer',border:'1.5px solid #fcd34d',background:'#fffbeb'}}
                onClick={() => setTorneoSelId(t.edicion.id_edicion)}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:10}}>
                  <div>
                    <div style={{fontWeight:700,fontSize:14,color:'#b45309'}}><i className="ti ti-trophy" style={{marginRight:6}}></i>{t.torneo?.nombre}</div>
                    <div style={{fontSize:11,color:'#64748b',marginTop:2}}>{fechaT.toLocaleDateString('es-CL', {day:'2-digit',month:'2-digit',year:'numeric'})} &middot; Toca para ver detalle</div>
                  </div>
                  <i className="ti ti-chevron-right" style={{color:'#fcd34d',fontSize:16}}></i>
                </div>
                <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:6,marginBottom:8}}>
                  {[
                    {label:'Inscritos',val:r.inscritos,color:'#b45309'},
                    {label:'Pagaron',val:r.pagaron,color:'#16a34a'},
                    {label:'Pendientes',val:r.pendientes,color:'#dc2626'},
                  ].map((k,i) => (
                    <div key={i} style={{textAlign:'center'}}>
                      <div style={{fontSize:18,fontWeight:700,color:k.color}}>{k.val}</div>
                      <div style={{fontSize:9,color:'#64748b'}}>{k.label}</div>
                    </div>
                  ))}
                </div>
                <div style={{display:'flex',justifyContent:'space-between',marginTop:8,paddingTop:8,borderTop:'0.5px solid #fde68a',fontSize:12}}>
                  <span style={{color:'#16a34a',fontWeight:600}}>{formatMoney(r.recaudado)} recaudado</span>
                  <span style={{color:'#d97706',fontWeight:600}}>{formatMoney(r.porCobrar)} pendiente</span>
                </div>
                <div style={{display:'flex',justifyContent:'space-between',marginTop:8,paddingTop:8,borderTop:'0.5px solid #fde68a',fontSize:14,fontWeight:700}}>
                  <span style={{color:'#1e293b'}}>Total neto</span>
                  <span style={{color:r.neto>=0?'#1d4ed8':'#dc2626'}}>{formatMoney(r.neto)}</span>
                </div>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:6,flexWrap:'wrap',marginTop:6,paddingTop:6,borderTop:'0.5px dashed #fde68a',fontSize:12}}>
                  <span style={{color:'#64748b'}}>Organizador {formatMoney(r.montoOrg)}</span>
                  <span style={{
                    fontSize:11,fontWeight:700,padding:'2px 8px',borderRadius:999,
                    background:r.orgPagado?'#f0fdf4':'#fef2f2',color:r.orgPagado?'#16a34a':'#dc2626',
                    border:'0.5px solid ' + (r.orgPagado?'#a7f3d0':'#fecaca')
                  }}>
                    {r.orgPagado ? 'Transferido' + (fechaOrg ? ' ' + fechaOrg : '') : 'No transferido'}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Actividades en dashboard */}
      {(isAdmin || isCoach) && actDashboard.length > 0 && (
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))',gap:12,marginBottom:12}}>
          {actDashboard.map(act => {
            const insc = inscDashboard.filter(i => i.id_actividad === act.id_actividad && !i.anulado)
            const pagaron = insc.filter(i => i.pagado)
            const pendientes = insc.filter(i => !i.pagado)
            const recaudado = pagaron.reduce((a,i) => a+i.monto, 0)
            const porCobrar = pendientes.reduce((a,i) => a+i.monto, 0)
            const idsInsc = insc.map(i => i.id_inscripcion)
            const asistInsc = asisDashboard.filter(a => idsInsc.includes(a.id_inscripcion))
            const esGrupalAct = act.permite_grupo === true
            const idsInscPagados = pagaron.map(i => i.id_inscripcion)
            const asistPagados = asistInsc.filter(a => idsInscPagados.includes(a.id_inscripcion)).length
            const asistNoPagados = asistInsc.length - asistPagados
            // Gastos e ingresos manuales de la actividad: categoria de movimientos con el mismo nombre
            const catCoincide = categoriasDash.find(c => c.nombre.trim().toLowerCase() === act.nombre.trim().toLowerCase())
            const movsCatAct = catCoincide ? movimientosDash.filter(m => m.id_categoria === catCoincide.id_categoria) : []
            const gastosAct = movsCatAct.filter(m => m.tipo === 'egreso').reduce((a,m) => a+m.monto, 0)
            const ingresosManualesAct = movsCatAct.filter(m => m.tipo === 'ingreso').reduce((a,m) => a+m.monto, 0)
            const recaudadoTotal = recaudado + ingresosManualesAct
            const saldoNetoAct = recaudadoTotal - gastosAct
            return (
              <div key={act.id_actividad} className="card"
                style={{cursor:'pointer',border:'1.5px solid #bfdbfe',background:'#eff6ff'}}
                onClick={() => setActSelDash(act)}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:10}}>
                  <div>
                    <div style={{fontWeight:700,fontSize:14,color:'#1d4ed8'}}><i className="ti ti-ticket" style={{marginRight:6}}></i>{act.nombre}</div>
                    <div style={{fontSize:11,color:'#64748b',marginTop:2}}>Toca para ver detalle</div>
                  </div>
                  <i className="ti ti-chevron-right" style={{color:'#93c5fd',fontSize:16}}></i>
                </div>
                <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:6,marginBottom:8}}>
                  {(esGrupalAct ? [
                    {label:'Total inscritos',val:asistInsc.length,color:'#7c3aed'},
                    {label:'Pagados',val:asistPagados,color:'#16a34a'},
                    {label:'No pagaron',val:asistNoPagados,color:'#dc2626'},
                  ] : [
                    {label:'Asignadas',val:insc.length,color:'#1d4ed8'},
                    {label:'Pagaron',val:pagaron.length,color:'#16a34a'},
                    {label:'Pendientes',val:pendientes.length,color:'#dc2626'},
                  ]).map((k,i) => (
                    <div key={i} style={{textAlign:'center'}}>
                      <div style={{fontSize:18,fontWeight:700,color:k.color}}>{k.val}</div>
                      <div style={{fontSize:9,color:'#64748b'}}>{k.label}</div>
                    </div>
                  ))}
                </div>
                <div style={{display:'flex',justifyContent:'space-between',marginTop:8,paddingTop:8,borderTop:'0.5px solid #bfdbfe',fontSize:12}}>
                  <span style={{color:'#16a34a',fontWeight:600}}>{formatMoney(recaudado)} recaudado</span>
                  <span style={{color:'#d97706',fontWeight:600}}>{formatMoney(porCobrar)} pendiente</span>
                </div>
                {(gastosAct > 0 || ingresosManualesAct > 0) && (
                  <>
                    {ingresosManualesAct > 0 && (
                      <div style={{display:'flex',justifyContent:'space-between',marginTop:6,paddingTop:6,borderTop:'0.5px dashed #bfdbfe',fontSize:12}}>
                        <span style={{color:'#16a34a',fontWeight:600}}>+{formatMoney(ingresosManualesAct)} aportes</span>
                        <span></span>
                      </div>
                    )}
                    <div style={{display:'flex',justifyContent:'space-between',marginTop:ingresosManualesAct>0?2:6,paddingTop:ingresosManualesAct>0?0:6,borderTop:ingresosManualesAct>0?'none':'0.5px dashed #bfdbfe',fontSize:12}}>
                      <span style={{color:'#dc2626',fontWeight:600}}>{formatMoney(gastosAct)} gastado</span>
                      <span style={{color:saldoNetoAct>=0?'#1d4ed8':'#dc2626',fontWeight:700}}>{formatMoney(saldoNetoAct)} neto</span>
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Modal detalle torneo por venir */}
      {torneoSelId && (() => {
        const sel = torneosProx.find(t => t.edicion.id_edicion === torneoSelId)
        if (!sel) return null
        const { edicion, torneo, insc } = sel
        const nombreDe = i => todasPersonas.find(p => p.id_caif === i.id_socio)?.nombre_comp || ('ID ' + i.id_socio)
        const fmt = f => f ? new Date(f + 'T12:00:00-04:00').toLocaleDateString('es-CL', {day:'2-digit',month:'2-digit',year:'numeric'}) : '-'
        const pagadas = insc.filter(i => i.pagado)
          .map(i => ({ i, fecha: i.pago?.fecha_pago || null, monto: i.pago ? (i.pago.monto || 0) : (edicion.valor_atleta || 0) }))
          .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999'))
        const pendientes = insc.filter(i => !i.pagado)
        const r = resumenTorneo(sel)
        const totalPagado = r.recaudado
        const porCobrar = r.porCobrar
        return (
          <div className="modal-bg open" onClick={e => e.target === e.currentTarget && setTorneoSelId(null)}>
            <div className="modal" style={{width:'min(560px,95vw)'}}>
              <div className="modal-header">
                <h2><i className="ti ti-trophy" style={{marginRight:8,color:'#b45309'}}></i>{torneo?.nombre}</h2>
                <button className="modal-close" onClick={() => setTorneoSelId(null)}>&times;</button>
              </div>
              <div style={{fontSize:12,color:'#64748b',marginBottom:12}}>
                Fecha del torneo: {fmt(edicion.fecha)} &middot; Valor por atleta: {formatMoney(edicion.valor_atleta || 0)}
              </div>

              <div style={{fontSize:12,fontWeight:600,color:'#64748b',marginBottom:6,textTransform:'uppercase'}}>Pagaron ({pagadas.length})</div>
              {pagadas.length === 0 ? (
                <div style={{fontSize:13,color:'#94a3b8',fontStyle:'italic',marginBottom:12}}>Aun no hay pagos registrados</div>
              ) : (
                <div style={{display:'flex',flexDirection:'column',gap:6,marginBottom:12}}>
                  {pagadas.map(({ i, fecha, monto }) => (
                    <div key={i.id_inscripcion} style={{background:'#f0fdf4',border:'0.5px solid #a7f3d0',borderRadius:8,padding:'8px 12px',display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}>
                      <div style={{minWidth:0}}>
                        <div style={{fontWeight:600,fontSize:13}}>{nombreDe(i)}</div>
                        <div style={{fontSize:11,color:'#64748b'}}>Dia de pago: {fmt(fecha)}</div>
                      </div>
                      <div style={{textAlign:'right'}}>
                        <div style={{fontWeight:700,fontSize:13,color:'#16a34a'}}>{formatMoney(monto)}</div>
                        {i.monto_adicional > 0 && <div style={{fontSize:10,color:'#64748b'}}>+ {formatMoney(i.monto_adicional)} adicional</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {pendientes.length > 0 && (
                <>
                  <div style={{fontSize:12,fontWeight:600,color:'#64748b',marginBottom:6,textTransform:'uppercase'}}>Pendientes de pago ({pendientes.length})</div>
                  <div style={{display:'flex',flexDirection:'column',gap:6,marginBottom:12}}>
                    {pendientes.map(i => (
                      <div key={i.id_inscripcion} style={{background:'#fef2f2',border:'0.5px solid #fecaca',borderRadius:8,padding:'8px 12px',display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}>
                        <span style={{fontWeight:600,fontSize:13}}>{nombreDe(i)}</span>
                        <span style={{fontSize:12,color:'#dc2626',fontWeight:600}}>{formatMoney(edicion.valor_atleta || 0)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap',paddingTop:10,borderTop:'0.5px solid #e2e8f0',fontSize:13}}>
                <span style={{color:'#16a34a',fontWeight:700}}>Recaudado: {formatMoney(totalPagado)}</span>
                <span style={{color:porCobrar>0?'#d97706':'#16a34a',fontWeight:700}}>Por cobrar: {formatMoney(porCobrar)}</span>
              </div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap',marginTop:8,fontSize:13}}>
                <span style={{color:'#64748b'}}>
                  Organizador: {formatMoney(r.montoOrg)}{' '}
                  <strong style={{color:r.orgPagado?'#16a34a':'#dc2626'}}>
                    {r.orgPagado ? '(transferido' + (edicion.fecha_pago_org ? ' ' + fmt(edicion.fecha_pago_org) : '') + ')' : '(no transferido)'}
                  </strong>
                </span>
                <span style={{fontWeight:700,color:r.neto>=0?'#1d4ed8':'#dc2626'}}>Neto: {formatMoney(r.neto)}</span>
              </div>
              <div style={{display:'flex',justifyContent:'flex-end',marginTop:14}}>
                <button className="btn" onClick={() => setTorneoSelId(null)}>Cerrar</button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Modal detalle actividad */}
      {actSelDash && (() => {
        const insc = inscDashboard.filter(i => i.id_actividad === actSelDash.id_actividad && !i.anulado)
        const getNombre = insc => {
          if (insc.nombre_pagador_externo) return insc.nombre_pagador_externo
          const p = personas.find(p=>p.id_caif===insc.id_socio) || todasPersonas.find(p=>p.id_caif===insc.id_socio)
          return p ? p.nombre_comp : (insc.id_socio ? `ID ${insc.id_socio}` : 'Sin nombre')
        }
        const getPersona = insc => personas.find(p=>p.id_caif===insc.id_socio) || todasPersonas.find(p=>p.id_caif===insc.id_socio)
        const getCobertura = insc => {
          const asist = asisDashboard.filter(a => a.id_inscripcion === insc.id_inscripcion)
          const adultos = asist.filter(a => (a.tipo||'adulto') === 'adulto').length
          const ninos = asist.filter(a => a.tipo === 'nino').length
          return { adultos, ninos, total: asist.length }
        }
        const tieneReferencias = insc.some(i => i.num_referencia)
        const ordenActivo = (!tieneReferencias && ordenActDash === 'referencia') ? 'fecha' : ordenActDash
        const comparador = (a,b) => {
          if (ordenActivo === 'nombre') return getNombre(a).localeCompare(getNombre(b))
          if (ordenActivo === 'fecha') return (a.fecha_pago||'9999').localeCompare(b.fecha_pago||'9999')
          return (a.num_referencia||'').localeCompare(b.num_referencia||'', undefined, {numeric:true})
        }
        const pagaron = insc.filter(i => i.pagado).sort(comparador)
        const pendientes = insc.filter(i => !i.pagado).sort(comparador)
        // En actividades grupales un pago cubre a varias personas: se cuentan personas, no pagos
        const esGrupalAct = actSelDash.permite_grupo === true
        const personasDe = lista => lista.reduce((n, i) => n + getCobertura(i).total, 0)
        const txtConteo = lista => esGrupalAct
          ? `${lista.length} pago${lista.length!==1?'s':''} \u00b7 ${personasDe(lista)} persona${personasDe(lista)!==1?'s':''}`
          : String(lista.length)
        const opcionesOrden = tieneReferencias
          ? [{k:'referencia',l:'N referencia'},{k:'nombre',l:'Nombre'}]
          : [{k:'fecha',l:'Fecha de pago'},{k:'nombre',l:'Nombre'}]

        function exportarExcel(lista, etiqueta, esResumen = false) {
          const esCompetencia = actSelDash.es_competencia === true

          function calcEdadExport(fechaNac) {
            if (!fechaNac) return ''
            const d = new Date(fechaNac + 'T12:00:00-04:00')
            const hoy = new Date()
            let e = hoy.getFullYear() - d.getFullYear()
            const m = hoy.getMonth() - d.getMonth()
            if (m < 0 || (m === 0 && hoy.getDate() < d.getDate())) e--
            return e
          }
          function generoLetra(genero) {
            if (!genero) return ''
            const g = genero.toLowerCase()
            if (g.startsWith('f')) return 'D'
            if (g.startsWith('m')) return 'V'
            return ''
          }
          function fechaNacFormato(fechaNac) {
            if (!fechaNac) return ''
            return fechaNac.split('-').reverse().join('-')
          }

          const montoSocioAct = Number(actSelDash.monto_default) || 0
          const montoExtAct = (actSelDash.monto_externo !== null && actSelDash.monto_externo !== undefined && actSelDash.monto_externo !== '')
            ? Number(actSelDash.monto_externo) : montoSocioAct
          function repartirMonto(totalPago, asist) {
            const total = Math.round(totalPago)
            if (asist.length === 0) return [total]
            const pesos = asist.map(a => (a.id_socio || a.precio_socio) ? montoSocioAct : montoExtAct)
            const suma = pesos.reduce((x, y) => x + y, 0)
            if (suma === total) return pesos
            const w = suma > 0 ? pesos : pesos.map(() => 1)
            const sw = w.reduce((x, y) => x + y, 0)
            const base = w.map(x => Math.floor(total * x / sw))
            let resto = total - base.reduce((x, y) => x + y, 0)
            for (let k = 0; resto > 0; k = (k + 1) % base.length, resto--) base[k]++
            return base
          }

          const filas = []
          let hayReferencias = false
          lista.forEach(i => {
            const p = getPersona(i)
            const asistInscExport = asisDashboard.filter(a => a.id_inscripcion === i.id_inscripcion)
            // Monto de cada persona cubierta: segun su precio (socio / externo / externo a precio socio).
            // Si los precios no suman el total del pago, se reparte en proporcion; la suma siempre calza con el pago.
            const montosPersona = repartirMonto(i.monto || 0, asistInscExport)
            const sinCobro = esResumen && !i.pagado
            if (i.num_referencia) hayReferencias = true

            const cubiertos = asistInscExport.length > 0
              ? asistInscExport.map((a, idx) => {
                  const pAsist = a.id_socio ? (personas.find(p2=>p2.id_caif===a.id_socio) || todasPersonas.find(p2=>p2.id_caif===a.id_socio)) : null
                  return {
                    nombre: pAsist ? pAsist.nombre_comp : (a.nombre_asistente || ''),
                    tipo: a.tipo === 'nino' ? 'Nino' : 'Adulto',
                    persona: pAsist,
                    monto: sinCobro ? 0 : montosPersona[idx]
                  }
                })
              : [{
                  nombre: getNombre(i),
                  tipo: p ? (p.atleta && p.atleta.includes('Ni') ? 'Nino' : 'Adulto') : '',
                  persona: p,
                  monto: sinCobro ? 0 : montosPersona[0]
                }]

            if (ordenActivo === 'nombre') cubiertos.sort((a,b) => a.nombre.localeCompare(b.nombre))

            cubiertos.forEach(c => {
              if (esCompetencia) {
                filas.push({
                  'N Referencia': i.num_referencia || '',
                  'Atleta': c.nombre,
                  'Tipo Atleta': c.tipo,
                  'Genero': generoLetra(c.persona?.genero),
                  'Fecha Nacimiento': fechaNacFormato(c.persona?.fecha_nac),
                  'Edad': calcEdadExport(c.persona?.fecha_nac),
                  'Monto Pagado': formatMoney(c.monto),
                  'Fecha de Pago': fmtFechaDMA(i.fecha_pago),
                  ...(esResumen ? { 'Pagado': i.pagado ? 'Si' : 'No' } : {})
                })
              } else {
                filas.push({
                  'N Referencia': i.num_referencia || '',
                  'Apoderado': p?.apoderado || '',
                  'Nombre Pagador': getNombre(i),
                  'Persona Cubierta': c.nombre,
                  'Tipo Persona Cubierta': c.tipo,
                  'Monto Pagado': formatMoney(c.monto),
                  'Fecha Pago': fmtFechaDMA(i.fecha_pago),
                  ...(esResumen ? { 'Pagado': i.pagado ? 'Si' : 'No' } : {})
                })
              }
            })
          })

          const encabezados = esCompetencia
            ? [...(hayReferencias ? ['N Referencia'] : []), 'Atleta','Tipo Atleta','Genero','Fecha Nacimiento','Edad','Monto Pagado','Fecha de Pago', ...(esResumen ? ['Pagado'] : [])]
            : [...(hayReferencias ? ['N Referencia'] : []), 'Apoderado','Nombre Pagador','Persona Cubierta','Tipo Persona Cubierta','Monto Pagado','Fecha Pago', ...(esResumen ? ['Pagado'] : [])]

          const datos = [
            encabezados,
            ...filas.map(f => encabezados.map(h => f[h]))
          ]
          const nombreArchivo = `${actSelDash.nombre.replace(/[^a-zA-Z0-9]/g,'_')}_${etiqueta}.xlsx`
          import('https://cdn.sheetjs.com/xlsx-0.20.1/package/xlsx.mjs').then(XLSX => {
            const wb = XLSX.utils.book_new()
            const ws = XLSX.utils.aoa_to_sheet(datos)
            ws['!cols'] = esCompetencia
              ? [...(hayReferencias ? [{wch:12}] : []), {wch:28},{wch:12},{wch:9},{wch:14},{wch:8},{wch:12},{wch:12}, ...(esResumen ? [{wch:8}] : [])]
              : [...(hayReferencias ? [{wch:12}] : []), {wch:24},{wch:28},{wch:28},{wch:14},{wch:12},{wch:12}, ...(esResumen ? [{wch:8}] : [])]
            XLSX.utils.book_append_sheet(wb, ws, etiqueta === 'pendientes' ? 'Pendientes' : etiqueta === 'pagaron' ? 'Pagaron' : 'Resumen')
            XLSX.writeFile(wb, nombreArchivo)
          })
        }

        function imprimirNumerosSorteo() {
          const ordenarNums = (a,b) => {
            const na = parseInt(a), nb = parseInt(b)
            if (!isNaN(na) && !isNaN(nb)) return na - nb
            return a.localeCompare(b)
          }

          const numerosPagados = []
          const numerosNoPagados = []
          insc.forEach(i => {
            if (!i.num_referencia) return
            const partes = i.num_referencia.split(',').map(n => n.trim()).filter(Boolean)
            partes.forEach(n => { i.pagado ? numerosPagados.push(n) : numerosNoPagados.push(n) })
          })
          numerosPagados.sort(ordenarNums)
          numerosNoPagados.sort(ordenarNums)

          const circulosPagados = numerosPagados.map(n => `<div class="circulo">${n}</div>`).join('')
          const circulosNoPagados = numerosNoPagados.map(n => `<div class="circulo negro">${n}</div>`).join('')

          const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>Numeros ${actSelDash.nombre}</title>
<style>
  body { font-family: Arial, sans-serif; margin: 20px; }
  h2 { text-align: center; color: #1a5e3a; margin-bottom: 4px; }
  .sub { text-align: center; color: #666; font-size: 12px; margin-bottom: 20px; }
  .grid { display: flex; flex-wrap: wrap; gap: 14px; justify-content: center; }
  .circulo {
    width: 90px; height: 90px; border-radius: 50%;
    border: 3px dashed #1a5e3a;
    display: flex; align-items: center; justify-content: center;
    font-size: 32px; font-weight: 700; color: #1a5e3a;
    page-break-inside: avoid;
  }
  .circulo.negro {
    background: #000; border: 3px dashed #000; color: #fff;
  }
  .titulo-nopagados { text-align: center; color: #dc2626; font-size: 14px; font-weight: 700; text-transform: uppercase; margin: 30px 0 14px; border-top: 2px dashed #cbd5e1; padding-top: 20px; }
  @media print {
    .circulo { border-color: #000; color: #000; }
    .circulo.negro { background: #000 !important; color: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style></head>
<body>
  <h2>${actSelDash.nombre}</h2>
  <div class="sub">Numeros para sorteo - ${numerosPagados.length} pagados${numerosNoPagados.length ? ` &middot; ${numerosNoPagados.length} no pagados` : ''}</div>
  <div class="grid">${circulosPagados}</div>
  ${numerosNoPagados.length ? `<div class="titulo-nopagados">No pagados (no participan en el sorteo)</div><div class="grid">${circulosNoPagados}</div>` : ''}
</body></html>`
          const ventana = window.open('', '_blank')
          ventana.document.write(html)
          ventana.document.close()
          setTimeout(() => ventana.print(), 500)
        }
        return (
          <div className="modal-bg open" onClick={e=>e.target===e.currentTarget&&setActSelDash(null)}>
            <div className="modal" style={{width:'min(720px,95vw)',maxHeight:'90vh',overflowY:'auto'}}>
              <div className="modal-header">
                <h2><i className="ti ti-ticket" style={{marginRight:8,color:'#1d4ed8'}}></i>{actSelDash.nombre}</h2>
                <button className="modal-close" onClick={()=>setActSelDash(null)}>&times;</button>
              </div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8,marginBottom:16}}>
                {[
                  {label:esGrupalAct?'Total personas':'Total',val:esGrupalAct?personasDe(insc):insc.length,color:'#1d4ed8',bg:'#eff6ff'},
                  {label:esGrupalAct?'Personas pagadas':'Pagaron',val:esGrupalAct?personasDe(pagaron):pagaron.length,color:'#16a34a',bg:'#f0fdf4'},
                  {label:esGrupalAct?'Personas pendientes':'Pendientes',val:esGrupalAct?personasDe(pendientes):pendientes.length,color:'#dc2626',bg:'#fef2f2'},
                ].map((k,i)=>(
                  <div key={i} style={{background:k.bg,borderRadius:8,padding:'10px',textAlign:'center'}}>
                    <div style={{fontSize:22,fontWeight:700,color:k.color}}>{k.val}</div>
                    <div style={{fontSize:11,color:'#64748b'}}>{k.label}</div>
                  </div>
                ))}
              </div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:8,marginBottom:16}}>
                <div style={{display:'flex',gap:4}}>
                  {opcionesOrden.map(op=>(
                    <button key={op.k} type="button" onClick={()=>setOrdenActDash(op.k)}
                      style={{
                        padding:'5px 10px',borderRadius:8,cursor:'pointer',fontFamily:'inherit',fontSize:11,fontWeight:600,
                        border:`1.5px solid ${ordenActivo===op.k?'#1a5e3a':'#e2e8f0'}`,
                        background:ordenActivo===op.k?'#f0fdf4':'#f8fafc',
                        color:ordenActivo===op.k?'#1a5e3a':'#64748b'
                      }}>
                      Ordenar: {op.l}
                    </button>
                  ))}
                </div>
                <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                  <button type="button" onClick={()=>exportarExcel(insc.slice().sort(comparador),'resumen',true)}
                    style={{fontSize:11,fontWeight:600,padding:'5px 10px',borderRadius:8,border:'1.5px solid #0369a1',background:'#f0f9ff',color:'#0369a1',cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:4}}>
                    <i className="ti ti-download"></i>Excel: Todos ({insc.reduce((a,i)=>a+Math.max(getCobertura(i).total,1),0)})
                  </button>
                  {tieneReferencias && (
                    <button type="button" onClick={imprimirNumerosSorteo}
                      style={{fontSize:11,fontWeight:600,padding:'5px 10px',borderRadius:8,border:'1.5px solid #7c3aed',background:'#faf5ff',color:'#7c3aed',cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:4}}>
                      <i className="ti ti-printer"></i>Imprimir numeros (sorteo)
                    </button>
                  )}
                </div>
              </div>

              {/* Resultados del sorteo */}
              {tieneReferencias && (
                <div style={{marginBottom:16,background:'#fffbeb',border:'0.5px solid #fde68a',borderRadius:10,padding:'12px 14px'}}>
                  <div style={{fontSize:12,fontWeight:700,color:'#92400e',textTransform:'uppercase',marginBottom:10,display:'flex',alignItems:'center',gap:6}}>
                    <i className="ti ti-trophy"></i>Resultados del sorteo
                  </div>

                  {ganadoresAct.length > 0 && (
                    <div style={{display:'flex',flexDirection:'column',gap:6,marginBottom:isAdmin?12:0}}>
                      {ordenLocal.map((g,idx) => {
                        const inscGanador = insc.find(i => (i.num_referencia||'').split(',').map(n=>n.trim()).includes(g.num_referencia))
                        const nombreGanador = inscGanador ? getNombre(inscGanador) : 'No encontrado'
                        return (
                          <div key={g.id_ganador} data-ganador-idx={idx}
                            style={{background:'#fff',border:'0.5px solid #fde68a',borderRadius:8,padding:'10px 12px',display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}>
                            <div>
                              <div style={{fontWeight:700,fontSize:15,color:'#16a34a'}}>{g.premio}</div>
                              <div style={{fontSize:13,color:'#1e293b',fontWeight:500,marginTop:2}}>{nombreGanador}</div>
                              <div style={{fontSize:12,color:'#94a3b8',fontFamily:'monospace',marginTop:2}}>
                                {g.num_referencia}{g.numero_sorteado ? ` - ${g.numero_sorteado}` : ''}
                              </div>
                            </div>
                            {isAdmin && (
                              <div style={{display:'flex',alignItems:'center',gap:6}}>
                                <div onPointerDown={(e)=>iniciarDrag(e,idx)} onPointerMove={moverDrag} onPointerUp={soltarDrag} onPointerCancel={soltarDrag}
                                  style={{touchAction:'none',cursor:'grab',color:'#94a3b8',padding:8,fontSize:18,userSelect:'none'}}>
                                  <i className="ti ti-grip-vertical"></i>
                                </div>
                                <button type="button" onClick={()=>eliminarGanador(g.id_ganador)} style={{background:'none',border:'none',cursor:'pointer',color:'#dc2626',padding:4}}>
                                  <i className="ti ti-trash"></i>
                                </button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {isAdmin && (
                    <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>
                      <input value={nuevoGanadorRef} onChange={e=>setNuevoGanadorRef(e.target.value)}
                        placeholder="N referencia" style={{width:100,padding:'6px 8px'}}/>
                      <select value={nuevoGanadorNum} onChange={e=>setNuevoGanadorNum(e.target.value)} style={{width:110,padding:'6px 8px'}}>
                        <option value="">N sorteado</option>
                        {Array.from({length:10},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}</option>)}
                      </select>
                      <input value={nuevoGanadorPremio} onChange={e=>setNuevoGanadorPremio(e.target.value)}
                        placeholder="Premio" style={{flex:1,minWidth:120,padding:'6px 8px'}}/>
                      <button type="button" onClick={guardarGanador} disabled={savingGanador || !nuevoGanadorRef.trim() || !nuevoGanadorPremio.trim()}
                        style={{padding:'6px 12px',borderRadius:8,border:'1.5px solid #1a5e3a',background:'#1a5e3a',color:'#fff',fontWeight:600,fontSize:12,cursor:'pointer',fontFamily:'inherit'}}>
                        {savingGanador ? '...' : 'Agregar'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {pendientes.length > 0 && (
                <div style={{marginBottom:16}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:8,marginBottom:8}}>
                    <div style={{fontSize:12,fontWeight:700,color:'#dc2626',textTransform:'uppercase'}}>Pendientes de pago ({txtConteo(pendientes)})</div>
                    <button type="button" onClick={()=>exportarExcel(pendientes,'pendientes')}
                      style={{fontSize:11,fontWeight:600,padding:'4px 10px',borderRadius:6,border:'1.5px solid #dc2626',background:'#fef2f2',color:'#dc2626',cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:4}}>
                      <i className="ti ti-download"></i>Excel
                    </button>
                  </div>
                  <div style={{display:'flex',flexDirection:'column',gap:6}}>
                    {pendientes.map(i=>{
                      const cob = getCobertura(i)
                      return (
                        <div key={i.id_inscripcion} style={{background:'#fef2f2',border:'0.5px solid #fecaca',borderRadius:8,padding:'8px 12px',display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:8,flexWrap:'wrap'}}>
                          <div style={{minWidth:0,flex:'1 1 180px'}}>
                            <div style={{fontWeight:600,fontSize:13,color:'#1e293b',wordBreak:'break-word'}}>{getNombre(i)}</div>
                            <div style={{fontSize:11,color:'#64748b',marginTop:2,display:'flex',gap:6,flexWrap:'wrap'}}>
                              {cob.total>0 && <span>{cob.adultos>0 && `${cob.adultos} adulto${cob.adultos!==1?'s':''}`}{cob.adultos>0&&cob.ninos>0&&', '}{cob.ninos>0 && `${cob.ninos} nino${cob.ninos!==1?'s':''}`}</span>}
                              {i.num_referencia && <span style={{fontFamily:'monospace',fontWeight:600,color:'#dc2626'}}>#{i.num_referencia}</span>}
                            </div>
                          </div>
                          <div style={{fontWeight:700,color:'#d97706',fontSize:14,whiteSpace:'nowrap'}}>{formatMoney(i.monto)}</div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
              {pagaron.length > 0 && (
                <div>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:8,marginBottom:8}}>
                    <div style={{fontSize:12,fontWeight:700,color:'#16a34a',textTransform:'uppercase'}}>Ya pagaron ({txtConteo(pagaron)})</div>
                    <button type="button" onClick={()=>exportarExcel(pagaron,'pagaron')}
                      style={{fontSize:11,fontWeight:600,padding:'4px 10px',borderRadius:6,border:'1.5px solid #16a34a',background:'#f0fdf4',color:'#16a34a',cursor:'pointer',fontFamily:'inherit',display:'flex',alignItems:'center',gap:4}}>
                      <i className="ti ti-download"></i>Excel
                    </button>
                  </div>
                  <div style={{display:'flex',flexDirection:'column',gap:6}}>
                    {pagaron.map(i=>{
                      const cob = getCobertura(i)
                      return (
                        <div key={i.id_inscripcion} style={{background:'#f0fdf4',border:'0.5px solid #a7f3d0',borderRadius:8,padding:'8px 12px',display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:8,flexWrap:'wrap'}}>
                          <div style={{minWidth:0,flex:'1 1 180px'}}>
                            <div style={{fontWeight:600,fontSize:13,color:'#1e293b',wordBreak:'break-word'}}>{getNombre(i)}</div>
                            <div style={{fontSize:11,color:'#64748b',marginTop:2,display:'flex',gap:6,flexWrap:'wrap'}}>
                              {cob.total>0 && <span>{cob.adultos>0 && `${cob.adultos} adulto${cob.adultos!==1?'s':''}`}{cob.adultos>0&&cob.ninos>0&&', '}{cob.ninos>0 && `${cob.ninos} nino${cob.ninos!==1?'s':''}`}</span>}
                              {i.num_referencia && <span style={{fontFamily:'monospace',fontWeight:600,color:'#16a34a'}}>#{i.num_referencia}</span>}
                              {i.fecha_pago && <span>{fmtFechaDMA(i.fecha_pago)}</span>}
                            </div>
                          </div>
                          <div style={{fontWeight:700,color:'#16a34a',fontSize:14,whiteSpace:'nowrap'}}>{formatMoney(i.monto)}</div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
              <div style={{display:'flex',justifyContent:'flex-end',marginTop:16}}>
                <button className="btn" onClick={()=>setActSelDash(null)}>Cerrar</button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Graficos */}
      <div className="two-col">
        <div className="card">
          <div className="card-title"><i className="ti ti-chart-bar"></i>{ingr12 ? 'Ingresos mensuales (ultimos 12 meses)' : 'Ingresos mensuales ' + anio}</div>
          {ingr12 && <div style={{fontSize:12,color:'var(--text-3)',marginTop:-6,marginBottom:6}}>Total 12 meses: {formatMoney(total12)}<br/>Cuotas {formatMoney(tot12.cuotas)} &middot; Actividades {formatMoney(tot12.actividades)} &middot; Torneos {formatMoney(tot12.torneos)} &middot; Otros {formatMoney(tot12.otros)}</div>}
          <div style={{position:'relative',height:ingr12?260:200}}>
            {ingr12 ? (
              <Bar data={{labels:meses12.map(x=>x.label),datasets:[
                {label:'Cuotas',data:serie12.cuotas,backgroundColor:'#2e7d52',borderRadius:2},
                {label:'Actividades',data:serie12.actividades,backgroundColor:'#2563eb',borderRadius:2},
                {label:'Torneos',data:serie12.torneos,backgroundColor:'#d97706',borderRadius:2},
                {label:'Otros',data:serie12.otros,backgroundColor:'#94a3b8',borderRadius:2}
              ]}}
                options={{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
                  plugins:{legend:{position:'bottom',labels:{font:{size:11},boxWidth:12,padding:10}},
                    tooltip:{callbacks:{label:c=>c.parsed.y?` ${c.dataset.label}: $${c.parsed.y.toLocaleString('es-CL')}`:null,footer:it=>'Total: $'+it.reduce((a,c)=>a+c.parsed.y,0).toLocaleString('es-CL')}}},
                  scales:{y:{stacked:true,ticks:{callback:v=>'$'+v.toLocaleString('es-CL')},grid:{color:'rgba(0,0,0,.05)'}},x:{stacked:true,grid:{display:false},ticks:{font:{size:10}}}}}}/>
            ) : (
              <Bar data={{labels:MESES_SHORT,datasets:[{label:'Ingresos',data:ingrMes,backgroundColor:'#2e7d52',borderRadius:4}]}}
                options={{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},
                  scales:{y:{ticks:{callback:v=>'$'+v.toLocaleString('es-CL')},grid:{color:'rgba(0,0,0,.05)'}},x:{grid:{display:false},ticks:{font:{size:10}}}}}}/>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-title"><i className="ti ti-chart-pie"></i>Estado de socios</div>
          <div style={{position:'relative',height:200}}>
            <Doughnut data={{labels:['Al dia','Moroso','Parcial'],datasets:[{data:[alDia,morosos,parcial],backgroundColor:['#16a34a','#dc2626','#d97706'],borderWidth:2}]}}
              options={{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{font:{size:12},padding:12}}},cutout:'62%'}}/>
          </div>
        </div>
      </div>

      {/* Estadisticas */}
      <div className="card">
        <div className="card-title"><i className="ti ti-chart-dots"></i>Estadisticas del club</div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:12}}>
          {statItems.map((s,i) => (
            <div key={i} style={{background:s.bg,borderRadius:10,padding:'12px 14px',border:`1px solid ${s.color}33`}}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
                <span style={{fontSize:11,fontWeight:600,color:s.color,textTransform:'uppercase',letterSpacing:.04}}>{s.label}</span>
              </div>
              <div style={{fontSize:28,fontWeight:700,color:s.color,lineHeight:1}}>{s.val}</div>
              <div style={{marginTop:8,height:5,borderRadius:999,background:'rgba(0,0,0,.08)',overflow:'hidden'}}>
                <div style={{height:'100%',width:`${s.pct}%`,background:s.color,borderRadius:999}}></div>
              </div>
              <div style={{fontSize:11,color:s.color,marginTop:4,fontWeight:500}}>{s.pct}% {s.sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Morosos + Cumpleaneros */}
      <div className="two-col">
        <div className="card">
          <div className="card-title"><i className="ti ti-alert-triangle"></i>Socios con pagos pendientes</div>
          {morososList.length===0
            ? <div className="empty"><i className="ti ti-circle-check"></i>Todos al dia</div>
            : morososList.map(s => {
                const pend=mesesPendientes(s.id_caif,pagos,s)
                const estado=estadoSocio(s.id_caif,pagos,s.atleta,s)
                return (
                  <div className="moroso-row" key={s.id_caif}>
                    <span className="moroso-name">{s.nombre_comp}</span>
                    <span className={`badge ${s.atleta==='Atleta Nino'?'nino':'adulto'}`} style={{marginRight:6}}>{s.atleta==='Atleta Nino'?'Nino':'Adulto'}</span>
                    <span className={`badge ${estado}`} style={{marginRight:6}}>{estado==='parcial'?'Parcial':'Sin pago'}</span>
                    <span className="moroso-meses">{pend} mes{pend!==1?'es':''}</span>
                  </div>
                )
              })
          }
        </div>

        {cumpleaneros.length > 0 ? (
          <div className="card" style={{background:'linear-gradient(135deg,#fff9f0 0%,#fff0f5 50%,#f0f5ff 100%)',border:'1px solid #fde68a',position:'relative',overflow:'hidden'}}>
            <div style={{position:'absolute',top:8,right:16,fontSize:40,opacity:.08,userSelect:'none'}}>&#127874;</div>
            <div style={{position:'absolute',bottom:8,left:16,fontSize:30,opacity:.06,userSelect:'none'}}>&#127880;</div>
            <div style={{textAlign:'center',marginBottom:12}}>
              <div style={{fontSize:11,letterSpacing:2,color:'#92400e',fontWeight:700,textTransform:'uppercase',marginBottom:4}}>
                &#127881; Cumplea&ntilde;os Socios CAIF &#127881;
              </div>
              <div style={{fontSize:16,fontWeight:700,color:'#1a5e3a'}}>
                {MESES_ES[mesActual-1]} &middot; {anio}
              </div>
            </div>
            <div style={{display:'flex',flexDirection:'column',gap:4}}>
              {cumpleaneros.map(s => {
                const esNino = s.atleta && s.atleta.includes('Ni')
                return (
                  <div key={s.id_caif} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'5px 10px',borderRadius:7,background:'rgba(255,255,255,.75)',borderLeft:`3px solid ${esNino?'#a78bfa':'#6ee7b7'}`,fontSize:13}}>
                    <span style={{display:'flex',alignItems:'center',gap:6}}>
                      <span style={{
                        fontSize:9,fontWeight:700,padding:'1px 5px',borderRadius:4,
                        background:esNino?'#f5d0fe':'#bbf7d0',color:esNino?'#a21caf':'#15803d'
                      }}>{esNino?'N':'A'}</span>
                      <span style={{fontWeight:500,color:'#1e293b'}}>{nombreCorto(s)}</span>
                    </span>
                    <span style={{color:'#64748b',fontSize:12,fontWeight:500,whiteSpace:'nowrap',marginLeft:8}}>
                      {s.diaSemana} {String(s.dia).padStart(2,'0')}/{String(mesActual).padStart(2,'0')}
                    </span>
                  </div>
                )
              })}
            </div>
            <div style={{textAlign:'center',marginTop:10,fontSize:11,color:'#94a3b8'}}>
              {cumpleaneros.length} cumplea&ntilde;os este mes
            </div>
          </div>
        ) : (
          <div className="card" style={{display:'flex',alignItems:'center',justifyContent:'center'}}>
            <div className="empty"><i className="ti ti-cake"></i>Sin cumpleanos este mes</div>
          </div>
        )}
      </div>
    </div>
  )
}
