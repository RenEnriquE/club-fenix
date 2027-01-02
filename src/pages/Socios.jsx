import { useState, useEffect, useMemo } from 'react'
import { supabase, insertPersona, updatePersona } from '../lib/supabase'
import Certificados from './Certificados'
import { cargarDeudaAnioAnterior } from '../lib/deuda'
import { estadoSocio, mesesAlDia, mesesPendientes, estadoLabel, MESES, nombreMostrar, cuotaEsperada, SEDES, fmtFechaDMA } from '../lib/helpers'

const ANIO_ACTUAL = new Date().getFullYear()

// Normaliza texto para comparar nombres (sin tildes, minusculas, solo letras y numeros)
const normTxt = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()

export default function Socios({ isAdmin = false, isCoach = false }) {
  const [personas, setPersonas] = useState([])
  const [pagos, setPagos] = useState([])
  const [sociosConHistorial, setSociosConHistorial] = useState(new Set())
  const [pagosHistoricos, setPagosHistoricos] = useState([])
  const [loading, setLoading] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  const [filtroTipo, setFiltroTipo] = useState('')
  const [filtroEstado, setFiltroEstado] = useState('')
  const [ordenMorosidad, setOrdenMorosidad] = useState('') // '' | 'morosos-primero' | 'al-dia-primero'
  const [filtroVigente, setFiltroVigente] = useState('1') // '1'=activos, '0'=inactivos, ''=todos
  const [modalOpen, setModalOpen] = useState(false)
  const [modalReingreso, setModalReingreso] = useState(null)
  const [modalWA, setModalWA] = useState(null)
  const [modalPerfil, setModalPerfil] = useState(null) // { socio, mensaje, numero }
  const [editCelular, setEditCelular] = useState(null) // id_caif del socio editando celular
  const [celularTemp, setCelularTemp] = useState('')
  const [savingCelular, setSavingCelular] = useState(false)
  const [copiadoId, setCopiadoId] = useState(null)
  const [modalPDF, setModalPDF] = useState(false)
  const [vista, setVista] = useState('lista') // 'lista' | 'certificados'
  const [campoExtra, setCampoExtra] = useState('RIFA')
  const [filtroTipoPDF, setFiltroTipoPDF] = useState('')
  const [filtroGeneroPDF, setFiltroGeneroPDF] = useState('')
  const [edadMinPDF, setEdadMinPDF] = useState('')
  const [edadMaxPDF, setEdadMaxPDF] = useState('')
  const [ordenPDF, setOrdenPDF] = useState('nombre') // socio a reingresar
  const [fechaReingreso, setFechaReingreso] = useState('')
  const [savingReingreso, setSavingReingreso] = useState(false)
  const [modalHistorial, setModalHistorial] = useState(null) // socio a ver historial
  const [historial, setHistorial] = useState([])
  const [loadingHistorial, setLoadingHistorial] = useState(false)
  const [editando, setEditando] = useState(null)
  const [form, setForm] = useState(emptyForm())
  const [alert, setAlert] = useState(null)
  const [saving, setSaving] = useState(false)
  const [tabModal, setTabModal] = useState('datos')
  const [showDuplicados, setShowDuplicados] = useState(false)
  const [duplicados, setDuplicados] = useState([]) // 'datos' | 'salida'
  const [ultimoPagoPerfil, setUltimoPagoPerfil] = useState({ loading: false, data: null })
  const [ultimasCuotas, setUltimasCuotas] = useState({ loading: false, data: [] }) // ultimas 3 cuotas pagadas del socio en edicion

  // Ultimo mes-anio de cuota pagado por el socio cuya ficha esta abierta
  useEffect(() => {
    if (!modalPerfil) return
    let activo = true
    setUltimoPagoPerfil({ loading: true, data: null })
    supabase.from('pagos').select('anio,mes')
      .eq('id_socio', modalPerfil.id_caif).eq('id_actividad', 0)
      .order('anio', { ascending: false }).order('mes', { ascending: false }).limit(1)
      .then(
        ({ data }) => { if (activo) setUltimoPagoPerfil({ loading: false, data: data?.[0] || null }) },
        () => { if (activo) setUltimoPagoPerfil({ loading: false, data: null }) }
      )
    return () => { activo = false }
  }, [modalPerfil])

  function emptyForm() {
    return {
      apodo:'', nombre:'', seg_nombre:'', apellido:'', ap_mat:'', rut:'', dv:'',
      fecha_nac:'', genero:'Masculino', atleta:'Atleta Adulto', sede:'',
      celular:'', email:'', apoderado:'', vigente:1,
      f_ini_vig:'', f_fin_vig:'', causa_salida:'', f_reingreso:''
    }
  }

  useEffect(() => {
    cargar()
  }, [])


  function detectarDuplicados() {
    const grupos = {}
    personas.forEach(p => {
      const rut = (p.rut || '').trim()
      if (!rut || rut === '0') return
      if (!grupos[rut]) grupos[rut] = []
      grupos[rut].push(p)
    })
    const dups = Object.values(grupos).filter(g => g.length > 1)
    setDuplicados(dups)
    setShowDuplicados(true)
  }

  // Al editar un socio: sus ultimas 3 cuotas pagadas con la fecha de pago
  useEffect(() => {
    if (!modalOpen || !editando) return
    let activo = true
    setUltimasCuotas({ loading: true, data: [] })
    supabase.from('pagos').select('id_pago,mes,anio,monto,fecha_pago')
      .eq('id_socio', editando.id_caif).eq('id_actividad', 0)
      .order('anio', { ascending: false }).order('mes', { ascending: false }).limit(3)
      .then(({ data }) => { if (activo) setUltimasCuotas({ loading: false, data: data || [] }) })
      .catch(() => { if (activo) setUltimasCuotas({ loading: false, data: [] }) })
    return () => { activo = false }
  }, [modalOpen, editando?.id_caif])

  async function cargar() {
    setLoading(true)
    try {
      const [resP, resPg, resH, resPgHist] = await Promise.all([
        supabase.from('personas').select('*').order('id_caif', { ascending: false }),
        supabase.from('pagos').select('id_socio,mes,anio,monto,id_actividad').eq('anio', ANIO_ACTUAL),
        supabase.from('historial_vigencia').select('id_socio'),
        supabase.from('pagos').select('id_socio,fecha_pago,anio,mes').order('anio',{ascending:true}).order('mes',{ascending:true}).limit(10000), // carga diferida en generarPDF
        cargarDeudaAnioAnterior().catch(() => null)
      ])
      setPersonas(resP.data || [])
      setPagos(resPg.data || [])
      // IDs de socios que tienen al menos un ciclo anterior
      const idsConHistorial = new Set((resH.data || []).map(h => h.id_socio))
      setSociosConHistorial(idsConHistorial)
      setPagosHistoricos(resPgHist.data || [])
    } finally {
      setLoading(false)
    }
  }

  function calcMesesDeuda(p) {
    if (p.atleta === 'Apoderado') return -999 // siempre al final
    const hoyS = new Date()
    const diaS = hoyS.getDate()
    const mesVigenteS = diaS <= 5 ? hoyS.getMonth() : hoyS.getMonth() + 1
    const anioActualS = hoyS.getFullYear()
    const fechaRefS = p.f_reingreso || p.f_ini_vig
    const mesDesdeS = fechaRefS ? (() => {
      const d = new Date(fechaRefS + 'T12:00:00-04:00')
      return d.getFullYear() === anioActualS ? d.getMonth() + 1 : 1
    })() : 1
    const mesesDebidosS = Math.max(0, mesVigenteS - mesDesdeS + 1)
    const mesesPagadosS = pagos.filter(pg => pg.id_socio === p.id_caif && pg.anio === anioActualS && Number(pg.id_actividad) === 0).length
    return mesesDebidosS - mesesPagadosS // positivo = debe, negativo = pagó a futuro
  }

  // Atletas a cargo de cada persona: el campo "apoderado" de los atletas es texto libre,
  // asi que se compara por palabras (todas las palabras del apoderado deben estar en el nombre de la persona)
  const aCargoDe = useMemo(() => {
    const mapa = new Map()
    const conApod = personas.filter(x => x.apoderado && normTxt(x.apoderado))
    if (conApod.length === 0) return mapa
    personas.forEach(ap => {
      const palabras = normTxt([ap.nombre, ap.seg_nombre, ap.apellido, ap.ap_mat].filter(Boolean).join(' ') || ap.nombre_comp).split(' ').filter(Boolean)
      if (palabras.length === 0) return
      const hijos = conApod.filter(h => {
        if (h.id_caif === ap.id_caif) return false
        const toks = normTxt(h.apoderado).split(' ').filter(Boolean)
        if (toks.length < 2) return false
        return toks.every(t => palabras.includes(t))
      })
      if (hijos.length > 0) mapa.set(ap.id_caif, hijos)
    })
    return mapa
  }, [personas])

  const listaFiltrada = personas.filter(p => {
    const nc = (p.nombre_comp || '').toLowerCase()
    const q = busqueda.toLowerCase()
    const matchQ = !q || nc.includes(q) || String(p.id_caif).includes(q) || normTxt(p.apoderado).includes(normTxt(q))
    const matchT = !filtroTipo || p.atleta === filtroTipo
    const matchV = filtroVigente === '' || String(p.vigente) === filtroVigente
    const est = estadoSocio(p.id_caif, pagos, p.atleta, p)
    const matchE = !filtroEstado || est === filtroEstado
    return matchQ && matchT && matchV && matchE
  })

  const lista = ordenMorosidad === ''
    ? listaFiltrada
    : [...listaFiltrada].sort((a, b) => {
        const deudaA = calcMesesDeuda(a)
        const deudaB = calcMesesDeuda(b)
        return ordenMorosidad === 'morosos-primero'
          ? deudaB - deudaA  // mayor deuda primero
          : deudaA - deudaB  // menor deuda (mas al dia) primero
      })

  async function generarPDF() {
    const hoy = new Date()
    const anioActual = hoy.getFullYear()

    function formatearTiempo(meses) {
      if (meses === 0) return '0 meses'
      if (meses > 36) return '> 3 años'
      if (meses < 12) return `${meses} meses`
      const anios = Math.floor(meses/12)
      const mesesResto = meses % 12
      if (mesesResto === 0) return `${anios} año${anios!==1?'s':''}`
      return `${anios} año${anios!==1?'s':''} ${mesesResto}m`
    }

    // Cargar todos los pagos historicos frescos
    const { data: todosLosPagos } = await supabase.from('pagos')
      .select('id_socio,fecha_pago,anio,mes')
      .order('anio', { ascending: true })
      .order('mes', { ascending: true })
      .limit(10000)
    const histPagos = todosLosPagos || []

    // Filtrar y ordenar socios
    let listaPDF = personas.filter(p => p.vigente === 1 && p.atleta !== 'Apoderado')
    if (filtroTipoPDF) listaPDF = listaPDF.filter(p => p.atleta === filtroTipoPDF)
    if (filtroGeneroPDF) listaPDF = listaPDF.filter(p => (p.genero||'').toLowerCase().includes(filtroGeneroPDF))
    if (edadMinPDF || edadMaxPDF) {
      listaPDF = listaPDF.filter(p => {
        if (!p.fecha_nac) return false
        const d = new Date(p.fecha_nac+'T12:00:00-04:00')
        let e = hoy.getFullYear()-d.getFullYear()
        const m = hoy.getMonth()-d.getMonth()
        if(m<0||(m===0&&hoy.getDate()<d.getDate())) e--
        if (edadMinPDF && e < Number(edadMinPDF)) return false
        if (edadMaxPDF && e > Number(edadMaxPDF)) return false
        return true
      })
    }

    // Calcular meses activo
    const conMeses = listaPDF.map(p => {
      const ini = p.f_reingreso || p.f_ini_vig
      const fechaIni = ini ? new Date(ini+'T12:00:00-04:00') : null

      // Estimar fecha de ingreso desde primer pago si no tiene fecha registrada
      let fechaIngreso = fechaIni
      let fechaEstimada = false
      if (!fechaIngreso) {
        const pagosP = histPagos.filter(pg => pg.id_socio === p.id_caif)
        if (pagosP.length > 0) {
          // Ordenar por periodo (anio*100+mes) para encontrar el mas antiguo
          const ordenadosPeriodo = [...pagosP].sort((a,b) => {
            const pa = (a.anio||9999)*100+(a.mes||99)
            const pb = (b.anio||9999)*100+(b.mes||99)
            return pa-pb
          })
          const primerPago = ordenadosPeriodo[0]

          // Usar fecha_pago real si existe en ese periodo, sino dia 1 del mes
          if (primerPago.fecha_pago) {
            fechaIngreso = new Date(primerPago.fecha_pago+'T12:00:00-04:00')
          } else if (primerPago.anio && primerPago.mes) {
            fechaIngreso = new Date(primerPago.anio, primerPago.mes-1, 1)
          }
          if (fechaIngreso) fechaEstimada = true
        }
      }

      const mesesActivo = fechaIngreso
        ? Math.max(0, (hoy.getFullYear()-fechaIngreso.getFullYear())*12 + (hoy.getMonth()-fechaIngreso.getMonth()))
        : 0
      const nombreComp = [p.nombre, p.seg_nombre, p.apellido, p.ap_mat].filter(Boolean).join(' ')
      const fechaIngresoStr = fechaIngreso ? fmtFechaDMA(fechaIngreso) + (fechaEstimada?'*':'') : '-'
      return { ...p, mesesActivo, nombreComp, fechaIngresoStr, fechaEstimada }
    })

    // Ordenar
    conMeses.sort((a, b) => {
      if (ordenPDF === 'nombre') return a.nombreComp.localeCompare(b.nombreComp)
      if (ordenPDF === 'meses_desc') return b.mesesActivo - a.mesesActivo
      if (ordenPDF === 'meses_asc') return a.mesesActivo - b.mesesActivo
      return 0
    })

    // Generar HTML para imprimir
    const filas = conMeses.map((p, i) => `
      <tr>
        <td style="text-align:center;color:#666">${i+1}</td>
        <td>${p.nombreComp}</td>
        <td style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:130px">${p.apoderado||''}</td>
        <td style="text-align:center">${p.atleta==='Atleta Nino'||p.atleta==='Atleta Niño'?'Nino':'Adulto'}</td>
        <td style="text-align:center;${p.fechaEstimada?'color:#92400e;':''}">${p.fechaIngresoStr}</td>
        <td style="text-align:center">${formatearTiempo(p.mesesActivo)}</td>
        <td style="text-align:center"></td>
      </tr>
    `).join('')

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Listado Socios CAIF</title>
  <style>
    body { font-family: Arial, sans-serif; font-size: 13px; margin: 20px; color: #1e293b; }
    h2 { text-align: center; font-size: 14px; margin-bottom: 4px; color: #1a5e3a; }
    .sub { text-align: center; font-size: 10px; color: #666; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th { background: #1a5e3a; color: white; padding: 6px 8px; text-align: left; font-size: 10px; text-transform: uppercase; }
    th:nth-child(1),th:nth-child(3),th:nth-child(4),th:nth-child(5) { text-align: center; }
    td { padding: 5px 8px; border-bottom: 0.5px solid #e2e8f0; }
    tr:nth-child(even) td { background: #f8fafc; }
    th:nth-child(1) { width: 30px; }
    th:nth-child(3) { width: 110px; }
    th:nth-child(4) { width: 55px; }
    th:nth-child(5) { width: 90px; }
    th:nth-child(6) { width: 75px; }
    th:nth-child(7) { width: 85px; }
    .footer { margin-top: 16px; font-size: 9px; color: #94a3b8; text-align: right; }
    @media print { body { margin: 10px; } }
  </style>
</head>
<body>
  <h2>Club Atletico Independencia Fenix</h2>
  <div class="sub">
    Listado de Socios Activos${filtroTipoPDF?' - '+filtroTipoPDF:''} &nbsp;|&nbsp; ${conMeses.length} socios &nbsp;|&nbsp; Generado: ${fmtFechaDMA(hoy)}
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Nombre completo</th>
        <th>Apoderado</th>
        <th>Tipo</th>
        <th>Fecha ingreso</th>
        <th>Activo por</th>
        <th>${campoExtra}</th>
      </tr>
    </thead>
    <tbody>${filas}</tbody>
  </table>
  <div class="footer">
    ${conMeses.some(p=>p.fechaEstimada)?'* Fecha estimada en base al primer pago registrado &nbsp;|&nbsp;':''}
    Club Atletico Independencia Fenix &bull; ${fmtFechaDMA(hoy)}
  </div>
</body>
</html>`

    const ventana = window.open('', '_blank')
    ventana.document.write(html)
    ventana.document.close()
    setTimeout(() => ventana.print(), 500)
  }

  function copiarDatos(s) {
    const rutNum = s.rut ? String(s.rut).replace(/\./, '').replace(/[^0-9]/g,'') : ''
    const rutFormateado = rutNum.length >= 7
      ? rutNum.replace(/^(\d{1,2})(\d{3})(\d{3})$/, '$1.$2.$3')
      : rutNum
    const rut = rutFormateado ? `${rutFormateado}${s.dv?'-'+s.dv:''}` : ''
    const nombre = (s.nombre_comp || '').toUpperCase()
    const genero = (s.genero || '').toLowerCase().includes('fem') ? 'F' : 'M'
    const edad = s.fecha_nac ? (() => {
      const d = new Date(s.fecha_nac+'T12:00:00-04:00')
      const hoy = new Date()
      let e = hoy.getFullYear()-d.getFullYear()
      const m = hoy.getMonth()-d.getMonth()
      if(m<0||(m===0&&hoy.getDate()<d.getDate())) e--
      return e
    })() : ''
    const texto = `${rut}	${nombre}	${genero}	${edad}`
    navigator.clipboard.writeText(texto).then(() => {
      setCopiadoId(s.id_caif)
      setTimeout(() => setCopiadoId(null), 2000)
    })
  }

  async function guardarCelular(idCaif) {
    setSavingCelular(true)
    await supabase.from('personas').update({ celular: celularTemp.trim() }).eq('id_caif', idCaif)
    setPersonas(prev => prev.map(p => p.id_caif === idCaif ? {...p, celular: celularTemp.trim()} : p))
    setEditCelular(null)
    setSavingCelular(false)
  }

  function abrirModalWA(s, mesesDeuda) {
    const celular = (s.celular || '').replace(/[^0-9]/g, '')
    if (!celular) { alert('Este socio no tiene celular registrado.'); return }
    const numero = celular.startsWith('56') ? celular : '56' + celular
    const primerNombre = s.nombre || (s.nombre_comp || '').split(' ')[0]
    const mesesTexto = mesesDeuda === 1 ? '1 mes' : `${mesesDeuda} meses`
    const esNino = s.atleta === 'Atleta Nino' || (s.atleta && s.atleta.includes('Ni'))
    const mensaje = esNino
      ? `Hola${s.apoderado ? ` apoderado(a) de ${primerNombre}` : ` ${primerNombre}`}! Esperamos que estes bien. Te contactamos desde el Club Atletico Independencia Fenix para informarte que, de acuerdo a nuestros registros, tu representado presenta ${mesesTexto} de cuotas pendientes de pago.

Si ya realizaste algun pago o tienes alguna consulta, no dudes en comunicarte con nosotros. Muchas gracias por ser parte de la familia Fenix!`
      : `Hola ${primerNombre}! Esperamos que estes bien. Te contactamos desde el Club Atletico Independencia Fenix para informarte que, de acuerdo a nuestros registros, tienes ${mesesTexto} de cuotas pendientes de pago.

Si ya realizaste algun pago o tienes alguna consulta, no dudes en comunicarte con nosotros. Muchas gracias por ser parte de la familia Fenix!`
    setModalWA({ socio: s, mensaje, numero })
  }

  function enviarWhatsApp() {
    const url = 'https://wa.me/' + modalWA.numero + '?text=' + encodeURIComponent(modalWA.mensaje)
    const a = document.createElement('a')
    a.href = url
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setModalWA(null)
  }

  function abrirModal(socio = null) {
    setTabModal('datos')
    if (socio) {
      setEditando(socio)
      setForm({
        apodo: socio.apodo || '', nombre: socio.nombre || '', seg_nombre: socio.seg_nombre || '',
        apellido: socio.apellido || '', ap_mat: socio.ap_mat || '',
        rut: socio.rut || '', dv: socio.dv || '',
        fecha_nac: socio.fecha_nac || '', genero: socio.genero || 'Masculino',
        atleta: socio.atleta || 'Atleta Adulto', celular: socio.celular || '',
        email: socio.email || '', apoderado: socio.apoderado || '',
        vigente: socio.vigente ?? 1,
        f_ini_vig: socio.f_ini_vig || '',
        f_fin_vig: socio.f_fin_vig || '',
        causa_salida: socio.causa_salida || '',
        f_reingreso: socio.f_reingreso || '',
        sede: socio.sede || ''
      })
    } else {
      setEditando(null)
      setForm(emptyForm())
    }
    setAlert(null)
    setModalOpen(true)
  }

  function f(key) {
    return { value: form[key], onChange: e => setForm(prev => ({ ...prev, [key]: e.target.value })) }
  }

  async function guardar() {
    if (!form.nombre || !form.apellido || !form.rut) {
      setAlert({ type: 'error', msg: 'Nombre, apellido y RUT son obligatorios.' }); return
    }
    setSaving(true)
    try {
      // Calcular nombre_comp con formato apodo
      const nombreBase = [form.nombre, form.seg_nombre, form.apellido, form.ap_mat].filter(Boolean).join(' ')
      const apodoVal = (form.apodo || '').trim()
      const nombreVal = (form.nombre || '').trim()
      const nombre_comp = apodoVal && apodoVal.toLowerCase() !== nombreVal.toLowerCase()
        ? `${apodoVal} - ${nombreBase}`
        : nombreBase
      const datos = {
        ...form,
        nombre_comp,
        f_fin_vig: form.f_fin_vig || null,
        causa_salida: form.causa_salida || null,
        f_ini_vig: form.f_ini_vig || null,
        f_reingreso: form.f_reingreso || null,
      }
      // La sede solo se envia si cambio (evita errores si la columna aun no existe)
      const sedeNueva = form.sede || null
      const sedeOrig = editando ? (editando.sede || null) : null
      if (sedeNueva === sedeOrig) delete datos.sede
      else datos.sede = sedeNueva
      if (editando) {
        await updatePersona(editando.id_caif, datos)
        setPersonas(prev => prev.map(p => p.id_caif === editando.id_caif ? { ...p, ...datos } : p))
        setAlert({ type: 'success', msg: '✓ Datos actualizados.' })
      } else {
        const maxId = Math.max(...personas.map(p => p.id_caif), 330)
        const nuevo = { ...datos, id_caif: maxId + 1, f_ini_vig: new Date().toISOString().split('T')[0] }
        const res = await insertPersona(nuevo)
        setPersonas(prev => [res, ...prev])
        setAlert({ type: 'success', msg: `✓ Socio registrado con ID ${res.id_caif}.` })
        setForm(emptyForm())
      }
    } catch (e) {
      setAlert({ type: 'error', msg: 'Error: ' + e.message })
    } finally {
      setSaving(false)
    }
  }

  // La columna sede existe si los socios cargados traen ese campo
  const haySede = personas.some(p => 'sede' in p)

  if (loading) return (
    <div className="content"><div className="loading-center"><div className="spinner"></div><span>Cargando...</span></div></div>
  )

  const activos = personas.filter(p => p.vigente === 1).length
  const inactivos = personas.filter(p => p.vigente !== 1).length

  async function abrirReingreso(socio) {
    setModalReingreso(socio)
    setFechaReingreso(new Date().toISOString().split('T')[0])
  }

  async function confirmarReingreso() {
    if (!fechaReingreso) return
    setSavingReingreso(true)
    try {
      // 1. Guardar ciclo anterior en historial_vigencia
      await supabase.from('historial_vigencia').insert([{
        id_socio: modalReingreso.id_caif,
        f_inicio: modalReingreso.f_ini_vig || null,
        f_fin: modalReingreso.f_fin_vig || null,
        causa_salida: modalReingreso.causa_salida || null
      }])
      // 2. Actualizar persona: vigente=1, f_reingreso, limpiar f_fin_vig y causa_salida
      await supabase.from('personas').update({
        vigente: 1,
        f_reingreso: fechaReingreso,
        f_ini_vig: fechaReingreso,
        f_fin_vig: null,
        causa_salida: null
      }).eq('id_caif', modalReingreso.id_caif)
      setModalReingreso(null)
      cargar()
    } catch(e) {
      alert('Error: ' + e.message)
    } finally {
      setSavingReingreso(false)
    }
  }

  async function abrirHistorial(socio) {
    setModalHistorial(socio)
    setLoadingHistorial(true)
    const { data } = await supabase
      .from('historial_vigencia')
      .select('*')
      .eq('id_socio', socio.id_caif)
      .order('f_inicio', { ascending: false })
    setHistorial(data || [])
    setLoadingHistorial(false)
  }

  if (vista === 'certificados' && isAdmin) return <Certificados personas={personas} onVolver={() => setVista('lista')} />

  return (
    <div className="content">
      {/* Filtros */}
      <div style={{display:'flex',gap:10,marginBottom:12,flexWrap:'wrap',alignItems:'center'}}>
        <div className="search-bar" style={{flex:1,margin:0}}>
          <input type="text" placeholder="Buscar por nombre o ID..." value={busqueda} onChange={e=>setBusqueda(e.target.value)}/>
          <select value={filtroTipo} onChange={e=>setFiltroTipo(e.target.value)}>
            <option value="">Todos los tipos</option>
            <option value="Atleta Adulto">Adultos</option>
            <option value="Atleta Niño">Niños</option>
            <option value="Apoderado">Apoderados</option>
          </select>
          <select value={filtroVigente} onChange={e=>setFiltroVigente(e.target.value)}>
            <option value="1">Activos ({activos})</option>
            <option value="0">Inactivos ({inactivos})</option>
            <option value="">Todos</option>
          </select>
          {filtroVigente === '1' && (
            <select value={filtroEstado} onChange={e=>setFiltroEstado(e.target.value)}>
              <option value="">Todos los estados</option>
              <option value="al-dia">Al dia</option>
              <option value="parcial">Parcial</option>
              <option value="moroso">Moroso</option>
            </select>
          )}
          {filtroVigente === '1' && (
            <select value={ordenMorosidad} onChange={e=>setOrdenMorosidad(e.target.value)}
              style={{padding:'6px 10px',border:'0.5px solid #e2e8f0',borderRadius:8,fontSize:13,fontFamily:'inherit',background:'#fff'}}>
              <option value="">Orden: nombre</option>
              <option value="morosos-primero">Orden: mas morosos primero</option>
              <option value="al-dia-primero">Orden: mas al dia primero</option>
            </select>
          )}
        </div>
        {isAdmin && (
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            <button className="btn" onClick={() => setVista('certificados')}>
              <i className="ti ti-certificate"></i>Certificados
            </button>
            <button className="btn" onClick={detectarDuplicados}>
              <i className="ti ti-copy-off"></i>Ver duplicados
            </button>
            <button className="btn" onClick={()=>setModalPDF(true)}
              style={{color:'#dc2626',borderColor:'#fecaca',background:'#fef2f2'}}>
              <i className="ti ti-file-type-pdf"></i>Generar listado PDF
            </button>
            <button className="btn primary" onClick={() => abrirModal()}>
              <i className="ti ti-user-plus"></i>Nuevo socio
            </button>
          </div>
        )}
      </div>

      <div style={{fontSize:12,color:'var(--text-3)',marginBottom:8}}>
        Mostrando {lista.length} de {personas.length} socios
      </div>

      <div className="card" style={{padding:0}}>
        <div className="tbl-wrap" style={{overflowX:'auto'}}>
          <table className="tbl" style={{minWidth:320}}>
            <thead>
              <tr>
                <th>Nombre</th>
                {(isAdmin || isCoach) && <th style={{width:90}}></th>}
              </tr>
            </thead>
            <tbody>
              {lista.length === 0 ? (
                <tr><td colSpan={7} className="empty">Sin resultados</td></tr>
              ) : lista.map(s => {
                const est = estadoSocio(s.id_caif, pagos, s.atleta, s)
                const meses = mesesAlDia(s.id_caif, ANIO_ACTUAL, pagos)
                const esInactivo = s.vigente !== 1
                // Meses que debe pagar: desde ingreso hasta mes vigente (con gracia 5 dias)
                const hoyS = new Date()
                const diaS = hoyS.getDate()
                const mesVigenteS = diaS <= 5 ? hoyS.getMonth() : hoyS.getMonth() + 1
                const fechaRefS = s.f_reingreso || s.f_ini_vig
                const mesDesdeS = fechaRefS ? (() => {
                  const d = new Date(fechaRefS + 'T12:00:00-04:00')
                  return d.getFullYear() === ANIO_ACTUAL ? d.getMonth() + 1 : 1
                })() : 1
                const mesesDebidos = Math.max(0, mesVigenteS - mesDesdeS + 1)
                return (
                  <tr key={s.id_caif}
                    style={{opacity: esInactivo ? 0.7 : 1, cursor: 'pointer'}}
                    onClick={e => { if (e.target.closest('button, input, select, a, [data-noperfil]')) return; setModalPerfil(s) }}>
                    <td style={{fontWeight:500}}>
                      <div style={{display:'flex',flexDirection:'column',gap:3}}>
                        {/* Nombre + estado en la misma linea */}
                        <div style={{display:'flex',alignItems:'center',gap:6}}>
                          <span style={{fontWeight:600,fontSize:14}}>{nombreMostrar(s)}</span>
                          <span title={estadoLabel(est)} style={{
                            flexShrink:0, display:'inline-block', width:9, height:9, borderRadius:'50%',
                            background: est==='al-dia'?'#16a34a': est==='moroso'?'#dc2626':'#d97706'
                          }}></span>
                          {filtroVigente !== '0' && (
                            <span style={{color:meses>=mesesDebidos?'#16a34a':meses===0?'#dc2626':'#d97706',fontWeight:700,fontSize:13,whiteSpace:'nowrap'}}>
                              {meses}/{mesesDebidos}
                            </span>
                          )}
                        </div>
                        {/* Tipo, RUT, Edad e ID */}
                        <div style={{fontSize:11,color:'var(--text-3)',display:'flex',gap:4,alignItems:'center',flexWrap:'wrap'}}>
                          {esInactivo && <span style={{color:'#94a3b8'}}>Inactivo ·</span>}
                          <span>{s.atleta==='Atleta Niño'?'Nino':s.atleta==='Apoderado'?'Apod':'Adulto'}</span>
                          {s.rut && <span>· {s.rut}{s.dv?'-'+s.dv:''}</span>}
                          {s.fecha_nac && (() => {
                            const d = new Date(s.fecha_nac+'T12:00:00-04:00')
                            const hoy = new Date()
                            let e = hoy.getFullYear()-d.getFullYear()
                            const m = hoy.getMonth()-d.getMonth()
                            if(m<0||(m===0&&hoy.getDate()<d.getDate())) e--
                            return <span>· {e} años</span>
                          })()}
                          <span>· ID {s.id_caif}</span>
                        </div>
                        {aCargoDe.has(s.id_caif) && (
                          <div style={{fontSize:11,color:'#1a5e3a',fontWeight:600,lineHeight:1.4}}>
                            <i className="ti ti-users" style={{marginRight:4}}></i>Apoderado de: {aCargoDe.get(s.id_caif).map(h => nombreMostrar(h) + (h.vigente === 1 ? '' : ' (inactivo)')).join(', ')}
                          </div>
                        )}
                        {s.apoderado && String(s.apoderado).trim() && s.atleta !== 'Apoderado' && (
                          <div style={{fontSize:11,color:'var(--text-3)'}}>Apoderado: {s.apoderado}</div>
                        )}
                        {/* Fechas de vigencia y meses activo */}
                        {(() => {
                          const ini = s.f_reingreso || s.f_ini_vig
                          const fin = s.f_fin_vig
                          const hoy = new Date()
                          const fechaIni = ini ? new Date(ini+'T12:00:00-04:00') : null
                          const fechaFin = fin ? new Date(fin+'T12:00:00-04:00') : null
                          const fechaRef = fechaFin || hoy
                          const mesesActivo = fechaIni
                            ? Math.max(0, (fechaRef.getFullYear()-fechaIni.getFullYear())*12 + (fechaRef.getMonth()-fechaIni.getMonth()))
                            : null
                          return (
                            <div style={{fontSize:10,color:'var(--text-3)',display:'flex',gap:6,alignItems:'center',flexWrap:'wrap',marginTop:1}}>
                              {fechaIni && <span>Ingreso: {fmtFechaDMA(fechaIni)}</span>}
                              {fechaFin && <span>· Salida: {fmtFechaDMA(fechaFin)}</span>}
                              {mesesActivo !== null && (
                                <span style={{color:s.vigente===1?'#1a5e3a':'#94a3b8',fontWeight:600}}>
                                  · {mesesActivo} {mesesActivo===1?'mes':'meses'} {s.vigente===1?'activo':'activo en el club'}
                                </span>
                              )}
                            </div>
                          )
                        })()}
                        {/* Celular editable */}
                        {(isAdmin || isCoach) && (
                          editCelular === s.id_caif ? (
                            <div style={{display:'flex',gap:4,alignItems:'center'}}>
                              <input value={celularTemp} onChange={e=>setCelularTemp(e.target.value)}
                                onKeyDown={e=>{ if(e.key==='Enter') guardarCelular(s.id_caif); if(e.key==='Escape') setEditCelular(null) }}
                                placeholder="9XXXXXXXX" autoFocus
                                style={{width:110,padding:'4px 8px',border:'1.5px solid #1a5e3a',borderRadius:6,fontSize:12,fontFamily:'inherit'}}/>
                              <button className="btn sm" onClick={()=>guardarCelular(s.id_caif)} disabled={savingCelular}
                                style={{padding:'4px 8px',background:'#1a5e3a',color:'#fff',borderColor:'#1a5e3a'}}>
                                {savingCelular?'...':<i className="ti ti-check"></i>}
                              </button>
                              <button className="btn sm" onClick={()=>setEditCelular(null)} style={{padding:'4px 8px'}}>
                                <i className="ti ti-x"></i>
                              </button>
                            </div>
                          ) : (
                            <div data-noperfil="1" style={{display:'flex',alignItems:'center',gap:5,cursor:'pointer'}}
                              onClick={()=>{ setEditCelular(s.id_caif); setCelularTemp(s.celular||'') }}>
                              <i className="ti ti-phone" style={{fontSize:11,color:'#94a3b8'}}></i>
                              {s.celular
                                ? <span style={{fontSize:12,color:'#475569',fontWeight:500}}>{s.celular}</span>
                                : <span style={{fontSize:12,color:'#94a3b8',fontStyle:'italic'}}>sin celular</span>
                              }
                              <i className="ti ti-pencil" style={{fontSize:10,color:'#cbd5e1'}}></i>
                            </div>
                          )
                        )}
                        {/* Email editable */}
                        {(isAdmin || isCoach) && (
                          editCelular === s.id_caif + '_email' ? (
                            <div style={{display:'flex',gap:4,alignItems:'center'}}>
                              <input value={celularTemp} onChange={e=>setCelularTemp(e.target.value)}
                                onKeyDown={e=>{
                                  if(e.key==='Enter') { supabase.from('personas').update({email:celularTemp.trim()}).eq('id_caif',s.id_caif).then(()=>{ setPersonas(prev=>prev.map(p=>p.id_caif===s.id_caif?{...p,email:celularTemp.trim()}:p)); setEditCelular(null) }) }
                                  if(e.key==='Escape') setEditCelular(null)
                                }}
                                placeholder="correo@ejemplo.com" autoFocus
                                style={{width:150,padding:'4px 8px',border:'1.5px solid #1a5e3a',borderRadius:6,fontSize:12,fontFamily:'inherit'}}/>
                              <button className="btn sm" onClick={()=>{ supabase.from('personas').update({email:celularTemp.trim()}).eq('id_caif',s.id_caif).then(()=>{ setPersonas(prev=>prev.map(p=>p.id_caif===s.id_caif?{...p,email:celularTemp.trim()}:p)); setEditCelular(null) }) }}
                                style={{padding:'4px 8px',background:'#1a5e3a',color:'#fff',borderColor:'#1a5e3a'}}>
                                <i className="ti ti-check"></i>
                              </button>
                              <button className="btn sm" onClick={()=>setEditCelular(null)} style={{padding:'4px 8px'}}>
                                <i className="ti ti-x"></i>
                              </button>
                            </div>
                          ) : (
                            <div data-noperfil="1" style={{display:'flex',alignItems:'center',gap:5,cursor:'pointer'}}
                              onClick={()=>{ setEditCelular(s.id_caif+'_email'); setCelularTemp(s.email||'') }}>
                              <i className="ti ti-mail" style={{fontSize:11,color:'#94a3b8'}}></i>
                              {s.email
                                ? <span style={{fontSize:12,color:'#475569'}}>{s.email}</span>
                                : <span style={{fontSize:12,color:'#94a3b8',fontStyle:'italic'}}>sin email</span>
                              }
                              <i className="ti ti-pencil" style={{fontSize:10,color:'#cbd5e1'}}></i>
                            </div>
                          )
                        )}
                      </div>
                    </td>
                    {filtroVigente === '0' && (
                      <td style={{color:'var(--text-2)',fontSize:12}}>
                        {s.f_fin_vig ? fmtFechaDMA(s.f_fin_vig) : '—'}
                      </td>
                    )}
                    {filtroVigente === '0' && (
                      <td style={{color:'var(--text-2)',fontSize:12}}>{s.causa_salida || '—'}</td>
                    )}
                    {(isAdmin || isCoach) && (
                      <td>
                        <div style={{display:'flex',gap:4,flexWrap:'wrap'}}>
                          {isAdmin && <button className="btn sm" onClick={() => abrirModal(s)}><i className="ti ti-edit"></i>Editar</button>}
                          <button className="btn sm" onClick={()=>copiarDatos(s)}
                            title="Copiar RUT, nombre, género y edad"
                            style={{padding:'4px 7px',color:copiadoId===s.id_caif?'#16a34a':'#64748b',borderColor:copiadoId===s.id_caif?'#a7f3d0':'#e2e8f0',background:copiadoId===s.id_caif?'#f0fdf4':'#f8fafc'}}>
                            <i className={`ti ${copiadoId===s.id_caif?'ti-check':'ti-clipboard'}`}></i>
                          </button>
                          {isAdmin && s.vigente !== 1 && (
                            <button className="btn sm primary" onClick={() => abrirReingreso(s)} title="Reingresar al club">
                              <i className="ti ti-user-check"></i>Reingresar
                            </button>
                          )}
                          {s.vigente === 1 && est === 'moroso' && s.atleta !== 'Apoderado' && (isAdmin || isCoach) && s.celular && (
                            <button className="btn sm" onClick={() => abrirModalWA(s, mesesDebidos - meses)}
                              title="Enviar mensaje WhatsApp"
                              style={{color:'#16a34a',borderColor:'#a7f3d0',background:'#f0fdf4',padding:'6px 10px'}}>
                              <i className="ti ti-brand-whatsapp" style={{fontSize:18}}></i>
                            </button>
                          )}
                          {sociosConHistorial.has(s.id_caif) && (
                            <button className="btn sm" onClick={() => abrirHistorial(s)} title="Ver historial de vigencia"
                              style={{color:'#7c3aed',borderColor:'#ddd6fe',background:'#faf5ff'}}>
                              <i className="ti ti-history"></i>
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      <div className={`modal-bg ${modalOpen?'open':''}`} onClick={e=>{if(e.target===e.currentTarget)setModalOpen(false)}}>
        <div className="modal">
          <div className="modal-header">
            <h2><i className="ti ti-user" style={{marginRight:8,color:'var(--accent)'}}></i>{editando?'Editar socio':'Nuevo socio'}</h2>
            <button className="modal-close" onClick={()=>setModalOpen(false)}><i className="ti ti-x"></i></button>
          </div>

          {/* Tabs del modal */}
          <div style={{display:'flex',gap:4,marginBottom:16,borderBottom:'0.5px solid #e2e8f0',paddingBottom:8}}>
            {[['datos','Datos personales'],['salida','Vigencia y salida']].map(([k,lbl])=>(
              <button key={k} onClick={()=>setTabModal(k)}
                style={{padding:'5px 14px',borderRadius:6,border:'0.5px solid #e2e8f0',fontSize:13,cursor:'pointer',fontFamily:'inherit',
                  background:tabModal===k?'var(--accent)':'#f8fafc',color:tabModal===k?'#fff':'var(--text-2)'}}>
                {lbl}
              </button>
            ))}
          </div>

          {/* Tab datos personales */}
          {tabModal === 'datos' && (
            <div className="form-grid">
              <div className="form-group full"><label>Apodo (nombre que se muestra)</label><input type="text" placeholder="Si es distinto al nombre" {...f('apodo')}/></div>
              <div className="form-group"><label>Nombre *</label><input type="text" {...f('nombre')}/></div>
              <div className="form-group"><label>Segundo nombre</label><input type="text" {...f('seg_nombre')}/></div>
              <div className="form-group"><label>Apellido *</label><input type="text" {...f('apellido')}/></div>
              <div className="form-group"><label>Segundo apellido</label><input type="text" {...f('ap_mat')}/></div>
              <div className="form-group"><label>RUT *</label><input type="text" {...f('rut')}/></div>
              <div className="form-group"><label>DV</label><input type="text" maxLength={1} {...f('dv')}/></div>
              <div className="form-group"><label>Fecha de nacimiento</label><input type="date" {...f('fecha_nac')}/></div>
              <div className="form-group"><label>Género</label>
                <select {...f('genero')}><option>Masculino</option><option>Femenino</option><option>Otro</option></select>
              </div>
              <div className="form-group"><label>Tipo de atleta</label>
                <select {...f('atleta')}><option>Atleta Adulto</option><option>Atleta Niño</option><option>Apoderado</option></select>
              </div>
              {haySede && (
                <div className="form-group"><label>Sede de entrenamiento</label>
                  <select {...f('sede')}><option value="">Sin asignar</option>{SEDES.map(x => <option key={x} value={x}>{x}</option>)}</select>
                </div>
              )}
              <div className="form-group"><label>Celular</label><input type="text" {...f('celular')}/></div>
              <div className="form-group full"><label>Email</label><input type="email" {...f('email')}/></div>
              <div className="form-group full"><label>Apoderado</label><input type="text" {...f('apoderado')}/></div>
            </div>
          )}

          {/* Tab vigencia y salida */}
          {tabModal === 'salida' && (
            <div className="form-grid">
              <div className="form-group"><label>Estado</label>
                <select value={form.vigente} onChange={e=>setForm(p=>({...p,vigente:Number(e.target.value)}))}>
                  <option value={1}>Activo</option>
                  <option value={0}>Inactivo</option>
                </select>
              </div>

              {/* Fecha de ingreso con alerta si esta vacia */}
              <div className="form-group">
                <label style={{display:'flex',alignItems:'center',gap:6}}>
                  Fecha de ingreso
                  {!form.f_ini_vig && <span style={{fontSize:10,background:'#fffbeb',color:'#92400e',padding:'1px 6px',borderRadius:4,border:'0.5px solid #fde68a',fontWeight:600}}>Sin fecha</span>}
                </label>
                <input type="date" {...f('f_ini_vig')}
                  style={{border:`1.5px solid ${!form.f_ini_vig?'#f59e0b':'#e2e8f0'}`,borderRadius:8,padding:'8px 10px',fontSize:13,fontFamily:'inherit',background:!form.f_ini_vig?'#fffbeb':'#fff'}}/>
              </div>

              {/* Fecha de salida con alerta si inactivo y vacia */}
              <div className="form-group">
                <label style={{display:'flex',alignItems:'center',gap:6}}>
                  Fecha de salida
                  {form.vigente===0 && !form.f_fin_vig && <span style={{fontSize:10,background:'#fef2f2',color:'#dc2626',padding:'1px 6px',borderRadius:4,border:'0.5px solid #fecaca',fontWeight:600}}>Requerida</span>}
                </label>
                <input type="date" {...f('f_fin_vig')}
                  style={{border:`1.5px solid ${form.vigente===0&&!form.f_fin_vig?'#dc2626':'#e2e8f0'}`,borderRadius:8,padding:'8px 10px',fontSize:13,fontFamily:'inherit',background:form.vigente===0&&!form.f_fin_vig?'#fef2f2':'#fff'}}/>
              </div>

              {/* Causa de salida con alerta si inactivo y vacia */}
              <div className="form-group">
                <label style={{display:'flex',alignItems:'center',gap:6}}>
                  Causa de salida
                  {form.vigente===0 && !form.causa_salida && <span style={{fontSize:10,background:'#fef2f2',color:'#dc2626',padding:'1px 6px',borderRadius:4,border:'0.5px solid #fecaca',fontWeight:600}}>Requerida</span>}
                </label>
                <select {...f('causa_salida')}
                  style={{border:`1.5px solid ${form.vigente===0&&!form.causa_salida?'#dc2626':'#e2e8f0'}`,borderRadius:8,padding:'8px 10px',fontSize:13,fontFamily:'inherit',background:form.vigente===0&&!form.causa_salida?'#fef2f2':'#fff'}}>
                  <option value="">Sin especificar</option>
                  <option>Decision propia</option>
                  <option>Inf Favio</option>
                  <option>Expulsado</option>
                  <option>Traslado</option>
                  <option>Economica</option>
                  <option>Otra</option>
                </select>
              </div>
              {form.causa_salida === 'Otra' && (
                <div className="form-group full"><label>Especificar causa</label><input type="text" {...f('causa_salida')}/></div>
              )}

              {/* Fecha de reingreso (solo lectura si existe, editable si es necesario) */}
              <div className="form-group">
                <label style={{display:'flex',alignItems:'center',gap:6}}>
                  Fecha de reingreso
                  {form.f_reingreso && <span style={{fontSize:10,background:'#f0fdf4',color:'#16a34a',padding:'1px 6px',borderRadius:4,border:'0.5px solid #a7f3d0',fontWeight:600}}>Reingresado</span>}
                </label>
                <input type="date" {...f('f_reingreso')}
                  style={{border:'1.5px solid #e2e8f0',borderRadius:8,padding:'8px 10px',fontSize:13,fontFamily:'inherit'}}/>
              </div>

              {/* Resumen de pagos del socio */}
              {editando && (
                <div className="form-group full">
                  <label>Resumen de pagos {ANIO_ACTUAL}</label>
                  <div style={{background:'#f8fafc',border:'0.5px solid #e2e8f0',borderRadius:8,padding:'10px 12px',fontSize:13}}>
                    {(() => {
                      const m = mesesAlDia(editando.id_caif, ANIO_ACTUAL, pagos)
                      const personaConForm = {...editando, f_reingreso: form.f_reingreso||editando.f_reingreso, f_ini_vig: form.f_ini_vig||editando.f_ini_vig}
                      const est = estadoSocio(editando.id_caif, pagos, editando.atleta, personaConForm)
                      return (
                        <div style={{display:'flex',gap:12,alignItems:'center'}}>
                          <span className={`badge ${est}`}>{estadoLabel(est)}</span>
                          <span style={{color:'var(--text-2)'}}>{m} meses pagados en {ANIO_ACTUAL}</span>
                        </div>
                      )
                    })()}
                    <div style={{marginTop:10,borderTop:'0.5px solid #e2e8f0',paddingTop:8}}>
                      <div style={{fontSize:12,fontWeight:600,color:'var(--text-3)',marginBottom:4}}>&Uacute;ltimas 3 cuotas pagadas</div>
                      {ultimasCuotas.loading && <div style={{color:'var(--text-3)'}}>Cargando...</div>}
                      {!ultimasCuotas.loading && ultimasCuotas.data.length === 0 && <div style={{color:'var(--text-3)'}}>Sin cuotas pagadas registradas</div>}
                      {ultimasCuotas.data.map(c => (
                        <div key={c.id_pago} style={{display:'flex',justifyContent:'space-between',gap:10,padding:'4px 0'}}>
                          <span style={{fontWeight:500}}>{MESES[c.mes-1]} {c.anio}</span>
                          <span style={{color:'var(--text-2)'}}>pagado el {c.fecha_pago ? fmtFechaDMA(c.fecha_pago) : 's/f'} &middot; ${Number(c.monto||0).toLocaleString('es-CL')}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {alert && <div className={`alert ${alert.type}`}>{alert.msg}</div>}
          <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:16}}>
            <button className="btn" onClick={()=>setModalOpen(false)}>Cancelar</button>
            <button className="btn primary" onClick={guardar} disabled={saving}>
              {saving?<><div className="spinner" style={{width:14,height:14,borderWidth:2}}></div>Guardando...</>
                :<><i className="ti ti-check"></i>{editando?'Guardar cambios':'Registrar socio'}</>}
            </button>
          </div>
        </div>
      </div>
      {/* Modal duplicados */}
      {showDuplicados && (
        <div className="modal-bg open" onClick={e=>{if(e.target===e.currentTarget)setShowDuplicados(false)}}>
          <div className="modal" style={{width:'min(700px,95vw)'}}>
            <div className="modal-header">
              <h2><i className="ti ti-copy-off" style={{marginRight:8,color:'#dc2626'}}></i>
                Socios con RUT duplicado ({duplicados.length})
              </h2>
              <button className="modal-close" onClick={()=>setShowDuplicados(false)}><i className="ti ti-x"></i></button>
            </div>
            {duplicados.length === 0 ? (
              <div className="empty"><i className="ti ti-circle-check" style={{color:'var(--success)'}}></i>No se encontraron duplicados</div>
            ) : duplicados.map((grupo, i) => (
              <div key={i} style={{background:'#fef2f2',border:'1px solid #fecaca',borderRadius:8,padding:'10px 14px',marginBottom:10}}>
                <div style={{fontSize:12,fontWeight:600,color:'#dc2626',marginBottom:8}}>
                  RUT {grupo[0].rut}-{grupo[0].dv} · {grupo.length} registros
                </div>
                <table className="tbl" style={{fontSize:12}}>
                  <thead><tr>
                    <th style={{width:55}}>ID</th><th>Nombre</th>
                    <th style={{width:70}}>Estado</th><th style={{width:90}}>F. ingreso</th>
                    <th style={{width:90}}>F. salida</th>
                  </tr></thead>
                  <tbody>{grupo.map(s => (
                    <tr key={s.id_caif}>
                      <td>{s.id_caif}</td>
                      <td>{s.nombre_comp}</td>
                      <td><span className={`badge ${s.vigente===1?'al-dia':'moroso'}`}>{s.vigente===1?'Activo':'Inactivo'}</span></td>
                      <td style={{fontSize:11}}>{s.f_ini_vig ? fmtFechaDMA(s.f_ini_vig) : '—'}</td>
                      <td style={{fontSize:11}}>{s.f_fin_vig ? fmtFechaDMA(s.f_fin_vig) : '—'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ))}
            <div style={{fontSize:12,color:'var(--text-3)',marginTop:8}}>
              Para fusionar duplicados, ejecuta el SQL correspondiente en Supabase.
            </div>
          </div>
        </div>
      )}


      {/* Modal ficha del socio (todos los perfiles) */}
      {modalPerfil && (() => {
        const sp = modalPerfil
        const est = estadoSocio(sp.id_caif, pagos, sp.atleta, sp)
        const MESES_FULL = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
        const fmtFecha = f => f ? fmtFechaDMA(f) : ''
        const edad = (() => {
          if (!sp.fecha_nac) return null
          const d = new Date(sp.fecha_nac + 'T12:00:00-04:00')
          const hoy = new Date()
          let e = hoy.getFullYear() - d.getFullYear()
          const m = hoy.getMonth() - d.getMonth()
          if (m < 0 || (m === 0 && hoy.getDate() < d.getDate())) e--
          return e
        })()
        const rutNum = sp.rut ? String(sp.rut).replace(/[^0-9]/g, '') : ''
        const rutFmt = rutNum.length >= 7 ? rutNum.replace(/^(\d{1,2})(\d{3})(\d{3})$/, '$1.$2.$3') : rutNum
        const nombreCompleto = [sp.nombre, sp.seg_nombre, sp.apellido, sp.ap_mat].filter(x => x && String(x).trim()).join(' ')
        const ingreso = sp.f_reingreso || sp.f_ini_vig
        const up = ultimoPagoPerfil
        const ultimoPagado = up.loading ? 'Cargando...' : (up.data ? MESES_FULL[up.data.mes - 1] + ' ' + up.data.anio : '')
        const mesesDeudaPerfil = mesesPendientes(sp.id_caif, pagos, sp)
        const copiarFicha = () => {
          const texto = [
            'Nombre: ' + (nombreCompleto || nombreMostrar(sp)),
            'RUT: ' + (rutFmt ? rutFmt + (sp.dv ? '-' + sp.dv : '') : 'No Informado'),
            'Fecha de nacimiento: ' + (fmtFecha(sp.fecha_nac) || 'No Informada'),
            'Fecha de ingreso: ' + (fmtFecha(ingreso) || 'No Informada'),
            ...(sp.apoderado && String(sp.apoderado).trim() ? ['Apoderado: ' + String(sp.apoderado).trim()] : []),
          ].join('\n')
          const marcar = () => { setCopiadoId('ficha-' + sp.id_caif); setTimeout(() => setCopiadoId(null), 2000) }
          const respaldo = () => {
            const ta = document.createElement('textarea')
            ta.value = texto
            ta.style.position = 'fixed'; ta.style.opacity = '0'
            document.body.appendChild(ta); ta.select()
            try { document.execCommand('copy'); marcar() } catch (e) {}
            document.body.removeChild(ta)
          }
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(marcar, respaldo)
          else respaldo()
        }
        const copiado = copiadoId === 'ficha-' + sp.id_caif
        const rutDv = rutFmt ? rutFmt + (sp.dv ? '-' + sp.dv : '') : ''
        // Cada fila del detalle: una o dos tarjetas, en el orden pedido
        const filas = [
          [{ icon: 'ti-id', label: 'RUT', val: rutDv }],
          [
            { icon: 'ti-calendar', label: 'Fecha de nacimiento', val: fmtFecha(sp.fecha_nac) },
            { icon: 'ti-cake', label: 'Edad', val: edad !== null ? edad + ' a\u00f1os' : '' },
          ],
          [
            { icon: 'ti-gender-bigender', label: 'Genero', val: sp.genero || '' },
            { icon: 'ti-tag', label: 'Tipo de socio', val: sp.atleta || '' },
          ],
          [
            { icon: 'ti-login', label: 'Fecha de ingreso', val: fmtFecha(ingreso) },
            { icon: 'ti-logout', label: 'Fecha de salida', val: fmtFecha(sp.f_fin_vig) || '-', siempre: true },
          ],
          ...(haySede ? [[{ icon: 'ti-map-pin', label: 'Sede de entrenamiento', val: sp.sede || '', vacioTxt: 'Sin asignar' }]] : []),
          [{ icon: 'ti-cash', label: 'Ultimo mes pagado', val: ultimoPagado, vacioTxt: 'Sin pagos registrados' }],
          [{ icon: 'ti-phone', label: 'Celular', val: sp.celular || '' }],
          [{ icon: 'ti-mail', label: 'E-mail', val: sp.email || '' }],
          ...(sp.atleta === 'Atleta Ni\u00f1o' && sp.apoderado ? [[{ icon: 'ti-users', label: 'Apoderado', val: sp.apoderado }]] : []),
        ]
        return (
        <div className="modal-bg open" onClick={e=>e.target===e.currentTarget&&setModalPerfil(null)}>
          <div className="modal" style={{width:'min(560px,95vw)'}}>
            <div className="modal-header">
              <h2><i className="ti ti-user" style={{marginRight:8}}></i>Ficha del socio</h2>
              <button className="modal-close" onClick={()=>setModalPerfil(null)}>&times;</button>
            </div>

            {/* ID y estado del socio */}
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:10}}>
              <div style={{fontSize:14,fontWeight:700,color:'#1e293b'}}>
                <span style={{fontSize:11,color:'#94a3b8',fontWeight:600,marginRight:6}}>ID</span>{sp.id_caif}
              </div>
              <span style={{
                fontSize:12,fontWeight:700,padding:'3px 10px',borderRadius:6,
                background:sp.vigente===1?'#f0fdf4':'#f1f5f9',
                color:sp.vigente===1?'#16a34a':'#64748b',
                border:`0.5px solid ${sp.vigente===1?'#a7f3d0':'#e2e8f0'}`
              }}>
                {sp.vigente===1 ? 'Activo' : 'Inactivo'}
              </span>
            </div>

            {/* Nombre y estado de cuotas */}
            <div style={{
              background: est==='al-dia'?'#f0fdf4':est==='moroso'?'#fef2f2':'#fffbeb',
              border:`0.5px solid ${est==='al-dia'?'#a7f3d0':est==='moroso'?'#fecaca':'#fde68a'}`,
              borderRadius:10,padding:'12px 16px',marginBottom:12,
              display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'
            }}>
              <div style={{fontWeight:700,fontSize:16,minWidth:0,wordBreak:'break-word'}}>{nombreCompleto || nombreMostrar(sp)}</div>
              <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
                {est==='moroso' && mesesDeudaPerfil > 0 && (
                  <span style={{fontSize:12,fontWeight:600,color:'#b91c1c'}}>
                    {mesesDeudaPerfil} {mesesDeudaPerfil===1?'mes':'meses'} para estar al dia
                  </span>
                )}
                <span style={{
                  fontSize:12,fontWeight:700,padding:'3px 10px',borderRadius:6,color:'#fff',
                  background:est==='al-dia'?'#16a34a':est==='moroso'?'#dc2626':'#d97706'
                }}>
                  {estadoLabel(est)}
                </span>
              </div>
            </div>

            {/* Datos del socio */}
            <div style={{display:'flex',flexDirection:'column',gap:10,marginBottom:16}}>
              {filas.map((fila,i) => (
                <div key={i} style={{display:'grid',gridTemplateColumns:fila.length===2?'1fr 1fr':'1fr',gap:10}}>
                  {fila.map((d,j) => {
                    const vacio = !d.siempre && !d.val
                    return (
                      <div key={j} style={{background:'#f8fafc',borderRadius:8,padding:'10px 12px',minWidth:0}}>
                        <div style={{fontSize:11,color:'#94a3b8',fontWeight:600,marginBottom:2}}>
                          <i className={`ti ${d.icon}`} style={{marginRight:4}}></i>{d.label}
                        </div>
                        <div style={{fontSize:13,wordBreak:'break-word',color:vacio?'#94a3b8':'#1e293b',fontStyle:vacio?'italic':'normal'}}>
                          {vacio ? (d.vacioTxt || 'No registrado') : d.val}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>

            {/* Atletas a cargo (si la persona es apoderado de alguien) */}
            {aCargoDe.has(sp.id_caif) && (
              <div style={{background:'#f0fdf4',border:'0.5px solid #a7f3d0',borderRadius:10,padding:'10px 12px',marginBottom:16}}>
                <div style={{fontSize:12,fontWeight:700,color:'#1a5e3a',marginBottom:6}}>
                  <i className="ti ti-users" style={{marginRight:4}}></i>Es apoderado de ({aCargoDe.get(sp.id_caif).length})
                </div>
                {aCargoDe.get(sp.id_caif).map(h => (
                  <div key={h.id_caif} data-noperfil onClick={() => setModalPerfil(h)}
                    style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center',padding:'5px 0',cursor:'pointer',fontSize:13}}>
                    <span style={{minWidth:0,wordBreak:'break-word'}}>{nombreMostrar(h)} <span style={{color:'#94a3b8',fontSize:11}}>ID {h.id_caif}</span></span>
                    <span style={{fontSize:11,fontWeight:600,color:h.vigente===1?'#16a34a':'#94a3b8',whiteSpace:'nowrap'}}>{h.vigente===1?'Activo':'Inactivo'}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Pagos del año */}
            {(() => {
              const anioActual = new Date().getFullYear()
              const pagosSocio = pagos.filter(p=>p.id_socio===sp.id_caif&&p.anio===anioActual&&Number(p.id_actividad)===0)
              const mesesPag = pagosSocio.map(p=>p.mes)
              const MESES_SHORT_L = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
              return (
                <div>
                  <div style={{fontSize:12,fontWeight:600,color:'#64748b',marginBottom:8,textTransform:'uppercase'}}>Cuotas {anioActual}</div>
                  <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
                    {MESES_SHORT_L.map((m,i) => (
                      <span key={i} style={{
                        padding:'4px 8px',borderRadius:6,fontSize:12,fontWeight:600,
                        background:mesesPag.includes(i+1)?'#1a5e3a':'#f1f5f9',
                        color:mesesPag.includes(i+1)?'#fff':'#94a3b8'
                      }}>{m}</span>
                    ))}
                  </div>
                </div>
              )
            })()}

            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:16,gap:8,flexWrap:'wrap'}}>
              <button className="btn" onClick={copiarFicha}
                style={{color:copiado?'#16a34a':'#475569',borderColor:copiado?'#a7f3d0':'#e2e8f0',background:copiado?'#f0fdf4':'#f8fafc'}}>
                <i className={`ti ${copiado?'ti-check':'ti-copy'}`}></i>{copiado?'Copiado':'Copiar datos'}
              </button>
              {(isAdmin || isCoach) && sp.celular && est==='moroso' && (
                <button className="btn" onClick={()=>{setModalPerfil(null);abrirModalWA(sp,mesesPendientes(sp.id_caif,pagos,sp))}}
                  style={{color:'#16a34a',borderColor:'#a7f3d0',background:'#f0fdf4'}}>
                  <i className="ti ti-brand-whatsapp" style={{fontSize:16}}></i>Enviar mensaje
                </button>
              )}
              <button className="btn" onClick={()=>setModalPerfil(null)} style={{marginLeft:'auto'}}>Cerrar</button>
            </div>
          </div>
        </div>
        )
      })()}

      {/* Modal configuracion PDF */}
      {modalPDF && (
        <div className="modal-bg open" onClick={e=>e.target===e.currentTarget&&setModalPDF(false)}>
          <div className="modal" style={{width:'min(480px,95vw)'}}>
            <div className="modal-header">
              <h2><i className="ti ti-file-type-pdf" style={{marginRight:8,color:'#dc2626'}}></i>Generar listado PDF</h2>
              <button className="modal-close" onClick={()=>setModalPDF(false)}>&times;</button>
            </div>
            <div className="form-grid">
              <div className="form-group">
                <label>Tipo</label>
                <select value={filtroTipoPDF} onChange={e=>setFiltroTipoPDF(e.target.value)}>
                  <option value="">Todos (excl. apoderados)</option>
                  <option value="Atleta Adulto">Solo adultos</option>
                  <option value="Atleta Nino">Solo ninos</option>
                </select>
              </div>
              <div className="form-group">
                <label>Genero</label>
                <select value={filtroGeneroPDF} onChange={e=>setFiltroGeneroPDF(e.target.value)}>
                  <option value="">Todos</option>
                  <option value="masc">Masculino</option>
                  <option value="fem">Femenino</option>
                </select>
              </div>
              <div className="form-group">
                <label>Edad minima</label>
                <input type="number" value={edadMinPDF} onChange={e=>setEdadMinPDF(e.target.value)}
                  placeholder="Ej: 18" min={0} max={99}/>
              </div>
              <div className="form-group">
                <label>Edad maxima</label>
                <input type="number" value={edadMaxPDF} onChange={e=>setEdadMaxPDF(e.target.value)}
                  placeholder="Ej: 35" min={0} max={99}/>
              </div>
              <div className="form-group">
                <label>Ordenar por</label>
                <select value={ordenPDF} onChange={e=>setOrdenPDF(e.target.value)}>
                  <option value="nombre">Nombre (A-Z)</option>
                  <option value="meses_desc">Mas meses activo primero</option>
                  <option value="meses_asc">Menos meses activo primero</option>
                </select>
              </div>
              <div className="form-group full">
                <label>Titulo de la columna extra</label>
                <input value={campoExtra} onChange={e=>setCampoExtra(e.target.value)}
                  placeholder="Ej: RIFA, FIRMA, PAGO, N BOLETO..."/>
                <span style={{fontSize:11,color:'#64748b',marginTop:3,display:'block'}}>
                  Esta columna aparece en blanco para completar a mano al imprimir
                </span>
              </div>
            </div>
            <div style={{background:'#f8fafc',border:'0.5px solid #e2e8f0',borderRadius:8,padding:'10px 14px',marginBottom:12,fontSize:12,color:'#64748b'}}>
              <i className="ti ti-info-circle" style={{marginRight:6}}></i>
              Se generara un PDF con los socios que cumplan los filtros seleccionados con columnas: N, Nombre completo, Apoderado, Tipo, Fecha ingreso, Activo por, {campoExtra||'(columna extra)'}
            </div>
            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
              <button className="btn" onClick={()=>setModalPDF(false)}>Cancelar</button>
              <button className="btn primary" onClick={()=>{generarPDF();setModalPDF(false)}}
                style={{background:'#dc2626',borderColor:'#dc2626'}}>
                <i className="ti ti-printer"></i>Generar e imprimir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal WhatsApp */}
      {modalWA && (
        <div className="modal-bg open" onClick={e=>e.target===e.currentTarget&&setModalWA(null)}>
          <div className="modal" style={{width:'min(560px,95vw)'}}>
            <div className="modal-header">
              <h2><i className="ti ti-brand-whatsapp" style={{color:'#16a34a',marginRight:8}}></i>Enviar mensaje WhatsApp</h2>
              <button className="modal-close" onClick={()=>setModalWA(null)}>&times;</button>
            </div>
            <div style={{background:'#f0fdf4',border:'0.5px solid #a7f3d0',borderRadius:8,padding:'10px 14px',marginBottom:14}}>
              <div style={{fontWeight:600,fontSize:14}}>{modalWA.socio.nombre_comp}</div>
              <div style={{fontSize:12,color:'#64748b',marginTop:2}}>
                <i className="ti ti-phone" style={{marginRight:4}}></i>+{modalWA.numero}
              </div>
            </div>
            <div className="form-group" style={{marginBottom:16}}>
              <label style={{fontWeight:600}}>Edita el mensaje antes de enviar</label>
              <textarea
                value={modalWA.mensaje}
                onChange={e=>setModalWA(m=>({...m, mensaje:e.target.value}))}
                rows={10}
                style={{
                  width:'100%', padding:'10px 12px', border:'1.5px solid #e2e8f0',
                  borderRadius:8, fontSize:13, fontFamily:'inherit', resize:'vertical',
                  lineHeight:1.6, boxSizing:'border-box'
                }}
              />
            </div>
            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
              <button className="btn" onClick={()=>setModalWA(null)}>Cancelar</button>
              <a href={'https://api.whatsapp.com/send/?phone=' + modalWA.numero + '&text=' + encodeURIComponent(modalWA.mensaje) + '&type=phone_number&app_absent=0'}
                target="_blank" rel="noopener noreferrer"
                onClick={()=>setTimeout(()=>setModalWA(null), 300)}
                className="btn primary"
                style={{background:'#16a34a',borderColor:'#16a34a',textDecoration:'none',display:'flex',alignItems:'center',gap:6}}>
                <i className="ti ti-brand-whatsapp"></i>Abrir en WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Modal reingreso */}
      {modalReingreso && (
        <div className="modal-bg open" onClick={e=>e.target===e.currentTarget&&setModalReingreso(null)}>
          <div className="modal">
            <div className="modal-header">
              <h2>Reingresar al club</h2>
              <button className="modal-close" onClick={()=>setModalReingreso(null)}>&times;</button>
            </div>
            <div style={{background:'#eff6ff',border:'0.5px solid #bfdbfe',borderRadius:8,padding:'10px 14px',marginBottom:16}}>
              <div style={{fontWeight:600,fontSize:14}}>{nombreMostrar(modalReingreso)}</div>
              <div style={{fontSize:12,color:'#64748b',marginTop:2}}>
                Se guardara el ciclo anterior y se activara el socio desde la fecha de reingreso.
              </div>
              {modalReingreso.f_fin_vig && (
                <div style={{fontSize:12,color:'#64748b',marginTop:4}}>
                  Fecha de salida registrada: <strong>{fmtFechaDMA(modalReingreso.f_fin_vig)}</strong>
                  {modalReingreso.causa_salida && ` (${modalReingreso.causa_salida})`}
                </div>
              )}
            </div>
            <div className="form-group" style={{marginBottom:16}}>
              <label>Fecha de reingreso *</label>
              <input type="date" value={fechaReingreso} onChange={e=>setFechaReingreso(e.target.value)}/>
              <span style={{fontSize:11,color:'#64748b',marginTop:4,display:'block'}}>
                Las cuotas se cobraran desde este mes en adelante.
              </span>
            </div>
            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
              <button className="btn" onClick={()=>setModalReingreso(null)}>Cancelar</button>
              <button className="btn primary" onClick={confirmarReingreso} disabled={savingReingreso||!fechaReingreso}>
                {savingReingreso
                  ? <><div className="spinner" style={{width:14,height:14,borderWidth:2}}></div>Guardando...</>
                  : <><i className="ti ti-user-check"></i>Confirmar reingreso</>
                }
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal historial vigencia */}
      {modalHistorial && (
        <div className="modal-bg open" onClick={e=>e.target===e.currentTarget&&setModalHistorial(null)}>
          <div className="modal" style={{width:'min(600px,95vw)'}}>
            <div className="modal-header">
              <h2>Historial de vigencia</h2>
              <button className="modal-close" onClick={()=>setModalHistorial(null)}>&times;</button>
            </div>
            <div style={{fontWeight:600,fontSize:14,marginBottom:12}}>{nombreMostrar(modalHistorial)}</div>

            {/* Ciclo actual */}
            <div style={{background:'#f0fdf4',border:'0.5px solid #a7f3d0',borderRadius:8,padding:'10px 14px',marginBottom:12}}>
              <div style={{fontSize:11,fontWeight:600,color:'#16a34a',textTransform:'uppercase',marginBottom:4}}>Ciclo actual</div>
              <div style={{display:'flex',gap:16,fontSize:13,flexWrap:'wrap'}}>
                <span>Ingreso: <strong>{modalHistorial.f_ini_vig ? fmtFechaDMA(modalHistorial.f_ini_vig) : 'Sin fecha'}</strong></span>
                {modalHistorial.f_reingreso && <span>Reingreso: <strong>{fmtFechaDMA(modalHistorial.f_reingreso)}</strong></span>}
                <span style={{color:modalHistorial.vigente===1?'#16a34a':'#dc2626',fontWeight:600}}>{modalHistorial.vigente===1?'Activo':'Inactivo'}</span>
              </div>
            </div>

            {/* Ciclos anteriores */}
            <div style={{fontWeight:600,fontSize:12,color:'#64748b',marginBottom:8,textTransform:'uppercase'}}>Ciclos anteriores</div>
            {loadingHistorial ? (
              <div className="loading-center"><div className="spinner"></div></div>
            ) : historial.length === 0 ? (
              <div className="empty" style={{padding:'1rem'}}><i className="ti ti-history"></i>Sin ciclos anteriores registrados</div>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl" style={{fontSize:12}}>
                  <thead>
                    <tr>
                      <th>Fecha ingreso</th>
                      <th>Fecha salida</th>
                      <th>Duracion</th>
                      <th>Causa salida</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historial.map((h,i) => {
                      const ini = h.f_inicio ? new Date(h.f_inicio+'T12:00:00-04:00') : null
                      const fin = h.f_fin ? new Date(h.f_fin+'T12:00:00-04:00') : null
                      const dias = ini && fin ? Math.round((fin-ini)/(1000*60*60*24)) : null
                      return (
                        <tr key={i}>
                          <td>{ini ? fmtFechaDMA(ini) : '—'}</td>
                          <td>{fin ? fmtFechaDMA(fin) : '—'}</td>
                          <td style={{color:'#64748b'}}>{dias !== null ? `${dias} dias` : '—'}</td>
                          <td style={{color:'#64748b'}}>{h.causa_salida || '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div style={{display:'flex',justifyContent:'flex-end',marginTop:16}}>
              <button className="btn" onClick={()=>setModalHistorial(null)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
