// Control de precios y stock como parte de la app (antes se veía solo la página del Apps Script "Control de precios y stock").
// El script sigue consultando Chess (stock y listas) y las plantillas de compra; la app trae su salida ?formato=json y la muestra
// con el mismo aspecto que el resto: faltantes, venta menor o igual a la compra y productos repetidos con distinto código.
(function(){
const ESTADOS = ['Completo', 'Falta compra', 'Falta venta', 'Falta compra y venta'];
const COLORES = ['#c9cec7', '#d99a2b', '#c4552d', '#7a1f1a'];
const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const quitar = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const CHESS = 'https://fitnut.chesserp.com/AR1175/web/api/chess/v1';
const EXCLUIR = ['exhi', 'exhibidor', 'exhibidores', 'pop', 'caramelera', 'librito', 'botadero'];
const IGNORAR = ['hileret', 'forte'];
const SINON = { sob: 'sobres', sobre: 'sobres', cc: 'ml', gr: 'g', grs: 'g' };
let D = null, RAIZ = null, HERR = null, cargando = false, error = '', fuente = 'script', aviso = '';
const credGuardada = () => { try { return JSON.parse(localStorage.getItem('pr_chess') || 'null'); } catch (_) { return null; } };
let filtro = 'faltas', q = '', clave = 'codigo', dir = 1;

async function traerScript(forzar){
  const u = new URL(HERR.url);
  u.searchParams.set('formato', 'json');
  if (forzar) u.searchParams.set('forzar', '1');
  const r = await fetch(u.toString());
  if (!r.ok) throw new Error('El script respondió ' + r.status);
  const d = await r.json();
  if (d && d.error) throw new Error(d.error);
  return d;
}

// ───────── Datos de Chess guardados por Supabase (sin script): la app los lee al instante ─────────
// Los precios de compra salen de las plantillas, que todavía lee el script: se guardan en la base para no esperarlo cada vez.
async function leerCompraGuardada(){ try { const r = await sb.from('cob_config').select('valor').eq('clave', 'PRECIOS_COMPRA').maybeSingle(); return (r.data && JSON.parse(r.data.valor)) || null; } catch (_) { return null; } }
async function refrescarCompra(forzar){
  const s = await traerScript(forzar), m = {};
  (s.filas || []).forEach(r => { if (r.compra) m[r.codigo] = r.compra; });
  (s.repetidos || []).forEach(g => g.codigos.forEach(x => { if (x.compra) m[x.codigo] = x.compra; }));
  const v = { m, f: s.compra_fecha || null, t: Date.now() };
  try { await sb.from('cob_config').upsert({ clave: 'PRECIOS_COMPRA', valor: JSON.stringify(v) }); } catch (_) {}
  return v;
}
async function traerSupabase(compra){
  const r = await sb.from('chess_cache').select('clave,datos,ts');
  if (r.error || !r.data || r.data.length < 4) throw new Error('Todavía no hay datos de Chess guardados en la base');
  const m = {}; r.data.forEach(x => { m[x.clave] = x; });
  const articulos = [].concat(...(m.articulos.datos || []).map(filas_));
  const stock = filas_(m.stock.datos);
  const listas = [{ nombre: 'Lista 1', filas: filas_(m.lista1.datos) }, { nombre: 'Lista 2', filas: filas_(m.lista2.datos) }];
  if (!articulos.length) throw new Error('Chess no devolvió artículos activos.');
  const ts = new Date(m.stock.ts), f = new Date(ts.getTime() - 3 * 3600e3).toISOString().slice(0, 10);
  const out = calcular_({ articulos, stock, listas, compra: (compra && compra.m) || {}, hoy: f });
  out.generado = ts.toISOString(); out.compra_fecha = (compra && compra.f) || null;
  return out;
}

// ───────── Chess directo (la app le pregunta a Chess con el usuario que cargás acá; no se sube a ningún lado) ─────────
const norm_ = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const codigo_ = v => { const s = String(v).trim().toUpperCase(); return /^\d+$/.test(s) ? (s.replace(/^0+/, '') || s) : s; };
const num_ = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const red_ = n => Math.round(n * 100) / 100;
const porCod_ = (a, b) => (/^\d+$/.test(a) ? Number(a) : 0) - (/^\d+$/.test(b) ? Number(b) : 0);
const verdad_ = v => v === true || ['true', 'si', 's', '1'].indexOf(norm_(v)) >= 0;
function firma_(desc){
  const n = norm_(desc).replace(/(?<=\d)(?=[a-z])|(?<=[a-z])(?=\d)/g, ' ');
  const toks = n.split(' ').filter(Boolean).map(t => SINON[t] || t);
  return toks.filter(t => IGNORAR.indexOf(t) < 0 && !/^\d+$/.test(t)).sort().join(' ') + '|' + toks.filter(t => /^\d+$/.test(t)).join(' ');
}
function filas_(data){
  if (data == null) return [];
  if (Array.isArray(data)) return data;
  if (typeof data !== 'object') return [];
  if (data.error && (!Array.isArray(data.error) || data.error.length)) {
    if (norm_(JSON.stringify(data.error)).indexOf('no se encontro informacion') >= 0) return [];
    throw new Error('Error de la API de Chess: ' + JSON.stringify(data.error).slice(0, 200));
  }
  const ks = Object.keys(data);
  for (const k of ks) { const v = data[k]; if (k !== 'error' && Array.isArray(v) && v.length) return v; }
  for (const k of ks) { const v = data[k]; if (v && typeof v === 'object' && !Array.isArray(v)) { const sub = filas_(v); if (sub.length) return sub; } }
  return [];
}
function calcular_(datos){
  const arts = new Map(), upb = new Map(); let excluidos = 0;
  datos.articulos.forEach(r => {
    if (r.idArticulo == null) return;
    const d = String(r.desArticulo || r.desCortaArticulo || '').trim();
    if (norm_(d).split(' ').some(t => EXCLUIR.indexOf(t) >= 0)) { excluidos++; return; }
    arts.set(codigo_(r.idArticulo), d); upb.set(codigo_(r.idArticulo), num_(r.unidadesBulto) || 1);
  });
  const st = new Map();
  datos.stock.forEach(r => { if (r.idArticulo == null) return; const c = codigo_(r.idArticulo); const s = st.get(c) || { b: 0, u: 0 }; s.b += num_(r.cantBultos); s.u += num_(r.cantUnidades); st.set(c, s); });
  const ventas = datos.listas.map(l => { const m = new Map(); l.filas.forEach(r => {
    if (verdad_(r.Anulado) || r.id_articulo == null) return;
    const hasta = String(r.fecha_hora_vigente_hasta || '').slice(0, 10); if (hasta && hasta < datos.hoy) return;
    const c = codigo_(r.id_articulo); m.set(c, Math.max(num_(r.Precio_Base), m.get(c) || 0)); }); return m; });
  const compra = datos.compra || {}, hayCompra = Object.keys(compra).length > 0;
  const pc = c => hayCompra && compra[c] > 0 ? compra[c] : null;
  const filas = [];
  Array.from(st.keys()).sort(porCod_).forEach(c => {
    const s = st.get(c); if (!arts.has(c) || !(s.b > 0 || s.u > 0)) return;
    const comp = pc(c), vs = ventas.map(m => m.get(c) || null);
    const fc = hayCompra && !comp, fv = vs.some(p => !p);
    filas.push({ codigo: c, producto: arts.get(c), bultos: red_(s.b), unidades: red_(s.u), valor: comp ? (s.b + s.u / upb.get(c)) * comp : null, compra: comp, venta_l1: vs[0] || null, venta_l2: vs.length > 1 ? vs[1] : null,
      estado: fc && fv ? 'Falta compra y venta' : fc ? 'Falta compra' : fv ? 'Falta venta' : 'Completo' });
  });
  const porDesc = new Map();
  arts.forEach((d, c) => { const k = firma_(d); if (!porDesc.has(k)) porDesc.set(k, []); porDesc.get(k).push(c); });
  const repetidos = [];
  porDesc.forEach(cods => {
    if (cods.length < 2) return;
    const grupo = cods.sort(porCod_).map(c => { const s = st.get(c) || { b: 0, u: 0 }; const vs = ventas.map(m => m.get(c) || null);
      const f = { codigo: c, descripcion: arts.get(c), bultos: red_(s.b), unidades: red_(s.u), compra: pc(c), venta_l1: vs[0] || null, venta_l2: vs.length > 1 ? vs[1] : null };
      f.con_datos = f.bultos > 0 || f.unidades > 0 || !!f.compra || vs.some(Boolean); return f; });
    if (grupo.filter(g => g.con_datos).length >= 2) repetidos.push({ descripcion: arts.get(cods[0]), codigos: grupo });
  });
  return { fecha: datos.hoy, articulos_activos: arts.size, excluidos, hay_compra: hayCompra, filas, repetidos };
}
async function pedirChess(ruta, params){
  const q = Object.keys(params || {}).filter(k => params[k] != null).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k]))).join('&');
  const r = await fetch(CHESS + ruta + (q ? '?' + q : ''), { credentials: 'include', headers: { Accept: 'application/json' } });
  if (r.status === 401 || r.status === 403) throw new Error('Chess no aceptó la sesión (' + r.status + ')');
  if (!r.ok) throw new Error('Chess respondió ' + r.status + ' en ' + ruta);
  const t = await r.text(); return t && t.trim() ? JSON.parse(t) : null;
}
async function traerChess(cred){
  const l = await fetch(CHESS + '/auth/login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: cred.u, password: cred.p }) });
  const ses = l.ok ? await l.json() : null;
  if (!ses || !ses.sessionId) throw new Error('Chess no devolvió sesión: revisá el usuario y la clave.');
  const f = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), p = f.split('-');
  const d1 = await pedirChess('/articulos/', { anulado: false, nroLote: 1 });
  const mt = /(\d+)\s*\/\s*(\d+)/.exec(d1 && d1.cantArticulos ? String(d1.cantArticulos) : '');
  const total = mt ? Number(mt[2]) : 1;
  let articulos = filas_(d1);
  for (let n = 2; n <= total; n++) articulos = articulos.concat(filas_(await pedirChess('/articulos/', { anulado: false, nroLote: n })));
  const stock = filas_(await pedirChess('/stock/', { idDeposito: 1, frescura: false, fechaStock: p[2] + '/' + p[1] + '/' + p[0] }));
  const listas = [];
  for (const n of [1, 2]) listas.push({ nombre: 'Lista ' + n, filas: filas_(await pedirChess('/listaPrecios/', { Lista: n })) });
  if (!articulos.length) throw new Error('Chess no devolvió artículos activos.');
  // los precios de compra no están en la API de Chess: salen de las plantillas, que lee el script
  let compra = {}, cf = null;
  try { const s = await traerScript(false); (s.filas || []).forEach(r => { if (r.compra) compra[r.codigo] = r.compra; });
    (s.repetidos || []).forEach(g => g.codigos.forEach(x => { if (x.compra) compra[x.codigo] = x.compra; })); cf = s.compra_fecha; } catch (_) {}
  const out = calcular_({ articulos, stock, listas, compra, hoy: f });
  out.generado = new Date().toISOString(); out.compra_fecha = cf;
  return out;
}
const guardarUlt = d => { try { localStorage.setItem('pr_ult', JSON.stringify({ t: Date.now(), d })); } catch (_) {} };
const leerUlt = () => { try { return JSON.parse(localStorage.getItem('pr_ult') || 'null'); } catch (_) { return null; } };
let tFresco = 0;
async function cargar(forzar){
  if (cargando) return;
  // datos de hace menos de 10 minutos: no se vuelve a consultar (Chess limita la cantidad de consultas y responde 429)
  if (!forzar && D && Date.now() - tFresco < 600000) { render(); return; }
  // se muestra al instante lo último guardado en este navegador y se actualiza por detrás (así no hay que esperar al script)
  if (!D) { const u0 = leerUlt(); if (u0 && u0.d) D = u0.d; }
  cargando = true; error = ''; render();
  const cred = credGuardada();
  try {
    // 1) lo que Supabase guardó de Chess (rápido); si no hay, 2) el script de siempre
    let deSupa = null;
    try {
      if (forzar) { try { await sb.rpc('chess_actualizar'); } catch (_) {} }
      let compra = await leerCompraGuardada();
      deSupa = await traerSupabase(compra);
      fuente = 'supabase'; aviso = '';
      if (!compra || forzar) refrescarCompra(!!forzar).then(c => traerSupabase(c)).then(x => { D = x; guardarUlt(D); render(); }).catch(() => {});
    } catch (_) { deSupa = null; }
    if (deSupa) { D = deSupa; }
    else if (cred) {
      try { D = await traerChess(cred); fuente = 'chess'; aviso = ''; }
      catch (e) { aviso = 'No pude consultar Chess directo (' + e.message + '). Se muestran los datos del script.'; D = await traerScript(forzar); fuente = 'script'; }
    } else { D = await traerScript(forzar); fuente = 'script'; aviso = ''; }
    tFresco = Date.now(); guardarUlt(D);
  } catch (e) {
    const u = leerUlt();
    if (u && u.d) { D = u.d; aviso = 'No pude actualizar ahora (Chess limita la cantidad de consultas seguidas; esperá unos minutos y tocá Actualizar). Se muestran los últimos datos guardados, de ' + new Date(u.t).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) + '.'; }
    else error = e.message;
  }
  cargando = false; render();
}

const pasa = r => {
  if (filtro === 'faltas' && r.estado === 'Completo') return false;
  if (filtro === 'compra' && !/compra/.test(r.estado)) return false;
  if (filtro === 'venta' && !/venta/.test(r.estado)) return false;
  if (q && !quitar(r.codigo + ' ' + r.producto).includes(q)) return false;
  return true;
};
function orden(a, b){
  let x = a[clave], y = b[clave];
  if (x == null && y == null) return 0;
  if (x == null) return 1;
  if (y == null) return -1;
  if (clave === 'codigo') { x = Number(x); y = Number(y); }
  if (typeof x === 'string') return x.localeCompare(y, 'es') * dir;
  return (x - y) * dir;
}
const precio = v => v == null ? '<td class="n falta">Falta</td>' : `<td class="n">${pesos.format(v)}</td>`;
const pill = e => `<span class="pill ${e === 'Completo' ? 'ok' : e === 'Falta compra' ? 'med' : 'mal'}">${esc(e)}</span>`;
const fAR = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : 'sin cargar'; };

function filasHTML(){
  const filas = D.filas || [];
  const vis = filas.filter(pasa).sort(orden);
  const cab = [['codigo', 'Código'], ['producto', 'Producto'], ['bultos', 'Bultos', 1], ['unidades', 'Unidades', 1], ['compra', 'Compra', 1], ['venta_l1', 'Lista 1 General', 1], ['venta_l2', 'Lista 2 Distri', 1], ['estado', 'Estado']];
  return `<p class="fuente">Mostrando ${nf.format(vis.length)} de ${nf.format(filas.length)} artículos con stock.</p>
  <div class="tabla-sc"><table><thead><tr>${cab.map(([k, t, n]) => `<th data-sort="${k}" class="${n ? 'n' : ''}">${t}${clave === k ? (dir === 1 ? ' ↑' : ' ↓') : ''}</th>`).join('')}</tr></thead>
  <tbody>${vis.map(r => `<tr><td>${esc(r.codigo)}</td><td>${esc(r.producto)}</td><td class="n">${nf.format(r.bultos)}</td><td class="n">${nf.format(r.unidades)}</td>${precio(r.compra)}${precio(r.venta_l1)}${precio(r.venta_l2)}<td>${pill(r.estado)}</td></tr>`).join('')}</tbody></table></div>`;
}
function conexionHTML(){
  return `<details class="tarjeta" id="prCon"><summary><b>Datos directo de Chess</b> · ahora: ${fuente === 'chess' ? 'consultando Chess desde la app' : fuente === 'supabase' ? 'datos de Chess guardados en la base (se actualizan solos)' : 'leyendo el script'}</summary>
    <p class="fuente">Con tu usuario de la API de Chess la app consulta stock y listas de precios sin pasar por el script. El usuario y la clave quedan solo en este navegador, no se suben a ningún lado. Los precios de compra siguen saliendo de las plantillas.</p>
    <div class="pr-bar"><input id="prU" placeholder="Usuario de Chess" autocomplete="off" value="${esc((credGuardada() || {}).u || '')}"><input id="prP" type="password" placeholder="Clave" autocomplete="off">
      <button data-act="chess">Guardar y consultar</button>${credGuardada() ? '<button class="sec" data-act="olvidar">Olvidar</button>' : ''}</div></details>`;
}
function render(){
  if (!RAIZ) return;
  const foco = document.activeElement && document.activeElement.id === 'prBuscar'; const abierto = !!(document.getElementById('prCon') || {}).open;
  if (!D) {
    RAIZ.innerHTML = error
      ? `<div class="tarjeta"><p class="error">No pude traer los datos: ${esc(error)}</p><p class="fuente">${/Failed to fetch/.test(error) ? 'El script no pudo traer los datos: lo más probable es que Chess esté limitando las consultas seguidas (error 429). Esperá unos 10 minutos sin tocar nada y tocá "Reintentar".' : ''}</p><button data-act="reint">Reintentar</button></div>${conexionHTML()}`
      : '<p class="fuente">Consultando Chess… puede tardar unos segundos.</p>';
    return;
  }
  const filas = D.filas || [], grupos = D.repetidos || [];
  const faltas = filas.filter(r => r.estado !== 'Completo').length;
  const sinCompra = filas.filter(r => r.compra == null).length;
  const sinVenta = filas.filter(r => r.venta_l1 == null || r.venta_l2 == null).length;
  const baja = [];
  filas.forEach(r => [['Lista 1 General', r.venta_l1], ['Lista 2 Distri', r.venta_l2]].forEach(([l, v]) => { if (r.compra != null && v != null && v <= r.compra) baja.push({ r, lista: l, venta: v }); }));
  const nbaja = new Set(baja.map(b => b.r.codigo)).size;
  const gen = D.generado ? new Date(D.generado).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }).replace(/\.$/, '') : '—';
  const cuentas = ESTADOS.map(e => filas.filter(r => r.estado === e).length);
  const kp = (t, n, c) => `<div>${t}<b class="${n > 0 && c ? c : ''}">${nf.format(n)}</b></div>`;
  RAIZ.innerHTML = `
  <div class="pr-top"><div><b>${nf.format(faltas)}</b> de los <b>${nf.format(filas.length)}</b> artículos con stock tienen algún precio sin cargar.
    <div class="fuente">Stock y precios de venta consultados a Chess el ${esc(gen)}. Precios de compra de las plantillas del ${fAR(D.compra_fecha)}. Solo productos activos, sin exhibidores ni material POP.</div></div>
    <button data-act="act" ${cargando ? 'disabled' : ''}>${cargando ? 'Actualizando…' : 'Actualizar'}</button></div>
  ${aviso ? `<div class="aviso">${esc(aviso)}</div>` : ''}
  ${conexionHTML()}
  ${error ? `<div class="aviso">No pude actualizar: ${esc(error)}. Se muestran los últimos datos.</div>` : ''}
  <div class="kp">${kp('Con stock', filas.length)}${kp('Sin precio de compra', sinCompra, 'v')}${kp('Sin precio de venta', sinVenta, 'v')}${kp('Venta menor o igual a compra', nbaja, 'v')}${kp('Productos repetidos', grupos.length, 'v')}</div>
  <div class="tarjeta"><h3>Estado de los artículos con stock</h3>
    <div class="bar">${cuentas.map((n, i) => n ? `<i style="flex:${n} 1 0;background:${COLORES[i]}" title="${ESTADOS[i]}: ${n}"></i>` : '').join('')}</div>
    <div class="leg">${ESTADOS.map((e, i) => `<span><i style="background:${COLORES[i]}"></i>${e} <b>${nf.format(cuentas[i])}</b></span>`).join('')}</div></div>
  <div class="tarjeta"><h3>Qué hay que cargar</h3>
    <p class="fuente">Un artículo con stock y sin precio de compra o de venta en alguna lista aparece como faltante. Tocá una columna para ordenar.</p>
    <div class="pr-bar">${[['faltas', 'Con faltantes'], ['compra', 'Sin compra'], ['venta', 'Sin venta'], ['todos', 'Todos']].map(([k, t]) => `<button class="chipb ${filtro === k ? 'on' : ''}" data-filtro="${k}">${t}</button>`).join('')}
      <input type="search" id="prBuscar" placeholder="Buscar por código o producto" value="${esc(q)}"></div>
    ${filasHTML()}</div>
  <div class="tarjeta"><h3>Venta menor o igual a la compra</h3>
    <p class="fuente">Precio base de venta contra precio de compra neto, por lista. Conviene revisar estos casos.</p>
    ${baja.length ? `<div class="tabla-sc"><table><thead><tr><th>Código</th><th>Producto</th><th>Lista</th><th class="n">Compra</th><th class="n">Venta</th></tr></thead><tbody>${baja.map(b => `<tr><td>${esc(b.r.codigo)}</td><td>${esc(b.r.producto)}</td><td>${b.lista}</td><td class="n">${pesos.format(b.r.compra)}</td><td class="n falta">${pesos.format(b.venta)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="fuente">Ningún artículo se vende por debajo de su compra.</p>'}</div>
  <div class="tarjeta"><h3>Mismo producto con distinto código</h3>
    <p class="fuente">El mismo producto cargado con dos códigos, donde al menos dos tienen stock o precio. Debería quedar con stock y precios un solo código.</p>
    ${grupos.length ? `<div class="tabla-sc"><table><thead><tr><th>Descripción</th><th>Código</th><th class="n">Bultos</th><th class="n">Unidades</th><th class="n">Compra</th><th class="n">Lista 1 General</th><th class="n">Lista 2 Distri</th></tr></thead><tbody>${grupos.map(g => g.codigos.map((x, i) => `<tr${i === 0 ? ' class="sep"' : ''}><td>${esc(x.descripcion)}</td><td>${esc(x.codigo)}</td><td class="n">${nf.format(x.bultos)}</td><td class="n">${nf.format(x.unidades)}</td>${[x.compra, x.venta_l1, x.venta_l2].map(v => v == null ? '<td class="n fuente">Sin precio</td>' : `<td class="n">${pesos.format(v)}</td>`).join('')}</tr>`).join('')).join('')}</tbody></table></div>` : '<p class="fuente">No hay ningún producto repetido con stock o precios.</p>'}</div>`;
  if (abierto) { const dd = document.getElementById('prCon'); if (dd) dd.open = true; }
  if (foco) { const i = document.getElementById('prBuscar'); if (i) { i.focus(); i.setSelectionRange(q.length, q.length); } }
}
function clic(e){
  const b = e.target.closest('[data-act],[data-filtro],[data-sort]'); if (!b) return;
  if (b.dataset.act === 'act') cargar(true);
  else if (b.dataset.act === 'reint') cargar(false);
  else if (b.dataset.act === 'chess') { const u = document.getElementById('prU').value.trim(), p = document.getElementById('prP').value; if (!u || !p) return; try { localStorage.setItem('pr_chess', JSON.stringify({ u, p })); } catch (_) {} cargar(true); }
  else if (b.dataset.act === 'olvidar') { try { localStorage.removeItem('pr_chess'); } catch (_) {} cargar(false); }
  else if (b.dataset.filtro) { filtro = b.dataset.filtro; render(); }
  else if (b.dataset.sort) { dir = clave === b.dataset.sort ? -dir : 1; clave = b.dataset.sort; render(); }
}
const CSS = `
#pr .pr-top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin:4px 0 12px}
#pr .pr-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0}
#pr .chipb{background:#fff;color:var(--texto);border:1px solid var(--borde);border-radius:999px;padding:4px 10px;font-size:13px;font-weight:500}
#pr .chipb.on{background:var(--hl);border-color:var(--marca);color:var(--marca);font-weight:700}
#pr input[type=search]{flex:1 1 200px;max-width:320px}
#pr h3{margin:0 0 4px;font-size:15px}
#pr .kp{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-bottom:12px}
#pr .kp div{background:#fff;border:1px solid var(--borde);border-radius:10px;padding:10px 12px;font-size:12px;color:var(--suave)}
#pr .kp b{display:block;font-size:20px;color:var(--texto)}#pr .kp b.v{color:var(--rojo)}
#pr .aviso{background:#fff4e0;border:1px solid #f3d9a8;border-radius:10px;padding:8px 12px;font-size:13px;margin-bottom:10px}
#pr .bar{display:flex;gap:2px;height:18px;border-radius:4px;overflow:hidden;margin-top:8px}#pr .bar i{min-width:6px}
#pr .leg{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:8px;font-size:12px;color:var(--suave)}#pr .leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}#pr .leg b{color:var(--texto)}
#pr .tabla-sc{overflow:auto;max-height:30rem;border:1px solid var(--borde);border-radius:8px}
#pr table{width:100%;border-collapse:collapse;font-size:13px}#pr th,#pr td{padding:6px 8px;border-bottom:1px solid #eef0f5;text-align:left;vertical-align:top}
#pr th{position:sticky;top:0;background:#fff;font-size:11px;text-transform:uppercase;color:var(--suave);cursor:pointer;white-space:nowrap}
#pr .n{text-align:right;white-space:nowrap}#pr .falta{color:var(--rojo);font-weight:600}#pr tr.sep td{border-top:2px solid var(--borde)}
#pr details.tarjeta summary{cursor:pointer}#pr .pr-bar input{flex:1 1 160px;max-width:240px}#pr button.sec{background:#fff;color:var(--texto);border:1px solid var(--borde)}
#pr .pill{border-radius:999px;padding:2px 8px;font-size:12px;font-weight:600;white-space:nowrap;background:var(--hl);color:var(--marca)}
#pr .pill.mal{background:#fdecea;color:var(--rojo)}#pr .pill.med{background:#fff4e0;color:var(--naranja)}#pr .pill.ok{background:#e7f4ec;color:var(--acento)}
`;
// Mercadería en stock a precio de compra (la usa la Proyección): los precios de compra son por bulto y sin IVA.
window.stockValorizado = async function(){
  const compra = await leerCompraGuardada(); if (!compra) return null;
  const d = await traerSupabase(compra); if (!d.hay_compra || !d.filas.length) return null;
  return { valor: d.filas.reduce((s, r) => s + (r.valor || 0), 0), con: d.filas.length, sin: d.filas.filter(r => !r.compra).length, fecha: d.fecha };
};
window.verPreciosApp = function(c, h){
  HERR = h || HERR;
  if (!HERR || !HERR.url) return c.append(el('p', { class: 'error' }, 'Esta herramienta no tiene link cargado.'));
  if (!document.getElementById('prCss')) { const st = document.createElement('style'); st.id = 'prCss'; st.textContent = CSS; document.head.appendChild(st); }
  RAIZ = el('div', { id: 'pr' });
  RAIZ.addEventListener('click', clic);
  RAIZ.addEventListener('input', e => { if (e.target.id === 'prBuscar') { q = quitar(e.target.value.trim()); render(); } });
  c.append(RAIZ, el('p', { class: 'fuente' }, 'Los datos los arma el script con Chess y las plantillas de compra. ',
    el('a', { href: HERR.url, target: '_blank', rel: 'noopener' }, 'Ver la herramienta original')));
  render();
  cargar(false);
};
})();
