// App de Administración FitNut — GitHub Pages + Supabase
const cfg = window.APP_CONFIG;
const sb = supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
let perfil = null, herramientas = [], vista = 'inicio';

// ───────── utilidades ─────────
const $ = id => document.getElementById(id);
function el(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  hijos.flat().forEach(h => h != null && e.append(h.nodeType ? h : String(h)));
  return e;
}
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const esJefa = () => perfil?.rol === 'jefa';
function fechaLarga(d) {
  return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
}
function ultimoHabil(d) {
  const u = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  while (u.getDay() === 0 || u.getDay() === 6) u.setDate(u.getDate() - 1);
  return u.getDate() === d.getDate();
}

// ───────── login ─────────
$('form-login').addEventListener('submit', async ev => {
  ev.preventDefault();
  $('login-error').textContent = '';
  const usuario = $('usuario').value.trim().toLowerCase();
  const mapa = cfg.USUARIOS || {};
  const email = usuario.includes('@') ? usuario : (mapa[usuario.toLowerCase()] || `${usuario}@${cfg.DOMINIO_USUARIOS}`);
  const { error } = await sb.auth.signInWithPassword({ email, password: $('clave').value });
  if (error) { $('login-error').textContent = 'Usuario o contraseña incorrectos.'; return; }
  iniciar();
});
$('ir-pedir').addEventListener('click', ev => { ev.preventDefault(); $('form-login').classList.add('oculto'); $('form-pedir').classList.remove('oculto'); });
$('ir-login').addEventListener('click', ev => { ev.preventDefault(); $('form-pedir').classList.add('oculto'); $('form-login').classList.remove('oculto'); });
$('form-pedir').addEventListener('submit', async ev => {
  ev.preventDefault();
  const msg = $('pedir-msg'); msg.textContent = '';
  const { error } = await sb.auth.signUp({
    email: $('p-email').value.trim().toLowerCase(), password: $('p-clave').value,
    options: { data: { nombre: $('p-nombre').value.trim() }, emailRedirectTo: location.origin + location.pathname }
  });
  if (error) { msg.textContent = 'No se pudo pedir el acceso: ' + error.message; return; }
  await sb.auth.signOut();
  msg.textContent = 'Listo. Si te llega un mail, confirmalo. Vas a poder entrar cuando la jefa de administración te autorice.';
});
$('salir').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });

$('cambiar-clave').addEventListener('click', () => mostrar('clave'));

function verClave(c) {
  const n1 = el('input', { type: 'password', placeholder: 'Contraseña nueva', minlength: 8, required: true, autocomplete: 'new-password' });
  const n2 = el('input', { type: 'password', placeholder: 'Repetir contraseña nueva', minlength: 8, required: true, autocomplete: 'new-password' });
  const aviso = el('p', { class: 'msg' });
  const form = el('form', { class: 'tarjeta', onsubmit: async ev => {
    ev.preventDefault();
    if (n1.value !== n2.value) { aviso.textContent = 'Las dos contraseñas no coinciden.'; return; }
    if (n1.value.length < 8) { aviso.textContent = 'Usá al menos 8 caracteres.'; return; }
    const { error } = await sb.auth.updateUser({ password: n1.value });
    if (error) { aviso.textContent = 'No se pudo cambiar: ' + error.message; return; }
    n1.value = n2.value = '';
    aviso.textContent = 'Listo, la contraseña quedó cambiada. La próxima vez entrás con la nueva.';
  } },
    el('p', {}, 'Elegí una contraseña nueva de al menos 8 caracteres.'),
    n1, n2, el('button', { type: 'submit' }, 'Guardar contraseña'), aviso);
  c.append(form);
}

async function iniciar() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { $('login').classList.remove('oculto'); $('app').classList.add('oculto'); return; }
  const { data } = await sb.from('perfiles').select('*').eq('id', session.user.id).single();
  if (!data) { $('login-error').textContent = 'Tu usuario no tiene perfil cargado. Avisale a la jefa de administración.'; await sb.auth.signOut(); return; }
  if (data.rol === 'pendiente') { $('login-error').textContent = 'Tu cuenta todavía espera la autorización de la jefa de administración.'; await sb.auth.signOut(); return; }
  perfil = data;
  const h = await sb.from('herramientas').select('*').order('orden');
  herramientas = h.data || [];
  $('login').classList.add('oculto'); $('app').classList.remove('oculto');
  $('quien').textContent = `${perfil.nombre} · ${perfil.rol === 'jefa' ? 'Jefa de administración' : 'Pasante'}`;
  armarMenu(); mostrar('inicio');
}

// ───────── menú ─────────
// Cada herramienta de Apps Script se muestra tal cual (con sus colores y sus botones), dentro de la app.
const MODULOS = { calendario: verCalendario, mensajes: verMensajesApp, mati: verMatiApp, pedidos: verPedidosApp, cobranzas: verCobranzasApp, precios: verPreciosApp, margen: (c) => verMargen(c), victoria: (c) => verVictoria(c), proyeccion: (c) => verProyeccion(c), cierre: (c) => esJefa() ? verCierre(c) : verInicio(c), verano: (c) => esJefa() ? verVerano(c) : verInicio(c) };
function armarMenu() { /* sin barra de arriba: se navega desde el Inicio */ }
function pintarMenu(id) {
  const nav = $('menu');
  if (id === 'inicio') nav.replaceChildren(...(esJefa() ? [el('button', { class: 'sec', onclick: () => mostrar('usuarios') }, '👥 Usuarios')] : []));
  else nav.replaceChildren(el('button', { class: 'sec', onclick: () => mostrar('inicio') }, '← Volver al inicio'));
  nav.classList.toggle('oculto', !nav.children.length);
}
function mostrar(id) {
  vista = id;
  pintarMenu(id);
  const h = herramientas.find(x => x.id === id);
  $('titulo').textContent = h ? h.nombre : ({ clave: 'Cambiar contraseña', usuarios: 'Usuarios y autorizaciones', margen: 'Margen bruto en detalle', victoria: 'Mi calendario', proyeccion: 'Proyección de ventas', cierre: 'Cierre de mes', verano: 'Plan Verano 2026/27' }[id] || 'Inicio');
  const c = $('contenido'); c.replaceChildren();
  document.getElementById('app')?.classList.remove('ancho');
  if (id === 'inicio') return verInicio(c);
  if (id === 'clave') return verClave(c);
  if (id === 'usuarios' && esJefa()) return verUsuarios(c);
  if (MODULOS[id]) return MODULOS[id](c, h);
  verExterna(c, h);
}

function botonAbrir(h) {
  return h?.url ? el('a', { href: h.url, target: '_blank', rel: 'noopener' },
    el('button', { class: 'sec' }, 'Abrir herramienta')) : null;
}

// Inicio: dos bloques (Cobranzas y Controles) más el calendario del día a día.
const INICIO = [
  { titulo: 'Cobranzas', sub: 'Deuda, mensajes y reunión semanal', color: '#16803c', items: [
    { id: 'cobranzas', icono: '💰', nombre: 'Cobranzas por Vendedor', desc: 'Deuda de cada vendedor, gestiones y compromisos de pago.' },
    { id: 'mensajes', icono: '💬', nombre: 'Mensajes de Cobranza', desc: 'Mensajes listos para mandar a los clientes con deuda.' },
    { id: 'mati', icono: '🤝', nombre: 'Reunión con Matías', desc: 'Clientes de Mati: comentarios y decisiones para la reunión.' }] },
  { titulo: 'Controles', sub: 'Pedidos, precios y stock', color: '#2563eb', items: [
    { id: 'pedidos', icono: '📦', nombre: 'Control de pedidos', desc: 'Pedidos trabados por ARCA o cuenta corriente, y clientes DEMO.' },
    { id: 'precios', icono: '🏷️', nombre: 'Control de precios y stock', desc: 'Artículos sin precio de compra, repetidos y diferencias.' },
    { id: 'verano', jefa: true, icono: '☀️', nombre: 'Plan Verano', desc: 'Bultos sin cargo por cliente: OK, deuda, asignado, entregado y tope.' }] },
  { titulo: 'Día a día', sub: 'Lo que hay que hacer hoy', color: '#a35f00', items: [
    { id: 'calendario', icono: '📅', nombre: 'Calendario de Juan', desc: 'Rutina diaria, tareas de cada día y cierre de mes.' }] }
];
// Tres indicadores generales, uno por bloque. Cada uno carga por su cuenta: si falla, no molesta a los demás.
// Días en la calle = deuda vencida de cuentas corrientes / venta promedio diaria.
// Venta del mes = empresa 1 (blanco) en NETO sin IVA + empresa 2 (DEMO) CON IVA. Promedio por día hábil (lunes a viernes, feriados incluidos) contando hoy.
const diasHabilesMes = (hoy) => { let n = 0; for (let d = 1; d <= hoy.getDate(); d++) { const w = new Date(hoy.getFullYear(), hoy.getMonth(), d).getDay(); if (w >= 1 && w <= 5) n++; } return n; };
// Ingreso con Google (solo lectura de Drive). El token dura una hora y se comparte entre las tarjetas del Inicio.
let _gTok = null, _gTokHasta = 0, _gMail = '';
sb.auth.getSession().then(r => { _gMail = r?.data?.session?.user?.email || ''; }).catch(() => {});
function googleToken(cid, interactivo) {
  if (_gTok && Date.now() < _gTokHasta) return _gTok;
  const p = new Promise((ok, no) => {
    const go = () => google.accounts.oauth2.initTokenClient({ client_id: cid, scope: 'https://www.googleapis.com/auth/drive.readonly', prompt: interactivo ? '' : 'none', login_hint: _gMail || undefined,
      callback: r => r.access_token ? ok(r.access_token) : no(new Error(r.error || 'sin permiso')), error_callback: e => no(new Error((e && e.type) || 'error'))
    }).requestAccessToken();
    if (window.google && google.accounts && google.accounts.oauth2) return go();
    const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.onload = go; sc.onerror = () => no(new Error('No pude cargar Google')); document.head.appendChild(sc);
  });
  _gTok = p; _gTokHasta = Date.now() + 50 * 60e3;
  p.catch(() => { if (_gTok === p) { _gTok = null; _gTokHasta = 0; } });
  return p;
}
const CARPETA_VENTAS = '1e5zb2Brmo4jV3-EDNshITUjcaopCB07-';
// Trae a la base el Excel de deuda (y demás archivos) más nuevo de Drive. Una sola vez por visita, y solo abre la importación
// si en Drive hay algo distinto de lo ya cargado (así el Inicio no espera cuando no hay novedades).
function deudaAlDia() {
  if (window._deudaAlDia || !esJefa()) return window._deudaAlDia || Promise.resolve();
  const importar = () => new Promise(ok => {
    const fr = el('iframe', { src: 'cobranzas.html?v=129&solo=importar', style: 'display:none' });
    const fin = () => { window.removeEventListener('message', on); fr.remove(); ok(); };
    const on = async e => {
      if (e.origin !== location.origin) return;
      if (e.data && e.data.cobListo) fin();
      if (e.data && e.data.pedirToken) { try { const r = await sb.from('cob_config').select('valor').eq('clave', 'GOOGLE_CLIENT_ID').maybeSingle(); const t = await googleToken(r.data.valor, false); fr.contentWindow.postMessage({ cobToken: t }, location.origin); } catch (_) {} }
    };
    window.addEventListener('message', on); setTimeout(fin, 40000); document.body.append(fr);
  });
  window._deudaAlDia = (async () => {
    try {
      const cf = await sb.from('cob_config').select('clave,valor').in('clave', ['GOOGLE_CLIENT_ID', 'AUTO_G_deuda', 'AUTO_G_maestro', 'AUTO_G_asig', 'AUTO_G_mati_com', 'AUTO_G_mati_dec']);
      const C = {}; (cf.data || []).forEach(x => C[x.clave] = x.valor);
      if (!C.GOOGLE_CLIENT_ID) return;
      const tok = await googleToken(C.GOOGLE_CLIENT_ID, false);
      const q = encodeURIComponent("'1gtXdWu3TkFT6IMyaAG5WV-5xIjpxH5aE' in parents and trashed = false");
      const lr = await fetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&pageSize=200&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime)', { headers: { Authorization: 'Bearer ' + tok } });
      if (!lr.ok) throw new Error('Drive ' + lr.status);
      const files = (await lr.json()).files || [];
      const pat = { deuda: /por_prioridad/i, maestro: /plantillaClientesAR|^clientes_\d/i, asig: /^asignaciones\.json$/i, mati_com: /^comentarios-mati\.json$/i, mati_dec: /^decisiones-incob\.json$/i };
      const hayNuevo = Object.keys(pat).some(t => { const f = files.find(x => pat[t].test(x.name) && !/comparacion|_tmp/i.test(x.name) && (t !== 'deuda' && t !== 'maestro' || /\.xlsx?$/i.test(x.name))); return f && C['AUTO_G_' + t] !== f.name + '|' + f.modifiedTime; });
      if (!hayNuevo) return;
    } catch (_) { /* si no se pudo mirar, se intenta importar igual */ }
    await importar();
  })();
  return window._deudaAlDia;
}
// Filas de deuda guardadas (se leen una sola vez cada 30 s aunque las pidan varios indicadores)
function filasDeuda() {
  if (!window._filasDeuda || Date.now() - window._filasDeuda.t > 30000) window._filasDeuda = { t: Date.now(), p: sb.from('cob_deuda').select('r').limit(5000).then(r => (r.data || []).map(x => x.r || {})) };
  return window._filasDeuda.p;
}
// Ventas del mes leídas de la API de Chess (Supabase las guarda por día en chess_ventas_dia). Se leen una vez cada 60 s.
// En el Excel algunos pagos van en una fila que no es la suya ("Extras", "COMERCIO E INDUSTRIA"): el nombre verdadero está en la nota de la celda
function nombrarPagos(d) {
  ((d && d.pendientes) || []).forEach(p => { const n = String(p.nota || ''), c = String(p.concepto);
    if (/^extras/i.test(c) && /ganancias/i.test(n)) p.concepto = 'Anticipo de Ganancias'; else if (/COMERCIO/i.test(c) && /\bplan\b/i.test(n) && /municip/i.test(n)) p.concepto = 'Municipalidad, plan de pagos'; });
  return d;
}
function finMes(mes) { const [a, m] = mes.split('-').map(Number); return mes + '-' + new Date(a, m, 0).getDate(); } // la base rechaza fechas que no existen, como 31/11
function ventasChess(mes) {
  const vc = window._vChess = window._vChess || {};
  if (!vc[mes] || Date.now() - vc[mes].t > 60000) {
    vc[mes] = { t: Date.now(), p: sb.from('chess_ventas_dia').select('*').gte('fecha', mes + '-01').lte('fecha', finMes(mes)).then(r => {
      if (r.error || !r.data || !r.data.length) return null;
      const S = (e, k) => r.data.filter(x => x.empresa === e).reduce((a, x) => a + (+x[k] || 0), 0);
      const con = r.data.filter(x => x.empresa > 0).map(x => x.fecha).sort();
      return { mes, e1: Math.round(S(1, 'neto')), e2: Math.round(S(2, 'final')), al: con.length ? con[con.length - 1] : mes + '-01', dias: new Set(con).size, auto: true, por: 'Chess',
        bruto: S(1, 'bruto') + S(2, 'bruto'), bonif: S(1, 'bonif') + S(2, 'bonif'), bonifAcc: S(1, 'bonif_acc') + S(2, 'bonif_acc'),
        costo: S(1, 'costo') + S(2, 'costo'), sinCosto: S(1, 'sin_costo') + S(2, 'sin_costo') };
    }, () => null) };
  }
  return vc[mes].p;
}
// ───────── Comparación con el mes anterior ─────────
const mesAnterior = () => { const h = new Date(), a = new Date(h.getFullYear(), h.getMonth() - 1, 1); return { mes: iso(a).slice(0, 7), nom: a.toLocaleDateString('es-AR', { month: 'long' }).replace(/^./, c => c.toUpperCase()), dh: diasHabilesMes(new Date(h.getFullYear(), h.getMonth(), 0)) }; };
// Agrega a una tarjeta el renglón "Noviembre cerró en X ▼ Y". bien: 1 = conviene que suba, -1 = conviene que baje, 0 = sin color.
function contraMes(t, texto, dif, difTx, bien) {
  const x = el('span', { class: 'ik-cmp' }, texto, ' ', dif == null ? null : el('span', { class: 'kc-chip ' + (!dif || !bien ? '' : dif * bien > 0 ? 'sube' : 'baja') }, dif ? (dif > 0 ? '▲ ' : '▼ ') + difTx : '= igual'));
  const v = t.querySelector('.ik-v'); if (v) v.after(x); else t.insertBefore(x, t.lastElementChild);
  return t;
}
// Deuda con la que cerró el mes anterior: el último Excel por_prioridad de ese mes. Se busca una sola vez en Drive (jefa) y queda guardada en CIERRE_AAAA-MM.
function cierreAnterior() {
  if (window._cierreAnt) return window._cierreAnt;
  return window._cierreAnt = (async () => {
    const { mes } = mesAnterior(), K = 'CIERRE_' + mes;
    const q = await sb.from('cob_config').select('clave,valor').in('clave', [K, 'GOOGLE_CLIENT_ID', 'EXCLUIR_CL', 'DEUDA_LOG']), C = {}; (q.data || []).forEach(x => C[x.clave] = x.valor);
    try { const g = JSON.parse(C[K] || 'null'); if (g && g.total) return g; } catch (_) {}
    if (esJefa() && C.GOOGLE_CLIENT_ID) try {
      const H = { Authorization: 'Bearer ' + await googleToken(C.GOOGLE_CLIENT_ID, false) }, lista = [];
      let pag = '';
      do {
        const lr = await fetch('https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent("'1gtXdWu3TkFT6IMyaAG5WV-5xIjpxH5aE' in parents and trashed = false") + '&pageSize=1000&fields=nextPageToken,files(id,name)' + (pag ? '&pageToken=' + encodeURIComponent(pag) : ''), { headers: H });
        if (!lr.ok) throw new Error('Drive ' + lr.status);
        const j = await lr.json(); lista.push(...(j.files || [])); pag = j.nextPageToken || '';
      } while (pag);
      const f = lista.map(x => { const m = /^por_prioridad_(dia_)?(\d\d)-(\d\d)-(\d{4})\.xlsx$/i.exec(x.name); return m && { id: x.id, fecha: `${m[4]}-${m[3]}-${m[2]}`, orden: `${m[4]}-${m[3]}-${m[2]}` + (m[1] ? '0' : '1') }; }).filter(x => x && x.fecha.startsWith(mes)).sort((a, b) => a.orden < b.orden ? 1 : -1)[0];
      if (f) {
        const dr = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`, { headers: H }); if (!dr.ok) throw new Error('Drive ' + dr.status);
        await cargarXLSX();
        const wb = XLSX.read(await dr.arrayBuffer()), A = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }), h = A.findIndex(x => x.includes('Prioridad') && x.includes('Saldo'));
        if (h >= 0) {
          const k = n => A[h].indexOf(n), exc = String(C.EXCLUIR_CL || '1').split(',').map(x => x.trim());
          // mismas reglas que la importación de Cobranzas: sin saldos en cero o a favor ni clientes excluidos
          const F = A.slice(h + 1).filter(x => String(x[k('Código')]) !== '' && (+x[k('Saldo')] || 0) > 0 && !(String(x[k('Tipo')]).trim() === 'CL' && exc.includes(String(+x[k('Código')]))));
          const sum = l => Math.round(l.reduce((a, x) => a + +x[k('Saldo')], 0)), g = { fecha: f.fecha, total: sum(F), p: sum(F.filter(x => +x[k('Prioridad')] === 1)) };
          if (g.total) { await sb.from('cob_config').upsert({ clave: K, valor: JSON.stringify(g) }); return g; }
        }
      }
    } catch (e) { console.warn('cierre del mes anterior', e); }
    try { const e = JSON.parse(C.DEUDA_LOG || '[]').filter(x => String(x.t).startsWith(mes)).pop(); if (e && e.p) return { fecha: e.t.slice(0, 10), total: e.s, p: e.p }; } catch (_) {}
    const r = await sb.from('cob_hist').select('fecha,x').gte('fecha', mes + '-01').lte('fecha', finMes(mes)).order('fecha', { ascending: false }).limit(200);
    const u = r.data && r.data[0]; return u ? { fecha: u.fecha, total: r.data.filter(x => x.fecha === u.fecha).reduce((a, x) => a + (+(x.x && x.x.total) || 0), 0) } : null;
  })().catch(() => null);
}
async function diasEnLaCalle(lugar, tarj, M) {
  const poner = n => lugar.replaceWith(n);
  try {
    deudaAlDia(); // arranca ya, en paralelo con la lectura de ventas
    const hoy = new Date(), mes = iso(hoy).slice(0, 7);
    const [cf, h] = await Promise.all([sb.from('cob_config').select('valor').eq('clave', 'VENTAS_MES').maybeSingle(), sb.from('cob_hist').select('fecha,x').order('fecha', { ascending: false }).limit(60)]);
    let driveErr = '', gcid = '';
    let v = null; try { v = JSON.parse((cf.data && cf.data.valor) || 'null'); } catch (_) {}
    // si el script de Drive ya subió las ventas del mes desde Chess, se usan esas (y no hace falta cargarlas a mano)
    const vm = await sb.from('ventas_mes').select('*').eq('mes', mes).maybeSingle();
    if (!vm.error && vm.data) v = { mes, e1: +vm.data.e1_neto, e2: +vm.data.e2_total, al: String(vm.data.ts).slice(0, 10), auto: true };
    { const vc = await ventasChess(mes); if (vc) v = vc; } // la API de Chess manda sobre cualquier otra fuente
    // Ventas desde Drive con el ingreso de Google de la jefa: baja solo los ventas_AAAA-MM-DD.xlsx que todavía no sumó
    if (esJefa() && !(v && v.auto)) {
      try {
        const gq = await sb.from('cob_config').select('valor').eq('clave', 'GOOGLE_CLIENT_ID').maybeSingle(); gcid = (gq.data && gq.data.valor) || '';
        if (!gcid) driveErr = 'Google todavía no está conectado';
        if (gcid) {
          const tok = await googleToken(gcid, false), H = { Authorization: 'Bearer ' + tok };
          const q = encodeURIComponent(`'${CARPETA_VENTAS}' in parents and trashed = false`);
          const lr = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=200&orderBy=name%20desc&fields=files(id,name)`, { headers: H });
          if (!lr.ok) throw new Error('Drive ' + lr.status);
          const lista = ((await lr.json()).files || []).map(f => ({ id: f.id, dia: (/ventas_(\d{4}-\d{2}-\d{2})\.xlsx$/.exec(f.name) || [])[1] })).filter(f => f.dia && f.dia.slice(0, 7) === mes);
          const det = v && v.mes === mes && v.det ? Object.assign({}, v.det) : {};
          const faltan = lista.filter(f => !det[f.dia]);
          if (faltan.length) {
            await cargarXLSX();
            for (const f of faltan) {
              const dr = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`, { headers: H });
              if (!dr.ok) continue;
              const wb = XLSX.read(await dr.arrayBuffer()), rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
              let e1 = 0, e2 = 0;
              rows.forEach(r => { if (String(r.anulado).toUpperCase() === 'SI') return; const emp = String(r.idEmpresa);
                if (emp === '1') e1 += Number(r.subtotalNeto) || 0; else if (emp === '2') e2 += Number(r.subtotalFinal) || 0; });
              det[f.dia] = { e1: Math.round(e1), e2: Math.round(e2) };
            }
            const dias = Object.keys(det).sort();
            if (dias.length) {
              v = { mes, e1: dias.reduce((a, d) => a + det[d].e1, 0), e2: dias.reduce((a, d) => a + det[d].e2, 0), al: dias[dias.length - 1], dias: dias.length, det, por: 'Google Drive' };
              await sb.from('cob_config').upsert({ clave: 'VENTAS_MES', valor: JSON.stringify(v) });
            }
          }
        }
      } catch (e) { driveErr = (e && e.message) || 'sin permiso de Google'; }
    }
    // Vencido = "Requiere gestión hoy": suma de lo vencido (solo importes positivos) de los clientes con deuda, igual que la pantalla de Chess
    await deudaAlDia();
    const todasF = await filasDeuda();
    const conPr = todasF.some(r => +r.pr > 0);
    // igual que Chess "Requiere gestión hoy": saldo de los clientes con prioridad 1 (si el Excel trae la columna)
    const filasV = conPr ? todasF.filter(r => +r.pr === 1 && (+r.s || 0) > 0) : todasF.filter(r => (+r.s || 0) > 0 && (+r.ve || 0) > 0);
    const ven = filasV.reduce((a, r) => a + (conPr ? +r.s : +r.ve), 0), nCli = filasV.length;
    // Se eligen los Excel diarios del mes (ventas_AAAA-MM-DD.xlsx) y la app suma: empresa 1 neto sin IVA + empresa 2 con IVA
    const cargar = () => {
      const inp = el('input', { type: 'file', multiple: true, accept: '.xlsx,.xls', style: 'display:none' });
      inp.onchange = async () => {
        const fs = [...inp.files]; if (!fs.length) return;
        try {
          if (!window.XLSX) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; sc.onload = ok; sc.onerror = () => no(new Error('No pude cargar el lector de Excel')); document.head.appendChild(sc); });
          const porDia = {};
          for (const f of fs) {
            const m = /(\d{4}-\d{2}-\d{2})/.exec(f.name); if (!m || m[1].slice(0, 7) !== mes) continue;
            const wb = XLSX.read(await f.arrayBuffer(), { cellDates: true }), rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
            let e1 = 0, e2 = 0, n = 0;
            rows.forEach(r => { if (String(r.anulado).toUpperCase() === 'SI') return; const emp = String(r.idEmpresa);
              if (emp === '1') { e1 += Number(r.subtotalNeto) || 0; n++; } else if (emp === '2') { e2 += Number(r.subtotalFinal) || 0; n++; } });
            porDia[m[1]] = { e1, e2, n };
          }
          const dias = Object.keys(porDia).sort(); if (!dias.length) return alert('No encontré archivos de este mes. Tienen que llamarse ventas_' + mes + '-DD.xlsx.');
          const e1 = Math.round(dias.reduce((a, d) => a + porDia[d].e1, 0)), e2 = Math.round(dias.reduce((a, d) => a + porDia[d].e2, 0));
          if (!confirm(`${dias.length} días (del ${dias[0].slice(8)} al ${dias[dias.length - 1].slice(8)}).\nEmpresa 1 neto sin IVA: $ ${e1.toLocaleString('es-AR')}\nEmpresa 2 DEMO con IVA: $ ${e2.toLocaleString('es-AR')}\n¿Guardar?`)) return;
          const r = await sb.from('cob_config').upsert({ clave: 'VENTAS_MES', valor: JSON.stringify({ mes, e1, e2, al: dias[dias.length - 1], dias: dias.length, por: perfil?.nombre || '' }) });
          if (r.error) alert('No se pudo guardar: ' + r.error.message); else mostrar('inicio');
        } catch (e) { alert('No pude leer los archivos: ' + (e.message || e)); }
      };
      document.body.appendChild(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
    };
    let t;
    if (!v || v.mes !== mes) {
      t = tarj('🚚', 'Días en la calle', '—', 'Falta cargar las ventas facturadas del mes' + (esJefa() ? ' (tocá acá y elegí los Excel ventas_… del mes)' : ''), '', 'inicio');
      t.onclick = esJefa() ? cargar : null;
    } else {
      const dh = diasHabilesMes(hoy), venta = (+v.e1 || 0) + (+v.e2 || 0), prom = venta / Math.max(dh, 1);
      if (!prom || !ven) t = tarj('🚚', 'Días en la calle', '—', 'Faltan datos de ventas o de deuda vencida', '', 'inicio');
      else { const dias = ven / prom; t = tarj('🚚', 'Días en la calle', dias.toLocaleString('es-AR', { maximumFractionDigits: 1 }), `${conPr ? 'requiere gestión hoy' : 'vencido'} ${M(ven)} (${nCli} clientes) ÷ venta diaria ${M(prom)} (${dh} días hábiles) · ventas hasta el ${String(v.al).split('-').reverse().join('/')}${esJefa() && !v.auto ? ' · tocá para volver a cargar los Excel' : ''}${v.auto ? ' · desde Chess' : ''}`, dias > 30 ? 'mal' : 'bien', 'inicio');
        const A = mesAnterior(), [ci, va] = conPr ? await Promise.all([cierreAnterior(), ventasChess(A.mes)]) : [];
        if (ci && ci.p && va && va.e1 + va.e2) { const da = ci.p / ((va.e1 + va.e2) / A.dh), n1 = n => n.toLocaleString('es-AR', { maximumFractionDigits: 1 }), df = +(dias - da).toFixed(1); contraMes(t, `${A.nom} cerró en ${n1(da)} días`, df, n1(Math.abs(df)) + ' días', -1); }
      }
      t.onclick = esJefa() && !v.auto ? cargar : null;
      if (driveErr && esJefa()) { // no pudo leer Drive: lo dice y deja reconectar con un toque
        const sm = t.querySelector('small'); if (sm) sm.textContent += ' · ⚠ no pude leer las ventas de Drive (' + driveErr + '): tocá acá para reconectar Google';
        t.onclick = async () => { try { if (!gcid) { gcid = (prompt('Pegá el ID de cliente de Google (termina en .apps.googleusercontent.com):') || '').trim(); if (!gcid) return; } _gTok = null; await googleToken(gcid, true); await sb.from('cob_config').upsert({ clave: 'GOOGLE_CLIENT_ID', valor: gcid }); mostrar('inicio'); } catch (e) { alert('Google no dejó conectar: ' + ((e && e.message) || e)); } };
      }
    }
    poner(t);
  } catch (_) { poner(tarj('🚚', 'Días en la calle', '—', 'No pude calcularlo', '', 'inicio')); }
}
// Costo logístico = (Nico Aliaga prorrateado + sus extras + Nati y Leo + Extras + Marcos) / ventas del mes (las mismas de Días en la calle).
// Se calcula igual que la hoja Totales del Excel "presupuesto transporte" (esa hoja no trae los resultados guardados, por eso la app los recalcula).
const cargarXLSX = async () => { if (!window.XLSX) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; sc.onload = ok; sc.onerror = () => no(new Error('No pude cargar el lector de Excel')); document.head.appendChild(sc); }); };
function costoLogCalc(wb, hoy) {
  const S = n => { if (!wb.Sheets[n]) throw new Error('Falta la hoja ' + n); return XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true, range: 0 }); };
  const num = x => typeof x === 'number' ? x : (parseFloat(x) || 0);
  const P = S('Parametros'), pc = (r, c) => (P[r - 1] || [])[c - 1];
  const fijo = num(pc(4, 2)), iva = num(pc(18, 2)) || 1.21, solo = num(pc(94, 2)), acomp = num(pc(95, 2));
  const tasas = { 'CBA/CORDOBA': num(pc(11, 2)), INTERIOR: num(pc(12, 2)), MIXTO: num(pc(13, 2)) };
  const fer = new Set(); for (let r = 65; r <= 83; r++) { const v = pc(r, 1); if (typeof v === 'number') fer.add(new Date(Math.round((v - 25569) * 86400e3)).toISOString().slice(0, 10)); }
  const y = hoy.getFullYear(), m = hoy.getMonth(), ult = new Date(y, m + 1, 0).getDate();
  let hTot = 0, hTr = 0;
  for (let d = 1; d <= ult; d++) { const w = new Date(y, m, d).getDay(); if (w < 1 || w > 5 || fer.has(iso(new Date(y, m, d)))) continue; hTot++; if (d <= hoy.getDate()) hTr++; }
  const suma = (filas, desde, hasta, f) => { let t = 0; for (let r = desde; r <= hasta; r++) { const x = filas[r - 1]; if (x) t += f(x); } return t; };
  const nico = (hTot ? fijo / hTot * hTr : 0) + suma(S('Nico Aliaga'), 2, 151, x => num(x[7]));
  const nati = suma(S('Nati y Leo'), 2, 64, x => { const t = tasas[String(x[4]).trim()]; return t ? (num(x[5]) + num(x[6])) / iva * t : 0; });
  // En Extras el monto de varias filas es una fórmula (tarifa "sale solo" por zona y cantidad de PDVs) y no viene calculado; si el monto está vacío se recalcula así: se recalcula igual que en el Excel
  const tarifa = x => { const fila = [45, 46, 47, 48, 49, 50, 51, 52, 53].map(r => P[r - 1] || []).find(f => String(f[0]).trim() === String(x[3]).trim()); const k = num(x[10]);
    if (!fila || !x[3] || x[3] === 'Mixto' || x[10] === '') return 0;
    return num(fila[k <= 4 ? (num(x[4]) / iva <= 3000000 ? 1 : 2) : k <= 10 ? 3 : k <= 20 ? 4 : 5]); };
  let extras = 0; S('Extras').forEach((x, i) => { const r = i + 1; if (r >= 2 && r <= 93) extras += typeof x[5] === 'number' ? x[5] : tarifa(x); });
  const M = S('Marcos');
  const marcos = suma(M, 2, 60, x => (x[5] === 'Solo' ? solo : x[5] === 'Acompañado' ? acomp : 0) + Math.min(num(x[7]), 0) + Math.min(num(x[8]), 0)) + num((M[61] || [])[10]);
  return { nico, nati, extras, marcos, costo: nico + nati + extras + marcos, hTot, hTr };
}
async function costoLogistico(lugar, tarj, M) {
  const poner = n => lugar.replaceWith(n);
  try {
    const hoy = new Date(), mes = iso(hoy).slice(0, 7);
    const [cv, cc] = await Promise.all([sb.from('cob_config').select('valor').eq('clave', 'VENTAS_MES').maybeSingle(), sb.from('cob_config').select('valor').eq('clave', 'COSTO_LOG').maybeSingle()]);
    let v = null, c = null; try { v = JSON.parse((cv.data && cv.data.valor) || 'null'); } catch (_) {} try { c = JSON.parse((cc.data && cc.data.valor) || 'null'); } catch (_) {}
    const A = mesAnterior(); let cA = c && c.mes === A.mes ? c : null; // al cambiar de mes, lo último guardado es el cierre del anterior
    if (cA && esJefa()) await sb.from('cob_config').upsert({ clave: 'COSTO_LOG_' + A.mes, valor: JSON.stringify(cA) });
    if (!cA) try { const q = await sb.from('cob_config').select('valor').eq('clave', 'COSTO_LOG_' + A.mes).maybeSingle(); cA = JSON.parse((q.data && q.data.valor) || 'null'); } catch (_) {}
    const vm = await sb.from('ventas_mes').select('*').eq('mes', mes).maybeSingle();
    if (!vm.error && vm.data) v = { mes, e1: +vm.data.e1_neto, e2: +vm.data.e2_total };
    { const vc = await ventasChess(mes); if (vc) v = vc; }
    // si el script de Drive ya subió el costo del mes, se usa ese (sin cargar nada a mano)
    // el puente de Drive sube el Excel de logística cada vez que cambia: la app lo lee sola (y guarda el resultado para no recalcularlo)
    let delPuente = false;
    try {
      const ar = await sb.from('cob_archivos').select('id,nombre').eq('tipo', 'costo').order('id', { ascending: false }).limit(1);
      const a0 = !ar.error && ar.data && ar.data[0];
      if (a0) {
        if (c && c.mes === mes && c.arch === a0.id) delPuente = true;
        else {
          const bb = await sb.from('cob_archivos').select('b64').eq('id', a0.id).single();
          if (!bb.error) {
            await cargarXLSX();
            const r = costoLogCalc(XLSX.read(bb.data.b64, { type: 'base64' }), hoy);
            c = { mes, costo: Math.round(r.costo), nico: Math.round(r.nico), nati: Math.round(r.nati), extras: Math.round(r.extras), marcos: Math.round(r.marcos), fecha: String(a0.nombre).split('|')[1] ? String(a0.nombre).split('|')[1].slice(0, 10) : iso(hoy), arch: a0.id, por: 'Drive' };
            delPuente = true;
            if (esJefa()) await sb.from('cob_config').upsert({ clave: 'COSTO_LOG', valor: JSON.stringify(c) });
          }
        }
      }
    } catch (_) {}
    // Google Drive desde la app (sin scripts): la jefa entra una vez con su cuenta de Google y la app lee sola el Excel de logística
    const CARPETA_COSTO = '1oRWiIrleTPG8wEv7DyuOLvwUSkXqF3gW';
    let gcid = ''; try { const gq = await sb.from('cob_config').select('valor').eq('clave', 'GOOGLE_CLIENT_ID').maybeSingle(); gcid = (gq.data && gq.data.valor) || ''; } catch (_) {}
    const gToken = interactivo => googleToken(gcid, interactivo);
    const refrescarDrive = async (interactivo, tokYa) => {
      const tok = tokYa || await gToken(interactivo), H = { Authorization: 'Bearer ' + tok };
      const q = encodeURIComponent(`'${CARPETA_COSTO}' in parents and name contains 'presupuesto transporte' and trashed = false`);
      const lr = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=1&fields=files(id,name,modifiedTime)`, { headers: H });
      if (!lr.ok) throw new Error('Drive respondió ' + lr.status);
      const f = ((await lr.json()).files || [])[0]; if (!f) throw new Error('No encontré el Excel "presupuesto transporte" en la carpeta');
      if (c && c.mes === mes && c.arch === f.modifiedTime) { delPuente = true; return; }
      const dr = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`, { headers: H });
      if (!dr.ok) throw new Error('No pude bajar el Excel (' + dr.status + ')');
      await cargarXLSX();
      const r = costoLogCalc(XLSX.read(await dr.arrayBuffer()), hoy);
      c = { mes, costo: Math.round(r.costo), nico: Math.round(r.nico), nati: Math.round(r.nati), extras: Math.round(r.extras), marcos: Math.round(r.marcos), fecha: f.modifiedTime.slice(0, 10), arch: f.modifiedTime, por: 'Google Drive' };
      delPuente = true;
      await sb.from('cob_config').upsert({ clave: 'COSTO_LOG', valor: JSON.stringify(c) });
    };
    if (gcid && esJefa() && !delPuente) { try { await refrescarDrive(false); } catch (_) {} }
    const conectar = async () => {
      try {
        if (!gcid) {
          const id = (prompt('Pegá el "ID de cliente" de Google (se crea una sola vez). Si lo dejás vacío, elegís el Excel a mano.') || '').trim();
          if (!id) return cargar();
          gcid = id;
        }
        await refrescarDrive(true);
        await sb.from('cob_config').upsert({ clave: 'GOOGLE_CLIENT_ID', valor: gcid });
        mostrar('inicio');
      } catch (e) { alert('No pude conectar con Google Drive: ' + (e.message || e)); }
    };
    const cl = await sb.from('costo_log').select('*').eq('mes', mes).maybeSingle(), auto = !cl.error && cl.data;
    if (auto) c = { mes, costo: +cl.data.costo, fecha: String(cl.data.ts).slice(0, 10) };
    const cargar = () => {
      const inp = el('input', { type: 'file', accept: '.xlsx,.xls', style: 'display:none' });
      inp.onchange = async () => {
        const f = inp.files[0]; if (!f) return;
        try {
          if (!window.XLSX) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; sc.onload = ok; sc.onerror = () => no(new Error('No pude cargar el lector de Excel')); document.head.appendChild(sc); });
          const r = costoLogCalc(XLSX.read(await f.arrayBuffer()), hoy);
          if (!confirm(`Costo logístico del mes: $ ${Math.round(r.costo).toLocaleString('es-AR')}\nNico Aliaga (prorrateado): $ ${Math.round(r.nico).toLocaleString('es-AR')}\nNati y Leo: $ ${Math.round(r.nati).toLocaleString('es-AR')}\nExtras: $ ${Math.round(r.extras).toLocaleString('es-AR')}\nMarcos: $ ${Math.round(r.marcos).toLocaleString('es-AR')}\n¿Guardar?`)) return;
          const g = await sb.from('cob_config').upsert({ clave: 'COSTO_LOG', valor: JSON.stringify({ mes, costo: Math.round(r.costo), nico: Math.round(r.nico), nati: Math.round(r.nati), extras: Math.round(r.extras), marcos: Math.round(r.marcos), fecha: iso(hoy), por: perfil?.nombre || '' }) });
          if (g.error) alert('No se pudo guardar: ' + g.error.message); else mostrar('inicio');
        } catch (e) { alert('No pude leer el Excel: ' + (e.message || e)); }
      };
      document.body.appendChild(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
    };
    let t;
    if (!c || c.mes !== mes) { t = tarj('🚛', 'Costo logístico', '—', 'Falta conectar el Excel de logística' + (esJefa() ? ' (tocá acá para conectar Google Drive)' : ''), '', 'inicio'); t.onclick = esJefa() ? conectar : null; poner(t); return; }
    else if (!v || v.mes !== mes || !((+v.e1 || 0) + (+v.e2 || 0))) { t = tarj('🚛', 'Costo logístico', '—', 'Falta cargar las ventas del mes (tarjeta Días en la calle)', '', 'inicio'); }
    else {
      const venta = (+v.e1 || 0) + (+v.e2 || 0), pct = c.costo / venta * 100;
      t = tarj('🚛', 'Costo logístico', pct.toLocaleString('es-AR', { maximumFractionDigits: 2 }) + '%', `costo ${M(c.costo)} ÷ ventas ${M(venta)} · Excel del ${String(c.fecha).split('-').reverse().join('/')}${esJefa() && !auto && !delPuente ? ' · tocá para actualizar' : ''}`, '', 'inicio');
      const va = cA && await ventasChess(A.mes);
      if (va && va.e1 + va.e2) { const pa = cA.costo / (va.e1 + va.e2) * 100, d = +(pct - pa).toFixed(2); contraMes(t, `${A.nom} cerró en ${pa.toLocaleString('es-AR', { maximumFractionDigits: 2 })}%`, d, Math.abs(d).toLocaleString('es-AR') + ' puntos', -1); }
    }
    t.onclick = esJefa() && !auto && !delPuente ? cargar : null;
    poner(t);
  } catch (_) { poner(tarj('🚛', 'Costo logístico', '—', 'No pude calcularlo', '', 'inicio')); }
}
// Indicadores de ventas (API de Chess): bonificaciones y acciones comerciales, blanco vs demo, margen bruto.
async function indicadoresVentas(lugares, tarj, M) {
  const [a, b, c] = lugares, pct = (x, d) => d ? (x / d * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%' : '—';
  try {
    const mes = iso(new Date()).slice(0, 7), A = mesAnterior(), [v, va] = await Promise.all([ventasChess(mes), ventasChess(A.mes)]);
    if (!v) throw 0;
    const tA = va ? va.e1 + va.e2 : 0, pts = (x, y) => { const d = +((x - y) * 100).toFixed(1); return [d, Math.abs(d).toLocaleString('es-AR') + (Math.abs(d) === 1 ? ' punto' : ' puntos')]; };
    const con = (t, tx, x, y, bien) => tA ? contraMes(t, tx, ...pts(x, y), bien) : t;
    const f = String(v.al).split('-').reverse().slice(0, 2).join('/');
    a.replaceWith(con(tarj('🎁', 'Bonificaciones y acciones', pct(v.bonif, v.bruto), `bonificado ${M(v.bonif)} de ${M(v.bruto)} vendido (a precio de lista) · de eso, acciones comerciales ${M(v.bonifAcc)} · ventas hasta el ${f}`, '', 'margen'), `${A.nom}: ${va ? pct(va.bonif, va.bruto) : ''}`, v.bonif / v.bruto, va ? va.bonif / va.bruto : 0, 0));
    const tot = v.e1 + v.e2, pb = tot ? v.e1 / tot : 0;
    const split = el('button', { class: 'ini-kpi', onclick: () => mostrar('margen') },
      el('span', { class: 'ik-t' }, '⚖️ Blanco y demo'),
      el('div', { class: 'ik-split' },
        el('div', { class: 'bl' }, el('small', {}, 'Blanco · FIT NUT'), el('b', {}, pct(v.e1, tot)), el('small', {}, M(v.e1) + ' sin IVA')),
        el('div', { class: 'sep' }),
        el('div', { class: 'de' }, el('small', {}, 'Demo'), el('b', {}, pct(v.e2, tot)), el('small', {}, M(v.e2) + ' con IVA'))),
      el('div', { class: 'ik-barra' }, el('i', { style: `width:${(pb * 100).toFixed(1)}%;background:#2563eb` }), el('i', { style: `width:${((1 - pb) * 100).toFixed(1)}%;background:#d97706` })),
      el('small', {}, `ventas del mes hasta el ${f} · tocá para ver el detalle`));
    b.replaceWith(con(split, `${A.nom}: blanco ${va ? pct(va.e1, tA) : ''} · demo ${va ? pct(va.e2, tA) : ''}`, pb, tA ? va.e1 / tA : 0, 0));
    const mg = tot - v.costo;
    c.replaceWith(con(tarj('📈', 'Margen bruto', pct(mg, tot), `ventas ${M(tot)} − costo de mercadería ${M(v.costo)} = ${M(mg)}` + (v.sinCosto > tot * 0.005 ? ` · ojo: ${M(v.sinCosto)} de combos sin costo cargado` : '') + ` · hasta el ${f} · tocá para ver el detalle por producto`, mg / tot < 0.1 ? 'mal' : 'bien', 'margen'), `${A.nom}: ${va ? pct(tA - va.costo, tA) : ''}`, mg / tot, tA ? (tA - va.costo) / tA : 0, 1));
  } catch (_) {
    const sin = (e, t) => e.replaceWith(tarj('📊', t, '—', 'Falta correr el SQL de ventas de Chess (sql/chess-ventas.sql)', '', 'inicio'));
    sin(a, 'Bonificaciones y acciones'); sin(b, 'Blanco y demo'); sin(c, 'Margen bruto');
  }
}
// Este mes contra el anterior: kilos, días de facturación y venta (sale de chess_kilos, sql/chess-ventas.sql versión 3).
// Día de facturación = día con ventas; no cuenta el que facturó menos del 10% del promedio (ej. un domingo con una sola factura).
async function compararMes(box, M) {
  const hoy = new Date(), z = n => String(n).padStart(2, '0'), ant = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  const mes = iso(hoy).slice(0, 7), mesA = ant.getFullYear() + '-' + z(ant.getMonth() + 1), diasA = new Date(hoy.getFullYear(), hoy.getMonth(), 0).getDate();
  const nom = d => d.toLocaleDateString('es-AR', { month: 'long' }), aviso = t => box.replaceChildren(el('p', { class: 'cm-nota' }, t));
  try {
    const r = await sb.rpc('chess_kilos', { p_desde: mesA + '-01', p_hasta: iso(hoy) });
    if (r.error || !r.data) return aviso('⚖️ Para ver los kilos y los días de facturación contra el mes anterior falta correr el SQL actualizado (sql/chess-ventas.sql).');
    const todos = (r.data.dias || []).map(x => ({ f: String(x.fecha).slice(0, 10), kg: +x.kilos || 0, $: +x.venta || 0, listo: x.listo }));
    const dias = todos.filter(x => x.f < iso(hoy)); // hoy no cuenta hasta que cierre: un día a medias baja el promedio por día
    const nA = dias.filter(x => x.f.startsWith(mesA) && x.listo).length, pend = dias.filter(x => x.f.startsWith(mes) && !x.listo).length;
    if (nA < diasA || pend) return aviso(`⏳ Trayendo de Chess los kilos: ${nom(ant)} va ${nA} de ${diasA} días${pend ? ' y falta terminar ' + nom(hoy) : ''}. Se completa solo en las próximas horas.`);
    const fact = m => { const v = dias.filter(x => x.f.startsWith(m) && x.$ > 0), p = v.reduce((a, x) => a + x.$, 0) / (v.length || 1); return v.filter(x => x.$ >= p * 0.1); };
    // los totales suman todos los días del mes; "a igual cantidad de días" corta en el último día de facturación comparable
    const sum = (m, hasta) => dias.filter(x => x.f.startsWith(m) && x.f <= hasta).reduce((a, x) => ({ kg: a.kg + x.kg, $: a.$ + x.$ }), { kg: 0, $: 0 });
    const F = fact(mes), A = fact(mesA), n = Math.min(F.length, A.length), fin = mes + '-31', finA = mesA + '-31';
    if (!F.length || !A.length) return aviso('Todavía no hay días de facturación cerrados este mes para comparar.');
    const corte = n < A.length ? A[n - 1].f : finA;
    const E = Object.assign(sum(mes, fin), { d: F.length }), I = Object.assign(sum(mesA, corte), { d: n }), T = Object.assign(sum(mesA, finA), { d: A.length });
    const K = x => Math.round(x).toLocaleString('es-AR') + ' kg', D = x => x + (x === 1 ? ' día' : ' días'), P = (a, b) => b ? (a / b - 1) * 100 : 0;
    const dif = (a, b) => { const p = P(a, b); return el('span', { class: 'cm-dif ' + (Math.abs(p) < 0.5 ? '' : p > 0 ? 'sube' : 'baja') }, Math.abs(p) < 0.5 ? '= igual' : (p > 0 ? '▲ ' : '▼ ') + Math.abs(p).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%'); };
    const dd = E.d - T.d, fila = (t, f, g, d) => el('tr', {}, el('td', {}, t), el('td', {}, el('b', {}, f(E))), el('td', {}, f(I)), el('td', {}, d || dif(g(E), g(I))), el('td', {}, f(T)));
    const fc = f => f.split('-').reverse().slice(0, 2).join('/');
    const prov = {}; (r.data.prov || []).forEach(x => { const f = String(x.fecha).slice(0, 10); if (f >= iso(hoy)) return; const k = String(x.proveedor).replace(/^\d+\s*-\s*/, ''), o = prov[k] || (prov[k] = { k, e: 0, i: 0, t: 0 }), kg = +x.kilos || 0; if (f.startsWith(mes)) o.e += kg; else if (f.startsWith(mesA)) { o.t += kg; if (f <= corte) o.i += kg; } });
    const cab = t => el('tr', {}, el('th', {}, t), el('th', {}, `${nom(hoy)} (al ${fc(dias[dias.length - 1].f)})`), el('th', {}, `${nom(ant)}, mismos días (al ${fc(corte === finA ? mesA + '-' + diasA : corte)})`), el('th', {}, 'Diferencia'), el('th', {}, `${nom(ant)} completo`));
    // a la vista queda sólo el análisis corto; gráfico, proveedores, productos y tabla van en "Ver el detalle"
    const pk = porQueKilos({ E, T, F, A, prov: Object.values(prov), mes, mesA, act: nom(hoy), ant: nom(ant), hoy, M });
    box.replaceChildren(pk.corto,
      el('details', { class: 'cm-det' }, el('summary', {}, 'Ver el detalle'), pk.largo,
      el('div', { class: 'cm-sc' }, el('table', { class: 'cm-t' }, el('thead', {}, cab('')), el('tbody', {},
        fila('📆 Días de facturación', x => D(x.d), x => x.d, el('span', { class: 'cm-dif' }, dd === 0 ? 'igual al mes completo' : `${Math.abs(dd)} ${dd < 0 ? 'menos' : 'más'} que el mes completo`)),
        fila('⚖️ Kilos vendidos', x => K(x.kg), x => x.kg), fila('⚖️ Kilos por día', x => K(x.kg / x.d), x => x.kg / x.d),
        fila('💵 Venta', x => M(x.$), x => x.$), fila('💵 Venta por día', x => M(x.$ / x.d), x => x.$ / x.d)))),
      el('details', { class: 'cm-det' }, el('summary', {}, 'Kilos por proveedor'), el('div', { class: 'cm-sc' }, el('table', { class: 'cm-t' }, el('thead', {}, cab('Proveedor')), el('tbody', {},
        Object.values(prov).sort((a, b) => b.t + b.e - a.t - a.e).map(o => el('tr', {}, el('td', {}, o.k), el('td', {}, el('b', {}, K(o.e))), el('td', {}, K(o.i)), el('td', {}, o.i > 0 ? dif(o.e, o.i) : '—'), el('td', {}, K(o.t))))))),
      el('p', { class: 'cm-nota' }, 'Kilos según el peso cargado en Chess, con las devoluciones restadas. Venta: blanco sin IVA + demo con IVA. No cuento como día de facturación el que tuvo menos del 10% de la venta promedio, ni el día de hoy hasta que cierre.'))));
  } catch (e) { console.warn('comparación de meses', e); aviso('No pude armar la comparación con el mes anterior.'); }
}
// ¿Los kilos cambiaron por los días o por el ritmo? Diferencia total = días de más o de menos × kilos por día del mes anterior + cambio en kilos por día × días de este mes.
function porQueKilos({ E, T, F, A, prov, mes, mesA, act, ant, hoy, M }) {
  const N = x => Math.abs(Math.round(x)).toLocaleString('es-AR'), S = x => (Math.round(x) > 0 ? '+' : Math.round(x) < 0 ? '−' : '') + N(x) + ' kg', D = x => N(x) + (Math.abs(x) === 1 ? ' día' : ' días');
  const rE = E.kg / E.d, rT = T.kg / T.d, eD = (E.d - T.d) * rT, eR = (rE - rT) * E.d, dif = E.kg - T.kg, chico = x => Math.abs(x) < T.kg * 0.01;
  const pr = (rT ? (rE / rT - 1) * 100 : 0), pp = Math.abs(pr).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%';
  const xDias = `hubo ${D(E.d - T.d)} de facturación ${E.d < T.d ? 'menos' : 'más'}`, xRitmo = `vendemos ${pp} ${pr < 0 ? 'menos' : 'más'} por día`;
  let quedan = 0; for (let d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()); d.getMonth() === hoy.getMonth(); d.setDate(d.getDate() + 1)) if (d.getDay() % 6) quedan++;
  const lado = dif < 0 ? 'menos' : 'más', mismo = eD * eR > 0, tot = Math.abs(eD) + Math.abs(eR), pesoD = tot ? Math.abs(eD) / tot : 0;
  let v;
  if (chico(eD) && chico(eR)) v = `Los kilos están casi iguales que en ${ant}: ni los días ni la venta por día cambiaron mucho.`;
  else if (E.d === T.d) v = `Ya tuvimos los mismos días que todo ${ant} (${E.d}), así que los días no explican la diferencia: ${xRitmo}.`;
  else if (chico(dif)) v = `Los kilos quedaron casi iguales porque una cosa compensó a la otra: ${xDias}, pero ${xRitmo}.`;
  else if (!mismo && !chico(eD) && !chico(eR)) v = Math.abs(eD) > Math.abs(eR) ? `Hay ${lado} kilos por los días: ${xDias}. No es por la venta diaria, porque ${xRitmo}.` : `Hay ${lado} kilos por la venta diaria: ${xRitmo}. No es por los días, porque ${xDias}.`;
  else if (pesoD >= 0.65) v = `Hay ${lado} kilos sobre todo por los días (${Math.round(pesoD * 100)}% de la diferencia): ${xDias}.` + (chico(eR) ? '' : ` Pero además ${xRitmo}.`);
  else if (pesoD <= 0.35) v = `Hay ${lado} kilos sobre todo por la venta diaria (${Math.round((1 - pesoD) * 100)}% de la diferencia): ${xRitmo}.` + (chico(eD) ? '' : ` También influye que ${xDias}.`);
  else v = `Hay ${lado} kilos por las dos cosas: ${xDias} (${Math.round(pesoD * 100)}% de la diferencia) y ${xRitmo} (${Math.round((1 - pesoD) * 100)}%).`;
  const May = t => t.charAt(0).toUpperCase() + t.slice(1), pct = (x, y) => y ? (x / y - 1) * 100 : 0, P1 = p => Math.abs(p).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%';
  // tarjeta con dos barras: este mes (azul) y el anterior (gris), en la misma escala
  const chip = (p, t) => el('span', { class: 'kc-chip ' + (Math.abs(p) < 0.5 ? '' : p > 0 ? 'sube' : 'baja') }, t);
  const barra = (nm, val, max, txt, act) => el('div', { class: 'kc-b' + (act ? ' act' : '') }, el('span', {}, nm), el('div', { class: 'kc-r' }, el('i', { style: `width:${max > 0 ? Math.max(0, val / max * 100) : 0}%` })), el('b', {}, txt));
  const carta = (t, x, y, f, ch) => el('div', { class: 'kc' }, el('div', { class: 'kc-t' }, el('strong', {}, t), ch), barra(May(act), x, Math.max(x, y), f(x), true), barra(May(ant), y, Math.max(x, y), f(y)));
  const fl = p => Math.abs(p) < 0.5 ? '= igual' : (p > 0 ? '▲ ' : '▼ ') + P1(p), dd = E.d - T.d, pv = pct(E.$ / E.d, T.$ / T.d), dato = (ic, t, ...val) => el('li', {}, el('span', {}, ic + ' ' + t), el('b', {}, val));

  // motivo del ritmo: qué proveedores suben o bajan los kilos por día
  const lista = (l, vacio) => l.length ? el('ul', { class: 'pk-l' }, l.map(o => el('li', {}, el('span', {}, o.k), el('b', { class: o.c > 0 ? 'sube' : 'baja' }, S(o.c))))) : el('p', { class: 'cm-nota' }, vacio);
  const efecto = l => l.map(o => ({ k: o.k, c: (o.e / E.d - o.t / T.d) * E.d })).filter(o => Math.abs(o.c) >= 1), baja = (l, n) => l.filter(o => o.c < 0).sort((a, b) => a.c - b.c).slice(0, n), sube = (l, n) => l.filter(o => o.c > 0).sort((a, b) => b.c - a.c).slice(0, n);
  const dos = (l, n) => el('div', { class: 'pk-dos' }, el('div', {}, el('h5', {}, '▼ Bajaron'), lista(baja(l, n), 'Ninguno bajó.')), el('div', {}, el('h5', {}, '▲ Subieron'), lista(sube(l, n), 'Ninguno subió.')));
  const prod = el('div', {}, el('small', {}, 'Cargando productos…'));
  const det = el('details', { class: 'cm-det' }, el('summary', {}, 'Ver qué productos cambiaron'), prod);
  det.addEventListener('toggle', async () => {
    if (!det.open || det._ok) return; det._ok = true;
    try {
      const por = {}, tam = 1000; let fin = false;
      for (let i = 0; !fin && i < 60; i += 5) {
        const rs = await Promise.all([0, 1, 2, 3, 4].map(j => sb.from('chess_ventas_art').select('fecha,id_articulo,articulo,kilos').gte('fecha', mesA + '-01').lt('fecha', iso(hoy)).gt('id_articulo', 0).order('fecha').order('empresa').order('id_articulo').range((i + j) * tam, (i + j + 1) * tam - 1)));
        for (const q of rs) { if (q.error) throw q.error; if (!q.data.length) fin = true; q.data.forEach(x => { const o = por[x.id_articulo] || (por[x.id_articulo] = { k: '', e: 0, t: 0 }); o.k = x.articulo || o.k || 'Artículo ' + x.id_articulo; o[String(x.fecha).startsWith(mes) ? 'e' : 't'] += +x.kilos || 0; }); }
      }
      prod.replaceChildren(dos(efecto(Object.values(por)), 8));
    } catch (e) { console.warn('kilos por producto', e); det._ok = false; prod.replaceChildren(el('p', { class: 'cm-nota' }, 'No pude traer los productos. Cerrá y volvé a abrir para probar de nuevo.')); }
  });
  const top = chico(eR) ? null : (eR < 0 ? baja : sube)(efecto(prov), 1)[0];
  const titulo = Math.abs(pr) < 3 ? `Vendemos casi los mismos kilos por día que en ${ant}` : `Vendemos ${P1(pr)} ${pr < 0 ? 'menos' : 'más'} kilos por día que en ${ant}`;
  return {
    corto: el('div', {}, el('h4', { class: 'kc-h' }, titulo), el('p', { class: 'pk-v' }, v),
      el('div', { class: 'kc-g' },
        carta('📆 Días de facturación', E.d, T.d, N, chip(dd, dd ? `${dd > 0 ? '▲' : '▼'} ${D(dd)}` : '= igual')), el('span', { class: 'kc-op' }, '×'),
        carta('⚖️ Kilos por día', rE, rT, N, chip(pr, fl(pr))), el('span', { class: 'kc-op' }, '='),
        carta('📦 Kilos del mes', E.kg, T.kg, N, chip(pct(E.kg, T.kg), fl(pct(E.kg, T.kg))))),
      el('ul', { class: 'kc-d' },
        dato('💵', 'Venta por día', `${M(E.$ / E.d)} `, el('small', {}, `${ant}: ${M(T.$ / T.d)} `), chip(pv, fl(pv))),
        quedan ? dato('🏁', `Si seguimos así, ${act} cierra en`, `${N(E.kg + rE * quedan)} kg `, el('small', {}, quedan === 1 ? 'queda 1 día hábil, contando hoy' : `quedan ${quedan} días hábiles, contando hoy`)) : null,
        top ? dato(eR < 0 ? '🔻' : '🔺', `Lo que más ${eR < 0 ? 'bajó' : 'subió'}`, `${top.k} `, el('small', {}, S(top.c))) : null)),
    largo: el('div', { class: 'pk' }, graficoKilos(F, A, act, ant), el('h5', { class: 'pk-h' }, 'Qué proveedores mueven la venta diaria'), dos(efecto(prov), 4), det,
      el('p', { class: 'cm-nota' }, `Cada número es cuántos kilos suma o resta ese proveedor o producto en ${D(E.d)} de facturación, comparado con lo que se vendía por día en ${ant}. Días hábiles: lunes a viernes, sin descontar feriados.`)) };
}
// Kilos acumulados según los días de facturación: a igual día, la línea más alta vende más por día
function graficoKilos(F, A, act, ant) {
  const ac = l => { let t = 0; return l.map(x => t += x.kg); }, a = ac(F), b = ac(A), n = Math.max(a.length, b.length), W = 640, H = 230, L = 58, R = 14, Tp = 12, B = 34;
  const max = Math.max(...a, ...b, 1), e10 = 10 ** Math.floor(Math.log10(max / 4)), paso = [1, 2, 2.5, 5, 10].map(x => x * e10).find(x => max / x <= 4.5), techo = Math.ceil(max / paso) * paso;
  const X = i => L + (W - L - R) * i / n, Y = v => Tp + (H - Tp - B) * (1 - Math.max(0, v) / techo), num = v => Math.round(v).toLocaleString('es-AR');
  const linea = (l, c) => `<polyline fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" points="${[0, ...l].map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ')}"/><circle cx="${X(l.length)}" cy="${Y(l[l.length - 1])}" r="4" fill="${c}" stroke="#fff" stroke-width="2"/>`;
  let g = ''; for (let v = 0; v <= techo + 1; v += paso) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#d8deec"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${num(v)}</text>`;
  for (let i = 5; i <= n; i += 5) g += `<text x="${X(i)}" y="${H - B + 16}" text-anchor="middle">${i}</text>`;
  const box = el('div', { class: 'pk-g' }), tip = el('div', { class: 'pk-tip oculto' });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Kilos acumulados por día de facturación">${g}<text x="${(L + W - R) / 2}" y="${H - 3}" text-anchor="middle">días de facturación</text><line class="cruz" y1="${Tp}" y2="${H - B}" stroke="#5b6780" visibility="hidden"/>${linea(b, '#8a94a8')}${linea(a, '#2563eb')}</svg>`;
  box.append(tip);
  const cruz = box.querySelector('.cruz'), svg = box.querySelector('svg');
  svg.addEventListener('pointermove', ev => {
    const q = svg.getBoundingClientRect(), i = Math.min(n, Math.max(1, Math.round(((ev.clientX - q.left) / q.width * W - L) / (W - L - R) * n))), x = X(i);
    cruz.setAttribute('x1', x); cruz.setAttribute('x2', x); cruz.setAttribute('visibility', 'visible');
    const t = (nm, l) => el('div', {}, `${nm}: `, el('b', {}, l[i - 1] == null ? '—' : num(l[i - 1]) + ' kg'));
    tip.replaceChildren(el('small', {}, `Con ${i} ${i === 1 ? 'día' : 'días'} de facturación`), t(act, a), t(ant, b)); tip.classList.remove('oculto');
    tip.style.left = x / W * 100 + '%'; tip.style.transform = i > n / 2 ? 'translateX(calc(-100% - 10px))' : 'translateX(10px)';
  });
  svg.addEventListener('pointerleave', () => { cruz.setAttribute('visibility', 'hidden'); tip.classList.add('oculto'); });
  const ley = (c, t) => el('span', {}, el('i', { style: 'background:' + c }), t);
  return el('div', {}, el('h5', { class: 'pk-h' }, 'Kilos acumulados según los días de facturación'), el('div', { class: 'pk-ley' }, ley('#2563eb', act), ley('#8a94a8', ant)), box);
}
async function indicadoresInicio(box) {
  const tarj = (icono, titulo, valor, sub, tono, id) => el('button', { class: 'ini-kpi ' + (tono || ''), onclick: () => mostrar(id) },
    el('span', { class: 'ik-t' }, icono + ' ' + titulo), el('b', { class: 'ik-v' }, valor), el('small', {}, sub));
  const M = n => '$ ' + (Math.abs(n) / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' M';
  const g1 = el('div', { class: 'ini-kpis' }), g2 = el('div', { class: 'ini-kpis' }), g3 = el('div', { class: 'ini-kpis' }), cm = el('div', { class: 'cm' }, el('small', {}, 'Cargando…'));
  const tit = (t, sub) => el('div', { class: 'ini-gt ini-gt-sm' }, el('h3', {}, t), el('span', {}, sub));
  box.append(tit('Cobranzas', 'deuda de clientes'), g1, tit('Ventas y márgenes', 'del mes, según la API de Chess'), g2, ...(esJefa() ? [tit('Este mes contra el anterior', 'kilos y días de facturación'), cm] : []), tit('Controles', esJefa() ? 'pedidos trabados y Plan Verano' : 'pedidos trabados'), g3);
  if (esJefa()) compararMes(cm, M); // el pasante ve los indicadores y las carpetas, no esta comparación
  const ph = dest => { const e = el('div', { class: 'ini-kpi vacio' }, el('small', {}, 'Cargando…')); dest.append(e); return e; };
  const puesto = (e, nuevo) => e.replaceWith(nuevo);
  const a = ph(g1), b = ph(g3);
  (async () => {
    try {
      // Cuentas corrientes: % que subieron o bajaron en 24 horas, del mediodía de ayer al mediodía de hoy (hora de Argentina)
      await deudaAlDia();
      const d = new Date(); d.setDate(d.getDate() - 45);
      const fc = await sb.from('cob_config').select('valor').eq('clave', 'FECHA_CORTE').maybeSingle();
      const [h, cf, lg] = await Promise.all([sb.from('cob_hist').select('fecha,x').gte('fecha', iso(d)).order('fecha'), sb.from('cob_config').select('valor').eq('clave', 'META_TOTAL').maybeSingle(), sb.from('cob_config').select('valor').eq('clave', 'DEUDA_LOG').maybeSingle()]);
      const por = {}; (h.data || []).forEach(r => { por[r.fecha] = (por[r.fecha] || 0) + (+(r.x && r.x.total) || 0); });
      const f = Object.keys(por).sort(); if (!f.length) throw 0;
      let log = []; try { log = JSON.parse((lg.data && lg.data.valor) || '[]'); } catch (_) {}
      const ar = new Date(Date.now() - 3 * 3600e3), y = ar.getUTCFullYear(), mo = ar.getUTCMonth(), dd = ar.getUTCDate();
      const mediodia = k => Date.UTC(y, mo, dd + k, 15); // 12:00 de Argentina = 15:00 UTC
      const fin = Date.now(), ini = mediodia(-1); // valor más reciente vs. mediodía de ayer
      const valorA = t => { // deuda total que había en ese momento
        const e = log.filter(x => Date.parse(x.t) <= t).pop(); if (e) return e;
        const dia = new Date(t - 3 * 3600e3).toISOString().slice(0, 10), k = f.filter(x => x <= dia).pop(); return k ? { s: por[k] } : null;
      };
      // valor de hoy: directo de la deuda guardada (lo mismo que ve Cobranzas)
      let aFin = valorA(fin); const rs = await filasDeuda();
      if (rs.length) { aFin = { s: Math.round(rs.reduce((t, r) => t + (+r.s || 0), 0)), p: rs.some(r => r.pr > 0) ? Math.round(rs.filter(r => r.pr === 1 && r.s > 0).reduce((t, r) => t + (+r.s || 0), 0)) : undefined, t: new Date().toISOString() }; }
      const aIni = valorA(ini), usaP = !!(aFin && aFin.p != null && aIni && aIni.p != null), vFin = aFin == null ? null : (usaP ? aFin.p : aFin.s), vIni = aIni == null ? null : (usaP ? aIni.p : aIni.s), meta = (cf.data && +cf.data.valor) || 150e6;
      if (vFin == null) throw 0;
      const pct = vIni ? (vFin - vIni) / vIni * 100 : null;
      const fh = t => { const q = new Date(Date.parse(t) - 3 * 3600e3); return q.toISOString().slice(8, 10) + '/' + q.toISOString().slice(5, 7) + (t.length > 10 ? ' ' + q.toISOString().slice(11, 16) : ''); };
      const tIni = aIni ? (aIni.t ? fh(aIni.t) : 'cierre ' + f.filter(x => x <= new Date(ini - 3 * 3600e3).toISOString().slice(0, 10)).pop().split('-').reverse().slice(0, 2).join('/')) : '?';
      const tx = pct == null ? 'sin dato de ayer para comparar' : Math.abs(pct) < 0.05 ? 'sin cambios' : (pct < 0 ? 'bajaron ' : 'subieron ') + M(vFin - vIni);
      const tc = tarj('💰', 'Cuentas corrientes', pct == null ? M(vFin) : (pct > 0 ? '▲ ' : pct < 0 ? '▼ ' : '') + Math.abs(pct).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%', tx + ' · ahora ' + M(vFin) + ' (Excel del ' + ((fc.data && fc.data.valor) || '?') + ') vs ' + M(vIni) + ' del ' + tIni + (usaP ? ' · requiere gestión hoy' : ' · deuda total') + ' · meta ' + M(meta), pct == null ? '' : pct > 0.05 ? 'mal' : 'bien', 'cobranzas');
      const A = mesAnterior(), ci = await cierreAnterior();
      if (ci && ci.total && aFin.s) { const dt = aFin.s - ci.total, pt = Math.abs(dt / ci.total * 100); contraMes(tc, `${A.nom} cerró con ${M(ci.total)} de deuda total, hoy ${M(aFin.s)}`, pt < 0.05 ? 0 : dt, pt.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%', -1); }
      puesto(a, tc);
    } catch (_) { puesto(a, tarj('💰', 'Cuentas corrientes', '—', 'Todavía no hay datos de deuda', '', 'cobranzas')); }
  })();
  const dias = el('div', { class: 'ini-kpi vacio' }, el('small', {}, 'Cargando…')); g1.append(dias); diasEnLaCalle(dias, tarj, M);
  const cl = el('div', { class: 'ini-kpi vacio' }, el('small', {}, 'Cargando…')); costoLogistico(cl, tarj, M);
  const nv = [0, 1, 2].map(() => { const e = el('div', { class: 'ini-kpi vacio' }, el('small', {}, 'Cargando…')); g2.append(e); return e; }); g2.append(cl); indicadoresVentas(nv, tarj, M);
  if (esJefa()) veranoKpi(ph(g3), tarj); // Plan Verano: bultos sin cargo que quedan
  (async () => {
    try {
      const u = await sb.from('ped_control').select('fecha,d,r').order('fecha', { ascending: false }).limit(1);
      // Se actualiza solo: si el script (donde la tarea de la PC deja cada control) tiene algo más nuevo, se guarda acá, sin pedir ingreso de Google.
      try {
        const h = herramientas.find(x => x.id === 'pedidos');
        if (h && h.url && typeof datosScript === 'function') {
          const sd = await datosScript(h);
          if (sd && sd.fecha && !sd.error) {
            const ult = u.data && u.data[0], sig = JSON.stringify(sd).length;
            if (!ult || sd.fecha > ult.fecha || (sd.fecha === ult.fecha && !(ult.r && ult.r.fuente === 'tarea') && (!ult.r || ult.r.sig !== sig))) {
              const r = { arca: (sd.arca || []).length, tipo: (sd.cambiarTipo || []).length, cc: (sd.ctacte || []).length, deud: (sd.deudores || []).length, ped: Number(sd.pedidos) || 0, cli: Number(sd.clientes) || 0, sig, fuente: 'script' };
              const up = await sb.from('ped_control').upsert({ fecha: sd.fecha, d: sd, r, ts: new Date().toISOString() });
              if (!up.error) u.data = [{ fecha: sd.fecha, d: sd, r }];
            }
          }
        }
      } catch (e) { console.warn('control desde script', e); }
      const g = await sb.from('ped_gest').select('k,e');
      if (!u.data || !u.data.length) throw 0;
      const dd = u.data[0].d || {}, G = {}; (g.data || []).forEach(x => G[x.k] = x.e);
      const n = (dd.arca || []).filter(r => !G['arca-' + r.nroped]).length + (dd.ctacte || []).filter(r => !G['cc-' + r.nroped]).length;
      puesto(b, tarj('📦', 'Controles', String(n), n ? (n === 1 ? 'pedido trabado sin resolver' : 'pedidos trabados sin resolver') + ' (control del ' + String(u.data[0].fecha).split('-').reverse().join('/') + ')' : 'no hay pedidos trabados', n ? 'mal' : 'bien', 'pedidos'));
    } catch (_) { puesto(b, tarj('📦', 'Controles', '—', 'Todavía no hay control de pedidos', '', 'pedidos')); }
  })();
}
// Agenda de Google Calendar en el Día a día (solo lectura). Usa un permiso aparte del de Drive: se pide la primera vez con un botón.
let _gCal = null, _gCalHasta = 0;
function googleTokenCal(cid, interactivo) {
  if (_gCal && Date.now() < _gCalHasta) return _gCal;
  const p = new Promise((ok, no) => {
    const go = () => google.accounts.oauth2.initTokenClient({ client_id: cid, scope: 'https://www.googleapis.com/auth/calendar.readonly', prompt: interactivo ? '' : 'none', login_hint: _gMail || undefined,
      callback: r => r.access_token ? ok(r.access_token) : no(new Error(r.error || 'sin permiso')), error_callback: e => no(new Error((e && e.type) || 'error')) }).requestAccessToken();
    if (window.google && google.accounts && google.accounts.oauth2) return go();
    const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.onload = go; sc.onerror = () => no(new Error('No pude cargar Google')); document.head.appendChild(sc);
  });
  _gCal = p; _gCalHasta = Date.now() + 50 * 60e3;
  p.catch(() => { if (_gCal === p) { _gCal = null; _gCalHasta = 0; } });
  return p;
}
async function agendaGoogle(box) {
  const pintarMsg = (txt, boton) => box.replaceChildren(el('div', { class: 'ag-msg' }, el('span', {}, txt), boton || ''));
  let cid = '';
  try { const r = await sb.from('cob_config').select('valor').eq('clave', 'GOOGLE_CLIENT_ID').maybeSingle(); cid = (r.data && r.data.valor) || ''; } catch (_) {}
  if (!cid) return pintarMsg('Para ver tu Google Calendar primero hay que conectar Google (tocá la tarjeta Días en la calle).');
  const conectar = async () => { try { _gCal = null; await googleTokenCal(cid, true); agendaGoogle(box); } catch (e) { pintarMsg('Google no dejó conectar el calendario (' + ((e && e.message) || e) + '). ¿Está habilitada la Google Calendar API en el proyecto?', el('button', { class: 'sec', onclick: conectar }, 'Reintentar')); } };
  // Alternativa sin permisos: el calendario de Google incrustado (se ve si estás con tu cuenta abierta en este navegador)
  const incrustar = async (cambiar) => {
    let cal = ''; try { const r = await sb.from('cob_config').select('valor').eq('clave', 'CAL_EMBED').maybeSingle(); cal = (r.data && r.data.valor) || ''; } catch (_) {}
    if (!cal || cambiar) { cal = (prompt('Escribí el mail de tu Google Calendar (el de tu cuenta):', cal) || '').trim(); if (!cal) return; await sb.from('cob_config').upsert({ clave: 'CAL_EMBED', valor: cal }); }
    // Dos cuadros chicos: a la izquierda lo de hoy (lista) y a la derecha la semana. En el celular queda sólo la lista, que arranca en hoy.
    const marco = (t, m, cls) => el('div', { class: 'cal-c ' + cls }, el('b', {}, t), el('div', { class: 'cal-marco' }, el('iframe', { title: t, loading: 'lazy',
      src: `https://calendar.google.com/calendar/embed?mode=${m}&wkst=2&hl=es&bgcolor=%23ffffff&showTitle=0&showNav=${m === 'WEEK' ? 1 : 0}&showDate=${m === 'WEEK' ? 1 : 0}&showPrint=0&showTabs=0&showCalendars=0&showTz=0&ctz=America%2FArgentina%2FBuenos_Aires&src=` + encodeURIComponent(cal) })));
    box.replaceChildren(el('div', { class: 'cal-dos' }, marco('Hoy y lo que sigue', 'AGENDA', 'hoy'), marco('Esta semana', 'WEEK', 'sem')),
      el('details', { class: 'cal-conf' }, el('summary', {}, '¿No se ve tu calendario?'), el('p', {}, 'Fijate que en este navegador esté abierta tu cuenta de Google.'),
        el('button', { class: 'sec mini', onclick: () => incrustar(true) }, 'Cambiar mail'), ' ', el('button', { class: 'sec mini', onclick: () => { window._calProbar = true; agendaGoogle(box); } }, 'Probar con permiso de Google'), ' ', el('a', { href: 'https://calendar.google.com/calendar/', target: '_blank', rel: 'noopener' }, 'Abrir en Google Calendar ↗')));
  };
  const ya = await sb.from('cob_config').select('valor').eq('clave', 'CAL_EMBED').maybeSingle();
  if (ya.data && ya.data.valor && !window._calProbar) return incrustar(false);
  // Sin tocar nada: si todavía no eligió, se usa el mail con el que entró a la app.
  if (!window._calProbar) { try { const ss = await sb.auth.getSession(); const mail = ss?.data?.session?.user?.email; if (mail) { await sb.from('cob_config').upsert({ clave: 'CAL_EMBED', valor: mail }); return incrustar(false); } } catch (_) {} }
  window._calProbar = false;
  let tok; try { tok = await googleTokenCal(cid, false); } catch (_) { return pintarMsg('Conectá tu Google Calendar para ver tu agenda acá.', el('div', {}, el('button', { onclick: conectar }, '📅 Conectar mi calendario'), ' ', el('button', { class: 'sec', onclick: () => incrustar(true) }, 'Ver sin permisos (calendario incrustado)'))); }
  try {
    const H = { Authorization: 'Bearer ' + tok };
    const ini = new Date(); ini.setHours(0, 0, 0, 0); const fin = new Date(ini); fin.setDate(fin.getDate() + 4);
    const cl = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader', { headers: H });
    if (!cl.ok) { _gCal = null; let m = ''; try { m = ((await cl.json()).error || {}).message || ''; } catch (_) {} throw new Error('Calendar ' + cl.status + (m ? ': ' + m.slice(0, 160) : '')); }
    const cals = ((await cl.json()).items || []).filter(x => x.selected !== false);
    const todos = [];
    await Promise.all(cals.map(async k => {
      const u = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(k.id)}/events?singleEvents=true&orderBy=startTime&timeMin=${ini.toISOString()}&timeMax=${fin.toISOString()}&maxResults=50`;
      const r = await fetch(u, { headers: H }); if (!r.ok) return;
      ((await r.json()).items || []).forEach(e => { if (e.status !== 'cancelled') todos.push({ e, cal: k.summaryOverride || k.summary, color: k.backgroundColor || '#2563eb' }); });
    }));
    const ini_ = x => new Date(x.e.start.dateTime || x.e.start.date + 'T00:00:00');
    todos.sort((a, b) => ini_(a) - ini_(b));
    const dias = [0, 1, 2, 3].map(i => { const d = new Date(ini); d.setDate(d.getDate() + i); return d; });
    const nom = (d, i) => i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' });
    const hora = x => x.e.start.dateTime ? new Date(x.e.start.dateTime).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : 'Todo el día';
    box.replaceChildren(el('div', { class: 'ag-cols' }, dias.map((d, i) => {
      const ev = todos.filter(x => iso(ini_(x)) === iso(d));
      return el('div', { class: 'ag-dia' }, el('h4', {}, nom(d, i)),
        ev.length ? ev.map(x => el('a', { class: 'ag-ev', href: x.e.htmlLink || '#', target: '_blank', rel: 'noopener', style: '--ec:' + x.color },
          el('b', {}, hora(x)), el('span', {}, x.e.summary || '(sin título)'), x.e.location ? el('small', {}, x.e.location) : '')) : el('p', { class: 'ag-vacio' }, 'Sin eventos'));
    })));
  } catch (e) { pintarMsg('No pude leer tu calendario (' + ((e && e.message) || e) + ').', el('button', { class: 'sec', onclick: conectar }, 'Reconectar')); }
}
// Pagos pendientes del mes (del flujo de caja: celdas azules). La tarea del flujo deja flujo-pendientes.json en la carpeta de Drive.
async function flujoDesdeDrive(box, msg) {
  {
    const r = await sb.from('cob_config').select('valor').eq('clave', 'GOOGLE_CLIENT_ID').maybeSingle(), cid = r.data && r.data.valor;
    if (!cid) return void msg('Falta conectar Google (tocá la tarjeta Días en la calle).');
    let tok; try { tok = await googleToken(cid, false); } catch (_) {
      return box.replaceChildren(el('div', { class: 'ag-msg' }, el('span', {}, 'Para ver los pagos hay que dar permiso a Google una vez.'),
        el('button', { onclick: async () => { try { _gTok = null; await googleToken(cid, true); pagosPendientes(box); } catch (e) { msg('Google no dejó conectar (' + ((e && e.message) || e) + '). Probá de nuevo y fijate que el navegador no bloquee la ventana emergente.'); } } }, '🔑 Conectar Google Drive')));
    }
    const H = { Authorization: 'Bearer ' + tok };
    const q = encodeURIComponent("'1gtXdWu3TkFT6IMyaAG5WV-5xIjpxH5aE' in parents and name = 'flujo-pendientes.json' and trashed = false");
    const lr = await fetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&orderBy=modifiedTime%20desc&fields=files(id,modifiedTime)', { headers: H });
    const f = lr.ok && ((await lr.json()).files || [])[0];
    if (!f) return void msg('Todavía no hay flujo de caja en Drive (flujo-pendientes.json).');
    return await (await fetch('https://www.googleapis.com/drive/v3/files/' + f.id + '?alt=media', { headers: H })).json();
  }
}
async function pagosPendientes(box) {
  const msg = t => box.replaceChildren(el('div', { class: 'ag-msg' }, el('span', {}, t)));
  try {
    let d = null;
    const fs = await sb.from('cob_config').select('valor').eq('clave', 'FLUJO_PENDIENTES').maybeSingle();
    if (fs.data && fs.data.valor) { try { d = JSON.parse(fs.data.valor); } catch (_) {} }
    if (!d) d = await flujoDesdeDrive(box, msg);
    if (!d) return;
    nombrarPagos(d);
    const hoy = iso(new Date()), M = n => (n < 0 ? '−' : '') + '$ ' + Math.abs(Math.round(n)).toLocaleString('es-AR');
    const lista = (d.pendientes || []).filter(p => p.monto && p.fecha).sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0), tot = x => x.reduce((a, p) => a + p.monto, 0);
    const fa = p => p.fecha.split('-').reverse().slice(0, 2).join('/'), conc = p => String(p.concepto).replace(/\s*\(?\d+\/\d+\)?$/, '');
    // "1234A00000001" → "1234-00000001"; cada pago muestra sus números de factura y al tocarlo se abre el detalle
    const num = x => String(x.doc).replace(/^(\d{4})A/, '$1-'), TIPO = { FC: 'Factura', NC: 'Nota de crédito', ND: 'Nota de débito' };
    const ff = f => f ? f.split('-').reverse().join('/') : '—';
    const fila = p => {
      const ds = p.detalle || [], cls = 'pg-fila ' + (p.fecha < hoy ? 'venc' : '');
      if (!ds.length) return el('div', { class: cls }, el('span', { class: 'pg-f' }, fa(p)), el('span', { class: 'pg-c', title: p.nota || '' }, conc(p)), el('b', {}, M(p.monto)));
      const prov = ds[0].proveedor.replace(' A&B', '').replace('Nestlé Purina', 'Purina'), t = ds[0].tipo, varios = ds.length > 1;
      const titulo = (t === 'NC' ? (varios ? 'Notas de crédito ' : 'Nota de crédito ') : t === 'ND' ? 'Nota de débito ' : 'Pago ') + prov;
      const nums = ds.slice(0, 4).map((x, i) => el('span', {}, (i ? ' · ' : '') + num(x)));
      return el('details', { class: 'pg-det' },
        el('summary', { class: cls }, el('span', { class: 'pg-f' }, fa(p)),
          el('span', { class: 'pg-c' }, titulo, el('small', {}, (t === 'FC' ? (varios ? 'Facturas ' : 'Factura ') : 'N° '), nums, ds.length > 4 ? ` y ${ds.length - 4} más` : '')), el('b', {}, M(p.monto))),
        el('div', { class: 'pg-dentro' }, ds.map(x => el('div', { class: 'pg-doc' },
          el('div', {}, el('strong', {}, `${TIPO[x.tipo] || ''} ${num(x)}`), el('b', {}, M(x.monto))),
          el('small', {}, `Fecha ${ff(x.fecha)}` + (x.neto ? ` · Neto ${M(x.neto)} · IVA ${M(x.iva)}` + (x.perc ? ` · Percepciones ${M(x.perc)}` : '') : '')))),
          el('small', {}, `Vence ${ff(p.fecha)}` + (varios ? ` · ${ds.length} comprobantes` : ''))));
    };
    // este mes (y los atrasados) a la vista; los meses que vienen, cerrados: se abren al tocarlos
    const h = new Date(), sig = new Date(h.getFullYear(), h.getMonth() + 1, 1), k = x => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0');
    const meses = [...new Set([k(h), k(sig), ...lista.map(p => p.fecha.slice(0, 7))])].sort();
    const col = m => {
      const l = lista.filter(p => p.fecha.startsWith(m)), venc = l.filter(p => p.fecha < hoy), prox = l.filter(p => p.fecha >= hoy), [a, n] = m.split('-').map(Number);
      const nom = new Date(a, n - 1, 1).toLocaleDateString('es-AR', { month: 'long' }) + (a !== h.getFullYear() ? ' ' + a : ''), futuro = m > k(h);
      return el(futuro ? 'details' : 'div', { class: 'pg-col' + (futuro ? ' pg-fut' : '') },
        futuro ? el('summary', {}, el('h4', {}, nom), el('small', {}, l.length + (l.length === 1 ? ' pago' : ' pagos')), el('b', {}, M(tot(l)))) : el('h4', {}, nom),
        futuro ? null : el('div', { class: 'pg-tot' }, el('div', {}, el('small', {}, 'Pendiente'), el('b', {}, M(tot(l))))),
        venc.length ? el('div', { class: 'pg-sec mal' }, 'Vencido sin marcar pagado · ' + M(tot(venc))) : null, venc.map(fila),
        prox.length ? el('div', { class: 'pg-sec' }, 'Por pagar · ' + M(tot(prox))) : null, prox.map(fila),
        l.length ? null : el('p', { class: 'ag-vacio' }, 'No hay pagos pendientes cargados.'));
    };
    box.replaceChildren(el('div', { class: 'pg-cols' }, meses.map(col)),
      el('small', { class: 'pg-pie' }, `Total de los ${meses.length} meses: ${M(tot(lista))}. Datos del flujo de caja del ${String(d.generado || '').slice(0, 10).split('-').reverse().join('/')}.`));
  } catch (e) { msg('No pude leer el flujo de caja (' + ((e && e.message) || e) + ').'); }
}
function verInicio(c) {
  const hoy = new Date(), hora = hoy.getHours();
  const saludo = hora < 12 ? 'Buen día' : hora < 20 ? 'Buenas tardes' : 'Buenas noches';
  const nombre = String(perfil.nombre || '').split(' ')[0];
  const fecha = hoy.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  const dispo = id => herramientas.find(x => x.id === id);
  const usados = new Set();
  const kpis = el('div', { class: 'ini-ind' }), dia = esJefa() ? el('section', { class: 'td' }) : null;
  c.append(el('div', { class: 'ini-hero' },
    el('div', {}, el('h2', {}, `${saludo}${nombre ? ', ' + nombre : ''} 👋`), el('p', {}, fecha.charAt(0).toUpperCase() + fecha.slice(1))),
    el('button', { class: 'sec', onclick: () => mostrar(esJefa() ? 'victoria' : 'calendario') }, esJefa() ? '📅 Mi calendario de hoy' : '📅 Ver las tareas de hoy')), ...(dia ? [dia] : []), kpis);
  if (dia) tuDia(dia);
  indicadoresInicio(kpis);
  if (esJefa()) {
    const ag = el('div', { class: 'ini-agenda' }, el('small', {}, 'Cargando tu calendario…')), pg = el('div', { class: 'ini-pagos' }, el('small', {}, 'Cargando pagos…'));
    c.append(el('section', { class: 'ini-grupo', style: '--gc:#a35f00' }, el('div', { class: 'ini-gt' }, el('h3', {}, 'Mi agenda y pagos'), el('span', {}, 'Google Calendar y pagos pendientes por mes')),
      el('div', {}, el('div', {}, el('div', { class: 'ini-sub' }, '📅 Agenda (Google Calendar)'), ag), el('div', {}, el('div', { class: 'ini-sub' }, '💸 Pagos pendientes por mes'), pg))));
    agendaGoogle(ag); pagosPendientes(pg);
    c.append(el('section', { class: 'ini-grupo', style: '--gc:#7a3b5c' }, el('div', { class: 'ini-gt' }, el('h3', {}, 'Mi calendario'), el('span', {}, 'Mi rutina, notas y tareas')),
      el('div', { class: 'ini-cards' }, el('button', { class: 'ini-card', onclick: () => mostrar('victoria') },
        el('span', { class: 'ini-ic' }, '🗓️'), el('span', { class: 'ini-tx' }, el('b', {}, 'Calendario de Victoria'), el('small', {}, 'Rutina diaria, semanal y de cierre de mes, con notas y reuniones.')), el('span', { class: 'ini-go' }, '→')),
        el('button', { class: 'ini-card', onclick: () => mostrar('proyeccion') },
          el('span', { class: 'ini-ic' }, '📈'), el('span', { class: 'ini-tx' }, el('b', {}, 'Proyección de ventas'), el('small', {}, 'Cómo cierra el mes: ventas de Chess, impuestos, pagos y resultado.')), el('span', { class: 'ini-go' }, '→')),
        el('button', { class: 'ini-card', onclick: () => mostrar('cierre') },
          el('span', { class: 'ini-ic' }, '🏁'), el('span', { class: 'ini-tx' }, el('b', {}, 'Cierre de mes'), el('small', {}, 'Cómo cerró cada mes contra lo proyectado y contra el anterior.')), el('span', { class: 'ini-go' }, '→')))));
  }
  INICIO.forEach(g => {
    const items = g.items.filter(x => x.jefa ? esJefa() : dispo(x.id));
    items.forEach(x => usados.add(x.id));
    if (!items.length) return;
    c.append(el('section', { class: 'ini-grupo', style: '--gc:' + g.color },
      el('div', { class: 'ini-gt' }, el('h3', {}, g.titulo), el('span', {}, g.sub)),
      el('div', { class: 'ini-cards' }, items.map(x =>
        el('button', { class: 'ini-card', onclick: () => mostrar(x.id) },
          el('span', { class: 'ini-ic' }, x.icono),
          el('span', { class: 'ini-tx' }, el('b', {}, x.nombre), el('small', {}, x.desc)),
          el('span', { class: 'ini-go' }, '→'))))));
  });
  const otras = herramientas.filter(h => !usados.has(h.id));
  if (otras.length) c.append(el('section', { class: 'ini-grupo', style: '--gc:#5b6780' },
    el('div', { class: 'ini-gt' }, el('h3', {}, 'Otras')),
    el('div', { class: 'ini-cards' }, otras.map(h => el('button', { class: 'ini-card', onclick: () => mostrar(h.id) },
      el('span', { class: 'ini-ic' }, '🧩'), el('span', { class: 'ini-tx' }, el('b', {}, h.nombre), el('small', {}, h.descripcion || '')), el('span', { class: 'ini-go' }, '→'))))));
}

function verExterna(c, h) {
  c.append(el('div', { class: 'tarjeta' },
    el('p', {}, h.descripcion || ''),
    el('p', { class: 'fuente' }, 'Sale de: ' + (h.fuente || '—')),
    el('p', { class: 'fuente' }, 'Por ahora esta herramienta sigue funcionando en Google Apps Script y se abre en otra pestaña.'),
    botonAbrir(h)));
}

// ───────── Calendario de Juan ─────────
let diaCal = new Date();
// Lo que traía el script viejo "Calendario Juan": rutina, tareas fijas de cada día de la semana y cierre de mes.
// La primera vez que la jefa abre el calendario se cargan las que falten; después se editan desde acá.
const MARCA_SCRIPT = 'Anular los que ya salieron y Remitar chat día anterior';
const RUTINA_NUEVA = ['Imputar pagos', 'Hacer liquidaciones', 'Ver pedidos para remitar, en Control de pedidos y Cta Cte. Mandar los mensajes a vendedores'];
const SEMILLAS = [
  { tipo: 'rutina', rep: 'diaria', orden: 1, t: RUTINA_NUEVA[0] },
  { tipo: 'rutina', rep: 'diaria', orden: 2, t: RUTINA_NUEVA[1] },
  { tipo: 'rutina', rep: 'diaria', orden: 3, t: RUTINA_NUEVA[2] },
  ...[[1, 'Enviar mensaje de cuenta corriente de administración'], [1, 'Llamar a Villar y a Lucas Palma'], [1, 'Cargar remitos de proveedores en el sistema'],
    [2, 'Cargar remitos de proveedores en el sistema'], [3, 'Cargar las facturas'], [3, 'Hacer los sobres'],
    [4, 'Enviar mensaje de cuenta corriente de administración'], [4, 'Llamar a Villar y a Lucas Palma'], [4, 'Hacer lo de ARCA'],
    [5, 'Reunión con Vico']].map(([d, t], i) => ({ tipo: 'dia', rep: 'semanal', dia: d, orden: 20 + i, t })),
  { tipo: 'cierre', rep: 'ultimo_habil', orden: 40, t: 'Crear Excel de rendición' },
  { tipo: 'cierre', rep: 'ultimo_habil', orden: 41, t: 'Hacer caja de rendiciones del mes' }
];
const SI_SOBRA = ['Cambio de razón social', 'Geolocalizar clientes', 'Poner comentarios a los clientes', 'Actualizar catálogo', 'Preguntar por una tarea nueva'];
const aplicaDia = (x, d) => {
  const dow = d.getDay(), habil = dow >= 1 && dow <= 5;
  return x.repeticion === 'unica' ? x.fecha === iso(d) :
    !habil ? false :
    x.repeticion === 'diaria' ? true :
    x.repeticion === 'semanal' ? x.dia_semana === dow :
    x.repeticion === 'mensual' ? x.dia_mes === d.getDate() :
    x.repeticion === 'ultimo_habil' ? ultimoHabil(d) : false;
};
const nrmT = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
async function sembrarCalendario(filas) {
  if (!esJefa()) return false;
  let cambio = false;
  // 1) tareas repetidas (mismo texto, tipo y repetición): se deja la primera y las demás se desactivan
  const vistas = new Map();
  for (const x of (filas || []).slice().sort((a, b) => a.id - b.id)) {
    const k = [nrmT(x.titulo), x.tipo, x.repeticion, x.dia_semana || '', x.dia_mes || '', x.fecha || ''].join('|');
    if (vistas.has(k)) { await sb.from('cal_tareas').update({ activa: false }).eq('id', x.id); cambio = true; } else vistas.set(k, x);
  }
  // 2) las del script viejo se cargan una sola vez (queda marcado), así no vuelven si se borran o se cambia el texto
  let hecho = false;
  try { hecho = localStorage.getItem('cal_semilla') === '1'; } catch (_) {}
  if ((filas || []).some(x => nrmT(x.titulo) === nrmT(MARCA_SCRIPT))) hecho = true; // ya se había cargado antes
  if (hecho) return cambio;
  const m = await sb.from('cal_aviso').select('*').eq('k', 'semilla-script');
  if (!m.error && (m.data || []).length) { try { localStorage.setItem('cal_semilla', '1'); } catch (_) {} return cambio; }
  const nuevas = [];
  for (const sm of SEMILLAS) {
    const ya = (filas || []).find(x => nrmT(x.titulo) === nrmT(sm.t) && x.repeticion === sm.rep && (sm.rep !== 'semanal' || x.dia_semana === sm.dia));
    if (ya) { if (sm.tipo === 'rutina' && ya.orden !== sm.orden) await sb.from('cal_tareas').update({ orden: sm.orden }).eq('id', ya.id); continue; }
    nuevas.push({ titulo: sm.t, tipo: sm.tipo, repeticion: sm.rep, dia_semana: sm.rep === 'semanal' ? sm.dia : null, activa: true, orden: sm.orden });
  }
  if (nuevas.length) { const r = await sb.from('cal_tareas').insert(nuevas); if (r.error) { console.warn('calendario', r.error); return cambio; } }
  try { localStorage.setItem('cal_semilla', '1'); } catch (_) {}
  if (!m.error) await sb.from('cal_aviso').upsert({ k: 'semilla-script', texto: 'ok', por: perfil?.nombre || '', ts: new Date().toISOString() });
  return true;
}
// Cambia de lugar una tarea dentro de su lista (rutina, tareas del día o cierre).
async function moverTarea(lista, i, d) {
  const a = lista[i], b = lista[i + d]; if (!b) return;
  const ords = lista.map(x => x.orden);
  let res;
  if (new Set(ords).size === ords.length) {
    res = await Promise.all([sb.from('cal_tareas').update({ orden: b.orden }).eq('id', a.id), sb.from('cal_tareas').update({ orden: a.orden }).eq('id', b.id)]);
  } else {
    const base = Math.min(...ords.map(o => o || 0)), arr = lista.slice();
    [arr[i], arr[i + d]] = [arr[i + d], arr[i]];
    res = await Promise.all(arr.map((x, k) => sb.from('cal_tareas').update({ orden: base + k }).eq('id', x.id)));
  }
  const err = res.find(r => r && r.error);
  if (err) return alert('No se pudo mover: ' + err.error.message);
  mostrar('calendario');
}
// Rutina diaria definida por Victoria el 17/12/2026: 3 pasos. Se aplica una sola vez.
async function migrarRutina(filas) {
  if (!esJefa()) return false;
  let hecho = false;
  try { hecho = localStorage.getItem('cal_rutina3') === '1'; } catch (_) {}
  if (hecho) return false;
  const m = await sb.from('cal_aviso').select('*').eq('k', 'rutina-3-pasos');
  if (!m.error && (m.data || []).length) { try { localStorage.setItem('cal_rutina3', '1'); } catch (_) {} return false; }
  const rut = (filas || []).filter(x => x.tipo === 'rutina' && x.repeticion === 'diaria');
  const usadas = new Set();
  for (const [i, t] of RUTINA_NUEVA.entries()) {
    const clave = [['imputar'], ['liquidaciones'], ['remitar']][i][0];
    const ya = rut.find(x => !usadas.has(x.id) && (nrmT(x.titulo) === nrmT(t) || nrmT(x.titulo).includes(clave)) );
    if (ya) { usadas.add(ya.id); await sb.from('cal_tareas').update({ titulo: t, orden: i + 1 }).eq('id', ya.id); }
    else await sb.from('cal_tareas').insert({ titulo: t, tipo: 'rutina', repeticion: 'diaria', activa: true, orden: i + 1 });
  }
  for (const x of rut) if (!usadas.has(x.id)) await sb.from('cal_tareas').update({ activa: false }).eq('id', x.id);
  try { localStorage.setItem('cal_rutina3', '1'); } catch (_) {}
  if (!m.error) await sb.from('cal_aviso').upsert({ k: 'rutina-3-pasos', texto: 'ok', por: perfil?.nombre || '', ts: new Date().toISOString() });
  return true;
}
async function verCalendario(c, h) {
  const fecha = iso(diaCal);
  let [t, ti, av] = await Promise.all([
    sb.from('cal_tareas').select('*').eq('activa', true).order('orden'),
    sb.from('cal_tildes').select('*').eq('fecha', fecha),
    sb.from('cal_aviso').select('*')
  ]);
  const sem = await sembrarCalendario(t.data);
  if (sem) t = await sb.from('cal_tareas').select('*').eq('activa', true).order('orden');
  if (await migrarRutina(t.data)) t = await sb.from('cal_tareas').select('*').eq('activa', true).order('orden');
  const mesK = fecha.slice(0, 7);
  const sinAviso = !!av.error;
  const AV = {}; (av.data || []).forEach(x => AV[x.k] = x);
  const dow = diaCal.getDay();
  const habil = dow >= 1 && dow <= 5;
  const todas = t.data || [];
  const tareas = todas.filter(x => aplicaDia(x, diaCal));
  const hechas = new Set((ti.data || []).filter(x => x.hecha).map(x => x.tarea_id));
  const pct = tareas.length ? Math.round(100 * tareas.filter(x => hechas.has(x.id)).length / tareas.length) : 0;

  const mover = n => { diaCal.setDate(diaCal.getDate() + n); mostrar('calendario'); };

  // Cartel: novedades y objetivos del mes con su avance (lo edita la jefa; todos lo ven)
  const nov = (AV['novedades'] || {}).texto || '';
  const mesNombre = diaCal.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  const cartel = el('div', { class: 'tarjeta cartel' });
  const objBox = el('div', { class: 'obj-box' });
  const dibujarCartel = (editar) => {
    if (editar) {
      const inov = el('textarea', { rows: 3, placeholder: 'Novedades para el equipo' }, nov);
      cartel.replaceChildren(el('p', { class: 'marca' }, '📣 NOVEDADES'), inov,
        el('div', { class: 'form-linea' }, el('button', { onclick: async () => {
          const r = await sb.from('cal_aviso').upsert([{ k: 'novedades', texto: inov.value.trim(), por: perfil?.nombre || '', ts: new Date().toISOString() }]);
          if (r.error) return alert('No se pudo guardar: ' + r.error.message);
          mostrar('calendario');
        } }, 'Guardar'), el('button', { class: 'sec', onclick: () => dibujarCartel(false) }, 'Cancelar')));
      return;
    }
    cartel.replaceChildren(...[
      el('div', { class: 'dias' }, el('p', { class: 'marca', style: 'margin:0;flex:1' }, '📣 NOVEDADES'),
        esJefa() && !sinAviso ? el('button', { class: 'sec mini', onclick: () => dibujarCartel(true) }, nov ? 'Editar' : 'Agregar') : null),
      sinAviso ? (esJefa() ? el('p', { class: 'fuente' }, 'Para activar las novedades falta crear una tabla (archivo sql/calendario.sql).') : null) :
        nov ? el('p', { class: 'cartel-txt' }, nov) : (esJefa() ? el('p', { class: 'fuente' }, 'Sin novedades. Tocá "Agregar".') : null),
      objBox].filter(Boolean));
  };
  dibujarCartel(false);
  c.append(cartel);
  if (typeof cartelObjetivos === 'function') {
    await cartelObjetivos(objBox, mesK, diaCal);
    if (!esJefa() && !nov && !objBox.children.length) cartel.remove();
  }

  c.append(el('div', { class: 'tarjeta' },
    el('div', { class: 'dias' },
      el('button', { class: 'sec mini', onclick: () => mover(-1) }, '←'),
      el('button', { class: 'sec mini', onclick: () => { diaCal = new Date(); mostrar('calendario'); } }, 'Hoy'),
      el('button', { class: 'sec mini', onclick: () => mover(1) }, '→'),
      el('h2', { style: 'margin:0 0 0 8px;text-transform:capitalize' }, fechaLarga(diaCal))),
    el('div', { class: 'barra' }, el('div', { style: `width:${pct}%` })),
    ['rutina', 'dia', 'cierre'].map(tipo => {
      const lista = tareas.filter(x => x.tipo === tipo);
      if (!lista.length) return null;
      return el('div', {},
        el('p', { class: 'marca' }, { rutina: 'RUTINA DIARIA · EN ESTE ORDEN', dia: 'TAREAS DEL DÍA', cierre: 'CIERRE DE MES · ÚLTIMO DÍA HÁBIL' }[tipo]),
        lista.map((x, i) => el('div', { class: 'fila' + (hechas.has(x.id) ? ' hecha' : '') },
          el('input', { type: 'checkbox', checked: hechas.has(x.id), onchange: async e => {
            // se marca al instante, sin volver a armar toda la pantalla; si falla se deshace
            const box = e.target, fila = box.closest('.fila'), tarj = box.closest('.tarjeta');
            const refrescar = () => { const cks = tarj.querySelectorAll('.fila input[type=checkbox]'); const n = [...cks].filter(k => k.checked).length;
              const b = tarj.querySelector('.barra div'); if (b) b.style.width = (cks.length ? Math.round(100 * n / cks.length) : 0) + '%'; };
            fila.classList.toggle('hecha', box.checked); refrescar();
            const r = box.checked ? await sb.from('cal_tildes').upsert({ tarea_id: x.id, fecha, hecha: true }) : await sb.from('cal_tildes').delete().match({ tarea_id: x.id, fecha });
            if (r.error) { box.checked = !box.checked; fila.classList.toggle('hecha', box.checked); refrescar(); alert('No se pudo guardar el tilde. Probá de nuevo.'); }
          } }),
          el('span', { class: 'txt' }, (tipo === 'rutina' ? (i + 1) + '. ' : '') + x.titulo),
          x.repeticion !== 'unica' ? el('span', { class: 'etq ' + tipo }, x.repeticion.replace('_', ' ')) : null,
          el('button', { class: 'sec mini', title: 'Subir', disabled: i === 0, onclick: () => moverTarea(lista, i, -1) }, '▲'),
          el('button', { class: 'sec mini', title: 'Bajar', disabled: i === lista.length - 1, onclick: () => moverTarea(lista, i, 1) }, '▼'),
          el('button', { class: 'sec mini', title: 'Editar', onclick: ev => {
            const fila = ev.target.closest('.fila'); const inp = el('input', { value: x.titulo, class: 'txt' });
            const guardar = async () => {
              const v = inp.value.trim(); if (!v || v === x.titulo) return mostrar('calendario');
              const r = await sb.from('cal_tareas').update({ titulo: v }).eq('id', x.id);
              if (r.error) return alert('No se pudo guardar: ' + r.error.message);
              mostrar('calendario');
            };
            inp.addEventListener('keydown', e => { if (e.key === 'Enter') guardar(); if (e.key === 'Escape') mostrar('calendario'); });
            fila.replaceChildren(el('span', {}, ''), inp, el('button', { class: 'mini', onclick: guardar }, 'Guardar'), el('button', { class: 'sec mini', onclick: () => mostrar('calendario') }, 'Cancelar'));
            inp.focus();
          } }, '✎'),
          el('button', { class: 'sec mini', title: 'Eliminar', onclick: async () => {
            if (!confirm(x.repeticion === 'unica' ? '¿Eliminar esta tarea?' : '¿Eliminar esta tarea de todos los días en que se repite?')) return;
            await sb.from('cal_tareas').update({ activa: false }).eq('id', x.id); mostrar('calendario');
          } }, '✕'))));
    }),
    tareas.length ? null : el('p', { class: 'fuente' }, habil ? 'No hay tareas para este día.' : 'Fin de semana.')));

  c.append(el('details', { class: 'tarjeta' }, el('summary', {}, 'Si sobra tiempo: aprender'),
    el('ul', { class: 'sobra' }, SI_SOBRA.map(x => el('li', {}, x)))));

  // Mes completo (lunes a viernes): tocá un día para verlo
  const y = diaCal.getFullYear(), m = diaCal.getMonth();
  const primero = new Date(y, m, 1), ultimo = new Date(y, m + 1, 0);
  const ini = new Date(primero); ini.setDate(1 - ((primero.getDay() + 6) % 7));
  const celdas = [];
  for (let d = new Date(ini); d <= ultimo || d.getDay() !== 6; d.setDate(d.getDate() + 1)) {
    const dd = new Date(d), w = dd.getDay();
    if (w === 0 || w === 6) continue;
    const enMes = dd.getMonth() === m;
    const del = enMes ? todas.filter(x => aplicaDia(x, dd) && x.tipo !== 'rutina') : [];
    const esCierre = enMes && ultimoHabil(dd);
    celdas.push(el('div', { class: 'cal-cel' + (enMes ? '' : ' fuera') + (iso(dd) === iso(new Date()) ? ' hoy' : '') + (iso(dd) === fecha ? ' sel' : '') + (esCierre ? ' cierre' : ''),
      onclick: () => { diaCal = dd; mostrar('calendario'); } },
      el('div', { class: 'cal-n' }, String(dd.getDate()), esCierre ? el('b', {}, 'Cierre') : null),
      enMes ? del.filter(x => x.tipo === 'dia').slice(0, 4).map(x => el('span', { class: 'cal-t' }, x.titulo)) : null));
  }
  c.append(el('div', { class: 'tarjeta' },
    el('div', { class: 'dias' }, el('h2', { style: 'margin:0;text-transform:capitalize' }, mesNombre),
      el('button', { class: 'sec mini', onclick: () => { diaCal = new Date(y, m - 1, 1); mostrar('calendario'); } }, '←'),
      el('button', { class: 'sec mini', onclick: () => { diaCal = new Date(); mostrar('calendario'); } }, 'Este mes'),
      el('button', { class: 'sec mini', onclick: () => { diaCal = new Date(y, m + 1, 1); mostrar('calendario'); } }, '→')),
    el('div', { class: 'cal-grid' }, ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'].map(n => el('div', { class: 'cal-dow' }, n)), celdas),
    el('p', { class: 'fuente' }, 'En cada día se ve la rutina 1 → 7 y, ahí abajo, las tareas propias de ese día. El cierre de mes es el último día hábil.')));

  // Agregar tarea (jefa y pasante)
  const titulo = el('input', { placeholder: 'Nueva tarea' });
  const tipo = el('select', {}, el('option', { value: 'dia' }, 'Tarea del día'), el('option', { value: 'rutina' }, 'Rutina'), el('option', { value: 'cierre' }, 'Cierre de mes'));
  const rep = el('select', {},
    el('option', { value: 'unica' }, 'Solo este día'), el('option', { value: 'diaria' }, 'Todos los días hábiles'),
    el('option', { value: 'semanal' }, 'Cada semana, este día'), el('option', { value: 'mensual' }, 'Cada mes, este número de día'),
    el('option', { value: 'ultimo_habil' }, 'Último día hábil del mes'));
  c.append(el('div', { class: 'tarjeta' }, el('h2', { style: 'margin-top:0' }, 'Agregar tarea'),
    el('div', { class: 'form-linea' }, titulo, tipo, rep,
      el('button', { onclick: async () => {
        if (!titulo.value.trim()) return;
        await sb.from('cal_tareas').insert({
          titulo: titulo.value.trim(), tipo: tipo.value, repeticion: rep.value,
          fecha: rep.value === 'unica' ? fecha : null,
          dia_semana: rep.value === 'semanal' ? dow : null,
          dia_mes: rep.value === 'mensual' ? diaCal.getDate() : null,
          orden: 100 });
        mostrar('calendario');
      } }, 'Agregar'))));
  c.append(el('p', { class: 'fuente' }, 'El botón "Actualizar ctas" del calendario viejo sigue en la herramienta original (usa la PC de Victoria). '), botonAbrir(h) || '');
}

// ───────── Mensajes de Cobranza ─────────
async function verMensajes(c, h) {
  const hoy = iso(new Date());
  const [m, e] = await Promise.all([
    sb.from('msg_mensajes').select('*').order('orden'),
    sb.from('msg_envios').select('*').eq('fecha', hoy)
  ]);
  const enviados = new Set((e.data || []).map(x => x.mensaje_id));
  verScript(c, h, true);
  const fijos = el('details', { class: 'tarjeta' }, el('summary', {}, 'Textos fijos e indicaciones' + (esJefa() ? ' (solo vos los podés cambiar)' : '')));
  c.append(fijos);

  (m.data || []).forEach(x => {
    const tarjeta = el('div', { class: 'tarjeta' },
      el('strong', {}, x.destinatario + (x.titulo ? ' · ' + x.titulo : '')),
      el('pre', { class: 'msg' }, x.texto),
      el('div', { class: 'form-linea' },
        el('button', { class: 'sec', onclick: () => navigator.clipboard.writeText(x.texto) }, 'Copiar'),
        enviados.has(x.id) ? el('span', { class: 'etq' }, 'Enviado hoy') :
          el('button', { onclick: async () => { await sb.from('msg_envios').insert({ mensaje_id: x.id, fecha: hoy }); mostrar('mensajes'); } }, 'Marcar enviado'),
        esJefa() ? el('button', { class: 'sec', onclick: () => editarMensaje(x) }, 'Editar') : null,
        esJefa() ? el('button', { class: 'sec', onclick: async () => { if (confirm('¿Eliminar este mensaje?')) { await sb.from('msg_mensajes').delete().eq('id', x.id); mostrar('mensajes'); } } }, 'Eliminar') : null));
    fijos.append(tarjeta);
  });
  if (esJefa()) fijos.append(el('button', { onclick: () => editarMensaje({}) }, 'Agregar mensaje'));
}
function editarMensaje(x) {
  const c = $('contenido');
  const dest = el('input', { value: x.destinatario || '', placeholder: 'Para quién (Vendedores, Gonzalo, Matías…)' });
  const tit = el('input', { value: x.titulo || '', placeholder: 'Título (opcional)' });
  const txt = el('textarea', {}, x.texto || '');
  c.replaceChildren(el('div', { class: 'tarjeta' }, dest, el('br'), tit, el('br'), txt, el('br'),
    el('div', { class: 'form-linea' },
      el('button', { onclick: async () => {
        const fila = { destinatario: dest.value.trim(), titulo: tit.value.trim() || null, texto: txt.value, actualizado: new Date().toISOString() };
        if (!fila.destinatario || !fila.texto.trim()) return;
        if (x.id) await sb.from('msg_mensajes').update(fila).eq('id', x.id);
        else await sb.from('msg_mensajes').insert(fila);
        mostrar('mensajes');
      } }, 'Guardar'),
      el('button', { class: 'sec', onclick: () => mostrar('mensajes') }, 'Cancelar'))));
}

// ───────── Reunión con Matías ─────────
async function verMati(c, h) {
  const { data } = await sb.from('mati_notas').select('*').order('estado').order('fecha', { ascending: false });
  const cli = el('input', { placeholder: 'Cliente (opcional)' });
  const tema = el('input', { placeholder: 'Tema para la reunión' });
  c.append(el('div', { class: 'tarjeta' }, el('h2', { style: 'margin-top:0' }, 'Temas para la reunión'),
    el('div', { class: 'form-linea' }, cli, tema,
      el('button', { onclick: async () => { if (!tema.value.trim()) return; await sb.from('mati_notas').insert({ cliente: cli.value.trim() || null, tema: tema.value.trim() }); mostrar('mati'); } }, 'Agregar')),
    (data || []).map(n => el('div', { class: 'fila' + (n.estado === 'cerrado' ? ' hecha' : '') },
      el('input', { type: 'checkbox', checked: n.estado === 'cerrado', onchange: async e => { await sb.from('mati_notas').update({ estado: e.target.checked ? 'cerrado' : 'abierto' }).eq('id', n.id); mostrar('mati'); } }),
      el('span', { class: 'txt' }, (n.cliente ? n.cliente + ': ' : '') + n.tema),
      el('span', { class: 'fuente' }, n.fecha.split('-').reverse().join('/'))))));
  verScript(c, h, true);
}

iniciar();

// ───────── Usuarios y autorizaciones (solo jefa) ─────────
async function verUsuarios(c) {
  const { data, error } = await sb.from('perfiles').select('*').order('rol').order('nombre');
  if (error) { c.append(el('p', { class: 'error' }, 'No se pudieron cargar los usuarios.')); return; }
  const pend = data.filter(p => p.rol === 'pendiente').length;
  c.append(el('p', {}, pend ? `Hay ${pend} cuenta(s) esperando autorización.` : 'No hay cuentas esperando autorización.'));
  const nombres = { jefa: 'Jefa de administración', pasante: 'Pasante', pendiente: 'Sin autorizar' };
  data.forEach(p => {
    const sel = el('select', {}, ['pendiente', 'pasante', 'jefa'].map(r => el('option', { value: r, selected: r === p.rol }, nombres[r])));
    const aviso = el('span', { class: 'fuente' });
    const yo = p.id === perfil.id;
    if (yo) sel.disabled = true;
    c.append(el('div', { class: 'tarjeta form-linea' },
      el('div', {}, el('strong', {}, p.nombre), el('br'), el('span', { class: 'fuente' }, p.email || p.usuario)),
      sel,
      el('button', { disabled: yo, onclick: async () => {
        const { error } = await sb.from('perfiles').update({ rol: sel.value }).eq('id', p.id);
        aviso.textContent = error ? 'No se pudo guardar.' : 'Guardado.';
      } }, yo ? 'Sos vos' : 'Guardar'),
      aviso));
  });
}
