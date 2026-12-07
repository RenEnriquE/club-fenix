import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { formatMoney, fmtFechaDMA } from '../lib/helpers'

export default function ActividadDetalle({ actividad, onVolver }) {
  const esGrupal = actividad.permite_grupo === true
  const [inscripciones, setInscripciones] = useState([])
  const [asistentes, setAsistentes] = useState([]) // todos los asistentes
  const [personas, setPersonas] = useState([])
  const [loading, setLoading] = useState(true)
  const [alert, setAlert] = useState(null)

  // Form pagador
  const [tipoPagador, setTipoPagador] = useState('socio') // 'socio' | 'externo'
  const [busquedaPagador, setBusquedaPagador] = useState('')
  const [resultadosPagador, setResultadosPagador] = useState([])
  const [pagadorSel, setPagadorSel] = useState(null)
  const [nombrePagadorExterno, setNombrePagadorExterno] = useState('')
  const [sugerenciasApoderado, setSugerenciasApoderado] = useState([])

  // Lista de asistentes del pagador actual
  const [listaAsistentes, setListaAsistentes] = useState([]) // [{tipo:'socio'|'externo', socio, nombre, id_temp}]
  const [busquedaAsistente, setBusquedaAsistente] = useState('')
  const [resultadosAsistente, setResultadosAsistente] = useState([])
  const [nombreExterno, setNombreExterno] = useState('')
  const [tipoAsistente, setTipoAsistente] = useState('socio')
  const [tipoExterno, setTipoExterno] = useState('adulto')
  const [externoPrecioSocio, setExternoPrecioSocio] = useState(false)

  // Form pago
  const [monto, setMonto] = useState(actividad.monto_default ? String(actividad.monto_default) : '')
  const [numRef, setNumRef] = useState('')
  const [obs, setObs] = useState('')
  const [saving, setSaving] = useState(false)

  // Modo simple (individual, ej: Rifa) - un socio activo por registro
  const [busquedaSimple, setBusquedaSimple] = useState('')
  const [resultadosSimple, setResultadosSimple] = useState([])
  const [socioSimple, setSocioSimple] = useState(null)
  const [numRefSimple, setNumRefSimple] = useState('')
  const [montoSimple, setMontoSimple] = useState(actividad.monto_default ? String(actividad.monto_default) : '')
  const [obsSimple, setObsSimple] = useState('')
  const [savingSimple, setSavingSimple] = useState(false)

  // Modal editar asistentes
  const [modalEditAsist, setModalEditAsist] = useState(null) // insc
  const [modalEditPagador, setModalEditPagador] = useState(null) // insc
  const [tipoPagadorEdit, setTipoPagadorEdit] = useState('socio')
  const [busquedaPagadorEdit, setBusquedaPagadorEdit] = useState('')
  const [resultadosPagadorEdit, setResultadosPagadorEdit] = useState([])
  const [pagadorSelEdit, setPagadorSelEdit] = useState(null)
  const [nombrePagadorExternoEdit, setNombrePagadorExternoEdit] = useState('')
  const [savingPagadorEdit, setSavingPagadorEdit] = useState(false)
  const [asistEditando, setAsistEditando] = useState([]) // copia editable
  const [busquedaEditAsist, setBusquedaEditAsist] = useState('')
  const [resultadosEditAsist, setResultadosEditAsist] = useState([])
  const [tipoEditAsist, setTipoEditAsist] = useState('socio')
  const [nombreExternoEdit, setNombreExternoEdit] = useState('')
  const [tipoExternoEdit, setTipoExternoEdit] = useState('adulto')
  const [externoPrecioSocioEdit, setExternoPrecioSocioEdit] = useState(false)
  const [savingEditAsist, setSavingEditAsist] = useState(false)

  // Modal pago
  const [modalPago, setModalPago] = useState(null)
  const [fechaPago, setFechaPago] = useState(new Date().toISOString().split('T')[0])
  const [savingPago, setSavingPago] = useState(false)

  // Edición inline
  const [editandoRef, setEditandoRef] = useState(null)
  const [refTemp, setRefTemp] = useState('')
  const [savingRef, setSavingRef] = useState(false)
  const [editandoFecha, setEditandoFecha] = useState(null)
  const [fechaTemp, setFechaTemp] = useState('')
  const [savingFecha, setSavingFecha] = useState(false)
  const [busquedaLista, setBusquedaLista] = useState('')
  const [mostrarAnulados, setMostrarAnulados] = useState(false)

  useEffect(() => { cargar() }, [])

  async function cargar() {
    setLoading(true)
    const [{ data: insc }, { data: asis }, { data: pers }] = await Promise.all([
      supabase.from('actividad_inscripciones').select('*').eq('id_actividad', actividad.id_actividad).order('created_at'),
      supabase.from('actividad_asistentes').select('*'),
      supabase.from('personas').select('id_caif,nombre_comp,atleta,vigente,apoderado').order('nombre_comp')
    ])
    // Ordenar por num_referencia
    const inscOrdenadas = (insc || []).sort((a, b) => {
      const na = a.num_referencia || '', nb = b.num_referencia || ''
      const numA = parseInt(na), numB = parseInt(nb)
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB
      return na.localeCompare(nb)
    })
    setInscripciones(inscOrdenadas)
    setAsistentes(asis || [])
    setPersonas(pers || [])
    setLoading(false)
  }

  // Buscar socio para modo simple (solo activos, excluyendo ya inscritos)
  useEffect(() => {
    if (busquedaSimple.length < 2) { setResultadosSimple([]); return }
    const q = busquedaSimple.toLowerCase()
    const idsYaInscritos = inscripciones.map(i => i.id_socio)
    setResultadosSimple(personas.filter(p =>
      p.vigente === 1 &&
      !idsYaInscritos.includes(p.id_caif) &&
      ((p.nombre_comp||'').toLowerCase().includes(q) || String(p.id_caif).includes(q))
    ).slice(0, 6))
  }, [busquedaSimple, personas, inscripciones])

  // Buscar socio pagador para edicion
  useEffect(() => {
    if (busquedaPagadorEdit.length < 2) { setResultadosPagadorEdit([]); return }
    const q = busquedaPagadorEdit.toLowerCase()
    setResultadosPagadorEdit(personas.filter(p => (p.nombre_comp||'').toLowerCase().includes(q) || String(p.id_caif).includes(q)).slice(0, 6))
  }, [busquedaPagadorEdit, personas])

  // Buscar apoderados registrados (nombres unicos de socios activos)
  useEffect(() => {
    if (nombrePagadorExterno.length < 2) { setSugerenciasApoderado([]); return }
    const q = nombrePagadorExterno.toLowerCase()
    const nombresUnicos = new Set()
    personas.forEach(p => {
      if (p.vigente === 1 && p.apoderado && p.apoderado.toLowerCase().includes(q)) {
        nombresUnicos.add(p.apoderado)
      }
    })
    setSugerenciasApoderado(Array.from(nombresUnicos).slice(0, 6))
  }, [nombrePagadorExterno, personas])

  // Buscar pagador
  useEffect(() => {
    if (busquedaPagador.length < 2) { setResultadosPagador([]); return }
    const q = busquedaPagador.toLowerCase()
    setResultadosPagador(personas.filter(p => (p.nombre_comp||'').toLowerCase().includes(q) || String(p.id_caif).includes(q)).slice(0, 6))
  }, [busquedaPagador, personas])

  // Buscar asistente para edicion
  useEffect(() => {
    if (busquedaEditAsist.length < 2) { setResultadosEditAsist([]); return }
    const q = busquedaEditAsist.toLowerCase()
    setResultadosEditAsist(personas.filter(p => (p.nombre_comp||'').toLowerCase().includes(q) || String(p.id_caif).includes(q)).slice(0, 6))
  }, [busquedaEditAsist, personas])

  // Buscar asistente socio
  useEffect(() => {
    if (busquedaAsistente.length < 2) { setResultadosAsistente([]); return }
    const q = busquedaAsistente.toLowerCase()
    setResultadosAsistente(personas.filter(p => (p.nombre_comp||'').toLowerCase().includes(q) || String(p.id_caif).includes(q)).slice(0, 6))
  }, [busquedaAsistente, personas])

  function agregarAsistente() {
    if (tipoAsistente === 'socio') {
      const sel = resultadosAsistente.find(p => busquedaAsistente.toLowerCase() === (p.nombre_comp||'').toLowerCase())
      return // se maneja por clic en resultados
    }
    if (tipoAsistente === 'externo' && nombreExterno.trim()) {
      const id_temp = Date.now()
      setListaAsistentes(prev => [...prev, { tipo: 'externo', nombre: nombreExterno.trim(), id_temp }])
      setNombreExterno('')
    }
  }

  function agregarExternoNuevo() {
    if (!nombreExterno.trim()) return
    setListaAsistentes(prev => [...prev, { tipo: 'externo', nombre: nombreExterno.trim(), tipoPersona: tipoExterno, precioSocio: preciosDistintos && externoPrecioSocio, id_temp: Date.now() }])
    setNombreExterno('')
    setExternoPrecioSocio(false)
  }

  function agregarSocioAsistente(p) {
    const tipoP = p.atleta && p.atleta.includes('Ni') ? 'nino' : 'adulto'
    setListaAsistentes(prev => [...prev, { tipo: 'socio', socio: p, nombre: p.nombre_comp, tipoPersona: tipoP, id_temp: Date.now() }])
    setBusquedaAsistente(''); setResultadosAsistente([])
  }

  function quitarAsistente(id_temp) {
    setListaAsistentes(prev => prev.filter(a => a.id_temp !== id_temp))
  }

  // Calcular monto total automático
  const cantAsistentes = listaAsistentes.length
  const montoDefault = actividad.monto_default || 0
  // Socios pagan monto_default; externos pagan monto_externo (si no hay, lo mismo que los socios)
  const montoSocio = Number(actividad.monto_default) || 0
  const montoExterno = (actividad.monto_externo !== null && actividad.monto_externo !== undefined && actividad.monto_externo !== '')
    ? Number(actividad.monto_externo) : montoSocio
  const preciosDistintos = montoExterno !== montoSocio
  // Externos con "precio de socio" (autorizado por la presidenta) pagan como socio
  const hayPrecioSocio = asistentes.some(a => 'precio_socio' in a)
  const pagaComoExterno = a => a.tipo === 'externo' && !a.precioSocio
  const sumarMonto = lista => lista.reduce((s, a) => s + (pagaComoExterno(a) ? montoExterno : montoSocio), 0)
  // "2 socios x $5.000 + 1 externo x $8.000"
  const detalleMonto = lista => {
    const nSoc = lista.filter(a => a.tipo !== 'externo').length
    const nExtSoc = lista.filter(a => a.tipo === 'externo' && a.precioSocio).length
    const nExt = lista.length - nSoc - nExtSoc
    if (!preciosDistintos) return lista.length + ' x ' + formatMoney(montoSocio)
    return [
      nSoc > 0 ? nSoc + (nSoc === 1 ? ' socio' : ' socios') + ' x ' + formatMoney(montoSocio) : '',
      nExtSoc > 0 ? nExtSoc + (nExtSoc === 1 ? ' externo a precio socio' : ' externos a precio socio') + ' x ' + formatMoney(montoSocio) : '',
      nExt > 0 ? nExt + (nExt === 1 ? ' externo' : ' externos') + ' x ' + formatMoney(montoExterno) : '',
    ].filter(Boolean).join(' + ')
  }
  const montoTotal = cantAsistentes > 0 && montoDefault > 0 ? sumarMonto(listaAsistentes) : Number(monto) || 0

  async function registrarSimple() {
    if (!socioSimple) { mostrarAlert('error', 'Selecciona un socio activo.'); return }
    if (!numRefSimple.trim()) { mostrarAlert('error', 'Ingresa el numero de referencia.'); return }
    if (!montoSimple || Number(montoSimple) <= 0) { mostrarAlert('error', 'El monto debe ser mayor a 0.'); return }
    // Validar que el socio no tenga ya una inscripcion en esta actividad
    if (inscripciones.some(i => i.id_socio === socioSimple.id_caif)) {
      mostrarAlert('error', `${socioSimple.nombre_comp} ya tiene una rifa asignada. Un socio solo puede tener una asignacion en esta actividad, pero puede tener varios numeros usando comas.`)
      return
    }
    setSavingSimple(true)
    try {
      // Separar varios numeros si vienen con coma (mismo socio, varias rifas)
      const numeros = numRefSimple.split(',').map(n => n.trim()).filter(Boolean)
      // Como la regla es "una inscripcion por socio", si trae varios numeros los concatenamos en una sola inscripcion
      const numRefFinal = numeros.join(', ')
      const montoFinal = numeros.length > 1 && actividad.monto_default
        ? numeros.length * actividad.monto_default
        : Number(montoSimple)

      await supabase.from('actividad_inscripciones').insert([{
        id_actividad: actividad.id_actividad,
        id_socio: socioSimple.id_caif,
        id_socio_pagador: socioSimple.id_caif,
        num_referencia: numRefFinal,
        monto: montoFinal,
        pagado: false,
        obs: obsSimple || null
      }])
      setSocioSimple(null); setBusquedaSimple('')
      setNumRefSimple(''); setObsSimple('')
      setMontoSimple(actividad.monto_default ? String(actividad.monto_default) : '')
      mostrarAlert('success', `${socioSimple.nombre_comp} asignado con numero(s) ${numRefFinal}.`)
      cargar()
    } catch(e) { mostrarAlert('error', 'Error: ' + e.message) }
    finally { setSavingSimple(false) }
  }

  async function registrar() {
    if (tipoPagador === 'socio' && !pagadorSel) { mostrarAlert('error', 'Selecciona al pagador.'); return }
    if (tipoPagador === 'externo' && !nombrePagadorExterno.trim()) { mostrarAlert('error', 'Ingresa el nombre del apoderado/pagador.'); return }
    if (listaAsistentes.length === 0) { mostrarAlert('error', 'Agrega al menos un asistente.'); return }
    if (montoTotal <= 0) { mostrarAlert('error', 'El monto debe ser mayor a 0.'); return }
    setSaving(true)
    try {
      // Crear inscripción para el pagador (socio o externo)
      const { data: inscData } = await supabase.from('actividad_inscripciones').insert([{
        id_actividad: actividad.id_actividad,
        id_socio: tipoPagador === 'socio' ? pagadorSel.id_caif : null,
        id_socio_pagador: tipoPagador === 'socio' ? pagadorSel.id_caif : null,
        nombre_pagador_externo: tipoPagador === 'externo' ? nombrePagadorExterno.trim() : null,
        num_referencia: numRef || null,
        monto: montoTotal,
        pagado: false,
        obs: obs || null
      }]).select().single()

      // Registrar asistentes
      const asistentesData = listaAsistentes.map(a => ({
        id_inscripcion: inscData.id_inscripcion,
        id_socio: a.tipo === 'socio' ? a.socio.id_caif : null,
        nombre_asistente: a.tipo === 'externo' ? a.nombre : null,
        tipo: a.tipoPersona || 'adulto',
        ...(hayPrecioSocio ? { precio_socio: a.tipo === 'externo' && a.precioSocio === true } : {})
      }))
      await supabase.from('actividad_asistentes').insert(asistentesData)

      // Reset
      const nombrePagadorMsg = tipoPagador === 'socio' ? pagadorSel.nombre_comp : nombrePagadorExterno
      setPagadorSel(null); setBusquedaPagador(''); setListaAsistentes([])
      setNombrePagadorExterno(''); setTipoPagador('socio')
      setNumRef(''); setObs(''); setMonto(actividad.monto_default ? String(actividad.monto_default) : '')
      mostrarAlert('success', `Registrado: ${nombrePagadorMsg} - ${listaAsistentes.length} asistente${listaAsistentes.length!==1?'s':''} - ${formatMoney(montoTotal)}`)
      cargar()
    } catch(e) { mostrarAlert('error', 'Error: ' + e.message) }
    finally { setSaving(false) }
  }

  async function registrarPago(insc) {
    setSavingPago(true)
    try {
      const { data: lastP } = await supabase.from('pagos').select('id_pago').order('id_pago', { ascending: false }).limit(1)
      const nextId = (lastP?.[0]?.id_pago || 0) + 1
      const fp = new Date(fechaPago + 'T12:00:00-04:00')
      await supabase.from('pagos').insert([{
        id_pago: nextId, id_socio: insc.id_socio,
        periodo: fp.getFullYear() * 100 + (fp.getMonth() + 1),
        fecha_pago: fechaPago, monto: insc.monto,
        tipo_pago: 'Transferencia', cuenta: 'CAIF',
        anio: fp.getFullYear(), mes: fp.getMonth() + 1,
        id_actividad: actividad.id_actividad,
        num_transacc: insc.num_referencia,
        id_inscripcion: insc.id_inscripcion
      }])
      await supabase.from('actividad_inscripciones').update({ pagado: true, fecha_pago: fechaPago }).eq('id_inscripcion', insc.id_inscripcion)
      setModalPago(null)
      mostrarAlert('success', 'Pago registrado.')
      cargar()
    } catch(e) { mostrarAlert('error', 'Error: ' + e.message) }
    finally { setSavingPago(false) }
  }

  async function eliminarInscripcion(insc) {
    if (insc.pagado) { mostrarAlert('error', 'No se puede eliminar: ya tiene pago registrado.'); return }
    if (!confirm('Eliminar este registro?')) return
    await supabase.from('actividad_asistentes').delete().eq('id_inscripcion', insc.id_inscripcion)
    await supabase.from('actividad_inscripciones').delete().eq('id_inscripcion', insc.id_inscripcion)
    cargar()
  }

  async function anularInscripcion(insc) {
    const motivo = prompt('Motivo de la anulacion (ej: no quiso pagar, se fue del club):')
    if (motivo === null) return
    if (!motivo.trim()) { mostrarAlert('error', 'Debes indicar un motivo.'); return }
    await supabase.from('actividad_inscripciones').update({ anulado: true, motivo_anulacion: motivo.trim() }).eq('id_inscripcion', insc.id_inscripcion)
    mostrarAlert('success', 'Registro anulado y ocultado.')
    cargar()
  }

  async function reactivarInscripcion(insc) {
    if (!confirm('Reactivar este registro? Volvera a aparecer en el listado normal.')) return
    await supabase.from('actividad_inscripciones').update({ anulado: false, motivo_anulacion: null }).eq('id_inscripcion', insc.id_inscripcion)
    mostrarAlert('success', 'Registro reactivado.')
    cargar()
  }

  function abrirEditAsist(insc) {
    const actuales = asistentesDeInsc(insc.id_inscripcion).map(a => ({
      id: a.id, // id real en BD (para saber si es existente)
      tipo: a.id_socio ? 'socio' : 'externo',
      socio: a.id_socio ? personas.find(p => p.id_caif === a.id_socio) : null,
      nombre: a.id_socio ? (personas.find(p => p.id_caif === a.id_socio)?.nombre_comp || '') : a.nombre_asistente,
      tipoPersona: a.tipo || 'adulto',
      precioSocio: a.precio_socio === true,
      id_temp: a.id
    }))
    setAsistEditando(actuales)
    setModalEditAsist(insc)
  }

  function quitarAsistEdit(id_temp) {
    setAsistEditando(prev => prev.filter(a => a.id_temp !== id_temp))
  }

  function agregarSocioEdit(p) {
    const tipoP = p.atleta && p.atleta.includes('Ni') ? 'nino' : 'adulto'
    setAsistEditando(prev => [...prev, { tipo: 'socio', socio: p, nombre: p.nombre_comp, tipoPersona: tipoP, id_temp: 'new-'+Date.now() }])
    setBusquedaEditAsist(''); setResultadosEditAsist([])
  }

  function agregarExternoEdit() {
    if (!nombreExternoEdit.trim()) return
    setAsistEditando(prev => [...prev, { tipo: 'externo', nombre: nombreExternoEdit.trim(), tipoPersona: tipoExternoEdit, precioSocio: preciosDistintos && externoPrecioSocioEdit, id_temp: 'new-'+Date.now() }])
    setNombreExternoEdit('')
    setExternoPrecioSocioEdit(false)
  }

  async function guardarEditAsist() {
    if (asistEditando.length === 0) { mostrarAlert('error', 'Debe haber al menos un asistente.'); return }
    setSavingEditAsist(true)
    try {
      // Eliminar todos los asistentes actuales de esta inscripcion y volver a crear
      await supabase.from('actividad_asistentes').delete().eq('id_inscripcion', modalEditAsist.id_inscripcion)
      const nuevos = asistEditando.map(a => ({
        id_inscripcion: modalEditAsist.id_inscripcion,
        id_socio: a.tipo === 'socio' ? a.socio.id_caif : null,
        nombre_asistente: a.tipo === 'externo' ? a.nombre : null,
        tipo: a.tipoPersona || 'adulto',
        ...(hayPrecioSocio ? { precio_socio: a.tipo === 'externo' && a.precioSocio === true } : {})
      }))
      await supabase.from('actividad_asistentes').insert(nuevos)
      // Actualizar monto si corresponde al monto_default
      if (actividad.monto_default) {
        const nuevoMonto = sumarMonto(asistEditando)
        await supabase.from('actividad_inscripciones').update({ monto: nuevoMonto }).eq('id_inscripcion', modalEditAsist.id_inscripcion)
        if (modalEditAsist.pagado) await sincronizarPago(modalEditAsist, { monto: nuevoMonto })
      }
      setModalEditAsist(null)
      mostrarAlert('success', 'Asistentes actualizados.')
      cargar()
    } catch(e) { mostrarAlert('error', 'Error: '+e.message) }
    finally { setSavingEditAsist(false) }
  }

  function abrirEditPagador(insc) {
    setModalEditPagador(insc)
    if (insc.nombre_pagador_externo) {
      setTipoPagadorEdit('externo')
      setNombrePagadorExternoEdit(insc.nombre_pagador_externo)
      setPagadorSelEdit(null)
    } else {
      setTipoPagadorEdit('socio')
      const p = personas.find(p => p.id_caif === insc.id_socio)
      setPagadorSelEdit(p || null)
      setNombrePagadorExternoEdit('')
    }
    setBusquedaPagadorEdit('')
  }

  async function guardarPagadorEdit() {
    if (tipoPagadorEdit === 'socio' && !pagadorSelEdit) { mostrarAlert('error', 'Selecciona un socio.'); return }
    if (tipoPagadorEdit === 'externo' && !nombrePagadorExternoEdit.trim()) { mostrarAlert('error', 'Ingresa el nombre del pagador.'); return }
    setSavingPagadorEdit(true)
    try {
      await supabase.from('actividad_inscripciones').update({
        id_socio: tipoPagadorEdit === 'socio' ? pagadorSelEdit.id_caif : null,
        id_socio_pagador: tipoPagadorEdit === 'socio' ? pagadorSelEdit.id_caif : null,
        nombre_pagador_externo: tipoPagadorEdit === 'externo' ? nombrePagadorExternoEdit.trim() : null
      }).eq('id_inscripcion', modalEditPagador.id_inscripcion)
      setModalEditPagador(null)
      mostrarAlert('success', 'Pagador actualizado.')
      cargar()
    } catch(e) { mostrarAlert('error', 'Error: ' + e.message) }
    finally { setSavingPagadorEdit(false) }
  }

  async function guardarRef(id_inscripcion) {
    if (!refTemp.trim()) return
    setSavingRef(true)
    await supabase.from('actividad_inscripciones').update({ num_referencia: refTemp.trim() }).eq('id_inscripcion', id_inscripcion)
    setEditandoRef(null); setSavingRef(false); cargar()
  }

  async function sincronizarPago(insc, cambios) {
    // Intenta encontrar el pago vinculado y actualizarlo (por id_inscripcion, o por coincidencia si es un pago antiguo sin vincular)
    let { data: pagoDirecto } = await supabase.from('pagos').select('id_pago').eq('id_inscripcion', insc.id_inscripcion).limit(1)
    let idPago = pagoDirecto?.[0]?.id_pago
    if (!idPago) {
      const { data: pagoFallback } = await supabase.from('pagos').select('id_pago')
        .eq('id_actividad', actividad.id_actividad)
        .eq('id_socio', insc.id_socio)
        .eq('fecha_pago', insc.fecha_pago)
        .limit(1)
      idPago = pagoFallback?.[0]?.id_pago
    }
    if (idPago) {
      await supabase.from('pagos').update({ ...cambios, id_inscripcion: insc.id_inscripcion }).eq('id_pago', idPago)
    }
  }

  async function guardarFechaPago(id_inscripcion) {
    if (!fechaTemp) return
    setSavingFecha(true)
    const insc = inscripciones.find(i => i.id_inscripcion === id_inscripcion)
    if (insc) await sincronizarPago(insc, { fecha_pago: fechaTemp })
    await supabase.from('actividad_inscripciones').update({ fecha_pago: fechaTemp }).eq('id_inscripcion', id_inscripcion)
    setEditandoFecha(null); setSavingFecha(false); cargar()
  }

  function textoBusquedaInsc(insc) {
    const asistInsc = asistentesDeInsc(insc.id_inscripcion)
    const nombresAsist = asistInsc.map(a => a.id_socio ? (personas.find(p => p.id_caif === a.id_socio)?.nombre_comp || '') : (a.nombre_asistente || '')).join(' ')
    return (nombrePagador(insc) + ' ' + nombresAsist + ' ' + (insc.num_referencia || '')).toLowerCase()
  }

  function nombrePagador(insc) {
    if (insc.nombre_pagador_externo) return insc.nombre_pagador_externo
    const p = personas.find(p => p.id_caif === insc.id_socio)
    return p ? p.nombre_comp : `ID ${insc.id_socio}`
  }

  function tipoDeAsistente(a) {
    if (a.tipo) return a.tipo
    if (a.id_socio) {
      const p = personas.find(p => p.id_caif === a.id_socio)
      return p?.atleta && p.atleta.includes('Ni') ? 'nino' : 'adulto'
    }
    return 'adulto'
  }

  function asistentesDeInsc(id_inscripcion) {
    return asistentes.filter(a => a.id_inscripcion === id_inscripcion)
  }

  function mostrarAlert(type, msg) {
    setAlert({ type, msg })
    setTimeout(() => setAlert(null), 4000)
  }

  const inscripcionesActivas = inscripciones.filter(i => !i.anulado)
  const inscripcionesAnuladas = inscripciones.filter(i => i.anulado)
  const totalPagados = inscripcionesActivas.filter(i => i.pagado).length
  const totalPendientes = inscripcionesActivas.filter(i => !i.pagado).length
  const montoPagado = inscripcionesActivas.filter(i => i.pagado).reduce((a, i) => a + i.monto, 0)
  const montoPendiente = inscripcionesActivas.filter(i => !i.pagado).reduce((a, i) => a + i.monto, 0)
  const totalAsistentes = inscripcionesActivas.reduce((a, i) => a + asistentesDeInsc(i.id_inscripcion).length, 0)
  const idsInscActividad = inscripcionesActivas.map(i => i.id_inscripcion)
  const asistentesActividad = asistentes.filter(a => idsInscActividad.includes(a.id_inscripcion))
  const totalAdultos = asistentesActividad.filter(a => tipoDeAsistente(a) === 'adulto').length
  const totalNinos = asistentesActividad.filter(a => tipoDeAsistente(a) === 'nino').length

  return (
    <div className="content">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <button className="btn" onClick={onVolver}><i className="ti ti-arrow-left"></i>Volver</button>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, color: '#1a5e3a' }}>{actividad.nombre}</h2>
          <div style={{ fontSize: 12, color: '#64748b' }}>
            {actividad.monto_default
              ? (preciosDistintos
                  ? `Socios $${montoSocio.toLocaleString('es-CL')} \u00b7 Externos $${montoExterno.toLocaleString('es-CL')} por persona`
                  : `$${Number(actividad.monto_default).toLocaleString('es-CL')} por persona`)
              : 'Actividad de pago unico'}
            {actividad.fecha ? ` \u00b7 ${fmtFechaDMA(actividad.fecha)}` : ''}
          </div>
        </div>
      </div>

      {alert && <div className={`alert ${alert.type}`} style={{ marginBottom: 12 }}>{alert.msg}</div>}

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 10, marginBottom: 16 }}>
        {[
          { label: 'Asignadas', val: inscripcionesActivas.length, color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe' },
          { label: 'Asistentes', val: totalAsistentes, color: '#7c3aed', bg: '#faf5ff', border: '#ddd6fe' },
          { label: 'Adultos', val: totalAdultos, color: '#0369a1', bg: '#f0f9ff', border: '#bae6fd' },
          { label: 'Ninos', val: totalNinos, color: '#c026d3', bg: '#fdf4ff', border: '#f5d0fe' },
          { label: 'Pagaron', val: totalPagados, color: '#16a34a', bg: '#f0fdf4', border: '#a7f3d0' },
          { label: 'Pendientes', val: totalPendientes, color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
          { label: 'Recaudado', val: formatMoney(montoPagado), color: '#16a34a', bg: '#f0fdf4', border: '#a7f3d0' },
          { label: 'Por cobrar', val: formatMoney(montoPendiente), color: '#d97706', bg: '#fffbeb', border: '#fde68a' },
        ].map((k, i) => (
          <div key={i} style={{ background: k.bg, border: `0.5px solid ${k.border}`, borderRadius: 10, padding: '10px 14px' }}>
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', marginBottom: 4 }}>{k.label}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: k.color }}>{k.val}</div>
          </div>
        ))}
      </div>

      {esGrupal ? (
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-title"><i className="ti ti-user-plus"></i>Registrar pago</div>

        {/* 1. Pagador */}
        <div className="form-group" style={{ position: 'relative', marginBottom: 12 }}>
          <label style={{ fontWeight: 700 }}>1. Quien paga *</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            {['socio', 'externo'].map(t => (
              <button key={t} type="button" onClick={() => { setTipoPagador(t); setPagadorSel(null); setBusquedaPagador(''); setNombrePagadorExterno('') }}
                style={{ flex: 1, padding: '6px', borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 600,
                  border: `1.5px solid ${tipoPagador === t ? '#1a5e3a' : '#e2e8f0'}`,
                  background: tipoPagador === t ? '#f0fdf4' : '#f8fafc',
                  color: tipoPagador === t ? '#1a5e3a' : '#64748b' }}>
                {t === 'socio' ? 'Socio del club' : 'Apoderado / Externo'}
              </button>
            ))}
          </div>
          {tipoPagador === 'socio' ? (
            pagadorSel ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#eff6ff', border: '1.5px solid #1a5e3a', borderRadius: 8, padding: '8px 12px' }}>
                <span style={{ flex: 1, fontWeight: 600 }}>{pagadorSel.nombre_comp}</span>
                <button onClick={() => { setPagadorSel(null); setBusquedaPagador('') }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626' }}>
                  <i className="ti ti-x"></i>
                </button>
              </div>
            ) : (
              <>
                <input value={busquedaPagador} onChange={e => setBusquedaPagador(e.target.value)} placeholder="Buscar socio pagador..." />
                {resultadosPagador.length > 0 && (
                  <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 8, zIndex: 10, boxShadow: '0 4px 12px rgba(0,0,0,.1)', maxHeight: 200, overflowY: 'auto' }}>
                    {resultadosPagador.map(p => (
                      <div key={p.id_caif} onClick={() => { setPagadorSel(p); setBusquedaPagador(''); setResultadosPagador([]) }}
                        style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '0.5px solid #f1f5f9' }} className="hoverable">
                        <div style={{ fontWeight: 500 }}>{p.nombre_comp}</div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>{p.atleta}</div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )
          ) : (
            <div style={{ position: 'relative' }}>
              <input value={nombrePagadorExterno} onChange={e => setNombrePagadorExterno(e.target.value)}
                placeholder="Nombre del apoderado o persona que paga..." />
              {sugerenciasApoderado.length > 0 && (
                <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 8, zIndex: 10, boxShadow: '0 4px 12px rgba(0,0,0,.1)', maxHeight: 180, overflowY: 'auto' }}>
                  {sugerenciasApoderado.map((nombre, i) => (
                    <div key={i} onClick={() => { setNombrePagadorExterno(nombre); setSugerenciasApoderado([]) }}
                      style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '0.5px solid #f1f5f9', fontSize: 13 }} className="hoverable">
                      <i className="ti ti-user-check" style={{ marginRight: 6, fontSize: 12, color: '#16a34a' }}></i>{nombre}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. Asistentes */}
        <div style={{ marginBottom: 12 }}>
          <label style={{ fontWeight: 700, display: 'block', marginBottom: 8 }}>2. Asistentes que cubre *</label>

          {/* Lista de asistentes agregados */}
          {listaAsistentes.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {listaAsistentes.map(a => (
                <div key={a.id_temp} style={{ display: 'flex', alignItems: 'center', gap: 6, background: a.tipo === 'socio' ? '#f0fdf4' : '#eff6ff', border: `0.5px solid ${a.tipo === 'socio' ? '#a7f3d0' : '#bfdbfe'}`, borderRadius: 6, padding: '4px 10px', fontSize: 12 }}>
                  <i className={`ti ${a.tipo === 'socio' ? 'ti-user' : 'ti-user-question'}`} style={{ fontSize: 11, color: a.tipo === 'socio' ? '#16a34a' : '#1d4ed8' }}></i>
                  <span style={{ fontWeight: 500 }}>{a.nombre}</span>
                  <span style={{fontSize:9,color:'#94a3b8'}}>({a.tipoPersona==='nino'?'N':'A'})</span>
                  {a.tipo === 'externo' && hayPrecioSocio && preciosDistintos && (
                    <button type="button" title="Cambiar entre precio de socio y de externo"
                      onClick={() => setListaAsistentes(prev => prev.map(x => x.id_temp === a.id_temp ? { ...x, precioSocio: !x.precioSocio } : x))}
                      style={{ fontSize: 9, fontWeight: 600, color: '#7c3aed', background: '#faf5ff', border: '0.5px solid #ddd6fe', borderRadius: 4, padding: '1px 5px', cursor: 'pointer', fontFamily: 'inherit' }}>
                      {a.precioSocio ? 'precio socio' : 'precio externo'}
                    </button>
                  )}
                  <button onClick={() => quitarAsistente(a.id_temp)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: 0, lineHeight: 1 }}>
                    <i className="ti ti-x" style={{ fontSize: 11 }}></i>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Agregar asistente */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            {['socio', 'externo'].map(t => (
              <button key={t} type="button" onClick={() => { setTipoAsistente(t); setBusquedaAsistente(''); setNombreExterno('') }}
                style={{ padding: '5px 12px', borderRadius: 6, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, border: `1.5px solid ${tipoAsistente === t ? '#1a5e3a' : '#e2e8f0'}`, background: tipoAsistente === t ? '#f0fdf4' : '#f8fafc', color: tipoAsistente === t ? '#1a5e3a' : '#64748b' }}>
                {t === 'socio' ? 'Socio' : 'Externo'}
              </button>
            ))}
          </div>

          {tipoAsistente === 'socio' && (
            <div style={{ position: 'relative' }}>
              <input value={busquedaAsistente} onChange={e => setBusquedaAsistente(e.target.value)} placeholder="Buscar socio asistente..." />
              {resultadosAsistente.length > 0 && (
                <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 8, zIndex: 10, boxShadow: '0 4px 12px rgba(0,0,0,.1)', maxHeight: 180, overflowY: 'auto' }}>
                  {resultadosAsistente.map(p => (
                    <div key={p.id_caif} onClick={() => agregarSocioAsistente(p)}
                      style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '0.5px solid #f1f5f9' }} className="hoverable">
                      <div style={{ fontWeight: 500 }}>{p.nombre_comp}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tipoAsistente === 'externo' && (
            <div style={{ display: 'flex', gap: 8 }}>
              <select value={tipoExterno} onChange={e => setTipoExterno(e.target.value)} style={{width:100}}>
                <option value="adulto">Adulto</option>
                <option value="nino">Nino</option>
              </select>
              <input value={nombreExterno} onChange={e => setNombreExterno(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && agregarExternoNuevo()}
                placeholder="Nombre del asistente externo..." style={{ flex: 1 }} />
              <button className="btn" onClick={agregarExternoNuevo}
                disabled={!nombreExterno.trim()}>
                <i className="ti ti-plus"></i>Agregar
              </button>
            </div>
          )}
          {tipoAsistente === 'externo' && hayPrecioSocio && preciosDistintos && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 12, color: '#475569', cursor: 'pointer' }}>
              <input type="checkbox" checked={externoPrecioSocio} onChange={e => setExternoPrecioSocio(e.target.checked)} style={{ width: 'auto' }} />
              Precio de socio ({formatMoney(montoSocio)}) en vez de externo ({formatMoney(montoExterno)}), autorizado por la presidenta
            </label>
          )}
        </div>

        {/* 3. Monto y referencia */}
        <div className="form-grid">
          <div className="form-group">
            <label style={{ fontWeight: 700 }}>3. Monto total ($) *</label>
            <input type="number" value={cantAsistentes > 0 && montoDefault > 0 ? montoTotal : monto}
              onChange={e => setMonto(e.target.value)}
              readOnly={cantAsistentes > 0 && montoDefault > 0}
              style={{ background: cantAsistentes > 0 && montoDefault > 0 ? '#f0fdf4' : '#fff' }} />
            {cantAsistentes > 0 && montoDefault > 0 && (
              <span style={{ fontSize: 11, color: '#16a34a', marginTop: 3, display: 'block' }}>
                {detalleMonto(listaAsistentes)} = {formatMoney(montoTotal)}
              </span>
            )}
          </div>
          <div className="form-group">
            <label>N referencia <span style={{ fontSize: 11, color: '#94a3b8' }}>(opcional)</span></label>
            <input value={numRef} onChange={e => setNumRef(e.target.value)} placeholder="Ej: 001" />
          </div>
          <div className="form-group full">
            <label>Observaciones</label>
            <input value={obs} onChange={e => setObs(e.target.value)} placeholder="Opcional" />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <button className="btn primary" onClick={registrar} disabled={saving || (tipoPagador === 'socio' ? !pagadorSel : !nombrePagadorExterno.trim()) || listaAsistentes.length === 0}>
            {saving ? <><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }}></div>Guardando...</> : <><i className="ti ti-check"></i>Registrar {listaAsistentes.length > 0 ? `(${listaAsistentes.length} asistente${listaAsistentes.length !== 1 ? 's' : ''} - ${formatMoney(montoTotal)})` : ''}</>}
          </button>
        </div>
      </div>
      ) : (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-title"><i className="ti ti-ticket"></i>Asignar rifa a socio</div>
          <div className="form-grid">
            <div className="form-group full" style={{ position: 'relative' }}>
              <label>Socio activo *</label>
              {socioSimple ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f0fdf4', border: '1.5px solid #1a5e3a', borderRadius: 8, padding: '8px 12px' }}>
                  <span style={{ flex: 1, fontWeight: 600 }}>{socioSimple.nombre_comp}</span>
                  <button onClick={() => { setSocioSimple(null); setBusquedaSimple('') }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626' }}>
                    <i className="ti ti-x"></i>
                  </button>
                </div>
              ) : (
                <>
                  <input value={busquedaSimple} onChange={e => setBusquedaSimple(e.target.value)} placeholder="Buscar socio activo..." />
                  {resultadosSimple.length > 0 && (
                    <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 8, zIndex: 10, boxShadow: '0 4px 12px rgba(0,0,0,.1)', maxHeight: 200, overflowY: 'auto' }}>
                      {resultadosSimple.map(p => (
                        <div key={p.id_caif} onClick={() => { setSocioSimple(p); setBusquedaSimple(''); setResultadosSimple([]) }}
                          style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '0.5px solid #f1f5f9' }} className="hoverable">
                          <div style={{ fontWeight: 500 }}>{p.nombre_comp}</div>
                          <div style={{ fontSize: 11, color: '#64748b' }}>{p.atleta}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="form-group">
              <label>N referencia (rifa) *</label>
              <input value={numRefSimple} onChange={e => setNumRefSimple(e.target.value)}
                placeholder="Ej: 001 o 16, 51, 52 si tiene varias" />
              <span style={{ fontSize: 11, color: '#64748b', marginTop: 3, display: 'block' }}>
                Un socio puede tener varias rifas: separa los numeros con coma
              </span>
            </div>
            <div className="form-group">
              <label>Monto ($) *</label>
              <input type="number" value={montoSimple} onChange={e => setMontoSimple(e.target.value)} placeholder="0" />
            </div>
            <div className="form-group full">
              <label>Observaciones</label>
              <input value={obsSimple} onChange={e => setObsSimple(e.target.value)} placeholder="Opcional" />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
            <button className="btn primary" onClick={registrarSimple} disabled={savingSimple || !socioSimple}>
              {savingSimple ? <><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }}></div>Guardando...</> : <><i className="ti ti-check"></i>Asignar rifa</>}
            </button>
          </div>
        </div>
      )}

      {/* Lista */}
      <div className="card">
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:8,marginBottom:12}}>
          <div className="card-title" style={{marginBottom:0}}><i className="ti ti-list"></i>Listado de registros</div>
          {inscripciones.length > 0 && (
            <div style={{position:'relative',minWidth:220}}>
              <input value={busquedaLista} onChange={e=>setBusquedaLista(e.target.value)}
                placeholder="Buscar por nombre o N referencia..."
                style={{width:'100%',padding:'6px 10px 6px 30px'}}/>
              <i className="ti ti-search" style={{position:'absolute',left:9,top:'50%',transform:'translateY(-50%)',color:'#94a3b8',fontSize:14}}></i>
            </div>
          )}
        </div>
        {(() => {
          const q = busquedaLista.trim().toLowerCase()
          const listaFiltrada = q
            ? inscripcionesActivas.filter(insc => textoBusquedaInsc(insc).includes(q))
            : inscripcionesActivas
          return loading ? (
          <div className="loading-center"><div className="spinner"></div></div>
        ) : inscripcionesActivas.length === 0 ? (
          <div className="empty"><i className="ti ti-ticket-off"></i>Sin registros aun</div>
        ) : listaFiltrada.length === 0 ? (
          <div className="empty"><i className="ti ti-search-off"></i>Sin resultados para "{busquedaLista}"</div>
        ) : (
          <>
          {q && <div style={{fontSize:11,color:'#64748b',marginBottom:8}}>{listaFiltrada.length} resultado{listaFiltrada.length!==1?'s':''}</div>}
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl" style={{ fontSize: 12, minWidth: 500 }}>
              <thead>
                <tr>
                  <th style={{ minWidth: 160 }}>Pagador / Asistentes</th>
                  <th style={{ width: 90, textAlign: 'right' }}>Monto</th>
                  <th style={{ width: 80 }}>Estado</th>
                  <th style={{ width: 80 }}>Fecha pago</th>
                  <th style={{ width: 90 }}></th>
                </tr>
              </thead>
              <tbody>
                {listaFiltrada.map(insc => {
                  const asistInsc = asistentesDeInsc(insc.id_inscripcion)
                  return (
                    <tr key={insc.id_inscripcion}>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: 14, color: "#1e293b" }}>{nombrePagador(insc)}</div>
                        {asistInsc.length > 0 && (
                          <div style={{ marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {asistInsc.map((a, i) => {
                              const nombre = a.id_socio ? (personas.find(p => p.id_caif === a.id_socio)?.nombre_comp || `ID ${a.id_socio}`) : a.nombre_asistente
                              return (
                                <span key={i} style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: a.id_socio ? '#f0fdf4' : '#eff6ff', color: a.id_socio ? '#16a34a' : '#1d4ed8', border: `0.5px solid ${a.id_socio ? '#a7f3d0' : '#bfdbfe'}` }}>
                                  {nombre}{a.precio_socio ? ' \u00b7 precio socio' : ''}
                                </span>
                              )
                            })}
                          </div>
                        )}
                        {insc.num_referencia && (
                          <div style={{ marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                            {editandoRef === insc.id_inscripcion ? (
                              <>
                                <input value={refTemp} onChange={e => setRefTemp(e.target.value)}
                                  onKeyDown={e => { if (e.key === 'Enter') guardarRef(insc.id_inscripcion); if (e.key === 'Escape') setEditandoRef(null) }}
                                  autoFocus style={{ width: 70, padding: '2px 6px', border: '1.5px solid #1a5e3a', borderRadius: 6, fontSize: 11, fontFamily: 'monospace' }} />
                                <button className="btn sm" onClick={() => guardarRef(insc.id_inscripcion)} style={{ padding: '2px 6px', background: '#1a5e3a', color: '#fff', borderColor: '#1a5e3a' }}><i className="ti ti-check"></i></button>
                                <button className="btn sm" onClick={() => setEditandoRef(null)} style={{ padding: '2px 6px' }}><i className="ti ti-x"></i></button>
                              </>
                            ) : (
                              <span style={{ fontSize: 10, color: '#64748b', cursor: 'pointer' }} onClick={() => { setEditandoRef(insc.id_inscripcion); setRefTemp(insc.num_referencia) }}>
                                #{insc.num_referencia} <i className="ti ti-pencil" style={{ fontSize: 9 }}></i>
                              </span>
                            )}
                          </div>
                        )}
                        {insc.obs && <div style={{ fontSize: 10, color: '#94a3b8', fontStyle: 'italic', marginTop: 2 }}>{insc.obs}</div>}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: insc.pagado ? '#16a34a' : '#d97706' }}>{formatMoney(insc.monto)}</td>
                      <td>
                        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 4, background: insc.pagado ? '#f0fdf4' : '#fef2f2', color: insc.pagado ? '#16a34a' : '#dc2626', border: `0.5px solid ${insc.pagado ? '#a7f3d0' : '#fecaca'}` }}>
                          {insc.pagado ? 'Pagado' : 'Pendiente'}
                        </span>
                      </td>
                      <td style={{ fontSize: 11 }}>
                        {editandoFecha === insc.id_inscripcion ? (
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap:'wrap' }}>
                            <input type="date" value={fechaTemp} onChange={e => setFechaTemp(e.target.value)} autoFocus
                              style={{ width: 130, padding: '4px 6px', border: '1.5px solid #1a5e3a', borderRadius: 6, fontSize: 12 }} />
                            <button type="button" className="btn sm" onClick={() => guardarFechaPago(insc.id_inscripcion)} disabled={savingFecha} style={{ padding: '4px 8px', background: '#1a5e3a', color: '#fff', borderColor: '#1a5e3a' }}>
                              {savingFecha ? '...' : <i className="ti ti-check"></i>}
                            </button>
                            <button type="button" className="btn sm" onClick={() => setEditandoFecha(null)} style={{ padding: '4px 8px' }}><i className="ti ti-x"></i></button>
                          </div>
                        ) : (
                          <button type="button"
                            onClick={() => { setEditandoFecha(insc.id_inscripcion); setFechaTemp(insc.fecha_pago || '') }}
                            style={{ cursor: 'pointer', color: 'var(--text-3)', background:'none', border:'none', fontFamily:'inherit', fontSize:11, padding:'6px 4px', display:'flex', alignItems:'center', gap:4 }}>
                            {fmtFechaDMA(insc.fecha_pago) || '-'} <i className="ti ti-pencil" style={{ fontSize: 10 }}></i>
                          </button>
                        )}
                      </td>
                      <td>
<div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <button className="btn sm" onClick={() => abrirEditPagador(insc)}
                            title="Editar pagador/titular" style={{ padding: '5px 8px', color: '#0369a1', borderColor: '#bae6fd', background: '#f0f9ff' }}>
                            <i className="ti ti-user-edit"></i>
                          </button>
                          <button className="btn sm" onClick={() => abrirEditAsist(insc)}
                            title="Editar asistentes" style={{ padding: '5px 8px', color: '#7c3aed', borderColor: '#ddd6fe', background: '#faf5ff' }}>
                            <i className="ti ti-users"></i>
                          </button>
                          {!insc.pagado && (
                            <button className="btn sm primary" onClick={() => { setModalPago(insc); setFechaPago(new Date().toISOString().split('T')[0]) }}
                              title="Registrar pago" style={{ padding: '5px 8px' }}>
                              <i className="ti ti-cash"></i>
                            </button>
                          )}
                          {insc.pagado && (
                            <button type="button" className="btn sm" onClick={() => { setEditandoFecha(insc.id_inscripcion); setFechaTemp(insc.fecha_pago || '') }}
                              title="Editar fecha" style={{ padding: '5px 8px', color: '#16a34a', borderColor: '#a7f3d0', background: '#f0fdf4' }}>
                              <i className="ti ti-calendar-edit"></i>
                            </button>
                          )}
                          <button type="button" className="btn sm" onClick={() => anularInscripcion(insc)} title="Anular (ocultar del listado)"
                            style={{ padding: '5px 8px', color: '#92400e', borderColor: '#fde68a', background: '#fffbeb' }}>
                            <i className="ti ti-eye-off"></i>
                          </button>
                          {!insc.pagado && (
                            <button className="btn sm danger" onClick={() => eliminarInscripcion(insc)} title="Eliminar" style={{ padding: '5px 8px' }}>
                              <i className="ti ti-trash"></i>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          </>
        )
        })()}
      </div>

      {/* Anulados */}
      {inscripcionesAnuladas.length > 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
            onClick={() => setMostrarAnulados(!mostrarAnulados)}>
            <div className="card-title" style={{ marginBottom: 0, color: '#92400e' }}>
              <i className={`ti ti-chevron-${mostrarAnulados ? 'down' : 'right'}`} style={{ marginRight: 6 }}></i>
              <i className="ti ti-eye-off"></i>Anulados ({inscripcionesAnuladas.length})
            </div>
          </div>
          {mostrarAnulados && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
              {inscripcionesAnuladas.map(insc => (
                <div key={insc.id_inscripcion} style={{ background: '#fffbeb', border: '0.5px solid #fde68a', borderRadius: 8, padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, textDecoration: 'line-through', color: '#92400e' }}>
                      {nombrePagador(insc)} {insc.num_referencia && <span style={{ fontFamily: 'monospace' }}>#{insc.num_referencia}</span>}
                    </div>
                    <div style={{ fontSize: 11, color: '#78716c', fontStyle: 'italic' }}>Motivo: {insc.motivo_anulacion || 'Sin especificar'}</div>
                  </div>
                  <button type="button" className="btn sm" onClick={() => reactivarInscripcion(insc)}
                    style={{ color: '#16a34a', borderColor: '#a7f3d0', background: '#f0fdf4' }}>
                    <i className="ti ti-rotate"></i> Reactivar
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal editar pagador */}
      {modalEditPagador && (
        <div className="modal-bg open" onClick={e => e.target === e.currentTarget && setModalEditPagador(null)}>
          <div className="modal" style={{ width: 'min(460px,95vw)' }}>
            <div className="modal-header">
              <h2><i className="ti ti-user-edit" style={{marginRight:8,color:'#0369a1'}}></i>Editar pagador</h2>
              <button className="modal-close" onClick={() => setModalEditPagador(null)}>&times;</button>
            </div>
            <div style={{ background: '#f8fafc', border: '0.5px solid #e2e8f0', borderRadius: 8, padding: '10px 14px', marginBottom: 14 }}>
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 2 }}>Pagador actual</div>
              <div style={{ fontWeight: 600 }}>{nombrePagador(modalEditPagador)}</div>
              {modalEditPagador.num_referencia && (
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>N referencia: <strong>{modalEditPagador.num_referencia}</strong> (se mantiene igual)</div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              {['socio', 'externo'].map(t => (
                <button key={t} type="button" onClick={() => { setTipoPagadorEdit(t); setPagadorSelEdit(null); setBusquedaPagadorEdit(''); setNombrePagadorExternoEdit('') }}
                  style={{ flex: 1, padding: '6px', borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 600,
                    border: `1.5px solid ${tipoPagadorEdit === t ? '#1a5e3a' : '#e2e8f0'}`,
                    background: tipoPagadorEdit === t ? '#f0fdf4' : '#f8fafc',
                    color: tipoPagadorEdit === t ? '#1a5e3a' : '#64748b' }}>
                  {t === 'socio' ? 'Socio del club' : 'Apoderado / Externo'}
                </button>
              ))}
            </div>

            {tipoPagadorEdit === 'socio' ? (
              <div style={{ position: 'relative', marginBottom: 16 }}>
                {pagadorSelEdit ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#eff6ff', border: '1.5px solid #1a5e3a', borderRadius: 8, padding: '8px 12px' }}>
                    <span style={{ flex: 1, fontWeight: 600 }}>{pagadorSelEdit.nombre_comp}</span>
                    <button onClick={() => { setPagadorSelEdit(null); setBusquedaPagadorEdit('') }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626' }}>
                      <i className="ti ti-x"></i>
                    </button>
                  </div>
                ) : (
                  <>
                    <input value={busquedaPagadorEdit} onChange={e => setBusquedaPagadorEdit(e.target.value)} placeholder="Buscar nuevo socio pagador..." />
                    {resultadosPagadorEdit.length > 0 && (
                      <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 8, zIndex: 10, boxShadow: '0 4px 12px rgba(0,0,0,.1)', maxHeight: 200, overflowY: 'auto' }}>
                        {resultadosPagadorEdit.map(p => (
                          <div key={p.id_caif} onClick={() => { setPagadorSelEdit(p); setBusquedaPagadorEdit(''); setResultadosPagadorEdit([]) }}
                            style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '0.5px solid #f1f5f9' }} className="hoverable">
                            <div style={{ fontWeight: 500 }}>{p.nombre_comp}</div>
                            <div style={{ fontSize: 11, color: '#64748b' }}>{p.atleta}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div style={{ marginBottom: 16 }}>
                <input value={nombrePagadorExternoEdit} onChange={e => setNombrePagadorExternoEdit(e.target.value)}
                  placeholder="Nombre del apoderado o persona que paga..." />
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setModalEditPagador(null)}>Cancelar</button>
              <button className="btn primary" onClick={guardarPagadorEdit}
                disabled={savingPagadorEdit || (tipoPagadorEdit === 'socio' ? !pagadorSelEdit : !nombrePagadorExternoEdit.trim())}
                style={{ background: '#0369a1', borderColor: '#0369a1' }}>
                {savingPagadorEdit ? <><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }}></div>Guardando...</> : <><i className="ti ti-check"></i>Guardar cambio</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal editar asistentes */}
      {modalEditAsist && (
        <div className="modal-bg open" onClick={e => e.target === e.currentTarget && setModalEditAsist(null)}>
          <div className="modal" style={{ width: 'min(520px,95vw)' }}>
            <div className="modal-header">
              <h2><i className="ti ti-users" style={{marginRight:8,color:'#7c3aed'}}></i>Editar asistentes</h2>
              <button className="modal-close" onClick={() => setModalEditAsist(null)}>&times;</button>
            </div>
            <div style={{ background: '#f8fafc', border: '0.5px solid #e2e8f0', borderRadius: 8, padding: '10px 14px', marginBottom: 14 }}>
              <div style={{ fontWeight: 600 }}>{nombrePagador(modalEditAsist)}</div>
              <div style={{ fontSize: 12, color: '#64748b' }}>Pagador</div>
            </div>

            {/* Lista actual */}
            {asistEditando.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {asistEditando.map(a => (
                  <div key={a.id_temp} style={{ display: 'flex', alignItems: 'center', gap: 6, background: a.tipo === 'socio' ? '#f0fdf4' : '#eff6ff', border: `0.5px solid ${a.tipo === 'socio' ? '#a7f3d0' : '#bfdbfe'}`, borderRadius: 6, padding: '4px 10px', fontSize: 12 }}>
                    <i className={`ti ${a.tipo === 'socio' ? 'ti-user' : 'ti-user-question'}`} style={{ fontSize: 11, color: a.tipo === 'socio' ? '#16a34a' : '#1d4ed8' }}></i>
                    <span style={{ fontWeight: 500 }}>{a.nombre}</span>
                    <span style={{ fontSize: 9, color: '#94a3b8' }}>({a.tipoPersona === 'nino' ? 'N' : 'A'})</span>
                    {a.tipo === 'externo' && hayPrecioSocio && preciosDistintos && (
                      <button type="button" title="Cambiar entre precio de socio y de externo"
                        onClick={() => setAsistEditando(prev => prev.map(x => x.id_temp === a.id_temp ? { ...x, precioSocio: !x.precioSocio } : x))}
                        style={{ fontSize: 9, fontWeight: 600, color: '#7c3aed', background: '#faf5ff', border: '0.5px solid #ddd6fe', borderRadius: 4, padding: '1px 5px', cursor: 'pointer', fontFamily: 'inherit' }}>
                        {a.precioSocio ? 'precio socio' : 'precio externo'}
                      </button>
                    )}
                    <button onClick={() => quitarAsistEdit(a.id_temp)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', padding: 0 }}>
                      <i className="ti ti-x" style={{ fontSize: 11 }}></i>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Agregar nuevo asistente */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              {['socio', 'externo'].map(t => (
                <button key={t} type="button" onClick={() => { setTipoEditAsist(t); setBusquedaEditAsist(''); setNombreExternoEdit('') }}
                  style={{ padding: '5px 12px', borderRadius: 6, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, border: `1.5px solid ${tipoEditAsist === t ? '#1a5e3a' : '#e2e8f0'}`, background: tipoEditAsist === t ? '#f0fdf4' : '#f8fafc', color: tipoEditAsist === t ? '#1a5e3a' : '#64748b' }}>
                  {t === 'socio' ? 'Socio' : 'Externo'}
                </button>
              ))}
            </div>

            {tipoEditAsist === 'socio' && (
              <div style={{ position: 'relative', marginBottom: 12 }}>
                <input value={busquedaEditAsist} onChange={e => setBusquedaEditAsist(e.target.value)} placeholder="Buscar socio..." />
                {resultadosEditAsist.length > 0 && (
                  <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '0.5px solid #e2e8f0', borderRadius: 8, zIndex: 10, boxShadow: '0 4px 12px rgba(0,0,0,.1)', maxHeight: 180, overflowY: 'auto' }}>
                    {resultadosEditAsist.map(p => (
                      <div key={p.id_caif} onClick={() => agregarSocioEdit(p)} style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '0.5px solid #f1f5f9' }} className="hoverable">
                        <div style={{ fontWeight: 500 }}>{p.nombre_comp}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tipoEditAsist === 'externo' && (
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <select value={tipoExternoEdit} onChange={e => setTipoExternoEdit(e.target.value)} style={{ width: 100 }}>
                  <option value="adulto">Adulto</option>
                  <option value="nino">Nino</option>
                </select>
                <input value={nombreExternoEdit} onChange={e => setNombreExternoEdit(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && agregarExternoEdit()}
                  placeholder="Nombre del asistente..." style={{ flex: 1 }} />
                <button className="btn" onClick={agregarExternoEdit} disabled={!nombreExternoEdit.trim()}>
                  <i className="ti ti-plus"></i>
                </button>
              </div>
            )}
            {tipoEditAsist === 'externo' && hayPrecioSocio && preciosDistintos && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '-4px 0 12px', fontSize: 12, color: '#475569', cursor: 'pointer' }}>
                <input type="checkbox" checked={externoPrecioSocioEdit} onChange={e => setExternoPrecioSocioEdit(e.target.checked)} style={{ width: 'auto' }} />
                Precio de socio ({formatMoney(montoSocio)}) en vez de externo ({formatMoney(montoExterno)}), autorizado por la presidenta
              </label>
            )}

            {actividad.monto_default && (
              <div style={{ background: '#f0fdf4', border: '0.5px solid #a7f3d0', borderRadius: 8, padding: '10px 14px', marginBottom: 12, display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: '#64748b' }}>Nuevo monto ({detalleMonto(asistEditando)})</span>
                <span style={{ fontWeight: 700, color: '#16a34a' }}>{formatMoney(sumarMonto(asistEditando))}</span>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setModalEditAsist(null)}>Cancelar</button>
              <button className="btn primary" onClick={guardarEditAsist} disabled={savingEditAsist || asistEditando.length === 0}>
                {savingEditAsist ? <><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }}></div>Guardando...</> : <><i className="ti ti-check"></i>Guardar cambios</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal pago */}
      {modalPago && (
        <div className="modal-bg open" onClick={e => e.target === e.currentTarget && setModalPago(null)}>
          <div className="modal">
            <div className="modal-header">
              <h2>Registrar pago</h2>
              <button className="modal-close" onClick={() => setModalPago(null)}>&times;</button>
            </div>
            <div style={{ background: '#f0fdf4', border: '0.5px solid #a7f3d0', borderRadius: 8, padding: '10px 14px', marginBottom: 16 }}>
              <div style={{ fontWeight: 600 }}>{nombrePagador(modalPago)}</div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{actividad.nombre} · {formatMoney(modalPago.monto)}</div>
            </div>
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label>Fecha de pago</label>
              <input type="date" value={fechaPago} onChange={e => setFechaPago(e.target.value)} />
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setModalPago(null)}>Cancelar</button>
              <button className="btn primary" onClick={() => registrarPago(modalPago)} disabled={savingPago}>
                {savingPago ? <><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }}></div>Registrando...</> : <><i className="ti ti-check"></i>Confirmar pago</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
