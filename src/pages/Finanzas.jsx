import { useState, useEffect, useCallback } from 'react'
import { finListar, finGuardar, finBorrar } from '../lib/finanzas'
import { formatMoney, fmtFechaDMA, MESES } from '../lib/helpers'

const CATS_GASTO = ['Casa', 'Alimentaci\u00f3n', 'Transporte', 'Salud', 'Roberto', 'Educaci\u00f3n', 'Ocio', 'Cuentas', 'Otros']
const CATS_INGRESO = ['Sueldo', 'Reembolso', 'Otros']
const ESTADOS = { ingreso: ['recibido', 'esperado'], gasto: ['pagado', 'pendiente'], carolina: ['pendiente', 'liquidado'] }
const ESTADO_LABEL = { recibido: 'Recibido', esperado: 'Por recibir', pagado: 'Pagado', pendiente: 'Por pagar', liquidado: 'Liquidado' }
const etiquetaEstado = (tipo, estado) => (tipo === 'carolina' && estado === 'pendiente') ? 'Pendiente' : (ESTADO_LABEL[estado] || estado || '')
const siguienteEstado = (tipo, estado) => { const a = ESTADOS[tipo]; return a[(a.indexOf(estado) + 1) % a.length] }

const hoyISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
const num = s => Number(String(s || '').replace(/[^0-9]/g, '')) || 0
const fmtNum = n => n ? Math.round(n).toLocaleString('es-CL') : ''
const suma = (lista, fn) => lista.reduce((a, x) => a + fn(x), 0)
const COL = { ok: '#16a34a', mal: '#dc2626', warn: '#d97706', mut: '#64748b' }

// ---------------------------------------------------------------- formulario
function FormMov({ tipo, fila, fechaDef, onClose, onSave }) {
  const [fecha, setFecha] = useState(fila ? String(fila.fecha).slice(0, 10) : fechaDef)
  const [categoria, setCategoria] = useState(fila ? (fila.categoria || '') : '')
  const [descripcion, setDescripcion] = useState(fila ? (fila.descripcion || '') : '')
  const [monto, setMonto] = useState(fila ? fmtNum(Math.abs(fila.monto)) : '')
  const [estado, setEstado] = useState(fila ? (fila.estado || ESTADOS[tipo][0]) : ESTADOS[tipo][0])
  const [recurrente, setRecurrente] = useState(fila ? !!fila.recurrente : false)
  const [sentido, setSentido] = useState(fila && fila.monto < 0 ? 'le_debo' : 'me_debe')
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  const titulo = (fila ? 'Editar ' : 'Nuevo ') + (tipo === 'ingreso' ? 'ingreso' : tipo === 'gasto' ? 'gasto' : 'movimiento con Carolina')

  async function guardar() {
    const m = num(monto)
    if (!fecha) { setErr('Ingresa la fecha.'); return }
    if (!m) { setErr('Ingresa el monto.'); return }
    setSaving(true); setErr('')
    try {
      await onSave({
        id: fila ? fila.id : undefined, fecha, tipo,
        categoria: categoria.trim(), descripcion: descripcion.trim(),
        monto: tipo === 'carolina' && sentido === 'le_debo' ? -m : m,
        estado, recurrente: tipo !== 'carolina' && recurrente,
      })
      onClose()
    } catch (e) { setErr(e.message); setSaving(false) }
  }

  const cats = tipo === 'ingreso' ? CATS_INGRESO : tipo === 'gasto' ? CATS_GASTO : ['Deuda', 'Gastos de Roberto', 'Casa', 'Otros']
  return (
    <div className="modal-bg open" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 'min(480px,95vw)' }}>
        <div className="modal-header">
          <h2>{titulo}</h2>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </div>
        {err && <div className="alert error" style={{ marginBottom: 12 }}>{err}</div>}
        <div className="form-grid">
          {tipo === 'carolina' && (
            <div className="form-group" style={{ gridColumn: '1 / -1' }}>
              <label>Qui&eacute;n debe</label>
              <select value={sentido} onChange={e => setSentido(e.target.value)}>
                <option value="me_debe">Carolina me debe</option>
                <option value="le_debo">Yo le debo a Carolina</option>
              </select>
            </div>
          )}
          <div className="form-group">
            <label>Fecha</label>
            <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} />
          </div>
          <div className="form-group">
            <label>Monto ($)</label>
            <input type="text" inputMode="numeric" value={monto} onChange={e => setMonto(fmtNum(num(e.target.value)))} placeholder="0" />
          </div>
          <div className="form-group">
            <label>Categor&iacute;a</label>
            <input type="text" list="fin-cats" value={categoria} onChange={e => setCategoria(e.target.value)} placeholder="Elige o escribe" />
            <datalist id="fin-cats">{cats.map(c => <option key={c} value={c} />)}</datalist>
          </div>
          <div className="form-group">
            <label>Estado</label>
            <select value={estado} onChange={e => setEstado(e.target.value)}>
              {ESTADOS[tipo].map(s => <option key={s} value={s}>{etiquetaEstado(tipo, s)}</option>)}
            </select>
          </div>
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label>Detalle</label>
            <input type="text" value={descripcion} onChange={e => setDescripcion(e.target.value)} placeholder="Ej: Vive F&uacute;tbol, supermercado..." />
          </div>
          {tipo !== 'carolina' && (
            <label style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" checked={recurrente} onChange={e => setRecurrente(e.target.checked)} />
              Se repite todos los meses
            </label>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={guardar} disabled={saving}>{saving ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- una fila de movimiento
function FilaMov({ f, onEstado, onEditar, onBorrar, signed }) {
  const m = Number(f.monto)
  const color = f.tipo === 'ingreso' ? COL.ok : f.tipo === 'gasto' ? COL.mal : (m >= 0 ? COL.ok : COL.mal)
  const pendiente = f.estado === 'esperado' || f.estado === 'pendiente'
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 0', borderBottom: '0.5px solid #e2e8f0', opacity: f.estado === 'liquidado' ? 0.55 : 1 }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 14, fontWeight: 500, overflowWrap: 'anywhere' }}>{f.descripcion || f.categoria || 'Sin detalle'}</div>
        <div style={{ fontSize: 12, color: COL.mut }}>{fmtFechaDMA(f.fecha)}{f.categoria && f.descripcion ? ' \u00b7 ' + f.categoria : ''}{f.recurrente ? ' \u00b7 mensual' : ''}</div>
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontWeight: 600, color, fontVariantNumeric: 'tabular-nums' }}>
          {signed ? (m < 0 ? '\u2212' : '+') : (f.tipo === 'gasto' ? '\u2212' : '+')}{formatMoney(Math.abs(m))}
        </div>
        <button onClick={() => onEstado(f)} title="Cambiar estado" style={{
          marginTop: 3, fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
          border: '0.5px solid ' + (pendiente ? '#fde68a' : '#a7f3d0'), background: pendiente ? '#fffbeb' : '#f0fdf4', color: pendiente ? COL.warn : COL.ok
        }}>{etiquetaEstado(f.tipo, f.estado)}</button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 }}>
        <button className="btn sm" onClick={() => onEditar(f)} aria-label="Editar"><i className="ti ti-pencil"></i></button>
        <button className="btn sm" onClick={() => onBorrar(f)} aria-label="Eliminar"><i className="ti ti-trash"></i></button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- calculadora: pagar o descontar de la deuda
function CalcPagar({ filas, onRegistrar }) {
  const pend = filas.filter(f => f.tipo === 'carolina' && f.estado !== 'liquidado')
  const deuda = Math.max(0, suma(pend.filter(f => f.categoria === 'Deuda'), f => Number(f.monto)))
  const otros = suma(pend.filter(f => f.categoria !== 'Deuda'), f => Number(f.monto)) // + = ella me debe
  const esperados = filas.filter(f => f.tipo === 'ingreso' && f.estado === 'esperado' && f.categoria === 'Reembolso')
  const [aporte, setAporte] = useState('230.000')
  const [incluir, setIncluir] = useState(true)
  const [desc, setDesc] = useState('')

  const neto = Math.round(-otros) + (incluir ? num(aporte) : 0) // + = yo le debo a ella
  const maxDesc = Math.max(0, Math.min(neto, deuda))
  const d = Math.min(num(desc), maxDesc)
  const transferir = Math.max(0, neto - d)
  const nuevaDeuda = deuda - d
  let meses = null, fin = null
  if (d > 0 && nuevaDeuda > 0) {
    meses = Math.ceil(nuevaDeuda / d)
    const f = new Date(); f.setMonth(f.getMonth() + meses)
    fin = MESES[f.getMonth()] + ' ' + f.getFullYear()
  }
  const fila = (txt, val, color, grande) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', fontSize: grande ? 15 : 13, fontWeight: grande ? 700 : 400 }}>
      <span>{txt}</span><span style={{ color: color || 'inherit', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{val}</span>
    </div>
  )

  return (
    <div className="card">
      <div className="card-title"><i className="ti ti-calculator"></i>Pagar a Carolina o bajar su deuda</div>
      <div style={{ borderBottom: '0.5px solid #e2e8f0', marginBottom: 8, paddingBottom: 8 }}>
        {fila('Deuda de Carolina hoy', formatMoney(deuda))}
        {otros < 0 && fila('Gastos que le debo (de la cuenta)', formatMoney(-otros), COL.mal)}
        {otros > 0 && fila('Gastos que ella me debe (de la cuenta)', formatMoney(otros), COL.ok)}
      </div>
      <div className="form-grid">
        <div className="form-group">
          <label>Aporte mensual para la casa ($)</label>
          <input type="text" inputMode="numeric" value={aporte} onChange={e => setAporte(fmtNum(num(e.target.value)))} />
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, alignSelf: 'end', paddingBottom: 8 }}>
          <input type="checkbox" checked={incluir} onChange={e => setIncluir(e.target.checked)} />
          Incluirlo en lo que le debo
        </label>
        <div className="form-group" style={{ gridColumn: '1 / -1' }}>
          <label>Monto que descuento de su deuda ($, hasta {formatMoney(maxDesc)})</label>
          <input type="text" inputMode="numeric" value={desc} onChange={e => setDesc(fmtNum(Math.min(num(e.target.value), maxDesc)))} placeholder="0" />
          <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
            <button className="btn sm" onClick={() => setDesc('')}>Nada</button>
            <button className="btn sm" onClick={() => setDesc(fmtNum(Math.round(maxDesc / 2)))}>La mitad</button>
            <button className="btn sm" onClick={() => setDesc(fmtNum(maxDesc))}>Todo lo posible</button>
          </div>
        </div>
      </div>
      <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px' }}>
        {fila('Total que le debo', formatMoney(Math.max(0, neto)))}
        {fila('Descuento de su deuda', '\u2212' + formatMoney(d), COL.ok)}
        {fila('Debo transferirle', formatMoney(transferir), COL.mal, true)}
        {fila('Nueva deuda de Carolina', formatMoney(nuevaDeuda), COL.ok, true)}
        {neto < 0 && <div style={{ fontSize: 12, color: COL.ok, marginTop: 4 }}>Con estos montos Carolina te debe {formatMoney(-neto)} en gastos, adem&aacute;s de su deuda.</div>}
        {meses !== null && <div style={{ fontSize: 12, color: COL.mut, marginTop: 6 }}>Si descuentas {formatMoney(d)} todos los meses, la deuda llega a $0 en {meses} {meses === 1 ? 'mes' : 'meses'} ({fin}).</div>}
      </div>
      {esperados.length > 0 && (
        <p style={{ fontSize: 12, color: COL.mut, margin: '10px 0 0' }}>
          {esperados.map(e => formatMoney(e.monto) + ' (' + fmtFechaDMA(e.fecha) + ')').join(' y ')} de reembolso dental es plata tuya: no cuenta en este c&aacute;lculo ni baja la deuda.
        </p>
      )}
      <div style={{ marginTop: 12 }}>
        <button className="btn primary" disabled={d <= 0} onClick={() => onRegistrar(d)}>
          <i className="ti ti-device-floppy"></i>Registrar descuento en la deuda
        </button>
        <p style={{ fontSize: 11, color: COL.mut, margin: '6px 0 0' }}>Agrega un abono a la cuenta con Carolina. Despu&eacute;s marca como liquidados los movimientos que ya pagaste.</p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- calculadora: repartir gastos
const DE = [
  ['yo', 'Es m\u00edo'], ['car', 'Es de Carolina'], ['rob', 'Es de Roberto (mitad y mitad)'], ['med', 'Compartido a medias'],
  ['inv_car', 'Invitado: lo cubre Carolina'], ['inv_yo', 'Invitado: lo cubro yo'], ['inv_med', 'Invitado: a medias'],
]
function partes(m, de) {
  const mitad = Math.round(m / 2)
  if (de === 'yo' || de === 'inv_yo') return [m, 0]
  if (de === 'car' || de === 'inv_car') return [0, m]
  return [mitad, m - mitad]
}

function CalcReparto({ onRegistrar }) {
  const vacia = () => ({ desc: '', monto: '', de: 'rob', pago: 'yo' })
  const [rows, setRows] = useState([vacia()])
  const cambiar = (i, campo, v) => setRows(rs => rs.map((r, k) => k === i ? { ...r, [campo]: v } : r))
  const validas = rows.filter(r => num(r.monto) > 0)
  let neto = 0, miParte = 0, suyaParte = 0, total = 0
  validas.forEach(r => {
    const m = num(r.monto); const [yo, car] = partes(m, r.de)
    total += m; miParte += yo; suyaParte += car
    neto += r.pago === 'yo' ? car : -yo // + = Carolina me debe
  })
  return (
    <div className="card">
      <div className="card-title"><i className="ti ti-receipt"></i>Repartir gastos (cada uno lo suyo + mitad de Roberto)</div>
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', padding: '8px 0', borderBottom: '0.5px solid #e2e8f0' }}>
          <input type="text" value={r.desc} onChange={e => cambiar(i, 'desc', e.target.value)} placeholder="Gasto" aria-label="Gasto"
            style={{ flex: '1 1 130px', minWidth: 0, padding: '7px 9px', border: '1px solid #e2e8f0', borderRadius: 8, fontFamily: 'inherit' }} />
          <input type="text" inputMode="numeric" value={r.monto} onChange={e => cambiar(i, 'monto', fmtNum(num(e.target.value)))} placeholder="$ monto" aria-label="Monto"
            style={{ flex: '0 1 100px', minWidth: 0, padding: '7px 9px', border: '1px solid #e2e8f0', borderRadius: 8, fontFamily: 'inherit' }} />
          <select value={r.de} onChange={e => cambiar(i, 'de', e.target.value)} aria-label="De qui&eacute;n es"
            style={{ flex: '1 1 150px', minWidth: 0, padding: '7px 9px', border: '1px solid #e2e8f0', borderRadius: 8, fontFamily: 'inherit' }}>
            {DE.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
          <select value={r.pago} onChange={e => cambiar(i, 'pago', e.target.value)} aria-label="Qui&eacute;n pag&oacute;"
            style={{ flex: '0 1 110px', minWidth: 0, padding: '7px 9px', border: '1px solid #e2e8f0', borderRadius: 8, fontFamily: 'inherit' }}>
            <option value="yo">Pagu&eacute; yo</option>
            <option value="car">Pag&oacute; ella</option>
          </select>
          <button className="btn sm" onClick={() => setRows(rs => rs.length > 1 ? rs.filter((_, k) => k !== i) : [vacia()])} aria-label="Quitar"><i className="ti ti-x"></i></button>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, margin: '10px 0', flexWrap: 'wrap' }}>
        <button className="btn sm" onClick={() => setRows(rs => [...rs, vacia()])}><i className="ti ti-plus"></i>Agregar gasto</button>
        <button className="btn sm" onClick={() => setRows([vacia()])}>Limpiar</button>
      </div>
      <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px', fontSize: 13 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Total gastado</span><b>{formatMoney(total)}</b></div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Mi parte</span><b>{formatMoney(miParte)}</b></div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Parte de Carolina</span><b>{formatMoney(suyaParte)}</b></div>
        <div style={{ borderTop: '0.5px solid #e2e8f0', marginTop: 6, paddingTop: 6, fontSize: 15, fontWeight: 700, color: neto === 0 ? 'inherit' : neto > 0 ? COL.ok : COL.mal }}>
          {neto === 0 ? 'Quedan a mano' : neto > 0 ? 'Carolina me debe ' + formatMoney(neto) : 'Yo le debo a Carolina ' + formatMoney(-neto)}
        </div>
      </div>
      <button className="btn" style={{ marginTop: 10 }} disabled={neto === 0} onClick={() => onRegistrar(neto, validas.length)}>
        <i className="ti ti-device-floppy"></i>Registrar en la cuenta con Carolina
      </button>
    </div>
  )
}

// ---------------------------------------------------------------- pagina
export default function Finanzas() {
  const hoy = new Date()
  const [filas, setFilas] = useState([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('mes')
  const [anio, setAnio] = useState(hoy.getFullYear())
  const [mes, setMes] = useState(hoy.getMonth())
  const [alert, setAlert] = useState(null)
  const [modal, setModal] = useState(null) // { tipo, fila }
  const [verLiquidados, setVerLiquidados] = useState(false)
  const [copiando, setCopiando] = useState(false)

  const avisar = (type, msg) => { setAlert({ type, msg }); setTimeout(() => setAlert(null), 6000) }
  const cargar = useCallback(async () => {
    try { setFilas((await finListar()) || []) }
    catch (e) { setAlert({ type: 'error', msg: 'No se pudo cargar: ' + e.message + ' (\u00bfejecutaste supabase_finanzas.sql?)' }) }
    setLoading(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])

  async function guardar(fila) { await finGuardar(fila); await cargar() }
  async function cambiarEstado(f) {
    try { await guardar({ ...f, fecha: String(f.fecha).slice(0, 10), estado: siguienteEstado(f.tipo, f.estado) }) }
    catch (e) { avisar('error', e.message) }
  }
  async function borrar(f) {
    if (!confirm('Eliminar "' + (f.descripcion || f.categoria || 'este movimiento') + '"?')) return
    try { await finBorrar(f.id); await cargar() } catch (e) { avisar('error', e.message) }
  }
  function mover(d) {
    let m = mes + d, a = anio
    if (m < 0) { m = 11; a-- } else if (m > 11) { m = 0; a++ }
    setMes(m); setAnio(a)
  }

  // ---- mes seleccionado
  const pref = anio + '-' + String(mes + 1).padStart(2, '0')
  const delMes = filas.filter(f => f.tipo !== 'carolina' && String(f.fecha).startsWith(pref)).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
  const ingresos = delMes.filter(f => f.tipo === 'ingreso')
  const gastos = delMes.filter(f => f.tipo === 'gasto')
  const ingRec = suma(ingresos.filter(f => f.estado !== 'esperado'), f => Number(f.monto))
  const ingEsp = suma(ingresos.filter(f => f.estado === 'esperado'), f => Number(f.monto))
  const gasPag = suma(gastos.filter(f => f.estado !== 'pendiente'), f => Number(f.monto))
  const gasPen = suma(gastos.filter(f => f.estado === 'pendiente'), f => Number(f.monto))
  const porCat = {}
  gastos.forEach(g => { const c = g.categoria || 'Sin categor\u00eda'; porCat[c] = (porCat[c] || 0) + Number(g.monto) })
  const catsOrden = Object.entries(porCat).sort((a, b) => b[1] - a[1])
  const maxCat = catsOrden.length ? catsOrden[0][1] : 1
  const fechaDef = (anio === hoy.getFullYear() && mes === hoy.getMonth()) ? hoyISO() : pref + '-01'

  async function copiarRecurrentes() {
    const pm = mes === 0 ? 11 : mes - 1, pa = mes === 0 ? anio - 1 : anio
    const prefAnt = pa + '-' + String(pm + 1).padStart(2, '0')
    const base = filas.filter(f => f.tipo !== 'carolina' && f.recurrente && String(f.fecha).startsWith(prefAnt))
    const nuevas = base.filter(b => !delMes.some(a => a.tipo === b.tipo && (a.categoria || '') === (b.categoria || '') && (a.descripcion || '') === (b.descripcion || '')))
    if (nuevas.length === 0) { avisar('success', base.length ? 'Los movimientos mensuales ya estaban copiados.' : 'El mes anterior no tiene movimientos marcados como mensuales.'); return }
    setCopiando(true)
    try {
      const dias = new Date(anio, mes + 1, 0).getDate()
      for (const b of nuevas) {
        const dia = Math.min(Number(String(b.fecha).slice(8, 10)) || 1, dias)
        await finGuardar({ fecha: pref + '-' + String(dia).padStart(2, '0'), tipo: b.tipo, categoria: b.categoria, descripcion: b.descripcion, monto: b.monto, estado: b.tipo === 'ingreso' ? 'esperado' : 'pendiente', recurrente: true })
      }
      await cargar(); avisar('success', 'Se copiaron ' + nuevas.length + ' movimientos del mes anterior.')
    } catch (e) { avisar('error', e.message) }
    setCopiando(false)
  }

  // ---- cuenta con Carolina
  const carolina = filas.filter(f => f.tipo === 'carolina')
  const carPend = carolina.filter(f => f.estado !== 'liquidado')
  const deuda = suma(carPend.filter(f => f.categoria === 'Deuda'), f => Number(f.monto))
  const otros = suma(carPend.filter(f => f.categoria !== 'Deuda'), f => Number(f.monto))
  const carVisibles = verLiquidados ? carolina : carPend
  const textoSaldo = v => v === 0 ? 'En cero' : v > 0 ? 'Carolina me debe' : 'Yo le debo'

  async function registrarDescuento(d) {
    try {
      await guardar({ fecha: hoyISO(), tipo: 'carolina', categoria: 'Deuda', descripcion: 'Descuento acordado de la deuda (compensado con lo que le debo)', monto: -d, estado: 'pendiente' })
      avisar('success', 'Descuento registrado en la deuda.')
    } catch (e) { avisar('error', e.message) }
  }
  async function registrarReparto(neto, n) {
    try {
      await guardar({ fecha: hoyISO(), tipo: 'carolina', categoria: 'Gastos de Roberto', descripcion: 'Reparto de gastos (' + n + ' \u00edtem' + (n === 1 ? '' : 's') + ')', monto: neto, estado: 'pendiente' })
      avisar('success', 'Agregado a la cuenta con Carolina.')
    } catch (e) { avisar('error', e.message) }
  }

  const pestana = (key, icon, label) => (
    <button key={key} onClick={() => setTab(key)} style={{
      background: tab === key ? '#1a5e3a' : '#fff', color: tab === key ? '#fff' : '#334155',
      border: '1px solid ' + (tab === key ? '#1a5e3a' : '#cbd5e1'), borderRadius: 999, padding: '7px 14px',
      cursor: 'pointer', fontSize: 13, fontFamily: 'inherit', display: 'flex', gap: 6, alignItems: 'center', whiteSpace: 'nowrap'
    }}><i className={'ti ' + icon}></i>{label}</button>
  )

  return (
    <div className="content">
      <div className="card-title" style={{ marginBottom: 12 }}><i className="ti ti-wallet"></i>Finanzas personales</div>
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginBottom: 14, paddingBottom: 2 }}>
        {pestana('mes', 'ti-calendar-month', 'Mes')}
        {pestana('carolina', 'ti-users', 'Cuenta con Carolina')}
        {pestana('calc', 'ti-calculator', 'Calculadora')}
      </div>
      {alert && <div className={'alert ' + alert.type} style={{ marginBottom: 12 }}>{alert.msg}</div>}
      {loading && <div className="card"><p style={{ color: COL.mut }}>Cargando...</p></div>}

      {!loading && tab === 'mes' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <button className="btn sm" onClick={() => mover(-1)} aria-label="Mes anterior"><i className="ti ti-chevron-left"></i></button>
            <div style={{ fontWeight: 600, fontSize: 16 }}>{MESES[mes]} {anio}</div>
            <button className="btn sm" onClick={() => mover(1)} aria-label="Mes siguiente"><i className="ti ti-chevron-right"></i></button>
          </div>
          <div className="kpi-grid">
            <div className="kpi green"><div className="kpi-label">Ingresos</div><div className="kpi-value" style={{ fontSize: 22 }}>{formatMoney(ingRec)}</div>{ingEsp > 0 && <div className="kpi-sub">+ {formatMoney(ingEsp)} por recibir</div>}</div>
            <div className="kpi red"><div className="kpi-label">Gastos</div><div className="kpi-value" style={{ fontSize: 22 }}>{formatMoney(gasPag)}</div>{gasPen > 0 && <div className="kpi-sub">+ {formatMoney(gasPen)} por pagar</div>}</div>
            <div className="kpi"><div className="kpi-label">Balance</div><div className="kpi-value" style={{ fontSize: 22, color: ingRec - gasPag >= 0 ? COL.ok : COL.mal }}>{formatMoney(ingRec - gasPag)}</div><div className="kpi-sub">Proyectado: {formatMoney(ingRec + ingEsp - gasPag - gasPen)}</div></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <button className="btn primary" onClick={() => setModal({ tipo: 'gasto', fila: null })}><i className="ti ti-minus"></i>Gasto</button>
            <button className="btn primary" onClick={() => setModal({ tipo: 'ingreso', fila: null })}><i className="ti ti-plus"></i>Ingreso</button>
            <button className="btn" onClick={copiarRecurrentes} disabled={copiando}><i className="ti ti-copy"></i>{copiando ? 'Copiando...' : 'Copiar mensuales del mes anterior'}</button>
          </div>
          <div className="card">
            <div className="card-title"><i className="ti ti-list"></i>Movimientos del mes</div>
            {delMes.length === 0 && <p style={{ color: COL.mut, fontSize: 13 }}>No hay movimientos en {MESES[mes]}. Agrega uno o copia los mensuales del mes anterior.</p>}
            {delMes.map(f => <FilaMov key={f.id} f={f} onEstado={cambiarEstado} onEditar={x => setModal({ tipo: x.tipo, fila: x })} onBorrar={borrar} />)}
          </div>
          {catsOrden.length > 0 && (
            <div className="card">
              <div className="card-title"><i className="ti ti-chart-bar"></i>Gastos por categor&iacute;a</div>
              {catsOrden.map(([c, v]) => (
                <div key={c} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 3 }}><span>{c}</span><b>{formatMoney(v)}</b></div>
                  <div style={{ height: 8, background: '#e2e8f0', borderRadius: 99 }}><div style={{ height: 8, width: Math.round(v * 100 / maxCat) + '%', background: '#1a5e3a', borderRadius: 99 }}></div></div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {!loading && tab === 'carolina' && (
        <>
          <div className="kpi-grid">
            <div className="kpi"><div className="kpi-label">Deuda de Carolina</div><div className="kpi-value" style={{ fontSize: 22, color: deuda > 0 ? COL.ok : 'inherit' }}>{formatMoney(Math.max(0, deuda))}</div><div className="kpi-sub">Capital pendiente</div></div>
            <div className="kpi"><div className="kpi-label">Otros pendientes</div><div className="kpi-value" style={{ fontSize: 22, color: otros === 0 ? 'inherit' : otros > 0 ? COL.ok : COL.mal }}>{formatMoney(Math.abs(otros))}</div><div className="kpi-sub">{textoSaldo(otros)}</div></div>
            <div className="kpi"><div className="kpi-label">Saldo neto</div><div className="kpi-value" style={{ fontSize: 22 }}>{formatMoney(Math.abs(deuda + otros))}</div><div className="kpi-sub">{textoSaldo(deuda + otros)}</div></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
            <button className="btn primary" onClick={() => setModal({ tipo: 'carolina', fila: null })}><i className="ti ti-plus"></i>Agregar movimiento</button>
            <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={verLiquidados} onChange={e => setVerLiquidados(e.target.checked)} />Ver liquidados
            </label>
          </div>
          <div className="card">
            <div className="card-title"><i className="ti ti-arrows-exchange"></i>Movimientos con Carolina</div>
            {carVisibles.length === 0 && <p style={{ color: COL.mut, fontSize: 13 }}>No hay movimientos pendientes.</p>}
            {carVisibles.map(f => <FilaMov key={f.id} f={f} signed onEstado={cambiarEstado} onEditar={x => setModal({ tipo: 'carolina', fila: x })} onBorrar={borrar} />)}
            <p style={{ fontSize: 11, color: COL.mut, margin: '10px 0 0' }}>Verde: Carolina me debe. Rojo: yo le debo. Toca el estado para marcar un movimiento como liquidado.</p>
          </div>
        </>
      )}

      {!loading && tab === 'calc' && (
        <>
          <CalcPagar filas={filas} onRegistrar={registrarDescuento} />
          <CalcReparto onRegistrar={registrarReparto} />
        </>
      )}

      {modal && <FormMov tipo={modal.tipo} fila={modal.fila} fechaDef={fechaDef} onClose={() => setModal(null)} onSave={guardar} />}
    </div>
  )
}
