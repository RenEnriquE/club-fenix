import React, { useState, useEffect, useCallback } from 'react'
import { finListar, finGuardar, finBorrar } from '../lib/finanzas'
import { formatMoney, fmtFechaDMA, MESES } from '../lib/helpers'

const CATS_GASTO = ['Casa', 'Alimentaci\u00f3n', 'Transporte', 'Salud', 'Roberto', 'Educaci\u00f3n', 'Ocio', 'Cuentas', 'Otros']
const CATS_INGRESO = ['Sueldo', 'Reembolso', 'Otros']
const ESTADOS = { ingreso: ['recibido', 'esperado'], gasto: ['pagado', 'pendiente'], cuenta: ['pendiente', 'liquidado'] }
const ESTADO_LABEL = { recibido: 'Recibido', esperado: 'Por recibir', pagado: 'Pagado', pendiente: 'Por pagar', liquidado: 'Liquidado' }
const etiquetaEstado = (tipo, estado) => (tipo === 'cuenta' && estado === 'pendiente') ? 'Pendiente' : (ESTADO_LABEL[estado] || estado || '')
const siguienteEstado = (tipo, estado) => { const a = ESTADOS[tipo]; return a[(a.indexOf(estado) + 1) % a.length] }

const hoyISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
const num = s => Number(String(s || '').replace(/[^0-9]/g, '')) || 0
const fmtNum = n => n ? Math.round(n).toLocaleString('es-CL') : ''
const suma = (lista, fn) => lista.reduce((a, x) => a + fn(x), 0)
// lo que gasto Carolina en sus invitados (lineas con categoria Invitados donde ella pago)
const gastoInvF = f => (f.tipo === 'cuenta' && f.categoria === 'Invitados' && Number(f.monto) <= 0) ? (f.total != null ? Number(f.total) : Math.abs(Number(f.monto))) : 0
const COL = { ok: '#16a34a', mal: '#dc2626', warn: '#d97706', mut: '#64748b' }

// ---------------------------------------------------------------- formulario
function FormMov({ tipo, fila, fechaDef, personaDef, catDef, pagoDef, personas, onClose, onSave }) {
  const esComp0 = !!(fila && fila.total !== null && fila.total !== undefined && Number(fila.monto) !== 0)
  const [fecha, setFecha] = useState(fila ? String(fila.fecha).slice(0, 10) : fechaDef)
  const [categoria, setCategoria] = useState(fila ? (fila.categoria || '') : (catDef || (tipo === 'cuenta' && personaDef === 'Carolina' ? 'Gastos de Roberto' : '')))
  const [descripcion, setDescripcion] = useState(fila ? (fila.descripcion || '') : '')
  const [monto, setMonto] = useState(fila && !esComp0 ? fmtNum(Math.abs(fila.monto)) : '')
  const [estado, setEstado] = useState(fila ? (fila.estado || ESTADOS[tipo][0]) : ESTADOS[tipo][0])
  const [recurrente, setRecurrente] = useState(fila ? !!fila.recurrente : false)
  const [sentido, setSentido] = useState(fila && fila.monto < 0 ? 'le_debo' : 'me_debe')
  const [comp, setComp] = useState(tipo === 'cuenta' ? (fila ? esComp0 : true) : false) // gasto compartido mitad y mitad
  const [pago, setPago] = useState(fila ? (fila.monto < 0 ? 'car' : 'yo') : (pagoDef || 'yo'))
  const [grupo, setGrupo] = useState(false) // salida en grupo: total entre N personas, con Roberto
  const [npers, setNpers] = useState('4')
  const [total, setTotal] = useState(esComp0 ? fmtNum(fila.total) : '')
  const [persona, setPersona] = useState(fila ? (fila.persona || 'Carolina') : (personaDef || ''))
  const nom = persona.trim() || 'la persona'
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  const titulo = (fila ? 'Editar ' : 'Nuevo ') + (tipo === 'ingreso' ? 'ingreso' : tipo === 'gasto' ? 'gasto' : comp || grupo ? 'gasto compartido' : 'movimiento con ' + nom)
  const mitad = Math.round(num(total) / 2)
  const nP = Math.max(1, num(npers))
  const parteG = Math.round(num(total) * 1.5 / nP) // mi parte + la mitad de la de Roberto

  async function guardar() {
    const esComp = tipo === 'cuenta' && (comp || grupo)
    const m = esComp ? num(total) : num(monto)
    if (tipo === 'cuenta' && !persona.trim()) { setErr('Escribe el nombre de la persona.'); return }
    if (!fecha) { setErr('Ingresa la fecha.'); return }
    if (!m) { setErr(esComp ? 'Ingresa el total del gasto.' : 'Ingresa el monto.'); return }
    setSaving(true); setErr('')
    try {
      let montoFinal = m, totalFinal = null
      if (tipo === 'cuenta') {
        if (esComp && grupo) { montoFinal = pago === 'yo' ? parteG : -parteG; totalFinal = null }
        else if (esComp) { montoFinal = pago === 'yo' ? mitad : -mitad; totalFinal = m }
        else if (sentido === 'le_debo') montoFinal = -m
      }
      await onSave({
        id: fila ? fila.id : undefined, fecha, tipo,
        categoria: categoria.trim(), descripcion: descripcion.trim() + (tipo === 'cuenta' && grupo ? ' (total ' + formatMoney(m) + ' entre ' + nP + ', mi parte + mitad de Roberto)' : ''),
        monto: montoFinal, total: totalFinal, persona: tipo === 'cuenta' ? persona.trim() : '',
        estado, recurrente: tipo !== 'cuenta' && recurrente,
      })
      onClose()
    } catch (e) { setErr(e.message); setSaving(false) }
  }

  const cats = tipo === 'ingreso' ? CATS_INGRESO : tipo === 'gasto' ? CATS_GASTO : ['Pr\u00e9stamo', 'Gastos de Roberto', 'Invitados', 'Salida', 'Deuda', 'Casa', 'Otros']
  const full = { gridColumn: '1 / -1' }
  return (
    <div className="modal-bg open" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 'min(480px,95vw)' }}>
        <div className="modal-header">
          <h2>{titulo}</h2>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </div>
        {err && <div className="alert error" style={{ marginBottom: 12 }}>{err}</div>}
        <div className="form-grid">
          {tipo === 'cuenta' && (
            <div className="form-group" style={full}>
              <label>Persona</label>
              <input type="text" value={persona} onChange={e => setPersona(e.target.value)} placeholder="Ej: Luis Castro" />
              {(personas || []).length > 0 && <Chips opts={personas} value={persona.trim()} onPick={setPersona} />}
            </div>
          )}
          {tipo === 'cuenta' && (
            <div className="form-group" style={full}>
              <label>Tipo de movimiento</label>
              <select value={comp ? 'comp' : grupo ? 'grupo' : 'otro'} onChange={e => { setComp(e.target.value === 'comp'); setGrupo(e.target.value === 'grupo') }}>
                <option value="comp">Gasto compartido (mitad y mitad)</option>
                <option value="grupo">Salida en grupo (total entre N, con Roberto)</option>
                <option value="otro">Otro (deuda, abono, pr&eacute;stamo)</option>
              </select>
            </div>
          )}
          {tipo === 'cuenta' && (comp || grupo) && (
            <>
              <div className="form-group">
                <label>Qui&eacute;n pag&oacute; el gasto</label>
                <select value={pago} onChange={e => setPago(e.target.value)}>
                  <option value="yo">Pagu&eacute; yo</option>
                  <option value="car">Pag&oacute; {nom}</option>
                </select>
              </div>
              <div className="form-group">
                <label>Total del gasto ($)</label>
                <input type="text" inputMode="numeric" value={total} onChange={e => setTotal(fmtNum(num(e.target.value)))} placeholder="0" />
              </div>
              {grupo && (
                <div className="form-group">
                  <label>Personas que se reparten</label>
                  <input type="text" inputMode="numeric" value={npers} onChange={e => setNpers(String(num(e.target.value) || ''))} />
                </div>
              )}
              <div style={{ ...full, fontSize: 13, background: '#f8fafc', borderRadius: 8, padding: '8px 12px' }}>
                {num(total) > 0
                  ? (pago === 'yo' ? nom + ' me debe ' : 'Yo le debo a ' + nom + ' ') + formatMoney(grupo ? parteG : mitad) + (grupo ? ' (' + formatMoney(Math.round(num(total) / nP)) + ' mi parte + ' + formatMoney(Math.round(num(total) / nP / 2)) + ' la mitad de Roberto)' : ' (la mitad)')
                  : 'Se calcula la mitad que le corresponde a la otra persona.'}
              </div>
            </>
          )}
          {tipo === 'cuenta' && !comp && (
            <div className="form-group" style={full}>
              <label>Qui&eacute;n debe</label>
              <select value={sentido} onChange={e => setSentido(e.target.value)}>
                <option value="me_debe">{nom} me debe</option>
                <option value="le_debo">Yo le debo a {nom}</option>
              </select>
            </div>
          )}
          <div className="form-group">
            <label>Fecha del gasto</label>
            <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} />
          </div>
          {!(tipo === 'cuenta' && (comp || grupo)) && (
            <div className="form-group">
              <label>Monto ($)</label>
              <input type="text" inputMode="numeric" value={monto} onChange={e => setMonto(fmtNum(num(e.target.value)))} placeholder="0" />
            </div>
          )}
          <div className="form-group">
            <label>Categor&iacute;a</label>
            <input type="text" value={categoria} onChange={e => setCategoria(e.target.value)} placeholder="Toca una o escribe otra" />
            <Chips opts={cats} value={categoria.trim()} onPick={setCategoria} />
          </div>
          <div className="form-group">
            <label>Estado</label>
            <select value={estado} onChange={e => setEstado(e.target.value)}>
              {ESTADOS[tipo].map(s => <option key={s} value={s}>{etiquetaEstado(tipo, s)}</option>)}
            </select>
          </div>
          <div className="form-group" style={full}>
            <label>Detalle</label>
            <input type="text" value={descripcion} onChange={e => setDescripcion(e.target.value)} placeholder="Ej: Vive F&uacute;tbol, regalo de Navidad..." />
          </div>
          {tipo !== 'cuenta' && (
            <label style={{ ...full, display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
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
        <div style={{ fontSize: 12, color: COL.mut }}>{fmtFechaDMA(f.fecha)}{f.categoria && f.descripcion ? ' \u00b7 ' + f.categoria : ''}{f.recurrente ? ' \u00b7 mensual' : ''}{f.total !== null && f.total !== undefined ? (m === 0 ? ' \u00b7 gasto de ' + (f.persona || 'Carolina') + ' ' + formatMoney(f.total) : ' \u00b7 total ' + formatMoney(f.total) + ', pag\u00f3 ' + (m >= 0 ? 'yo' : (f.persona || 'la otra persona'))) : ''}</div>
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

// ---------------------------------------------------------------- cierre de mes con Carolina
const tituloGrupo = c => c === 'Gastos de Roberto' ? 'Gastos en conjunto por Roberto' : c === 'Invitados' ? 'Invitados de Carolina' : (c || 'Otros')
function CierreMes({ lineas: todas, aporteDef, deuda, onAgregar, onEditar, onBorrar, onCerrar, onEvento }) {
  const [fuera, setFuera] = useState([]) // grupos que no entran en este cierre
  const grupos = []
  todas.forEach(f => {
    const k = f.categoria || 'Otros'
    let g = grupos.find(x => x.k === k)
    if (!g) { g = { k, items: [], sub: 0 }; grupos.push(g) }
    g.items.push(f); g.sub += Number(f.monto)
  })
  const rango = k => k === 'Gastos de Roberto' ? 0 : k === 'Invitados' ? 2 : 1
  grupos.sort((a, b) => rango(a.k) - rango(b.k) || a.k.localeCompare(b.k))
  const lineas = todas.filter(f => !fuera.includes(f.categoria || 'Otros'))
  const [aporte, setAporte] = useState(fmtNum(aporteDef))
  const [desc, setDesc] = useState(null) // null = todo el saldo por pagar
  const comp = Math.round(suma(lineas, f => Number(f.monto))) // + = ella me debe su mitad
  const neto = num(aporte) - comp // lo que me queda por pagar este mes
  const maxDesc = Math.max(0, Math.min(neto, deuda))
  const d = desc === null ? maxDesc : Math.min(num(desc), maxDesc)
  const transferir = Math.max(0, neto - d)
  const nuevaDeuda = deuda - d
  let meses = null, fin = null
  if (d > 0 && nuevaDeuda > 0) {
    meses = Math.ceil(nuevaDeuda / d)
    const f = new Date(); f.setMonth(f.getMonth() + meses)
    fin = MESES[f.getMonth()] + ' ' + f.getFullYear()
  }
  const fila = (txt, val, color, grande) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', fontSize: grande ? 16 : 14, fontWeight: grande ? 700 : 400 }}>
      <span>{txt}</span><span style={{ color: color || 'inherit', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{val}</span>
    </div>
  )
  const cerrar = () => {
    const msg = 'Cerrar el mes:\n- Rebaja de la deuda: ' + formatMoney(d) + '\n- Te queda por transferirle: ' + formatMoney(transferir) + '\n- Deuda nueva: ' + formatMoney(nuevaDeuda) + '\n\n\u00bfConfirmas?'
    if (window.confirm(msg)) onCerrar({ d, neto, comp, aporte: num(aporte), lineas })
  }

  return (
    <div className="card">
      <div className="card-title"><i className="ti ti-calendar-check"></i>Cierre del mes con Carolina</div>

      <div className="form-group" style={{ marginBottom: 8 }}>
        <label>Mi aporte mensual para la casa ($)</label>
        <input type="text" inputMode="numeric" value={aporte} onChange={e => setAporte(fmtNum(num(e.target.value)))} />
      </div>

      {todas.length === 0 && <p style={{ fontSize: 13, color: COL.mut, margin: '10px 0 4px' }}>No hay gastos compartidos pendientes.</p>}
      {grupos.map(g => (
        <div key={g.k} style={{ marginTop: 12, opacity: fuera.includes(g.k) ? 0.5 : 1 }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px', background: '#f1f5f9', borderRadius: 8, fontSize: 13, fontWeight: 600 }}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={!fuera.includes(g.k)} onChange={() => setFuera(a => a.includes(g.k) ? a.filter(x => x !== g.k) : [...a, g.k])} />
              {tituloGrupo(g.k)}
            </span>
            <span style={{ color: g.sub >= 0 ? COL.ok : COL.mal, whiteSpace: 'nowrap' }}>{g.sub >= 0 ? 'Me debe ' : 'Le debo '}{formatMoney(Math.abs(Math.round(g.sub)))}</span>
          </label>
      {g.items.map(f => {
        const m = Number(f.monto)
        return (
          <div key={f.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '9px 0', borderBottom: '0.5px solid #e2e8f0' }}>
            <div style={{ flex: 1, minWidth: 0 }} onClick={() => onEditar(f)}>
              <div style={{ fontSize: 14, fontWeight: 500, overflowWrap: 'anywhere' }}>{f.descripcion || f.categoria || 'Sin detalle'}</div>
              <div style={{ fontSize: 12, color: COL.mut }}>{fmtFechaDMA(f.fecha)}{f.total != null ? ' \u00b7 total ' + formatMoney(f.total) + ', pag\u00f3 ' + (m >= 0 ? 'yo' : 'Carolina') : ''}</div>
            </div>
            <b style={{ color: m >= 0 ? COL.ok : COL.mal, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{m >= 0 ? '\u2212' : '+'}{formatMoney(Math.abs(m))}</b>
            <button className="btn sm" onClick={() => onEditar(f)} aria-label="Editar"><i className="ti ti-pencil"></i></button>
            <button className="btn sm" onClick={() => onBorrar(f)} aria-label="Eliminar"><i className="ti ti-trash"></i></button>
          </div>
        )
      })}
        </div>
      ))}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '12px 0' }}>
        <button className="btn sm" onClick={() => onAgregar('Gastos de Roberto', 'yo')}><i className="ti ti-plus"></i>Roberto</button>
        <button className="btn sm" onClick={() => onAgregar('Salida', 'car')}><i className="ti ti-plus"></i>Pag&oacute; Carolina</button>
        <button className="btn sm" onClick={() => onAgregar('Invitados', 'car')}><i className="ti ti-plus"></i>Invitados</button>
        <button className="btn sm" onClick={onEvento}><i className="ti ti-users-group"></i>Evento con reparto</button>
      </div>

      <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px' }}>
        {fila('Mi aporte mensual', formatMoney(num(aporte)))}
        {grupos.filter(g => !fuera.includes(g.k) && Math.round(g.sub) !== 0).map(g => (
          <React.Fragment key={g.k}>{fila((g.sub > 0 ? 'Menos: ' : 'M\u00e1s: ') + tituloGrupo(g.k), (g.sub > 0 ? '\u2212' : '+') + formatMoney(Math.abs(Math.round(g.sub))), g.sub > 0 ? COL.ok : COL.mal)}</React.Fragment>
        ))}
        <div style={{ borderTop: '0.5px solid #e2e8f0', marginTop: 4 }}></div>
        {fila('Saldo que me queda por pagar', formatMoney(Math.max(0, neto)), COL.mal, true)}
        {neto < 0 && <div style={{ fontSize: 12, color: COL.ok }}>Los gastos superan el aporte: Carolina te debe {formatMoney(-neto)}.</div>}
      </div>

      <div className="form-group" style={{ marginTop: 12 }}>
        <label>Lo que rebajo de su deuda ($, m&aacute;ximo {formatMoney(maxDesc)})</label>
        <input type="text" inputMode="numeric" value={desc === null ? fmtNum(maxDesc) : desc} onChange={e => setDesc(fmtNum(Math.min(num(e.target.value), maxDesc)))} placeholder="0" />
        <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
          <button className="btn sm" onClick={() => setDesc(null)}>Todo el saldo</button>
          <button className="btn sm" onClick={() => setDesc(fmtNum(Math.round(maxDesc / 2)))}>La mitad</button>
          <button className="btn sm" onClick={() => setDesc('')}>Nada</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, margin: '4px 0 10px' }}>
        <div style={{ flex: 1, border: '0.5px solid #e2e8f0', borderRadius: 10, padding: '8px 12px' }}>
          <div style={{ fontSize: 11, color: COL.mut }}>Deuda hoy</div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>{formatMoney(deuda)}</div>
        </div>
        <div style={{ flex: 1, border: '0.5px solid #a7f3d0', background: '#f0fdf4', borderRadius: 10, padding: '8px 12px' }}>
          <div style={{ fontSize: 11, color: COL.mut }}>Deuda al cerrar</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: COL.ok }}>{formatMoney(nuevaDeuda)}</div>
        </div>
      </div>
      {transferir > 0 && <div style={{ fontSize: 13, color: COL.mal, marginBottom: 6 }}>Debo transferirle {formatMoney(transferir)}.</div>}
      {meses !== null && <div style={{ fontSize: 12, color: COL.mut, marginBottom: 8 }}>Con {formatMoney(d)} cada mes, la deuda llega a $0 en {meses} {meses === 1 ? 'mes' : 'meses'} ({fin}).</div>}

      <button className="btn primary" style={{ width: '100%', justifyContent: 'center', padding: '12px 0', fontSize: 15 }} disabled={lineas.length === 0 && d <= 0} onClick={cerrar}>
        <i className="ti ti-check"></i>Cerrar mes
      </button>
      <p style={{ fontSize: 11, color: COL.mut, margin: '6px 0 0' }}>Registra la rebaja en la deuda y deja los gastos compartidos como liquidados. El reembolso dental es plata tuya: no entra en este c&aacute;lculo.</p>
    </div>
  )
}

// ---------------------------------------------------------------- calculadora: evento o salida con varias personas
let _nid = 0
const nid = () => ++_nid
const personasBase = () => [
  { id: nid(), nombre: 'Ren\u00e9', tipo: 'adulto', cubre: 'yo' },
  { id: nid(), nombre: 'Carolina', tipo: 'adulto', cubre: 'car' },
  { id: nid(), nombre: 'Roberto', tipo: 'nino', cubre: 'mitad' }
]
const gastoNuevo = (extra) => ({ id: nid(), desc: '', pago: 'car', modo: 'todos', monto: '', pA: '', pN: '', who: [], ...extra })
function plantillaFantasilandia() {
  const ps = [...personasBase(), { id: nid(), nombre: 'Wn Barsa', tipo: 'adulto', cubre: 'inv' }]
  const yo = ps[0].id, rob = ps[2].id
  const gs = [
    gastoNuevo({ desc: 'Entradas', modo: 'tipo', pA: '13.000', pN: '10.000' }),
    gastoNuevo({ desc: 'Estacionamiento', monto: '8.000' }),
    gastoNuevo({ desc: 'Almuerzo', monto: '32.400' }),
    gastoNuevo({ desc: 'Botes', monto: '10.000' }),
    gastoNuevo({ desc: 'Helados (uno para m\u00ed y uno para Roberto)', modo: 'solo', monto: '3.800', who: [yo, rob] }),
    gastoNuevo({ desc: 'Bilz y pap (Roberto)', modo: 'solo', monto: '1.400', who: [rob] })
  ]
  return { ps, gs }
}
function calcGasto(g, ps) {
  const parts = {}
  if (g.modo === 'tipo') ps.forEach(p => { parts[p.id] = num(p.tipo === 'adulto' ? g.pA : g.pN) })
  else {
    const sel = g.modo === 'solo' ? ps.filter(p => g.who.includes(p.id)) : ps
    const m = num(g.monto)
    sel.forEach(p => { parts[p.id] = sel.length ? m / sel.length : 0 })
  }
  let yo = 0, car = 0, total = 0
  ps.forEach(p => {
    const v = parts[p.id] || 0
    total += v
    if (p.cubre === 'yo') yo += v; else if (p.cubre === 'car' || p.cubre === 'inv') car += v; else { yo += v / 2; car += v / 2 }
  })
  return { parts, yo, car, total }
}

function CalcEvento({ onRegistrar }) {
  const ini = useState(() => plantillaFantasilandia())[0]
  const [nombre, setNombre] = useState('Fantasilandia')
  const [fecha, setFecha] = useState('2026-12-26')
  const [ps, setPs] = useState(ini.ps)
  const [gs, setGs] = useState(ini.gs)

  const setP = (id, campo, v) => setPs(a => a.map(p => p.id === id ? { ...p, [campo]: v } : p))
  const setG = (id, campo, v) => setGs(a => a.map(g => g.id === id ? { ...g, [campo]: v } : g))
  const quitarP = id => { setPs(a => a.filter(p => p.id !== id)); setGs(a => a.map(g => ({ ...g, who: g.who.filter(x => x !== id) }))) }
  const alternarWho = (g, id) => setG(g.id, 'who', g.who.includes(id) ? g.who.filter(x => x !== id) : [...g.who, id])
  const nuevo = () => { setNombre(''); setFecha(hoyISO()); setPs(personasBase()); setGs([gastoNuevo({})]) }
  const fantasi = () => { const t = plantillaFantasilandia(); setNombre('Fantasilandia'); setFecha('2026-12-26'); setPs(t.ps); setGs(t.gs) }

  const calc = gs.map(g => ({ g, ...calcGasto(g, ps) }))
  const costoPersona = p => suma(calc, c => c.parts[p.id] || 0)
  const totalEvento = suma(calc, c => c.total)
  const miParte = suma(calc, c => c.yo)
  const parteCar = suma(calc, c => c.car)
  const propio = (qs) => suma(ps.filter(p => qs.includes(p.cubre)), p => costoPersona(p))
  const mitadRob = suma(ps.filter(p => p.cubre === 'mitad'), p => costoPersona(p)) / 2
  const lineas = calc.filter(c => c.total > 0).map(c => {
    const g = c.g
    const nA = ps.filter(p => p.tipo === 'adulto').length, nN = ps.length - nA
    const nota = g.modo === 'todos' ? 'entre ' + ps.length
      : g.modo === 'solo' ? 'solo ' + (ps.filter(p => g.who.includes(p.id)).map(p => p.nombre).join(', ') || '?')
      : nA + ' adulto' + (nA === 1 ? '' : 's') + ' x ' + formatMoney(num(g.pA)) + (nN ? ' + ' + nN + ' ni\u00f1o' + (nN === 1 ? '' : 's') + ' x ' + formatMoney(num(g.pN)) : '')
    return {
      fecha, descripcion: (g.desc.trim() || 'Gasto') + ': total ' + formatMoney(c.total) + ' (' + nota + '), ' + (g.pago === 'car' ? 'pag\u00f3 Carolina' : 'pagu\u00e9 yo'),
      monto: g.pago === 'car' ? -Math.round(c.yo) : Math.round(c.car)
    }
  }).filter(l => l.monto !== 0)
  const neto = suma(lineas, l => l.monto) // + = Carolina me debe

  const lbl = { fontSize: 12, color: COL.mut, marginBottom: 2 }
  return (
    <div className="card">
      <div className="card-title"><i className="ti ti-users-group"></i>Evento o salida con varias personas</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        <button className="btn sm" onClick={nuevo}><i className="ti ti-file-plus"></i>Evento nuevo</button>
        <button className="btn sm" onClick={fantasi}><i className="ti ti-refresh"></i>Cargar Fantasilandia</button>
      </div>
      <div className="form-grid">
        <div className="form-group"><label>Nombre del evento</label><input type="text" value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Ej: Fantasilandia" /></div>
        <div className="form-group"><label>Fecha</label><input type="date" value={fecha} onChange={e => setFecha(e.target.value)} /></div>
      </div>

      <div style={{ fontSize: 13, fontWeight: 600, margin: '8px 0 4px' }}>Qui&eacute;nes fueron</div>
      {ps.map(p => (
        <div key={p.id} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', padding: '6px 0', borderBottom: '0.5px solid #e2e8f0' }}>
          <input type="text" value={p.nombre} onChange={e => setP(p.id, 'nombre', e.target.value)} style={{ flex: '1 1 110px', minWidth: 0 }} />
          <select value={p.tipo} onChange={e => setP(p.id, 'tipo', e.target.value)}>
            <option value="adulto">Adulto</option><option value="nino">Ni&ntilde;o</option>
          </select>
          <select value={p.cubre} onChange={e => setP(p.id, 'cubre', e.target.value)}>
            <option value="yo">Lo pago yo</option><option value="car">Lo paga Carolina</option><option value="inv">Invitado de Carolina</option><option value="mitad">Mitad y mitad</option>
          </select>
          <button className="btn sm" onClick={() => quitarP(p.id)} aria-label="Quitar"><i className="ti ti-trash"></i></button>
        </div>
      ))}
      <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setPs(a => [...a, { id: nid(), nombre: '', tipo: 'adulto', cubre: 'car' }])}><i className="ti ti-user-plus"></i>Agregar persona</button>

      <div style={{ fontSize: 13, fontWeight: 600, margin: '16px 0 4px' }}>Gastos</div>
      {gs.map((g, i) => {
        const c = calc[i]
        return (
          <div key={g.id} style={{ border: '0.5px solid #e2e8f0', borderRadius: 10, padding: 10, marginBottom: 8 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
              <input type="text" value={g.desc} onChange={e => setG(g.id, 'desc', e.target.value)} placeholder="Ej: Almuerzo" style={{ flex: 1, minWidth: 0 }} />
              <button className="btn sm" onClick={() => setGs(a => a.filter(x => x.id !== g.id))} aria-label="Quitar gasto"><i className="ti ti-trash"></i></button>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
              <select value={g.modo} onChange={e => setG(g.id, 'modo', e.target.value)}>
                <option value="todos">Entre todos, partes iguales</option>
                <option value="tipo">Precio distinto adulto / ni&ntilde;o</option>
                <option value="solo">Solo para algunos</option>
              </select>
              <select value={g.pago} onChange={e => setG(g.id, 'pago', e.target.value)}>
                <option value="car">Pag&oacute; Carolina</option><option value="yo">Pagu&eacute; yo</option>
              </select>
            </div>
            {g.modo === 'tipo' ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ flex: 1 }}><div style={lbl}>Precio adulto ($)</div><input type="text" inputMode="numeric" value={g.pA} onChange={e => setG(g.id, 'pA', fmtNum(num(e.target.value)))} style={{ width: '100%', boxSizing: 'border-box' }} /></div>
                <div style={{ flex: 1 }}><div style={lbl}>Precio ni&ntilde;o ($)</div><input type="text" inputMode="numeric" value={g.pN} onChange={e => setG(g.id, 'pN', fmtNum(num(e.target.value)))} style={{ width: '100%', boxSizing: 'border-box' }} /></div>
              </div>
            ) : (
              <div>
                <div style={lbl}>Monto total ($)</div>
                <input type="text" inputMode="numeric" value={g.monto} onChange={e => setG(g.id, 'monto', fmtNum(num(e.target.value)))} style={{ width: '100%', boxSizing: 'border-box' }} />
              </div>
            )}
            {g.modo === 'solo' && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
                {ps.map(p => (
                  <label key={p.id} style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 13 }}>
                    <input type="checkbox" checked={g.who.includes(p.id)} onChange={() => alternarWho(g, p.id)} />{p.nombre || '?'}
                  </label>
                ))}
              </div>
            )}
            <div style={{ fontSize: 12, color: COL.mut, marginTop: 6 }}>
              Total {formatMoney(c.total)}{g.modo === 'todos' && ps.length > 0 ? ' \u00b7 ' + formatMoney(Math.round(c.total / ps.length)) + ' por persona' : ''} &middot; mi parte <b style={{ color: COL.mal }}>{formatMoney(Math.round(c.yo))}</b> &middot; Carolina {formatMoney(Math.round(c.car))}
            </div>
          </div>
        )
      })}
      <button className="btn sm" onClick={() => setGs(a => [...a, gastoNuevo({})])}><i className="ti ti-plus"></i>Agregar gasto</button>

      <div style={{ fontSize: 13, fontWeight: 600, margin: '16px 0 4px' }}>Costo por persona</div>
      {ps.map(p => (
        <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 14, borderBottom: '0.5px solid #f1f5f9' }}>
          <span>{p.nombre || '?'} <span style={{ fontSize: 11, color: COL.mut }}>{p.tipo === 'adulto' ? 'adulto' : 'ni\u00f1o'} \u00b7 {p.cubre === 'yo' ? 'lo pago yo' : p.cubre === 'car' ? 'lo paga Carolina' : p.cubre === 'inv' ? 'invitado de Carolina' : 'mitad y mitad'}</span></span>
          <b style={{ fontVariantNumeric: 'tabular-nums' }}>{formatMoney(Math.round(costoPersona(p)))}</b>
        </div>
      ))}
      <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px', marginTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, padding: '3px 0' }}><span>Costo total del evento</span><b>{formatMoney(Math.round(totalEvento))}</b></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, padding: '3px 0' }}><span>Corresponde a m&iacute;</span><b>{formatMoney(Math.round(miParte))}</b></div>
        <div style={{ fontSize: 11, color: COL.mut, textAlign: 'right' }}>mis costos {formatMoney(Math.round(propio(['yo'])))} + mitad de los compartidos {formatMoney(Math.round(mitadRob))}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, padding: '3px 0' }}><span>Corresponde a Carolina</span><b>{formatMoney(Math.round(parteCar))}</b></div>
        <div style={{ fontSize: 11, color: COL.mut, textAlign: 'right' }}>sus costos e invitados {formatMoney(Math.round(propio(['car', 'inv'])))} + mitad de los compartidos {formatMoney(Math.round(mitadRob))}</div>
        <div style={{ borderTop: '0.5px solid #e2e8f0', marginTop: 4, paddingTop: 4, display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 700 }}>
          <span>{neto <= 0 ? 'Le debo a Carolina' : 'Carolina me debe'}</span><span style={{ color: neto <= 0 ? COL.mal : COL.ok }}>{formatMoney(Math.abs(neto))}</span>
        </div>
      </div>
      <button className="btn primary" style={{ width: '100%', justifyContent: 'center', padding: '12px 0', marginTop: 12 }} disabled={lineas.length === 0 || !nombre.trim()} onClick={() => onRegistrar(nombre.trim(), lineas, ps.filter(p => p.cubre === 'inv').map(p => ({ nombre: p.nombre.trim() || 'Invitado', costo: Math.round(costoPersona(p)) })).filter(x => x.costo > 0))}>
        <i className="ti ti-device-floppy"></i>Guardar en la cuenta con Carolina
      </button>
      <p style={{ fontSize: 11, color: COL.mut, margin: '6px 0 0' }}>Guarda una l&iacute;nea por gasto con tu parte (incluida la mitad de Roberto) y queda agrupada bajo el nombre del evento en el cierre del mes. Si ya hab&iacute;a l&iacute;neas pendientes con ese nombre, te pregunta si las reemplaza.</p>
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
// ---------------------------------------------------------------- chips para elegir (sirven en el celular)
function Chips({ opts, value, onPick }) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
      {opts.map(o => (
        <button key={o} type="button" onClick={() => onPick(o)} style={{
          fontSize: 13, padding: '6px 12px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
          border: '1px solid ' + (o === value ? '#1a5e3a' : '#cbd5e1'), background: o === value ? '#1a5e3a' : '#fff', color: o === value ? '#fff' : '#334155'
        }}>{o}</button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- resumen y detalle
const pad2 = n => String(n).padStart(2, '0')
const isoD = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
function rangoPreset(k) {
  const h = new Date(), a = h.getFullYear(), m = h.getMonth()
  if (k === 'mes') return [isoD(new Date(a, m, 1)), isoD(new Date(a, m + 1, 0))]
  if (k === 'ant') return [isoD(new Date(a, m - 1, 1)), isoD(new Date(a, m, 0))]
  if (k === '3m') return [isoD(new Date(a, m - 2, 1)), isoD(new Date(a, m + 1, 0))]
  if (k === 'anio') return [a + '-01-01', a + '-12-31']
  return ['', '']
}
const PRESETS = [['mes', 'Este mes'], ['ant', 'Mes anterior'], ['3m', '3 meses'], ['anio', 'Este a\u00f1o'], ['todo', 'Todo']]
const TIPO_LABEL = { ingreso: 'Ingreso', gasto: 'Gasto', cuenta: 'Cuenta' }
const nombreMes = ym => MESES[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4)

function Resumen({ filas, onEstado, onEditar, onBorrar }) {
  const [rango, setRango] = useState(() => rangoPreset('mes'))
  const [preset, setPreset] = useState('mes')
  const [tipoF, setTipoF] = useState('todos')
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState('')
  const [desde, hasta] = rango
  const elegir = k => { setPreset(k); setRango(rangoPreset(k)) }

  const enRango = filas.filter(f => { const d = String(f.fecha).slice(0, 10); return (!desde || d >= desde) && (!hasta || d <= hasta) })
    .map(f => ({ ...f, persona: f.tipo === 'cuenta' ? (f.persona || 'Carolina') : '' }))
  const ing = enRango.filter(f => f.tipo === 'ingreso')
  const gas = enRango.filter(f => f.tipo === 'gasto')
  const ingRec = suma(ing.filter(f => f.estado !== 'esperado'), f => Number(f.monto))
  const ingEsp = suma(ing.filter(f => f.estado === 'esperado'), f => Number(f.monto))
  const gasPag = suma(gas.filter(f => f.estado !== 'pendiente'), f => Number(f.monto))
  const gasPen = suma(gas.filter(f => f.estado === 'pendiente'), f => Number(f.monto))

  const porCat = lista => {
    const m = {}
    lista.forEach(f => { const c = f.categoria || 'Sin categor\u00eda'; m[c] = (m[c] || 0) + Number(f.monto) })
    return Object.entries(m).sort((a, b) => b[1] - a[1])
  }
  const catsGas = porCat(gas)
  const catsIng = porCat(ing)
  const totGas = suma(gas, f => Number(f.monto))
  const totIng = suma(ing, f => Number(f.monto))

  const mesesMap = {}
  enRango.filter(f => f.tipo !== 'cuenta').forEach(f => {
    const k = String(f.fecha).slice(0, 7)
    if (!mesesMap[k]) mesesMap[k] = { i: 0, g: 0 }
    if (f.tipo === 'ingreso') mesesMap[k].i += Number(f.monto); else mesesMap[k].g += Number(f.monto)
  })
  const meses = Object.keys(mesesMap).sort()

  // cuentas con personas (saldo de hoy, no depende del periodo)
  const todasCuentas = filas.filter(f => f.tipo === 'cuenta').map(f => ({ ...f, persona: f.persona || 'Carolina' }))
  const personas = Array.from(new Set(todasCuentas.map(f => f.persona))).sort((a, b) => a === 'Carolina' ? -1 : b === 'Carolina' ? 1 : a.localeCompare(b))
  const resPersona = personas.map(n => {
    const mias = todasCuentas.filter(f => f.persona === n)
    const pend = mias.filter(f => f.estado !== 'liquidado')
    const hayDeuda = mias.some(f => f.categoria === 'Deuda')
    const deuda = suma(pend.filter(f => f.categoria === 'Deuda'), f => Number(f.monto))
    const otros = suma(pend.filter(f => f.categoria !== 'Deuda'), f => Number(f.monto))
    const rebajado = suma(enRango.filter(f => f.tipo === 'cuenta' && f.persona === n && f.categoria === 'Deuda' && Number(f.monto) < 0), f => -Number(f.monto))
    return { n, hayDeuda, deuda, otros, rebajado }
  })

  const invPeriodo = suma(enRango.filter(f => f.persona === 'Carolina'), gastoInvF)
  const detalle = enRango
    .filter(f => tipoF === 'todos' || f.tipo === tipoF)
    .filter(f => { const t = q.trim().toLowerCase(); return !t || [f.descripcion, f.categoria, f.persona].join(' ').toLowerCase().includes(t) })
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))

  const tituloRango = (desde ? fmtFechaDMA(desde) : 'inicio') + ' al ' + (hasta ? fmtFechaDMA(hasta) : 'hoy')
  const sg = v => (v >= 0 ? '' : '\u2212') + formatMoney(Math.abs(v))

  function textoResumen() {
    const L = []
    L.push('Resumen de finanzas: ' + tituloRango)
    L.push('Ingresos recibidos: ' + formatMoney(ingRec) + (ingEsp ? ' (+ ' + formatMoney(ingEsp) + ' por recibir)' : ''))
    L.push('Gastos pagados: ' + formatMoney(gasPag) + (gasPen ? ' (+ ' + formatMoney(gasPen) + ' por pagar)' : ''))
    L.push('Balance: ' + sg(ingRec - gasPag) + ' (proyectado ' + sg(ingRec + ingEsp - gasPag - gasPen) + ')')
    if (catsGas.length) { L.push(''); L.push('Gastos por categor\u00eda:'); catsGas.forEach(([c, v]) => L.push('- ' + c + ': ' + formatMoney(v))) }
    if (invPeriodo > 0) { L.push(''); L.push('Gastado por Carolina en sus invitados: ' + formatMoney(invPeriodo)) }
    if (resPersona.length) {
      L.push(''); L.push('Cuentas con personas (hoy):')
      resPersona.forEach(r => {
        if (r.hayDeuda) L.push('- ' + r.n + ': deuda ' + formatMoney(Math.max(0, r.deuda)) + (r.otros ? '; gastos por cerrar ' + (r.otros > 0 ? 'me debe ' : 'le debo ') + formatMoney(Math.abs(r.otros)) : '') + (r.rebajado ? '; rebajado en el per\u00edodo ' + formatMoney(r.rebajado) : ''))
        else { const t = r.deuda + r.otros; L.push('- ' + r.n + ': ' + (t === 0 ? 'en cero' : (t > 0 ? 'me debe ' : 'le debo ') + formatMoney(Math.abs(t)))) }
      })
    }
    return L.join('\n')
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(textoResumen()); setMsg('Resumen copiado.') }
    catch (e) { setMsg('No se pudo copiar. Selecciona y copia el texto de abajo.') }
    setTimeout(() => setMsg(''), 4000)
  }
  function descargar() {
    const enc = ['Fecha', 'Tipo', 'Persona', 'Categor\u00eda', 'Detalle', 'Monto', 'Total del gasto', 'Estado', 'Mensual']
    const datos = [enc, ...enRango.slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).map(f => [
      fmtFechaDMA(f.fecha), TIPO_LABEL[f.tipo] || f.tipo, f.persona, f.categoria || '', f.descripcion || '',
      f.tipo === 'gasto' ? -Number(f.monto) : Number(f.monto), f.total != null ? Number(f.total) : '', etiquetaEstado(f.tipo, f.estado), f.recurrente ? 'S\u00ed' : ''
    ])]
    const hojaCat = [['Tipo', 'Categor\u00eda', 'Monto'], ...catsGas.map(([c, v]) => ['Gasto', c, v]), ...catsIng.map(([c, v]) => ['Ingreso', c, v])]
    const hojaMes = [['Mes', 'Ingresos', 'Gastos', 'Balance'], ...meses.map(k => [nombreMes(k), mesesMap[k].i, mesesMap[k].g, mesesMap[k].i - mesesMap[k].g])]
    const hojaPer = [['Persona', 'Deuda', 'Gastos por cerrar (+ me debe)', 'Rebajado en el per\u00edodo'], ...resPersona.map(r => [r.n, r.hayDeuda ? Math.max(0, r.deuda) : '', r.hayDeuda ? r.otros : r.deuda + r.otros, r.rebajado])]
    import('https://cdn.sheetjs.com/xlsx-0.20.1/package/xlsx.mjs').then(XLSX => {
      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.aoa_to_sheet(datos)
      ws['!cols'] = [{ wch: 12 }, { wch: 9 }, { wch: 16 }, { wch: 18 }, { wch: 46 }, { wch: 12 }, { wch: 14 }, { wch: 11 }, { wch: 9 }]
      XLSX.utils.book_append_sheet(wb, ws, 'Movimientos')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(hojaCat), 'Por categoria')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(hojaMes), 'Por mes')
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(hojaPer), 'Cuentas')
      XLSX.writeFile(wb, 'Finanzas_' + (desde || 'inicio') + '_' + (hasta || 'hoy') + '.xlsx')
    }).catch(() => { setMsg('No se pudo generar el Excel.'); setTimeout(() => setMsg(''), 4000) })
  }

  const barras = (lista, total, color) => lista.map(([c, v]) => (
    <div key={c} style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 3 }}><span>{c}</span><span><b>{formatMoney(v)}</b> <span style={{ color: COL.mut }}>{total ? Math.round(v * 100 / total) + '%' : ''}</span></span></div>
      <div style={{ height: 8, background: '#e2e8f0', borderRadius: 99 }}><div style={{ height: 8, width: (total ? Math.max(2, Math.round(v * 100 / total)) : 0) + '%', background: color, borderRadius: 99 }}></div></div>
    </div>
  ))

  return (
    <>
      <div className="card">
        <div className="card-title"><i className="ti ti-filter"></i>Per&iacute;odo</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {PRESETS.map(([k, l]) => (
            <button key={k} onClick={() => elegir(k)} style={{
              fontSize: 13, padding: '6px 12px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
              border: '1px solid ' + (preset === k ? '#1a5e3a' : '#cbd5e1'), background: preset === k ? '#1a5e3a' : '#fff', color: preset === k ? '#fff' : '#334155'
            }}>{l}</button>
          ))}
        </div>
        <div className="form-grid">
          <div className="form-group"><label>Desde</label><input type="date" value={desde} onChange={e => { setPreset(''); setRango([e.target.value, hasta]) }} /></div>
          <div className="form-group"><label>Hasta</label><input type="date" value={hasta} onChange={e => { setPreset(''); setRango([desde, e.target.value]) }} /></div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={copiar}><i className="ti ti-copy"></i>Copiar resumen</button>
          <button className="btn" onClick={descargar}><i className="ti ti-file-spreadsheet"></i>Descargar Excel</button>
        </div>
        {msg && <p style={{ fontSize: 12, color: COL.mut, margin: '8px 0 0' }}>{msg}</p>}
      </div>

      <div className="kpi-grid">
        <div className="kpi green"><div className="kpi-label">Ingresos</div><div className="kpi-value" style={{ fontSize: 22 }}>{formatMoney(ingRec)}</div>{ingEsp > 0 && <div className="kpi-sub">+ {formatMoney(ingEsp)} por recibir</div>}</div>
        <div className="kpi red"><div className="kpi-label">Gastos</div><div className="kpi-value" style={{ fontSize: 22 }}>{formatMoney(gasPag)}</div>{gasPen > 0 && <div className="kpi-sub">+ {formatMoney(gasPen)} por pagar</div>}</div>
        <div className="kpi"><div className="kpi-label">Balance</div><div className="kpi-value" style={{ fontSize: 22, color: ingRec - gasPag >= 0 ? COL.ok : COL.mal }}>{sg(ingRec - gasPag)}</div><div className="kpi-sub">Proyectado: {sg(ingRec + ingEsp - gasPag - gasPen)}</div></div>
      </div>

      {catsGas.length > 0 && (
        <div className="card">
          <div className="card-title"><i className="ti ti-chart-bar"></i>Gastos por categor&iacute;a</div>
          {barras(catsGas, totGas, '#1a5e3a')}
          <p style={{ fontSize: 11, color: COL.mut, margin: 0 }}>Incluye los gastos por pagar.</p>
        </div>
      )}
      {catsIng.length > 0 && (
        <div className="card">
          <div className="card-title"><i className="ti ti-chart-bar"></i>Ingresos por categor&iacute;a</div>
          {barras(catsIng, totIng, '#2563eb')}
        </div>
      )}

      {meses.length > 1 && (
        <div className="card">
          <div className="card-title"><i className="ti ti-calendar-stats"></i>Mes a mes</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr 1fr', gap: 4, fontSize: 12, color: COL.mut, fontWeight: 600, paddingBottom: 4 }}><span>Mes</span><span style={{ textAlign: 'right' }}>Ingresos</span><span style={{ textAlign: 'right' }}>Gastos</span><span style={{ textAlign: 'right' }}>Balance</span></div>
          {meses.map(k => {
            const x = mesesMap[k]; const b = x.i - x.g
            return (
              <div key={k} style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr 1fr', gap: 4, fontSize: 13, padding: '6px 0', borderTop: '0.5px solid #e2e8f0', fontVariantNumeric: 'tabular-nums' }}>
                <span>{nombreMes(k)}</span><span style={{ textAlign: 'right' }}>{formatMoney(x.i)}</span><span style={{ textAlign: 'right' }}>{formatMoney(x.g)}</span><b style={{ textAlign: 'right', color: b >= 0 ? COL.ok : COL.mal }}>{sg(b)}</b>
              </div>
            )
          })}
        </div>
      )}

      {resPersona.length > 0 && (
        <div className="card">
          <div className="card-title"><i className="ti ti-users"></i>Cuentas con personas (saldo de hoy)</div>
          {resPersona.map(r => {
            const t = r.deuda + r.otros
            return (
              <div key={r.n} style={{ padding: '8px 0', borderBottom: '0.5px solid #e2e8f0', fontSize: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <b>{r.n}</b>
                  {r.hayDeuda ? <b style={{ color: COL.ok }}>Deuda {formatMoney(Math.max(0, r.deuda))}</b> : <b style={{ color: t === 0 ? COL.mut : t > 0 ? COL.ok : COL.mal }}>{t === 0 ? 'En cero' : (t > 0 ? 'Me debe ' : 'Le debo ') + formatMoney(Math.abs(t))}</b>}
                </div>
                {r.hayDeuda && r.otros !== 0 && <div style={{ fontSize: 12, color: COL.mut }}>Gastos por cerrar: {r.otros > 0 ? 'me debe ' : 'le debo '}{formatMoney(Math.abs(r.otros))}</div>}
                {r.rebajado > 0 && <div style={{ fontSize: 12, color: COL.mut }}>Rebajado de la deuda en el per&iacute;odo: {formatMoney(r.rebajado)}</div>}
              </div>
            )
          })}
          {invPeriodo > 0 && <div style={{ padding: '8px 0', fontSize: 13 }}>Gastado por Carolina en sus invitados en el per&iacute;odo: <b>{formatMoney(invPeriodo)}</b></div>}
        </div>
      )}

      <div className="card">
        <div className="card-title"><i className="ti ti-list-details"></i>Detalle de movimientos</div>
        <input type="text" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por detalle, categor&iacute;a o persona" style={{ width: '100%', marginBottom: 8, boxSizing: 'border-box' }} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
          {[['todos', 'Todos'], ['ingreso', 'Ingresos'], ['gasto', 'Gastos'], ['cuenta', 'Cuentas']].map(([k, l]) => (
            <button key={k} onClick={() => setTipoF(k)} style={{
              fontSize: 12, padding: '5px 11px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
              border: '1px solid ' + (tipoF === k ? '#1a5e3a' : '#cbd5e1'), background: tipoF === k ? '#e8f3ec' : '#fff', color: '#334155'
            }}>{l}</button>
          ))}
        </div>
        {detalle.length === 0 && <p style={{ color: COL.mut, fontSize: 13 }}>No hay movimientos con estos filtros.</p>}
        {detalle.map(f => (
          <div key={f.id}>
            {f.tipo === 'cuenta' && <div style={{ fontSize: 11, color: COL.mut, paddingTop: 6 }}>Cuenta con {f.persona}</div>}
            <FilaMov f={f} signed={f.tipo === 'cuenta'} onEstado={onEstado} onEditar={onEditar} onBorrar={onBorrar} />
          </div>
        ))}
        <p style={{ fontSize: 11, color: COL.mut, margin: '8px 0 0' }}>{detalle.length} {detalle.length === 1 ? 'movimiento' : 'movimientos'} del {tituloRango}.</p>
      </div>
    </>
  )
}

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
  const [personaSel, setPersonaSel] = useState('Carolina')

  const avisar = (type, msg) => { setAlert({ type, msg }); setTimeout(() => setAlert(null), 6000) }
  const cargar = useCallback(async () => {
    try { setFilas((await finListar()) || []) }
    catch (e) { setAlert({ type: 'error', msg: 'No se pudo cargar: ' + e.message + ' (\u00bfejecutaste supabase_finanzas.sql?)' }) }
    setLoading(false)
  }, [])
  useEffect(() => { cargar() }, [cargar])

  async function guardar(fila) { await finGuardar(fila); await cargar() }
  async function cambiarEstado(f) {
    try { await guardar({ ...f, persona: f.tipo === 'cuenta' ? (f.persona || 'Carolina') : '', fecha: String(f.fecha).slice(0, 10), estado: siguienteEstado(f.tipo, f.estado) }) }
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
  const delMes = filas.filter(f => f.tipo !== 'cuenta' && String(f.fecha).startsWith(pref)).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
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
    const base = filas.filter(f => f.tipo !== 'cuenta' && f.recurrente && String(f.fecha).startsWith(prefAnt))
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

  // ---- cuentas con personas
  const cuentas = filas.filter(f => f.tipo === 'cuenta').map(f => ({ ...f, persona: f.persona || 'Carolina' }))
  const nombres = Array.from(new Set(cuentas.map(f => f.persona)))
  nombres.sort((a, b) => a === 'Carolina' ? -1 : b === 'Carolina' ? 1 : a.localeCompare(b))
  if (!nombres.includes('Carolina')) nombres.unshift('Carolina')
  const esCar = n => n === 'Carolina'
  const saldoDe = n => suma(cuentas.filter(f => f.persona === n && f.estado !== 'liquidado' && (!esCar(n) || f.categoria === 'Deuda')), f => Number(f.monto))
  const persona = nombres.includes(personaSel) ? personaSel : nombres[0]
  const delaPersona = cuentas.filter(f => f.persona === persona)
  const carPend = delaPersona.filter(f => f.estado !== 'liquidado')
  const hayDeuda = delaPersona.some(f => f.categoria === 'Deuda')
  const deuda = suma(carPend.filter(f => f.categoria === 'Deuda'), f => Number(f.monto))
  const otros = suma(carPend.filter(f => f.categoria !== 'Deuda'), f => Number(f.monto))
  const carVisibles = verLiquidados ? delaPersona : carPend.filter(f => !esCar(persona) || f.categoria === 'Deuda')
  const lineasCierre = carPend.filter(f => f.categoria !== 'Deuda').sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
  const casa = filas.filter(f => f.tipo === 'gasto' && f.categoria === 'Casa' && f.recurrente).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0]
  const aporteDef = casa ? Number(casa.monto) : 230000
  const invCar = cuentas.filter(f => f.persona === 'Carolina' && gastoInvF(f) > 0).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
  const totalInv = suma(invCar, gastoInvF)
  const textoSaldo = v => v === 0 ? 'En cero' : v > 0 ? persona + ' me debe' : 'Yo le debo'
  const totalMeDeben = suma(nombres, n => Math.max(0, saldoDe(n)))
  const totalDebo = suma(nombres, n => Math.max(0, -saldoDe(n)))

  async function cerrarMes(x) {
    try {
      const h = new Date(); const etq = MESES[h.getMonth()] + ' ' + h.getFullYear()
      if (x.d > 0) await finGuardar({ persona: 'Carolina', fecha: hoyISO(), tipo: 'cuenta', categoria: 'Deuda', descripcion: 'Cierre de ' + etq + ': aporte ' + formatMoney(x.aporte) + ' menos gastos compartidos ' + formatMoney(x.comp), monto: -x.d, estado: 'pendiente' })
      for (const f of x.lineas) await finGuardar({ ...f, persona: 'Carolina', fecha: String(f.fecha).slice(0, 10), estado: 'liquidado' })
      if (x.neto < 0) await finGuardar({ persona: 'Carolina', fecha: hoyISO(), tipo: 'cuenta', categoria: 'Gastos de Roberto', descripcion: 'Saldo a mi favor del cierre de ' + etq, monto: -x.neto, estado: 'pendiente' })
      await cargar()
      avisar('success', 'Mes cerrado: ' + formatMoney(x.d) + ' rebajados de la deuda.')
    } catch (e) { avisar('error', e.message) }
  }
  async function registrarEvento(nombre, lineas, invitados) {
    try {
      const previas = filas.filter(f => f.tipo === 'cuenta' && (f.persona || 'Carolina') === 'Carolina' && f.categoria === nombre && f.estado !== 'liquidado')
      if (previas.length && !window.confirm('Ya hay ' + previas.length + ' l\u00ednea(s) pendientes de "' + nombre + '". \u00bfLas reemplazo por estas?')) return
      for (const f of previas) await finBorrar(f.id)
      const invPrev = filas.filter(f => f.tipo === 'cuenta' && (f.persona || 'Carolina') === 'Carolina' && f.categoria === 'Invitados' && Number(f.monto) === 0 && String(f.descripcion || '').endsWith(' en ' + nombre))
      for (const f of invPrev) await finBorrar(f.id)
      for (const x of invitados || []) await finGuardar({ persona: 'Carolina', tipo: 'cuenta', categoria: 'Invitados', fecha: lineas[0].fecha, descripcion: x.nombre + ' en ' + nombre, monto: 0, total: x.costo, estado: 'liquidado' })
      for (const l of lineas) await finGuardar({ persona: 'Carolina', tipo: 'cuenta', categoria: nombre, estado: 'pendiente', ...l })
      await cargar()
      setPersonaSel('Carolina'); setTab('cuenta')
      avisar('success', 'Evento guardado: ' + lineas.length + ' l\u00ednea(s) en la cuenta con Carolina.')
    } catch (e) { avisar('error', e.message) }
  }
  async function registrarReparto(neto, n) {
    try {
      await guardar({ persona: 'Carolina', fecha: hoyISO(), tipo: 'cuenta', categoria: 'Gastos de Roberto', descripcion: 'Reparto de gastos (' + n + ' \u00edtem' + (n === 1 ? '' : 's') + ')', monto: neto, estado: 'pendiente' })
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
        {pestana('cuenta', 'ti-users', 'Cuentas')}
        {pestana('resumen', 'ti-report-analytics', 'Resumen')}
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

      {!loading && tab === 'cuenta' && (
        <>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginBottom: 10, paddingBottom: 2 }}>
            {nombres.map(n => {
              const sd = saldoDe(n)
              return (
                <button key={n} onClick={() => setPersonaSel(n)} style={{
                  flex: '0 0 auto', textAlign: 'left', padding: '8px 12px', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit',
                  border: '1px solid ' + (n === persona ? '#1a5e3a' : '#cbd5e1'), background: n === persona ? '#e8f3ec' : '#fff'
                }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{n}</div>
                  <div style={{ fontSize: 12, color: sd === 0 ? COL.mut : sd > 0 ? COL.ok : COL.mal }}>{sd === 0 ? 'En cero' : (sd > 0 ? 'Me debe ' : 'Le debo ') + formatMoney(Math.abs(sd))}</div>
                </button>
              )
            })}
            <button className="btn" style={{ flex: '0 0 auto' }} onClick={() => setModal({ tipo: 'cuenta', fila: null, persona: '' })}><i className="ti ti-user-plus"></i>Otra persona</button>
          </div>
          {nombres.length > 1 && <p style={{ fontSize: 12, color: COL.mut, margin: '0 0 12px' }}>En total me deben {formatMoney(totalMeDeben)}{totalDebo > 0 ? ' y yo debo ' + formatMoney(totalDebo) : ''}.</p>}
          {esCar(persona) && <CierreMes lineas={lineasCierre} aporteDef={aporteDef} deuda={Math.max(0, deuda)} onAgregar={(cat, pago) => setModal({ tipo: 'cuenta', fila: null, persona, cat, pago })} onEditar={x => setModal({ tipo: 'cuenta', fila: x })} onBorrar={borrar} onCerrar={cerrarMes} onEvento={() => setTab('calc')} />}
          {!esCar(persona) && <div className="kpi-grid">
            {hayDeuda && <div className="kpi"><div className="kpi-label">Deuda de {persona}</div><div className="kpi-value" style={{ fontSize: 22, color: deuda > 0 ? COL.ok : 'inherit' }}>{formatMoney(Math.max(0, deuda))}</div><div className="kpi-sub">Capital pendiente</div></div>}
            {hayDeuda && <div className="kpi"><div className="kpi-label">Otros pendientes</div><div className="kpi-value" style={{ fontSize: 22, color: otros === 0 ? 'inherit' : otros > 0 ? COL.ok : COL.mal }}>{formatMoney(Math.abs(otros))}</div><div className="kpi-sub">{textoSaldo(otros)}</div></div>}
            <div className="kpi"><div className="kpi-label">Saldo neto</div><div className="kpi-value" style={{ fontSize: 22, color: deuda + otros === 0 ? 'inherit' : deuda + otros > 0 ? COL.ok : COL.mal }}>{formatMoney(Math.abs(deuda + otros))}</div><div className="kpi-sub">{textoSaldo(deuda + otros)}</div></div>
          </div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
            {!esCar(persona) && <button className="btn primary" onClick={() => setModal({ tipo: 'cuenta', fila: null, persona })}><i className="ti ti-plus"></i>Agregar movimiento con {persona}</button>}
            {esCar(persona) && <button className="btn" onClick={() => setModal({ tipo: 'cuenta', fila: null, persona })}><i className="ti ti-plus"></i>Otro movimiento</button>}
            <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={verLiquidados} onChange={e => setVerLiquidados(e.target.checked)} />Ver liquidados
            </label>
          </div>
          {esCar(persona) && (
            <div className="card">
              <div className="card-title"><i className="ti ti-user-heart"></i>Gastos de Carolina en sus invitados</div>
              <div style={{ fontSize: 22, fontWeight: 700 }}>{formatMoney(totalInv)}</div>
              <div style={{ fontSize: 12, color: COL.mut, marginBottom: 6 }}>{invCar.length} {invCar.length === 1 ? 'registro' : 'registros'}, sin importar si ya se liquidaron.</div>
              {invCar.length === 0 && <p style={{ fontSize: 13, color: COL.mut, margin: 0 }}>Todav&iacute;a no hay. Al guardar un evento, marca a la persona como &quot;Invitado de Carolina&quot;, o usa el bot&oacute;n Invitados del cierre del mes.</p>}
              {invCar.map(f => (
                <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', borderTop: '0.5px solid #e2e8f0', fontSize: 13 }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{f.descripcion || 'Invitado'}<span style={{ display: 'block', fontSize: 11, color: COL.mut }}>{fmtFechaDMA(f.fecha)}</span></span>
                  <b style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatMoney(gastoInvF(f))}</b>
                </div>
              ))}
            </div>
          )}
          <div className="card">
            <div className="card-title"><i className="ti ti-arrows-exchange"></i>{esCar(persona) ? 'Historial de la deuda' : 'Movimientos con ' + persona}</div>
            {carVisibles.length === 0 && <p style={{ color: COL.mut, fontSize: 13 }}>No hay movimientos pendientes.</p>}
            {carVisibles.map(f => <FilaMov key={f.id} f={f} signed onEstado={cambiarEstado} onEditar={x => setModal({ tipo: 'cuenta', fila: x })} onBorrar={borrar} />)}
            <p style={{ fontSize: 11, color: COL.mut, margin: '10px 0 0' }}>{esCar(persona) ? 'Los gastos compartidos pendientes est\u00e1n arriba, en el cierre del mes. ' : ''}Verde: {persona} me debe. Rojo: yo le debo. Toca el estado para marcar un movimiento como liquidado.</p>
          </div>
        </>
      )}

      {!loading && tab === 'resumen' && <Resumen filas={filas} onEstado={cambiarEstado} onEditar={x => setModal({ tipo: x.tipo, fila: x })} onBorrar={borrar} />}

      {!loading && tab === 'calc' && (
        <>
          <CalcEvento onRegistrar={registrarEvento} />
          <CalcReparto onRegistrar={registrarReparto} />
        </>
      )}

      {modal && <FormMov tipo={modal.tipo} fila={modal.fila} fechaDef={fechaDef} personaDef={modal.persona || ''} catDef={modal.cat || ''} pagoDef={modal.pago || ''} personas={nombres} onClose={() => setModal(null)} onSave={guardar} />}
    </div>
  )
}
