// Cobranzas por Vendedor: lo que hacía el Apps Script (leer y guardar en su planilla) ahora contra la base de la app.
(function(){
const cfgA = window.APP_CONFIG;
const sb = supabase.createClient(cfgA.SUPABASE_URL, cfgA.SUPABASE_ANON_KEY);
window.cobSb = sb;
const TZ = 'America/Argentina/Cordoba';
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const ahoraTxt = () => new Date().toLocaleString('es-AR', { timeZone: TZ, day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit', hour12:false }).replace(',', '');
const nowIso = () => new Date().toISOString();
const numONull = x => x === '' || x == null || isNaN(Number(x)) ? null : Number(x);
const fmt_ = n => '$ ' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const iso_ = ddmmyyyy => { const p = String(ddmmyyyy).split('/'); return p.length === 3 ? p[2] + '-' + p[1] + '-' + p[0] : ''; };
let QUIEN = '';

function chk(res){ if (res.error) throw new Error(res.error.message); return res.data; }
async function todo(tabla, cols, filtro){
  const out = []; const N = 1000;
  for (let i = 0; ; i += N) {
    let q = sb.from(tabla).select(cols || '*').range(i, i + N - 1);
    if (filtro) q = filtro(q);
    const d = chk(await q); out.push(...d); if (d.length < N) break;
  }
  return out;
}
async function enLotes(tabla, filas, upsert){
  for (let i = 0; i < filas.length; i += 500) {
    const lote = filas.slice(i, i + 500);
    chk(upsert ? await sb.from(tabla).upsert(lote) : await sb.from(tabla).insert(lote));
  }
}
async function cfg(){ const o = {}; (await todo('cob_config')).forEach(x => o[x.clave] = x.valor); return o; }
async function setCfg(clave, valor){ chk(await sb.from('cob_config').upsert({ clave, valor: String(valor) })); }
async function vendedores(){
  return (await todo('cob_vend')).sort((a, b) => (a.orden||99) - (b.orden||99))
    .map(v => ({ k: v.k, n: v.n, c: v.c, cod: v.cod, cent: v.cent }));
}
async function log(que){ try { await sb.from('cob_log').insert({ quien: QUIEN, que }); } catch(e){} }
async function clienteDe(id){ const d = chk(await sb.from('cob_deuda').select('r').eq('id', id).maybeSingle()); return d && d.r; }

// ---------- Lectura (getData del script) ----------
async function getData(){
  const [deuda, gest, mati, resp, vend, c] = await Promise.all([
    todo('cob_deuda'), todo('cob_gest'), todo('cob_mati'), todo('cob_resp'), vendedores(), cfg()]);
  const desde = new Date(Date.now() - 14 * 864e5).toLocaleDateString('en-CA', { timeZone: TZ });
  const [cancAll, hist] = await Promise.all([todo('cob_canc'), todo('cob_hist')]);
  const canc = cancAll.filter(x => x.fecha >= desde);
  let cancPrev = {}; try { cancPrev = JSON.parse(c.CANC_PREVIO || '{}'); } catch(e){}
  let cancPrevGest = []; try { cancPrevGest = JSON.parse(c.CANC_PREVIO_GEST || '[]'); } catch(e){}
  const G = {}; gest.forEach(x => G[x.id] = Object.assign({ estado:'', fecha:'', nota:'', incob:'', sComp:null, vComp:null, fComp:'', incumple:0 }, x.g, { _ts: x.ts || '' }));
  // los confirmados en la Reunión con Matías también son incobrables acá (salvo que los hayan devuelto al vendedor)
  try { (await todo('mati_gest')).forEach(x => { if (x.dec !== 'incob') return; const g = G[x.k] = G[x.k] || { estado:'', fecha:'', nota:'', incob:'', sComp:null, vComp:null, fComp:'', incumple:0, _ts:'' }; if (g.incob !== 'no') g.incob = 'si'; }); } catch(e){ console.warn('mati_gest', e); }
  let reparto = {}; try { reparto = JSON.parse(c.REPARTO || '{}'); } catch(e){}
  const M = {}; mati.forEach(x => M[x.id] = { res: x.m.res || '', monto: x.m.monto || '', fecha: x.m.fecha || '', nota: x.m.nota || '' });
  return {
    user: { nombre: QUIEN, rol: 'admin' },
    data: deuda.map(x => x.r), G, M,
    R: resp.map(x => Object.assign({}, x.x, { _id: x.id })),
    canc: canc.map(x => Object.assign({ fecha: x.fecha }, x.x)),
    cancAll: cancAll.map(x => Object.assign({ fecha: x.fecha }, x.x)),
    cancPrev, cancPrevGest,
    hist: hist.map(x => Object.assign({ fecha: x.fecha }, x.x)).sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0),
    meta: Number(c.META_TOTAL) || 150000000, anaHist: c.ANA_HIST || '{}', archivoDrive: c.AUTO_DEUDA_NOMBRE || '',
    reparto, repartoTs: c.REPARTO_TS || '', repartoAct: c.REPARTO_ACT || '', repartoVend: c.REPARTO_VENDEDORES || 'VIR,ANDRES,GERMAN,BRENDA,TOMAS,JAVIER',
    vend: vend.map(v => ({ k: v.k, n: v.n, c: v.c })),
    fecha: c.FECHA_CORTE || '', importado: c.ULTIMA_IMPORTACION || '', archivo: c.ULTIMO_ARCHIVO || '',
    incDays: Number(c.DIAS_INCOBRABLE) || 365, riskDays: Number(c.DIAS_RIESGO) || 180,
    viejaDays: Number(c.DIAS_VIEJA) || 90, nuevaDays: Number(c.DIAS_NUEVA) || 7,
    ia: false, version: c.VERSION || '0', hoy: hoy()
  };
}
async function guardarAna(txt){ await setCfg('ANA_HIST', txt); return true; }
async function setMeta(v){ await setCfg('META_TOTAL', Math.round(Number(v)||0)); await log('Cambió la meta de deuda total a '+v); return true; }
async function saveReparto(map, ts, snap){
  await setCfg('REPARTO', JSON.stringify(map));
  if (snap) await setCfg('REPARTO_FILAS', JSON.stringify(Object.assign({ ts: new Date().toISOString() }, snap)));
  if (ts) { await setCfg('REPARTO_TS', ts); await setCfg('REPARTO_ACT', ahoraTxt()); await log('Actualizó la planilla de repartidores'); }
  return true;
}
async function getVersion(){ const d = chk(await sb.from('cob_config').select('valor').eq('clave', 'VERSION').maybeSingle()); return d ? d.valor : '0'; }

// ---------- Escritura (mismas reglas que el script) ----------
function conCompromiso(cur, nv, r){
  const out = { sComp: cur.sComp, vComp: cur.vComp, fComp: cur.fComp, incumple: Number(cur.incumple) || 0 };
  if (nv.estado === 'gestionar' && (cur.estado !== 'gestionar' || cur.sComp === '' || cur.sComp == null)) {
    out.sComp = Number(r.s) || 0; out.vComp = Number(r.ve) || 0; out.fComp = hoy();
  }
  const base = Number(cur.vComp) > 0 ? Number(cur.vComp) : Number(cur.sComp);
  const ahora = Number(cur.vComp) > 0 ? Number(r.ve) : Number(r.s);
  const noPago = !(base > 0) || ahora > base * 0.9;
  if (cur.estado === 'gestionar' && cur.fecha && cur.fecha < hoy() && nv.fecha && nv.fecha !== cur.fecha && noPago) out.incumple++;
  return out;
}
async function gestDe(id){ const d = chk(await sb.from('cob_gest').select('g').eq('id', id).maybeSingle()); return d ? d.g : {}; }
async function saveGestion(id, val){
  const r = await clienteDe(id); if (!r) throw new Error('Cliente no encontrado: ' + id);
  const cur = await gestDe(id);
  const v = { estado: String(val.estado || ''), fecha: String(val.fecha || ''), nota: String(val.nota || '').slice(0, 300), incob: String(val.incob || ''), incobMot: String(val.incobMot || '').slice(0, 200) };
  if (!v.estado && !v.fecha && !v.nota && !v.incob) { chk(await sb.from('cob_gest').delete().eq('id', id)); return v; }
  Object.assign(v, conCompromiso(cur, v, r));
  chk(await sb.from('cob_gest').upsert({ id, g: Object.assign({ cliente: r.n, vendedor: r.v }, v), ts: nowIso(), por: QUIEN }));
  return Object.assign(v, { sComp: numONull(v.sComp), vComp: numONull(v.vComp), fComp: String(v.fComp || '') });
}
async function saveMati(id, val){
  const r = await clienteDe(id); if (!r) throw new Error('Cliente no encontrado: ' + id);
  const prev = chk(await sb.from('cob_mati').select('m').eq('id', id).maybeSingle());
  chk(await sb.from('cob_mati').upsert({ id, ts: nowIso(), m: Object.assign({}, prev ? prev.m : {}, { cliente: r.n, vendedor: r.v, res: String(val.res || ''), monto: String(val.monto || ''), fecha: String(val.fecha || ''), nota: String(val.nota || '').slice(0, 300) }) }));
  log('Mati ' + id + ': ' + (val.res || ''));
  return true;
}
async function aplicarRespuestas(items){
  const stamp = new Date().toLocaleString('sv-SE', { timeZone: TZ }).replace(/[-: ]/g, '').replace(/^(\d{8})/, '$1-');
  let n = 0;
  for (const it of items.filter(it => it.ok && it.id)) {
    const r = await clienteDe(it.id); if (!r) continue;
    const cur = await gestDe(it.id);
    const prev = { estado: cur.estado || '', fecha: cur.fecha || '' };
    const nv = { estado: it.estado || cur.estado || '', fecha: it.fecha || cur.fecha || '', nota: cur.nota || '', incob: cur.incob || '', incobMot: cur.incobMot || '' };
    if (it.monto) nv.nota = ((it.resumen || '') + (it.resumen ? ' · ' : '') + fmt_(+it.monto)).slice(0, 200);
    else if (it.resumen) nv.nota = String(it.resumen).slice(0, 200);
    Object.assign(nv, conCompromiso(cur, nv, r));
    chk(await sb.from('cob_gest').upsert({ id: it.id, g: Object.assign({ cliente: r.n, vendedor: r.v }, nv), ts: nowIso(), por: QUIEN }));
    chk(await sb.from('cob_resp').upsert({ id: String(r.v).toLowerCase() + '-' + stamp + '-' + it.id, x: {
      ts: nowIso(), vendedor: r.v, clienteId: it.id, cliente: r.n, dijo: it.dijo || '', resumen: it.resumen || '',
      estadoAntes: prev.estado, fechaAntes: prev.fecha, estado: it.estado || '', fecha: it.fecha || '',
      monto: it.monto ? +it.monto : null, vencido: r.ve, total: r.s, gestionada: false, miNota: '' } }));
    n++;
  }
  log('Volcó ' + n + ' respuestas');
  return n;
}
async function saveResp(id, patch){
  const d = chk(await sb.from('cob_resp').select('x').eq('id', id).maybeSingle()); if (!d) throw new Error('Respuesta no encontrada');
  const x = d.x;
  if ('gestionada' in patch) x.gestionada = !!patch.gestionada;
  if ('miNota' in patch) x.miNota = String(patch.miNota || '').slice(0, 300);
  chk(await sb.from('cob_resp').update({ x }).eq('id', id));
  return true;
}

// ---------- Importar Excel (lo que hacía el script con la carpeta de Drive) ----------
function hojaA1(wb, nombre){
  const ws = nombre === 0 ? wb.Sheets[wb.SheetNames[0]] : wb.Sheets[nombre];
  if (!ws || !ws['!ref']) return null;
  const rg = XLSX.utils.decode_range(ws['!ref']); rg.s.r = 0; rg.s.c = 0;
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: true, raw: true, range: XLSX.utils.encode_range(rg) });
}
async function leerLibro(file){ return XLSX.read(await file.arrayBuffer(), { cellDates: true }); }
function fechaDeArchivo(file){
  const n = file.name;
  let m = /(\d{2})-(\d{2})-(\d{4})/.exec(n);
  if (m) return m[1] + '/' + m[2] + '/' + m[3];
  m = /(\d{4})-(\d{2})-(\d{2})/.exec(n) || /^(20\d{2})(\d{2})(\d{2})\d{6}/.exec(n);
  if (m) return m[3] + '/' + m[2] + '/' + m[1];
  return new Date(file.lastModified).toLocaleDateString('es-AR', { timeZone: TZ, day:'2-digit', month:'2-digit', year:'numeric' });
}
function leerDeuda(v, nombre){
  const hi = v.findIndex(r => r.map(String).indexOf('Tipo') >= 0 && r.map(String).indexOf('Saldo') >= 0);
  if (hi < 0) throw new Error('El Excel "' + nombre + '" no tiene las columnas Tipo / Saldo.');
  const h = v[hi].map(x => String(x).trim());
  return v.slice(hi + 1).filter(r => String(r[h.indexOf('Tipo')]).trim()).map(r => { const o = {}; h.forEach((k, i) => { if (k) o[k] = r[i]; }); return o; });
}
function procesarDeuda(filas, maestro, antes, vend, c){
  const vmap = {}; vend.forEach(v => { if (v.cod != null) vmap[v.cod] = v.k; });
  const excl = String(c.EXCLUIR_CL || '1').split(',').map(s => s.trim()).filter(Boolean);
  const porConj = {};
  maestro.forEach(m => { const k = String(m.conj); if (k && k !== '0') (porConj[k] = porConj[k] || []).push(m); });
  const conjv = {}, empates = [];
  Object.keys(porConj).forEach(k => {
    const cnt = {}, orden = [];
    porConj[k].forEach(m => { if (m.v === 'SUPERVISOR') return; if (!cnt[m.v]) { cnt[m.v] = 0; orden.push(m.v); } cnt[m.v]++; });
    const ord = orden.slice().sort((a, b) => cnt[b] - cnt[a] || orden.indexOf(a) - orden.indexOf(b));
    conjv[k] = ord[0] || 'SUPERVISOR';
    if (ord.length > 1 && cnt[ord[0]] === cnt[ord[1]]) empates.push({ conj: k, elegido: conjv[k], detalle: ord.map(x => x + ' ' + cnt[x]).join(', ') });
  });
  const porCod = {}; maestro.forEach(m => porCod[String(m.cod)] = m);
  const addr = ms => { if (!ms || !ms.length) return {}; const x = ms.filter(m => m.lat !== '' && m.lat != null)[0] || ms[0]; return { fa: x.fa, dir: x.dir, tel: x.tel, lat: x.lat, lon: x.lon, ru: x.ru }; };
  const rows = [];
  filas.forEach(r => {
    const t = String(r['Tipo']).trim(), cod = Number(r['Código']), saldo = Number(r['Saldo']) || 0;
    if (t === 'CL' && excl.indexOf(String(cod)) >= 0) return;
    if (saldo <= 0) return;
    const id = t + '-' + cod, prev = antes[id];
    const v = t === 'CL' ? (vmap[Number(r['Vendedor'])] || 'SUPERVISOR') : (conjv[String(cod)] || (prev && prev.v) || 'SUPERVISOR');
    let ug = r['Ultima gestión'];
    ug = ug instanceof Date ? ug.toLocaleDateString('en-CA', { timeZone: TZ }) : '';
    const m = t === 'CL' ? (porCod[String(cod)] ? [porCod[String(cod)]] : []) : (porConj[String(cod)] || []);
    const extra = m.length ? addr(m) : (prev ? { fa: prev.fa, dir: prev.dir, tel: prev.tel, lat: prev.lat, lon: prev.lon, ru: prev.ru } : {});
    rows.push(Object.assign({
      id, t, c: cod, n: String(r['Nombre']).trim(), v,
      s: Math.round(saldo * 100) / 100, ve: Math.round((Number(r['Vencido']) || 0) * 100) / 100,
      pr: Number(r['Prioridad']) || 0, d: Number(r['Antiguedad deuda']) || 0, pc: Math.round((Number(r['Pend. Conciliar']) || 0) * 100) / 100,
      ug, k: Number(r['Comprobantes']) || 0,
      sc: t === 'CL' ? ((porCod[String(cod)] || {}).sc || (prev && prev.sc) || '') : 'CONJUNTO'
    }, extra));
  });
  rows.forEach(r => { ['fa','dir','tel','ru'].forEach(k => r[k] = String(r[k] || '')); r.lat = numONull(r.lat); r.lon = numONull(r.lon); });
  return { rows, empates };
}
async function importarDeuda(file){
  const [vend, c, anterioresX, maestroX] = await Promise.all([vendedores(), cfg(), todo('cob_deuda'), todo('cob_maestro')]);
  const v = hojaA1(await leerLibro(file), 0);
  if (!v) throw new Error('El Excel está vacío.');
  const anteriores = anterioresX.map(x => x.r);
  const antes = {}; anteriores.forEach(r => antes[r.id] = r);
  const res = procesarDeuda(leerDeuda(v, file.name), maestroX.map(x => x.m), antes, vend, c);
  if (!res.rows.length) throw new Error('El Excel no trajo clientes con deuda.');
  const fecha = fechaDeArchivo(file), fIso = iso_(fecha);
  const fechaPrev = String(c.FECHA_CORTE || ''), reimporta = fechaPrev === fecha, hayAntes = anteriores.length > 0;
  res.rows.forEach(r => {
    const p = antes[r.id];
    if (reimporta) { r.alta = p ? p.alta : fIso; r.sAnt = p ? p.sAnt : null; r.veAnt = p ? p.veAnt : null; r.fAnt = p ? p.fAnt : ''; }
    else { r.alta = p ? (p.alta || '') : (hayAntes ? fIso : ''); r.sAnt = p ? p.s : (hayAntes ? 0 : null); r.veAnt = p ? p.ve : (hayAntes ? 0 : null); r.fAnt = hayAntes ? iso_(fechaPrev) : ''; }
  });
  // cancelados: los que tenían deuda y ya no aparecen
  if (hayAntes && !reimporta) {
    const esta = {}; res.rows.forEach(r => esta[r.id] = true);
    const G = {}; (await todo('cob_gest')).forEach(x => G[x.id] = x.g);
    // los confirmados como incobrables que ya no aparecen se dieron de baja en Chess: no cuentan como cobrados
    const dec = {}; try { (await todo('mati_gest')).forEach(x => dec[x.k] = x.dec); } catch(e){ console.warn('mati_gest', e); }
    const esBaja = r => { const i = (G[r.id] || {}).incob; return i === 'si' || (i !== 'no' && dec[r.id] === 'incob'); };
    for (const r of anteriores.filter(r => !esta[r.id] && esBaja(r)))
      chk(await sb.from('cob_gest').upsert({ id: r.id, ts: nowIso(), por: QUIEN, g: Object.assign({ cliente: r.n, vendedor: r.v, estado: '', fecha: '', nota: '' }, G[r.id] || {}, { incob: 'si', baja: { f: fIso, s: Number(r.s) || 0 } }) }));
    const canc = anteriores.filter(r => !esta[r.id] && !esBaja(r)).map(r => ({ fecha: fIso, x: { id: r.id, n: r.n, v: r.v, s: Number(r.s) || 0, ve: Number(r.ve) || 0, estado: (G[r.id] || {}).estado || '' } }));
    if (canc.length) await enLotes('cob_canc', canc);
  }
  // reemplaza la deuda
  const nuevos = {}; res.rows.forEach(r => nuevos[r.id] = true);
  const sacar = anteriores.filter(r => !nuevos[r.id]).map(r => r.id);
  for (let i = 0; i < sacar.length; i += 200) chk(await sb.from('cob_deuda').delete().in('id', sacar.slice(i, i + 200)));
  await enLotes('cob_deuda', res.rows.map(r => ({ id: r.id, r })), true);
  // base de compromisos que falten
  const porId = {}; res.rows.forEach(r => porId[r.id] = r);
  const falta = (await todo('cob_gest')).filter(x => x.g.estado === 'gestionar' && porId[x.id] && (x.g.sComp === '' || x.g.sComp == null));
  for (const x of falta) { const r = porId[x.id]; x.g.sComp = r.s; x.g.vComp = r.ve; x.g.fComp = String(x.ts || '').slice(0, 10) || hoy(); chk(await sb.from('cob_gest').update({ g: x.g }).eq('id', x.id)); }
  await setCfg('FECHA_CORTE', fecha); await setCfg('ULTIMO_ARCHIVO', file.name); await setCfg('ULTIMA_IMPORTACION', ahoraTxt());
  // historial por vendedor
  chk(await sb.from('cob_hist').delete().eq('fecha', fIso));
  const g = {}; const dInc = Number(c.DIAS_INCOBRABLE) || 365;
  res.rows.forEach(r => { const x = g[r.v] = g[r.v] || { n: 0, s: 0, ve: 0, inc: 0 }; x.n++; x.s += r.s; x.ve += r.ve; if (r.d >= dInc) x.inc++; });
  await enLotes('cob_hist', Object.keys(g).map(k => ({ fecha: fIso, x: { vendedor: k, clientes: g[k].n, total: Math.round(g[k].s), vencido: Math.round(g[k].ve), incobrables: g[k].inc } })));
  // registro de la deuda total en cada importación (con la hora), para medir de mediodía a mediodía
  try {
    let lg = []; try { lg = JSON.parse(c.DEUDA_LOG || '[]'); } catch (_) {}
    lg.push({ t: new Date().toISOString(), s: Math.round(res.rows.reduce((a, r) => a + r.s, 0)), p: res.rows.some(r => r.pr > 0) ? Math.round(res.rows.filter(r => r.pr === 1 && r.s > 0).reduce((a, r) => a + r.s, 0)) : undefined });
    await setCfg('DEUDA_LOG', JSON.stringify(lg.slice(-80)));
  } catch (e) { console.warn('DEUDA_LOG', e); }
  const nNuevos = res.rows.filter(r => r.alta === fIso && hayAntes).length;
  const avisos = [];
  const sinVend = res.rows.filter(r => r.v === 'SUPERVISOR' && !antes[r.id]);
  if (sinVend.length) avisos.push(sinVend.length + ' cliente(s) nuevo(s) sin vendedor quedaron en Supervisor');
  if (res.empates.length) avisos.push(res.empates.length + ' conjunto(s) con empate de vendedores');
  if (!maestroX.length) avisos.push('falta cargar el maestro de clientes (direcciones y vendedor de conjuntos nuevos)');
  const msg = 'Deuda al ' + fecha + ' importada: ' + res.rows.length + ' clientes' + (nNuevos ? ', ' + nNuevos + ' nuevos' : '') + '.' + (avisos.length ? ' Ojo: ' + avisos.join('; ') + '.' : '');
  log(msg);
  return msg;
}
// Igual que el script de Mensajes de Cobranza: días de visita y ciclo de cada ruta.
function leerRutas(rows, vend){
  const VN = { 9: 'Supervisor' }; vend.forEach(v => { if (v.cent != null) VN[v.cent] = v.n; });
  const rutas = {};
  for (let i = 2; i < rows.length; i++) {
    const r = rows[i]; if (r[3] === '' || r[3] == null) continue;
    const code = parseInt(r[3], 10); if (isNaN(code)) continue;
    let dias = []; for (let d = 0; d < 6; d++) if (String(r[5 + d]).trim().toUpperCase() === 'X') dias.push(d + 1);
    const v = code >= 100 ? Math.floor(code / 100) : 9;
    const mid = Math.floor(code / 10) % 10;
    let ciclo = 2, slot = (mid === 0 || mid === 1) ? mid : 0;
    if (code === 99) { dias = []; ciclo = 1; slot = 0; }
    else if (code === 120) { ciclo = 1; slot = 0; }
    else if ([103, 113, 123].indexOf(code) >= 0) { ciclo = 3; slot = { 103: 0, 113: 1, 123: 2 }[code]; }
    else if (code === 723) { ciclo = 3; slot = 2; }
    else if ([501, 503, 504, 505, 517].indexOf(code) >= 0) { ciclo = 1; slot = 0; }
    rutas[code] = { desc: String(r[4]).split(/\s+/).join(' ').trim(), dias, ciclo, slot, vend: VN[v] || 'Supervisor' };
  }
  return rutas;
}
async function importarMaestro(file){
  const wb = await leerLibro(file);
  const cl = hojaA1(wb, 'Clientes'); if (!cl) throw new Error('El maestro no tiene la hoja "Clientes".');
  const j = hojaA1(wb, 'Jerarquía MKT');
  const scmap = {};
  if (j) { const h = j[1].map(String), ic = h.indexOf('Código'), is = h.indexOf('Subcanal MKT'); j.slice(2).forEach(r => { if (r[ic] !== '') scmap[String(r[ic])] = String(r[is]).trim(); }); }
  const rutaVend = {}; (await vendedores()).forEach(v => { if (v.cent != null) rutaVend[v.cent] = v.k; });
  const txt = x => x == null ? '' : String(x).trim();
  const num = x => { const v = Number(x); return isFinite(v) && v !== 0 && x !== '' ? Math.round(v * 1e6) / 1e6 : ''; };
  const filas = cl.slice(3).filter(r => r[3] !== '' && !isNaN(Number(r[3]))).map(r => {
    const ruta = Number(r[47]); const cent = isFinite(ruta) && r[47] !== '' ? Math.floor(ruta / 100) : 0;
    const tels = [txt(r[12]), txt(r[13])].filter(t => t && t !== '0');
    return { cod: Number(r[3]), sc: scmap[String(r[43])] || '', ruta: r[47] === '' ? '' : ruta, conj: txt(r[74]) || '0',
      fa: txt(r[6]), tel: tels.filter((t, i) => tels.indexOf(t) === i).join(' / '), dir: txt(r[14]),
      lat: num(r[20]), lon: num(r[19]), ru: txt(r[48]), v: rutaVend[cent] || 'SUPERVISOR' };
  });
  if (!filas.length) throw new Error('No encontré clientes en la hoja "Clientes".');
  const unicos = {}; filas.forEach(m => unicos[m.cod] = m);
  chk(await sb.from('cob_maestro').delete().gte('cod', -2147483648));
  await enLotes('cob_maestro', Object.values(unicos).map(m => ({ cod: m.cod, m })));
  await setCfg('ULTIMO_MAESTRO', file.name);
  // Rutas de venta (días de visita de cada ruta), para Mensajes de Cobranza
  const rv = hojaA1(wb, 'Rutas de Venta');
  if (rv) { const rutas = leerRutas(rv, await vendedores()); if (Object.keys(rutas).length) await setCfg('RUTAS', JSON.stringify(rutas)); }
  log('Maestro actualizado: ' + file.name + ' (' + filas.length + ' clientes)');
  return 'Maestro cargado (' + Object.keys(unicos).length + ' clientes). Se usa desde la próxima importación de deuda.';
}

// ---------- Pasar los datos que hoy tiene el script (una sola vez) ----------
async function migrar(d){
  const yaHay = chk(await sb.from('cob_deuda').select('id', { count: 'exact', head: true }));
  await enLotes('cob_deuda', d.data.map(r => ({ id: r.id, r })), true);
  await enLotes('cob_gest', Object.keys(d.G).map(id => { const r = d.data.find(x => x.id === id) || {}; return { id, g: Object.assign({ cliente: r.n || '', vendedor: r.v || '' }, d.G[id]), por: 'migración' }; }), true);
  await enLotes('cob_mati', Object.keys(d.M).map(id => { const r = d.data.find(x => x.id === id) || {}; return { id, m: Object.assign({ cliente: r.n || '', vendedor: r.v || '' }, d.M[id]) }; }), true);
  await enLotes('cob_resp', d.R.map(x => { const o = Object.assign({}, x); const id = o._id; delete o._id; return { id, x: o }; }), true);
  if (d.canc && d.canc.length) await enLotes('cob_canc', d.canc.map(x => { const o = Object.assign({}, x); const f = o.fecha; delete o.fecha; return { fecha: f, x: o }; }));
  await setCfg('FECHA_CORTE', d.fecha || ''); await setCfg('ULTIMA_IMPORTACION', d.importado || ''); await setCfg('ULTIMO_ARCHIVO', d.archivo || '');
  log('Migración desde el script: ' + d.data.length + ' clientes');
  return { clientes: d.data.length, gest: Object.keys(d.G).length, mati: Object.keys(d.M).length, resp: d.R.length, canc: (d.canc||[]).length };
}


// ---------- Carga automática (Excel que sube el puente desde Drive) ----------
function b64aFile(b64, nombre){
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new File([u], nombre, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
// Comentarios y decisiones que Mati carga en su link del script viejo: entran a la app si son más nuevos que los de la app
const claveMati = k => { const m = /^(CL|CJ)-?(\d+)(?:\.0+)?$/.exec(String(k)); return m ? m[1] + '-' + m[2] : String(k); };
async function traerMati(tipo, obj){
  const filas = chk(await sb.from('mati_gest').select('*')), por = {};
  filas.forEach(f => por[f.k] = f);
  const camb = {};
  Object.keys(obj || {}).forEach(k0 => {
    const v = obj[k0] || {}, k = claveMati(k0), ts = v.ts ? new Date(String(v.ts).replace(' ', 'T') + ':00-03:00').toISOString() : null;
    const f = camb[k] || Object.assign({ k, com: null, cts: null, cpor: null, dec: null, dts: null, dpor: null }, por[k] || {});
    if (tipo === 'mati_com') { if (f.cts && ts && Date.parse(f.cts) >= Date.parse(ts)) return; if (f.com === v.txt) return; f.com = v.txt || null; f.cts = ts; f.cpor = 'Mati (script)'; }
    else { if (f.dts && ts && Date.parse(f.dts) >= Date.parse(ts)) return; if (f.dec === v.e) return; f.dec = v.e || null; f.dts = ts; f.dpor = 'Script'; }
    camb[k] = f;
  });
  const cambios = Object.values(camb);
  for (let i = 0; i < cambios.length; i += 200) chk(await sb.from('mati_gest').upsert(cambios.slice(i, i + 200)));
  if (cambios.length) await log('Clientes de Mati: ' + cambios.length + (tipo === 'mati_com' ? ' comentarios' : ' decisiones') + ' traídos del script');
}
// ---------- Carga directa desde Drive con el ingreso de Google de la jefa (sin script) ----------
const CARPETA_COB = '1gtXdWu3TkFT6IMyaAG5WV-5xIjpxH5aE';
let _gTokC = null, _gTokCHasta = 0;
function googleTokenC(cid, interactivo){
  if (_gTokC && Date.now() < _gTokCHasta) return _gTokC;
  const p = new Promise((ok, no) => {
    const go = () => google.accounts.oauth2.initTokenClient({ client_id: cid, scope: 'https://www.googleapis.com/auth/drive.readonly', prompt: interactivo ? '' : 'none',
      callback: r => r.access_token ? ok(r.access_token) : no(new Error(r.error || 'sin permiso')), error_callback: e => no(new Error((e && e.type) || 'error')) }).requestAccessToken();
    if (window.google && google.accounts && google.accounts.oauth2) return go();
    const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.onload = go; sc.onerror = () => no(new Error('No pude cargar Google')); document.head.appendChild(sc);
  });
  _gTokC = p; _gTokCHasta = Date.now() + 50 * 60e3;
  p.catch(() => { if (_gTokC === p) { _gTokC = null; _gTokCHasta = 0; } });
  return p;
}
// Devuelve la lista de mensajes si pudo leer Drive, o null si todavía no está conectado (entonces se usa el puente).
async function autoImportarGoogle(forzar, interactivo){
  const c = await cfg(), cid = c.GOOGLE_CLIENT_ID;
  if (!cid) return null;
  let tok; try { tok = await googleTokenC(cid, !!interactivo); } catch (e) { return null; }
  if (c.AUTO_LOCK && Date.now() - Date.parse(c.AUTO_LOCK) < 3 * 60e3) return [];
  const H = { Authorization: 'Bearer ' + tok };
  const q = encodeURIComponent("'" + CARPETA_COB + "' in parents and trashed = false");
  const lr = await fetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&pageSize=200&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime)', { headers: H });
  if (!lr.ok) { _gTokC = null; return null; }
  const files = (await lr.json()).files || [];
  const pat = { deuda: /por_prioridad/i, maestro: /plantillaClientesAR|^clientes_\d/i, asig: /^asignaciones\.json$/i, mati_com: /^comentarios-mati\.json$/i, mati_dec: /^decisiones-incob\.json$/i };
  const esXlsx = t => t === 'deuda' || t === 'maestro';
  const msgs = [];
  await setCfg('AUTO_LOCK', new Date().toISOString());
  try {
    for (const tipo of ['asig', 'mati_com', 'mati_dec', 'maestro', 'deuda']) {
      const f = files.find(x => pat[tipo].test(x.name) && !/comparacion|_tmp/i.test(x.name) && (!esXlsx(tipo) || /\.xlsx?$/i.test(x.name)));
      if (!f) continue;
      const clave = f.name + '|' + f.modifiedTime;
      if (!forzar && c['AUTO_G_' + tipo] === clave) continue;
      try {
        const dr = await fetch('https://www.googleapis.com/drive/v3/files/' + f.id + '?alt=media', { headers: H });
        if (!dr.ok) throw new Error('Drive ' + dr.status);
        const buf = await dr.arrayBuffer();
        if (tipo === 'asig') { const txt = new TextDecoder('utf-8').decode(buf); JSON.parse(txt); await setCfg('MSG_ASIG', txt); }
        else if (tipo === 'mati_com' || tipo === 'mati_dec') await traerMati(tipo, JSON.parse(new TextDecoder('utf-8').decode(buf)));
        else {
          const file = new File([buf], f.name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
          msgs.push(tipo === 'maestro' ? await importarMaestro(file) : await importarDeuda(file));
          if (tipo === 'deuda') await setCfg('AUTO_DEUDA_NOMBRE', clave);
          await log('Carga directa desde Drive: ' + f.name);
        }
        await setCfg('AUTO_G_' + tipo, clave);
      } catch (err) { const t = 'No pude cargar ' + f.name + ': ' + (err.message || err); window.COB_AUTO_ERR = (window.COB_AUTO_ERR ? window.COB_AUTO_ERR + ' · ' : '') + t; await log('Carga desde Drive falló (' + f.name + '): ' + (err.message || err)); }
    }
  } finally { await setCfg('AUTO_LOCK', ''); }
  return msgs;
}
async function autoImportar(){
  { const g = await autoImportarGoogle(false, false); if (g) return g; }
  const r = await sb.from('cob_archivos').select('id,tipo,nombre').order('id', { ascending: false }).limit(25);
  if (r.error || !r.data || !r.data.length) return [];
  const c = await cfg();
  if (c.AUTO_LOCK && Date.now() - Date.parse(c.AUTO_LOCK) < 3 * 60e3) return [];
  const ult = t => r.data.find(x => x.tipo === t);
  const pend = ['asig', 'mati_com', 'mati_dec', 'maestro', 'deuda'].map(ult).filter(x => x && (x.id > (+c['AUTO_' + x.tipo.toUpperCase() + '_ID'] || 0) || (x.tipo === 'deuda' && c.AUTO_DEUDA_NOMBRE !== x.nombre)));
  if (!pend.length) return [];
  await setCfg('AUTO_LOCK', new Date().toISOString());
  const msgs = []; let fallo = false;
  try {
    for (const x of pend) {
      const nombre = String(x.nombre).split('|')[0];
      if (x.tipo === 'asig') {
        try {
          const b = chk(await sb.from('cob_archivos').select('b64').eq('id', x.id).single());
          const txt = new TextDecoder('utf-8').decode(Uint8Array.from(atob(b.b64), ch => ch.charCodeAt(0)));
          JSON.parse(txt);
          await setCfg('MSG_ASIG', txt);
        } catch (err) { await log('Asignaciones de Mensajes: no pude leer el archivo (' + (err.message || err) + ')'); }
      } else if (x.tipo === 'mati_com' || x.tipo === 'mati_dec') {
        try {
          const b = chk(await sb.from('cob_archivos').select('b64').eq('id', x.id).single());
          await traerMati(x.tipo, JSON.parse(new TextDecoder('utf-8').decode(Uint8Array.from(atob(b.b64), ch => ch.charCodeAt(0)))));
        } catch (err) { await log('Clientes de Mati: no pude leer ' + nombre + ' (' + (err.message || err) + ')'); }
      } else if (!(x.tipo === 'deuda' && c.AUTO_DEUDA_NOMBRE === x.nombre)) {
        const b = chk(await sb.from('cob_archivos').select('b64').eq('id', x.id).single());
        const f = b64aFile(b.b64, nombre);
        try {
          const m = x.tipo === 'maestro' ? await importarMaestro(f) : await importarDeuda(f);
          msgs.push(m);
          if (x.tipo === 'deuda') await setCfg('AUTO_DEUDA_NOMBRE', x.nombre);
          await log('Carga automática: ' + nombre);
        } catch (err) { fallo = true; const t = 'No pude cargar ' + nombre + ': ' + (err.message || err); window.COB_AUTO_ERR = (window.COB_AUTO_ERR ? window.COB_AUTO_ERR + ' · ' : '') + t; await log('Carga automática falló (' + nombre + '): ' + (err.message || err)); continue; }
      }
      await setCfg('AUTO_' + x.tipo.toUpperCase() + '_ID', x.id);
    }
  } finally { await setCfg('AUTO_LOCK', ''); }
  return msgs;
}

async function traerDeDrive(){
  window.COB_AUTO_ERR = '';
  { const g = await autoImportarGoogle(true, true); if (g) { if (window.COB_AUTO_ERR) throw new Error(window.COB_AUTO_ERR); return (g.length ? g.join(' ') : 'Ya estaba al día.') + ' (leído directo de Drive).'; } }
  const r = await sb.from('cob_archivos').select('id,tipo,nombre').eq('tipo', 'deuda').order('id', { ascending: false }).limit(1);
  if (r.error) throw new Error(r.error.message);
  if (!r.data || !r.data.length) throw new Error('El puente todavía no subió ningún Excel de deuda a la base. Revisá que "Puente Cobranzas → app" esté corriendo en Drive.');
  await setCfg('AUTO_LOCK', ''); await setCfg('AUTO_DEUDA_NOMBRE', ''); await setCfg('AUTO_DEUDA_ID', 0);
  const msgs = await autoImportar();
  if (window.COB_AUTO_ERR) throw new Error(window.COB_AUTO_ERR);
  return (msgs.length ? msgs.join(' ') : 'Ya estaba al día.') + ' Archivo en la base: ' + String(r.data[0].nombre).split('|')[0] + '.';
}
window.COB = { guardarAna, traerDeDrive, getData, getVersion, saveGestion, saveMati, aplicarRespuestas, saveResp, importarDeuda, importarMaestro, migrar, setMeta, saveReparto, autoImportar };

// ---------- Arranque: con la sesión de la app, carga los datos y después la pantalla ----------
window.cobArrancar = async function(){
  const s = document.getElementById('saveState');
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { s.textContent = 'Entrá a la app primero'; s.classList.add('err'); return; }
    const p = chk(await sb.from('perfiles').select('*').eq('id', session.user.id).maybeSingle());
    if (!p || !['jefa','pasante'].includes(p.rol)) { s.textContent = 'Sin acceso'; s.classList.add('err'); return; }
    QUIEN = p.nombre || p.usuario || session.user.email || '';
    if (p.rol === 'jefa' && /solo=importar/.test(location.search)) { // el Inicio ya tiene permiso de Google: nos pasa su token
      try { _gTokC = new Promise((ok, no) => { const on = e => { if (e.origin === location.origin && e.data && e.data.cobToken) { removeEventListener('message', on); ok(e.data.cobToken); } }; addEventListener('message', on); parent.postMessage({ pedirToken: true }, location.origin); setTimeout(() => no(new Error('sin token')), 15000); }); _gTokCHasta = Date.now() + 40 * 60e3; await _gTokC; } catch (_) { _gTokC = null; _gTokCHasta = 0; }
    }
    if (p.rol === 'jefa') { try { await autoImportar(); } catch (e) { console.warn('auto', e); } }
    if (/solo=importar/.test(location.search)) { try { parent.postMessage({ cobListo: true }, location.origin); } catch (_) {} return; }
    window.BOOT = await getData();
    const sc = document.createElement('script'); sc.src = 'cob-app.js?v=126'; document.body.appendChild(sc);
  } catch (e) { s.textContent = 'Error: ' + (e.message || e); s.classList.add('err'); }
};
})();
