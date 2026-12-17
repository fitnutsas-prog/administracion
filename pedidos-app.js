// Control de Pedidos como parte de la app (antes se veía solo la página del Apps Script "Control de Pedidos FitNut").
// Los datos los sigue armando la tarea programada (pedidos de Chess y padrón de ARCA, mar y jue) y los deja en el script.
// La app los trae del script (?formato=json), guarda cada control en la base y suma lo que el script no tenía:
// qué se hizo con cada pedido (avisado, corregido, no se factura), quién y cuándo, mensajes por vendedor e historial.
(function(){
const TZ = 'America/Argentina/Cordoba';
const EST_PED = [['', 'Pendiente'], ['avisado', 'Avisé al vendedor'], ['corregido', 'Corregido en Chess'], ['pago', 'Pagó: se factura'], ['nofact', 'No se factura']];
const EST_TIPO = [['', 'Pendiente'], ['cambiado', 'Cambiado en Chess'], ['ok', 'Está bien así']];
const EST_DEMO = [['', 'Pendiente'], ['pasado', 'Pasado a DEMO'], ['nofact', 'No se factura']];
const ABIERTO = e => !e || e === 'avisado';
let D = null, H = [], G = {}, RAIZ = null, HERR = null, tab = 'ped', vend = 'Todos', ver = 'pend', cargando = false, YO = '', aviso = '', sinBase = false;
try { const t = localStorage.getItem('ped_tab2'); if (['ped', 'cc', 'msg', 'hist'].includes(t)) tab = t; } catch (_) {}

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pesos = n => '$ ' + Math.round(Number(n) || 0).toLocaleString('es-AR');
const nrm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
const fAR = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : (s || ''); };
const fhora = s => s ? new Date(s).toLocaleString('es-AR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '';
function chk(res){ if (res.error) throw new Error(res.error.message); return res.data; }
const pasa = r => vend === 'Todos' || r.vendedor === vend;

// claves de gestión: duran mientras el pedido siga apareciendo en los controles
const kArca = r => 'arca-' + r.nroped;
const kCc = r => 'cc-' + r.nroped;
const kTipo = r => 'tipo-' + (String(r.cuit || '').replace(/\D/g, '') || nrm(r.cliente));
const kDemo = r => 'demo-' + nrm(r.cliente) + '-' + (r.en01 || []).join('.');

function resumen(d){
  const dm = (d.demo && d.demo.clientes) || [];
  return { arca: (d.arca || []).length, tipo: (d.cambiarTipo || []).length, cc: (d.ctacte || []).length, deud: (d.deudores || []).length,
    demo: dm.filter(r => (r.en01 || []).length).length, ped: Number(d.pedidos) || 0, cli: Number(d.clientes) || 0, sig: JSON.stringify(d).length };
}

/* ---------------- datos ---------------- */
async function traerScript(){
  if (!HERR || !HERR.url || typeof datosScript !== 'function') throw new Error('La herramienta no tiene el link del script');
  const d = await datosScript(HERR);
  if (!d || d.error || !d.fecha) throw new Error(d && d.error ? d.error : 'El script no devolvió datos');
  return d;
}
async function getDatos(){
  aviso = ''; sinBase = false;
  let hist = [];
  try { hist = chk(await sb.from('ped_control').select('fecha,r,ts').order('fecha', { ascending: false }).limit(60)); }
  catch (e) { sinBase = true; console.warn('ped_control', e); }
  // Lo último que dejó la tarea programada directo en la base (ped_subir) y, de respaldo, lo que tiene el script viejo
  let d = null, dbRow = null;
  if (!sinBase && hist.length) { try { dbRow = chk(await sb.from('ped_control').select('fecha,d,r').eq('fecha', hist[0].fecha).maybeSingle()); } catch (e) { console.warn('ultimo control', e); } }
  let sd = null;
  try { sd = await traerScript(); } catch (e) { if (!dbRow) aviso = 'No pude traer el último control del script (' + (e.message || e) + ').'; }
  const sigS = sd ? resumen(sd).sig : null;
  const scriptMasNuevo = sd && (!dbRow || sd.fecha > dbRow.fecha || (sd.fecha === dbRow.fecha && !(dbRow.r && dbRow.r.fuente === 'tarea') && (!dbRow.r || dbRow.r.sig !== sigS)));
  if (scriptMasNuevo) {
    d = sd;
    if (!sinBase) {
      const r = resumen(d);
      try {
        chk(await sb.from('ped_control').upsert({ fecha: d.fecha, d, r, ts: new Date().toISOString() }));
        hist = [{ fecha: d.fecha, r, ts: new Date().toISOString() }].concat(hist.filter(h => h.fecha !== d.fecha)).sort((a, b) => a.fecha < b.fecha ? 1 : -1);
      } catch (e) { console.warn('guardar control', e); }
    }
  } else if (dbRow) d = dbRow.d;
  if (!d) throw new Error(aviso || 'Todavía no hay datos');
  let gest = {};
  if (!sinBase) { try { chk(await sb.from('ped_gest').select('*')).forEach(g => gest[g.k] = g); } catch (e) { sinBase = true; } }
  if (sinBase) aviso = (aviso ? aviso + ' ' : '') + 'Falta crear las tablas de Control de pedidos en la base: por ahora se ve todo pero no se guardan las gestiones.';
  return { d, hist, gest };
}
async function guardar(k, cambios, info){
  if (sinBase) throw new Error('falta crear las tablas en la base');
  const cur = G[k] || { k };
  const fila = Object.assign({}, cur, cambios, { ts: new Date().toISOString(), por: YO, info: Object.assign({}, cur.info || {}, info || {}) });
  chk(await sb.from('ped_gest').upsert(fila));
  G[k] = fila;
}

/* ---------------- mensajes ---------------- */
function pendVend(v){
  const d = D, out = [];
  (d.arca || []).filter(r => r.vendedor === v && ABIERTO((G[kArca(r)] || {}).e)).forEach(r => out.push('• Pedido ' + r.nroped + ' – ' + r.cliente + ': ' + r.motivo + ' en ARCA (tipo en Chess: ' + r.tipoiva + '). Hay que corregir el cliente para poder facturar.'));
  (d.ctacte || []).filter(r => r.vendedor === v && ABIERTO((G[kCc(r)] || {}).e)).forEach(r => out.push('• Pedido ' + r.nroped + ' – ' + r.cliente + ': tiene ' + r.vencidas + ' facturas vencidas (' + pesos(r.deuda) + ', la más vieja del ' + fAR(r.antigua) + '). Que pague antes de facturar.'));
  return out;
}
function textoVend(v){
  const l = pendVend(v);
  return l.length ? 'Hola ' + v + ', estos pedidos no se pueden facturar todavía (control del ' + fAR(D.fecha) + '):\n\n' + l.join('\n') + '\n\nAvisame cuando esté resuelto. Gracias!' : '';
}
const vendedores = () => (D.vendedores || []).map(v => v.n);

/* ---------------- pantalla ---------------- */
const CSS = `
#pd .pd-top{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:4px 0 10px}
#pd .pd-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
#pd .pd-tabs button{background:#fff;color:var(--texto);border:1px solid var(--borde);font-weight:600}
#pd .pd-tabs button.on{background:var(--marca);border-color:var(--marca);color:#fff}
#pd .pd-tabs button small{font-weight:400;opacity:.8;margin-left:4px}
#pd .pd-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
#pd .chipb{background:#fff;color:var(--texto);border:1px solid var(--borde);border-radius:999px;padding:4px 10px;font-size:13px;font-weight:500}
#pd .chipb.on{background:var(--hl);border-color:var(--marca);color:var(--marca);font-weight:700}
#pd .pd-seg{display:inline-flex;border:1px solid var(--borde);border-radius:8px;overflow:hidden;margin-left:auto}#pd .pd-seg button{border:0;border-radius:0;background:#fff;color:var(--texto);padding:6px 10px;font-size:13px}#pd .pd-seg button.on{background:var(--hl);font-weight:600}
#pd .pd-tab{border:1px solid var(--borde);border-radius:10px;overflow:hidden;background:#fff}
#pd .pd-row{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:6px 14px;align-items:start;padding:11px 14px;border-top:1px solid var(--borde)}
#pd .pd-row:first-child{border-top:0}#pd .pd-row.hecho{opacity:.6}
#pd .nm{font-weight:700;font-size:15px}
#pd .chips{display:flex;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--suave);align-items:center;margin-top:3px}
#pd .chip{background:var(--hl);color:var(--marca);border-radius:999px;padding:2px 8px;font-weight:600}
#pd .chip.mal{background:#fdecea;color:var(--rojo)}#pd .chip.med{background:#fff4e0;color:var(--naranja)}#pd .chip.ok{background:#e7f4ec;color:var(--acento)}
#pd .ln{font-size:13px;line-height:1.4;margin-top:4px}#pd .ln b{color:var(--suave);font-weight:600}
#pd .gest{display:grid;gap:6px}#pd .gest select,#pd .gest input{width:100%;font:inherit;font-size:13px}
#pd .ok2{font-size:12px;color:var(--suave)}
#pd .kp{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-bottom:12px}
#pd .kp div{background:#fff;border:1px solid var(--borde);border-radius:10px;padding:10px 12px;font-size:12px;color:var(--suave)}
#pd .kp b{display:block;font-size:20px;color:var(--texto)}#pd .kp b.v{color:var(--rojo)}#pd .kp b.n{color:var(--naranja)}
#pd .aviso{background:#fff4e0;border:1px solid #f3d9a8;border-radius:10px;padding:8px 12px;font-size:13px;margin-bottom:10px}
#pd pre.msg{margin:8px 0;max-height:320px;overflow:auto;font-size:13px;line-height:1.5;white-space:pre-wrap;background:#f6f7fb;border-radius:8px;padding:10px}
#pd table{width:100%;border-collapse:collapse;font-size:13px}#pd th,#pd td{padding:6px 8px;border-bottom:1px solid #eef0f5;text-align:left;vertical-align:top}#pd th{font-size:11px;text-transform:uppercase;color:var(--suave);letter-spacing:.04em}#pd td.n,#pd th.n{text-align:right;white-space:nowrap}
#pd tr.hot td{background:#fdecea}
#pd .pd-toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:var(--texto);color:#fff;padding:8px 14px;border-radius:8px;font-size:14px;z-index:50}
@media (max-width:760px){#pd .pd-row{grid-template-columns:1fr}#pd .pd-seg{margin-left:0}}
`;
function gestHTML(k, opciones, extra){
  const g = G[k] || {};
  return `<div class="gest" data-k="${esc(k)}" data-info="${esc(JSON.stringify(extra || {}))}">
    <select data-f="e" aria-label="Qué se hizo">${opciones.map(([v, t]) => `<option value="${v}" ${v === (g.e || '') ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <input type="text" data-f="nota" value="${esc(g.nota || '')}" placeholder="Nota (si querés)">
    <span class="ok2">${g.ts ? 'Guardado ' + fhora(g.ts) + (g.por ? ' · ' + esc(g.por) : '') : ''}</span></div>`;
}
const filtrarVer = (l, kf) => ver === 'todos' ? l : l.filter(r => ABIERTO((G[kf(r)] || {}).e) === (ver === 'pend'));
const vacio = t => `<div class="tarjeta fuente">${t}</div>`;
function arcaHTML(){
  const l = filtrarVer((D.arca || []).filter(pasa), kArca), i = D.informe || {};
  return (l.length ? '<div class="pd-tab">' + l.map(r => `<div class="pd-row ${ABIERTO((G[kArca(r)] || {}).e) ? '' : 'hecho'}">
      <div><div class="nm">${esc(r.cliente)}</div><div class="chips"><span class="chip">Pedido ${esc(r.nroped)}</span><span>${esc(r.vendedor)}</span><span class="chip mal">${esc(r.motivo)}</span><span>Tipo en Chess: ${esc(r.tipoiva)}</span><span>${r.empresa === 'DEMO' ? '<span class="chip ok">DEMO</span>' : 'Empresa 01'}</span></div></div>
      ${gestHTML(kArca(r), EST_PED, { cliente: r.cliente, vendedor: r.vendedor, nroped: r.nroped, motivo: r.motivo })}</div>`).join('') + '</div>' : vacio(ver === 'pend' ? 'No quedan pedidos con problemas de ARCA' + (vend !== 'Todos' ? ' de ' + esc(vend) : '') + '.' : 'Nada para mostrar.'))
    + `<p class="fuente">Informe de ARCA: ${i.error_real || 0} clientes con error real (${i.no_padron || 0} fuera del padrón, ${i.otra_categoria || 0} con otra categoría). Se ignoran ${i.ignorados || 0} que solo coinciden con otra cuenta.</p>`;
}
const conPed = r => (r.pedidos || []).length > 0;
function tipoHTML(){
  const todos = D.cambiarTipo || [], l = filtrarVer(todos.filter(conPed), kTipo), sin = todos.filter(r => !conPed(r));
  const fila = r => `<div class="pd-row ${ABIERTO((G[kTipo(r)] || {}).e) ? '' : 'hecho'}">
      <div><div class="nm">${esc(r.cliente)}</div><div class="chips"><span>CUIT ${esc(r.cuit)}</span><span>Hoy: <b>${esc(r.tipoiva)}</b></span><span class="chip ok">Sugerido: ${esc(r.sugerido || '?')}</span>${conPed(r) ? '<span class="chip mal">Pedido ' + esc(r.pedidos.join(', ')) + '</span>' : '<span>Sin pedido</span>'}</div>
      ${r.sugerencia ? `<div class="ln fuente">${esc(r.sugerencia)}</div>` : ''}</div>
      ${gestHTML(kTipo(r), EST_TIPO, { cliente: r.cliente, cuit: r.cuit, sugerido: r.sugerido })}</div>`;
  return (l.length ? '<div class="pd-tab">' + l.map(fila).join('') + '</div>' : vacio('Ningún cliente con pedido para cambiar de tipo.'))
    + (sin.length ? `<details class="tarjeta"><summary>Para cambiar de tipo pero sin pedido hoy (${sin.length})</summary><div class="pd-tab" style="margin-top:8px">${sin.map(fila).join('')}</div></details>` : '')
    + '<p class="fuente">ARCA tiene a estos clientes inscriptos con otra categoría, pero el informe no dice cuál. El tipo sugerido es una estimación a confirmar. Hay que cambiarlo en Chess.</p>';
}
function ccHTML(){
  const l = filtrarVer((D.ctacte || []).filter(pasa), kCc).sort((a, b) => b.vencidas - a.vencidas || b.deuda - a.deuda);
  return (l.length ? '<div class="pd-tab">' + l.map(r => `<div class="pd-row ${ABIERTO((G[kCc(r)] || {}).e) ? '' : 'hecho'}">
      <div><div class="nm">${esc(r.cliente)}</div><div class="chips"><span class="chip">Pedido ${esc(r.nroped)}</span><span>${esc(r.vendedor)}</span><span class="chip med">${esc(r.vencidas)} vencidas</span><span>Deuda vencida <b>${pesos(r.deuda)}</b></span><span>Más antigua ${fAR(r.antigua)}</span></div></div>
      ${gestHTML(kCc(r), EST_PED, { cliente: r.cliente, vendedor: r.vendedor, nroped: r.nroped, deuda: r.deuda })}</div>`).join('') + '</div>' : vacio(ver === 'pend' ? 'No quedan pedidos de clientes con más de 2 vencidas' + (vend !== 'Todos' ? ' de ' + esc(vend) : '') + '.' : 'Nada para mostrar.'))
    + '<p class="fuente">Una factura cuenta como vencida si tiene saldo y vence antes de la fecha del control. No cuentan notas de crédito ni cuentas internas.</p>';
}
function deudHTML(){
  const l = (D.deudores || []).filter(pasa).filter(r => !conPed(r)).sort((a, b) => b.vencidas - a.vencidas || b.deuda - a.deuda);
  return l.length ? `<details class="tarjeta"><summary>Con más de 2 vencidas pero sin pedido hoy (${l.length})</summary><table style="margin-top:8px"><thead><tr><th>Vendedor</th><th>Cliente</th><th class="n">Vencidas</th><th class="n">Deuda vencida</th><th>Más antigua</th></tr></thead><tbody>
    ${l.map(r => `<tr><td>${esc(r.vendedor)}</td><td>${esc(r.cliente)}</td><td class="n">${esc(r.vencidas)}</td><td class="n">${pesos(r.deuda)}</td><td>${fAR(r.antigua)}</td></tr>`).join('')}</tbody></table>
    <p class="fuente">Todavía no cargaron pedido. Si cargan uno, pasan a la lista de arriba. Los clientes de un conjunto figuran como Conjunto.</p></details>` : '';
}
function demoHTML(){
  const dm = (D.demo && D.demo.clientes) || [], l = ver === 'todos' ? dm : dm.filter(r => (r.en01 || []).length && ABIERTO((G[kDemo(r)] || {}).e) === (ver === 'pend'));
  return (l.length ? '<div class="pd-tab">' + l.map(r => { const a = r.enDemo || [], b = r.en01 || []; return `<div class="pd-row ${b.length && ABIERTO((G[kDemo(r)] || {}).e) ? '' : 'hecho'}">
      <div><div class="nm">${esc(r.cliente)}</div><div class="chips">${b.length ? '<span class="chip mal">Pasar a DEMO: ' + esc(b.join(', ')) + '</span>' : ''}${a.length ? '<span class="chip ok">Ya en DEMO: ' + esc(a.join(', ')) + '</span>' : ''}${a.length || b.length ? '' : '<span>Sin pedido hoy</span>'}</div>
      ${r.nota ? `<div class="ln"><b>Comentario:</b> ${esc(r.nota)}</div>` : ''}</div>
      ${b.length ? gestHTML(kDemo(r), EST_DEMO, { cliente: r.cliente, pedidos: b }) : '<div></div>'}</div>`; }).join('') + '</div>' : vacio(ver === 'pend' ? 'No hay pedidos para pasar a DEMO.' : 'Todavía no hay clientes anotados.'))
    + `<p class="fuente">${esc((D.demo && D.demo.resumen) || '')}</p>`;
}
function msgHTML(){
  const vs = vendedores().filter(v => vend === 'Todos' || v === vend);
  const items = vs.map(v => ({ v, t: textoVend(v), n: pendVend(v).length })).filter(x => x.n);
  if (!items.length) return vacio('Ningún vendedor tiene pedidos pendientes de avisar o corregir.');
  return '<p class="fuente" style="margin-top:0">Un mensaje por vendedor con sus pedidos trabados (ARCA y más de 2 vencidas) que todavía no se resolvieron. Al mandarlo, tocá "Marcar avisados".</p>' + items.map(x => `<div class="tarjeta"><b>${esc(x.v)}</b> <span class="fuente">${x.n} pedido${x.n === 1 ? '' : 's'}</span>
    <pre class="msg">${esc(x.t)}</pre><div class="pd-bar" style="margin:0"><button class="sec mini" data-copiar="${esc(x.v)}">Copiar</button><a href="https://wa.me/?text=${encodeURIComponent(x.t)}" target="_blank" rel="noopener"><button class="sec mini" type="button">Abrir en WhatsApp</button></a><button class="mini" data-avisar="${esc(x.v)}">Marcar avisados</button></div></div>`).join('');
}
function histHTML(){
  const hechos = {}; Object.values(G).forEach(g => { if (!g.e || !g.ts) return; const m = String(g.ts).slice(0, 7); hechos[m] = hechos[m] || {}; hechos[m][g.e] = (hechos[m][g.e] || 0) + 1; });
  const meses = Object.keys(hechos).sort().reverse().slice(0, 6);
  const nom = Object.fromEntries(EST_PED.concat(EST_TIPO, EST_DEMO));
  return `<h2 style="margin-top:0">Controles guardados</h2>${H.length ? `<div class="tarjeta"><table><thead><tr><th>Control</th><th class="n">Pedidos</th><th class="n">ARCA</th><th class="n">Cambiar tipo</th><th class="n">+2 vencidas</th><th class="n">Pasar a DEMO</th></tr></thead><tbody>
    ${H.map(h => { const r = h.r || {}; return `<tr><td>${fAR(h.fecha)}</td><td class="n">${r.ped || 0}</td><td class="n">${r.arca || 0}</td><td class="n">${r.tipo || 0}</td><td class="n">${r.cc || 0}</td><td class="n">${r.demo || 0}</td></tr>`; }).join('')}</tbody></table>
    <p class="fuente">Se guarda un control cada vez que la tarea programada deja uno nuevo y alguien abre esta pantalla.</p></div>` : vacio(sinBase ? 'Cuando se creen las tablas en la base, acá van a quedar todos los controles.' : 'Todavía no hay controles guardados.')}
    <h2>Gestiones por mes</h2>${meses.length ? `<div class="tarjeta"><table><thead><tr><th>Mes</th><th>Qué se hizo</th></tr></thead><tbody>${meses.map(m => `<tr><td>${m.slice(5)}/${m.slice(0, 4)}</td><td>${Object.keys(hechos[m]).map(e => esc(nom[e] || e) + ': ' + hechos[m][e]).join(' · ')}</td></tr>`).join('')}</tbody></table></div>` : vacio('Todavía no hay gestiones cargadas.')}`;
}
const sec = (t, sub) => `<h2>${t}${sub ? ' <span class="fuente" style="font-weight:400">' + sub + '</span>' : ''}</h2>`;
function render(){
  if (!RAIZ || !D) return;
  const d = D, vs = ['Todos'].concat(vendedores());
  if (!vs.includes(vend)) vend = 'Todos';
  const abArca = (d.arca || []).filter(r => pasa(r) && ABIERTO((G[kArca(r)] || {}).e));
  const abTipo = (d.cambiarTipo || []).filter(r => conPed(r) && ABIERTO((G[kTipo(r)] || {}).e));
  const abDemo = ((d.demo && d.demo.clientes) || []).filter(r => (r.en01 || []).length && ABIERTO((G[kDemo(r)] || {}).e));
  const abCc = (d.ctacte || []).filter(r => pasa(r) && ABIERTO((G[kCc(r)] || {}).e));
  const nPed = abArca.length + abTipo.length + abDemo.length;
  const deudaCc = abCc.reduce((t, r) => t + (Number(r.deuda) || 0), 0);
  const nMsg = vendedores().filter(v => (vend === 'Todos' || v === vend) && pendVend(v).length).length;
  const tabs = [['ped', 'PEDIDOS', nPed], ['cc', 'CTAS CTES', abCc.length], ['msg', 'Mensajes', nMsg], ['hist', 'Historial', '']];
  const conVer = tab === 'ped' || tab === 'cc', conVend = tab !== 'hist';
  let h = `<div class="pd-top"><span class="fuente">Control del <b>${fAR(d.fecha)}</b>${d.padron ? ' · ' + esc(d.padron) : ''}${d.proxima ? ' · Próxima corrida: ' + esc(d.proxima) : ''} · ${d.pedidos || 0} pedidos sin facturar revisados (${d.clientes || 0} clientes)</span><button class="sec mini" data-reload="1">Actualizar</button></div>
    ${aviso ? `<div class="aviso">${esc(aviso)}</div>` : ''}
    <div class="kp"><div>PEDIDOS · mal en ARCA<b class="${abArca.length ? 'v' : ''}">${abArca.length}</b>sin resolver</div><div>PEDIDOS · cambiar tipo<b class="${abTipo.length ? 'n' : ''}">${abTipo.length}</b>clientes con pedido</div><div>PEDIDOS · pasar a DEMO<b class="${abDemo.length ? 'n' : ''}">${abDemo.length}</b>clientes</div><div>CTAS CTES · más de 2 vencidas<b class="${abCc.length ? 'v' : ''}">${abCc.length}</b>pedidos trabados · ${pesos(deudaCc)}</div></div>
    <div class="pd-tabs">${tabs.map(([k, n, c]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${n}${c !== '' ? '<small>' + c + '</small>' : ''}</button>`).join('')}</div>`;
  if (conVend || conVer) h += `<div class="pd-bar">${conVend ? vs.map(v => { const p = v === 'Todos' ? null : (d.vendedores || []).find(x => x.n === v); return `<button class="chipb ${v === vend ? 'on' : ''}" data-vend="${esc(v)}">${esc(v)}${p ? ' (' + p.p + ')' : ''}</button>`; }).join('') : ''}
    ${conVer ? `<span class="pd-seg">${[['pend', 'Pendientes'], ['hechos', 'Resueltos'], ['todos', 'Todos']].map(([k, t]) => `<button data-ver="${k}" class="${ver === k ? 'on' : ''}">${t}</button>`).join('')}</span>` : ''}</div>`;
  if (tab === 'ped') h += `<p class="fuente" style="margin-top:0">Pedidos cargados que no se pueden facturar porque el cliente tiene un problema de datos (ARCA, tipo de contribuyente, empresa).</p>`
    + sec('ARCA: pedidos con el cliente mal inscripto', abArca.length + ' sin resolver') + arcaHTML()
    + sec('Cambiar el tipo de contribuyente en Chess', 'solo clientes con pedido') + tipoHTML()
    + sec('Pedidos para pasar a DEMO', abDemo.length + ' sin resolver') + demoHTML();
  else if (tab === 'cc') h += `<p class="fuente" style="margin-top:0">Pedidos cargados de clientes con más de 2 facturas vencidas: hay que avisar que paguen antes de facturar.</p>`
    + sec('Pedidos trabados por deuda', abCc.length + ' sin resolver · ' + pesos(deudaCc)) + ccHTML() + deudHTML();
  else if (tab === 'msg') h += msgHTML();
  else h += histHTML();
  RAIZ.innerHTML = h;
}
function toast(m){ let t = document.getElementById('pdToast'); if (!t) { t = document.createElement('div'); t.id = 'pdToast'; t.className = 'pd-toast'; document.body.appendChild(t); } t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2200); }
async function clic(e){
  const b = e.target.closest('[data-tab],[data-reload],[data-vend],[data-ver],[data-copiar],[data-avisar]'); if (!b) return;
  if (b.dataset.reload) return cargar();
  if (b.dataset.tab) { tab = b.dataset.tab; try { localStorage.setItem('ped_tab2', tab); } catch (_) {} return render(); }
  if (b.dataset.vend) { vend = b.dataset.vend; return render(); }
  if (b.dataset.ver) { ver = b.dataset.ver; return render(); }
  if (b.dataset.copiar) { try { await navigator.clipboard.writeText(textoVend(b.dataset.copiar)); toast('Copiado'); } catch (_) { toast('No pude copiar'); } return; }
  if (b.dataset.avisar) {
    const v = b.dataset.avisar; b.disabled = true;
    try {
      const l = (D.arca || []).filter(r => r.vendedor === v && !(G[kArca(r)] || {}).e).map(r => [kArca(r), r])
        .concat((D.ctacte || []).filter(r => r.vendedor === v && !(G[kCc(r)] || {}).e).map(r => [kCc(r), r]));
      for (const [k, r] of l) await guardar(k, { e: 'avisado' }, { cliente: r.cliente, vendedor: r.vendedor, nroped: r.nroped });
      toast(l.length ? 'Marcados como avisados' : 'Ya estaban avisados'); render();
    } catch (err) { b.disabled = false; toast('No se pudo guardar: ' + err.message); }
  }
}
async function cambio(e){
  const t = e.target, box = t.closest('.gest[data-k]'); if (!box || !t.dataset.f) return;
  const s = box.querySelector('.ok2'), k = box.dataset.k;
  let info = {}; try { info = JSON.parse(box.dataset.info || '{}'); } catch (_) {}
  try {
    if (s) s.textContent = 'Guardando…';
    await guardar(k, { [t.dataset.f]: t.value.trim() }, info);
    if (t.dataset.f === 'e') render(); else if (s) s.textContent = 'Guardado ' + fhora(G[k].ts) + ' · ' + YO;
  } catch (err) { if (s) s.textContent = 'No se pudo guardar: ' + err.message; }
}
async function cargar(callado){
  if (cargando) return; cargando = true;
  if (!callado && RAIZ) RAIZ.innerHTML = '<div class="tarjeta fuente">Cargando el control de pedidos…</div>';
  try { YO = (perfil && (perfil.nombre || perfil.usuario)) || ''; const r = await getDatos(); D = r.d; H = r.hist; G = r.gest; render(); }
  catch (e) {
    if (RAIZ) RAIZ.innerHTML = `<div class="tarjeta"><b>No pude cargar el control de pedidos.</b><br>${esc(e.message || e)}${HERR && HERR.url ? `<br><a href="${esc(HERR.url)}" target="_blank" rel="noopener">Abrir la herramienta original</a>` : ''}</div>`;
  } finally { cargando = false; }
}
window.verPedidosApp = function(c, h){
  HERR = h || HERR;
  if (!document.getElementById('pdCss')) { const st = document.createElement('style'); st.id = 'pdCss'; st.textContent = CSS; document.head.appendChild(st); }
  RAIZ = el('div', { id: 'pd' });
  RAIZ.addEventListener('click', clic); RAIZ.addEventListener('change', cambio);
  c.append(RAIZ);
  if (h && h.url) c.append(el('p', { class: 'fuente' }, 'Los datos los sigue armando la tarea programada (pedidos de Chess y padrón de ARCA). ',
    el('a', { href: h.url, target: '_blank', rel: 'noopener' }, 'Ver la herramienta original')));
  if (D) render();
  cargar(!!D);
};
})();
