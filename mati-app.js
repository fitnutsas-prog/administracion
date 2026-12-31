// Clientes de Mati como parte de la app (antes era el link "Clientes de Mati" del Apps Script Portal Rutas).
// Gestión por cliente (resultado, fecha de pago, comentario), incobrables, ruta por cercanía, boletas,
// compromisos para la reunión y análisis. Todo se guarda en la base de la app.
(function(){
const TZ = 'America/Argentina/Cordoba';
// Lista de incobrables sugeridos que tenía el script (código de cliente y nota)
const INCOB_SUG = { 949: '', 5797: '', 1266: '', 999: '', 3094: '', 4181: '', 2846: '', 666: 'sacar la vieja', 4947: '', 1310: '', 4157: '', 1136: '', 1096: '', 1370: '', 790: '', 691: '', 3473: '', 3923: '', 90: '', 4475: '', 752: '', 5709: '', 5604: '', 508: '', 4582: '', 1020: '', 462: 'parte', 800: '', 433: '', 5426: '', 622: '', 4078: '', 4508: '' };
const RES = [['', 'Sin gestión todavía'], ['compromiso', 'Compromiso de pago'], ['cobro', 'Cobró todo'], ['parcial', 'Cobró una parte'], ['boleta', 'Buscar boleta'], ['noestaba', 'No estaba / cerrado'], ['nopaga', 'No quiere pagar'], ['cerro', 'Cerró el negocio']];
const RESL = Object.fromEntries(RES);
const RESC = { compromiso: '#2563eb', cobro: '#16803c', parcial: '#4d9b5f', boleta: '#a35f00', noestaba: '#7a7f8c', nopaga: '#b42318', cerro: '#5b3a8c', '': '#c5ccda' };
const ZONAS_SC = ['Villa Allende', 'Unquillo / Mendiolaza', 'Río Ceballos', 'Salsipuedes'];
const MESN = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS_URG = 300; // deuda de más de estos días: cobrar con urgencia o dar de baja
let D = null, RAIZ = null, tab = 'cobrar', q = '', orden = 'v', filtro = 'pend', cargando = false, YO = '';
try { const t = localStorage.getItem('mati_tab2'); if (t) tab = t; } catch (_) {}

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pesos = n => '$ ' + Math.round(Number(n) || 0).toLocaleString('es-AR');
const pesosM = n => { n = Number(n) || 0; return Math.abs(n) >= 1e6 ? '$ ' + (n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' M' : pesos(n); };
const pesosW = n => '$' + String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const nrm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
const json = (t, d) => { try { return t ? JSON.parse(t) : d; } catch (e) { return d; } };
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const fdia = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[3] + '/' + m[2] : ''; };
const fhora = s => s ? new Date(s).toLocaleString('es-AR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '';
const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const num = s => Number(String(s == null ? '' : s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) || 0;
const mesDe = s => String(s || '').slice(0, 7);
const mesNom = m => MESN[+m.slice(5) - 1] + ' ' + m.slice(2, 4);
function chk(res){ if (res.error) throw new Error(res.error.message); return res.data; }
async function todo(tabla){
  const out = []; const N = 1000;
  for (let i = 0; ; i += N) { const d = chk(await sb.from(tabla).select('*').range(i, i + N - 1)); out.push(...d); if (d.length < N) break; }
  return out;
}
function cargarScript(src){ return new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No pude cargar ' + src)); document.head.appendChild(s); }); }
async function conCOB(){
  if (!window.XLSX) await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  if (!window.COB) await cargarScript('cob-datos.js?v=130');
  return window.COB;
}
const coord = r => { const lat = parseFloat(r && r.lat), lon = parseFloat(r && r.lon); return isFinite(lat) && isFinite(lon) && lat && lon ? { lat, lon } : null; };
function zonaSierras(p){
  if (!p || p.lon < -64.40 || p.lon > -64.24 || p.lat < -31.31 || p.lat > -31.10) return '';
  return p.lat < -31.26 ? 'Villa Allende' : p.lat < -31.20 ? 'Unquillo / Mendiolaza' : p.lat < -31.145 ? 'Río Ceballos' : 'Salsipuedes';
}
function zonaTexto(dir){
  const t = nrm(dir);
  if (/VILLA ALLENDE|V\. ?ALLENDE/.test(t)) return 'Villa Allende';
  if (/UNQUILLO|MENDIOLAZA/.test(t)) return 'Unquillo / Mendiolaza';
  if (/RIO CEBALLOS/.test(t)) return 'Río Ceballos';
  if (/SALSIPUEDES/.test(t)) return 'Salsipuedes';
  return '';
}
// zonas para armar los días de recorrido (las mismas que usa Cobranzas)
function zonaRuta(p, dir){
  if (!p) { const z = zonaTexto(dir); return z ? 'Sierras Chicas' : 'Sin ubicación cargada'; }
  if (p.lon < -64.40) return 'Punilla y Carlos Paz';
  if (p.lat > -31.10) return 'Jesús María y Colonia Caroya';
  if (p.lat > -31.25) return 'Sierras Chicas';
  if (p.lon < -64.205) return 'Córdoba Oeste';
  return 'Córdoba Centro, Norte y Este';
}
const dist = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * 0.85);
function ordenCercania(items){
  const con = items.filter(x => x.p), sin = items.filter(x => !x.p);
  if (!con.length) return items;
  const rest = con.slice().sort((a, b) => b.sv - a.sv), out = [rest.shift()];
  while (rest.length) { const u = out[out.length - 1].p; let bi = 0; rest.forEach((x, i) => { if (dist(x.p, u) < dist(rest[bi].p, u)) bi = i; }); out.push(rest.splice(bi, 1)[0]); }
  return out.concat(sin);
}
const GM = 'https://www.google.com/maps/';
const mapa = x => x.p ? GM + 'search/?api=1&query=' + x.p.lat + ',' + x.p.lon : GM + 'search/?api=1&query=' + encodeURIComponent((x.dir || x.n) + ', Córdoba, Argentina');
function linksRuta(items){ const pts = items.filter(x => x.p).map(x => x.p.lat + ',' + x.p.lon), out = []; for (let i = 0; i < pts.length; i += 9) out.push(GM + 'dir/' + pts.slice(i, i + 10).join('/')); return out; }

// cómo va un compromiso: compara lo que debía cuando se comprometió con lo que debe hoy
function evalComp(x){
  const m = x.m; if (!m.fecha || (m.res !== 'compromiso' && m.res !== 'parcial')) return null;
  const base = Number(m.vComp) > 0 ? Number(m.vComp) : Number(m.sComp) || 0, ahora = x.sin ? 0 : (Number(m.vComp) > 0 ? x.sv : x.st);
  const pct = base > 0 ? Math.max(0, base - ahora) / base : (x.sin ? 1 : 0), hoyS = hoy();
  if (x.sin || pct >= 0.9) return { k: 'pago', t: 'Cumplió: pagó', c: 'ok' };
  // compromiso cargado antes, sin la deuda de ese día: solo se puede ver la fecha
  if (!(base > 0)) return m.fecha < hoyS ? { k: 'nosabe', t: 'Venció: preguntar', c: 'mal' } : { k: 'plazo', t: 'Vence el ' + fdia(m.fecha), c: 'azul' };
  if (pct >= 0.1) return { k: 'parcial', t: 'Pagó ' + Math.round(pct * 100) + '%', c: 'med' };
  if (m.fecha < hoyS) return { k: 'no', t: 'No cumplió', c: 'mal' };
  const dd = diasEntre(hoyS, m.fecha);
  return { k: 'plazo', t: dd === 0 ? 'Vence hoy' : 'Vence en ' + dd + ' día' + (dd === 1 ? '' : 's'), c: 'azul' };
}

/* ---------------- datos (de la base de la app) ---------------- */
async function getDatos(){
  try { await (await conCOB()).autoImportar(); } catch (e) { console.warn('auto', e); }
  const [deuda, maestro, vend, conf, gest, resp, cmati, mg, canc, notas] = await Promise.all([todo('cob_deuda'), todo('cob_maestro'), todo('cob_vend'), todo('cob_config'), todo('cob_gest'), todo('cob_resp'), todo('cob_mati'), todo('mati_gest'), todo('cob_canc'), sb.from('mati_notas').select('*').order('estado').order('fecha', { ascending: false }).then(chk)]);
  const C = {}; conf.forEach(x => C[x.clave] = x.valor);
  const vn = {}; vend.forEach(v => vn[v.k] = v.n);
  const cu = {}; deuda.forEach(x => { const r = x.r; if (Number(r.s) > 0) cu[r.id] = r; });
  const conjDe = {}; maestro.forEach(x => { const cj = String(x.m.conj || '0'); if (cj !== '0') conjDe[String(x.m.cod)] = cj; });
  const G = {}, GTS = {}; gest.forEach(x => { G[x.id] = x.g || {}; GTS[x.id] = x.ts || ''; });
  const M = {}; cmati.forEach(x => M[x.id] = x.m || {});
  const MG = {}; mg.forEach(x => MG[x.k] = x);
  const R = resp.map(x => x.x || {});
  const vNom = r => vn[r.v] || (r.v ? String(r.v) : '');
  const base = (k, r) => ({ k, n: r ? String(r.n || '').trim() : '', vend: r ? vNom(r) : '', st: r ? Number(r.s) || 0 : 0, sv: r ? Math.max(Math.min(Number(r.ve) || 0, Number(r.s) || 0), 0) : 0, nc: r ? Number(r.k) || 0 : 0, dd: r ? Number(r.d) || 0 : 0, dir: r ? String(r.dir || '') : '', p: coord(r), sAnt: r && r.sAnt != null ? Number(r.sAnt) : null, alta: r ? r.alta || '' : '', sin: !r });
  const ubicar = cod => cu['CL-' + cod] ? 'CL-' + cod : cu['CJ-' + cod] ? 'CJ-' + cod : (conjDe[cod] && cu['CJ-' + conjDe[cod]]) ? 'CJ-' + conjDe[cod] : '';
  const tx = s => String(s || '').replace(/\s+/g, ' ').trim();

  // lo que dijeron los vendedores de cada cliente (comentarios y respuestas)
  const dijo = {};
  Object.keys(G).forEach(id => { const g = G[id]; if (tx(g.nota)) (dijo[id] = dijo[id] || []).push({ f: (GTS[id] || '').slice(0, 10), t: tx(g.nota) }); });
  R.forEach(r => { const t = [tx(r.dijo), tx(r.resumen)].filter(Boolean).join(' - '); if (r.clienteId && t) (dijo[r.clienteId] = dijo[r.clienteId] || []).push({ f: tx(r.ts).slice(0, 10), t: t.slice(0, 300) }); });
  Object.values(dijo).forEach(l => l.sort((a, b) => a.f < b.f ? 1 : -1));

  // comentario viejo de Mati (del link del script): puede estar guardado con la clave del cliente,
  // la de su conjunto, la original de la asignación o el código suelto del cliente (lista de incobrables)
  const miembros = {}; Object.keys(conjDe).forEach(cod => (miembros['CJ-' + conjDe[cod]] = miembros['CJ-' + conjDe[cod]] || []).push('CL-' + cod));
  const comDe = (...ks) => {
    const cand = []; ks.filter(Boolean).forEach(k => { cand.push(k); const cod = String(k).replace(/^C[LJ]-/, ''); if (/^CL-/.test(k) && conjDe[cod]) cand.push('CJ-' + conjDe[cod]); cand.push(...(miembros[k] || [])); });
    const l = cand.map(k => MG[k]).filter(c => c && c.com).sort((a, b) => String(b.cts || '').localeCompare(String(a.cts || '')));
    return l[0] ? { com: l[0].com, cts: l[0].cts || '' } : { com: '', cts: '' };
  };

  // incobrables: decisión guardada en mati_gest o en Cobranzas
  const esIncob = k => (MG[k] && MG[k].dec === 'incob') || (G[k] && G[k].incob === 'si');

  // ---- A cobrar ----
  const lista = [], vistos = {};
  const sumar = x => {
    const ya = vistos[x.k] || (x.n && lista.find(y => !y.sin && nrm(y.n) === nrm(x.n)));
    if (ya) { ya.por = ya.por.concat(x.por.filter(p => !ya.por.includes(p))); if (!ya.desde && x.desde) ya.desde = x.desde; if (x.orig && !ya.orig) ya.orig = x.orig; return ya; }
    vistos[x.k] = x; lista.push(x); return x;
  };
  const A = json(C.MSG_ASIG, { asig: {} }).asig || {}, EX = json(C.MSG_EXTRA, {});
  const asig = {}; Object.keys(A).forEach(k => asig[k] = Object.assign({}, A[k]));
  Object.keys(EX).forEach(k => { const x = EX[k]; if (!x.resp) return; if (x.resp === 'Matías') asig[k] = Object.assign({}, asig[k] || { nom: x.nom, vend: x.vend, nota: x.nota }, { resp: 'Matías', desde: x.desde || (asig[k] || {}).desde }); else if (asig[k]) asig[k].resp = x.resp; });
  Object.keys(asig).forEach(clave => {
    const s = asig[clave]; if (!/^mat/i.test(String(s.resp || ''))) return;
    const cod = clave.replace(/^C[LJ]-/, ''); let k = clave, r = cu[k], viaCj = '';
    if (!r && /^CL-/.test(clave) && conjDe[cod] && cu['CJ-' + conjDe[cod]]) { k = 'CJ-' + conjDe[cod]; r = cu[k]; viaCj = 'Su deuda está en el conjunto ' + String(r.n).trim(); }
    const x = Object.assign(base(k, r), { orig: clave !== k ? clave : '', desde: s.desde || '', vend: s.vend || (r ? vNom(r) : ''), por: [s.nota || 'Lo asignaste a Matías', viaCj].filter(Boolean), tipo: 'Asignado' });
    if (viaCj || !x.n) x.n = s.nom || x.n || clave;
    sumar(x);
  });
  const etq = { ir_mati: 'Ir Mati', es_mati: 'Es de Mati' };
  Object.keys(G).forEach(id => { const g = G[id]; if ((g.estado !== 'ir_mati' && g.estado !== 'es_mati') || !cu[id]) return;
    sumar(Object.assign(base(id, cu[id]), { por: ['Marcado "' + etq[g.estado] + '" en Cobranzas' + (tx(g.nota) ? ': ' + tx(g.nota) : '')], desde: (GTS[id] || '').slice(0, 10), tipo: etq[g.estado] })); });
  R.forEach(r => { if ((r.estado === 'ir_mati' || r.estado === 'es_mati') && r.gestionada !== true && cu[r.clienteId])
    sumar(Object.assign(base(r.clienteId, cu[r.clienteId]), { por: ['Respuesta del vendedor "' + etq[r.estado] + '"' + (tx(r.miNota) ? ': ' + tx(r.miNota) : '')], desde: tx(r.ts).slice(0, 10), tipo: etq[r.estado] })); });

  // ---- Sugeridos e Incobrables ----
  const incob = [], enIncob = {};
  const ponerInc = x => { if (enIncob[x.k]) return; enIncob[x.k] = 1; incob.push(x); };
  Object.keys(INCOB_SUG).forEach(cod => {
    const kk = ubicar(cod) || 'CL-' + cod, r = cu[kk], mg2 = MG[kk] || {};
    const x = Object.assign(base(kk, r), { cod, n: r ? String(r.n).trim() : 'Código ' + cod, por: [INCOB_SUG[cod] ? 'Nota de la lista: ' + INCOB_SUG[cod] : 'Estaba en la lista de incobrables sugeridos'], origen: 'lista', dec: esIncob(kk) ? 'incob' : (mg2.dec || ''), dts: mg2.dts || '' });
    if (x.dec === 'mati') sumar(Object.assign({}, x, { tipo: 'De incobrables', por: ['Sugerido incobrable y decidiste que siga con Mati'], desde: (mg2.dts || '').slice(0, 10) }));
    else ponerInc(x);
  });
  Object.keys(G).forEach(id => { const g = G[id]; if (g.incob !== 'sug' && g.incob !== 'si') return;
    const r = cu[id], mg2 = MG[id] || {};
    ponerInc(Object.assign(base(id, r), { cod: r ? r.c : id.replace(/^C[LJ]-/, ''), n: r ? String(r.n).trim() : (g.cliente || id), por: [g.incobMot ? 'Motivo del vendedor: ' + g.incobMot : 'Propuesto incobrable en Cobranzas'], origen: 'cob', dec: esIncob(id) ? 'incob' : '', dts: mg2.dts || GTS[id] || '' })); });
  // los que pasaste a incobrable desde A cobrar
  Object.keys(MG).forEach(k => { const x = lista.find(y => y.k === k); if (MG[k].dec === 'incob' && x) ponerInc(Object.assign({}, x, { cod: k.replace(/^C[LJ]-/, ''), origen: 'acobrar', dec: 'incob', dts: MG[k].dts })); });
  // deuda muy vieja que se decidió cobrar con urgencia: también va a "A cobrar" y a la ruta de Mati
  Object.values(cu).forEach(r => { const k = r.id; if (!(Number(r.d) > DIAS_URG) || !MG[k] || MG[k].dec !== 'mati' || esIncob(k) || vistos[k]) return;
    sumar(Object.assign(base(k, r), { tipo: 'Cobro urgente', por: ['Debe hace más de ' + DIAS_URG + ' días: cobrar con urgencia'], desde: String(MG[k].dts || '').slice(0, 10) })); });
  // ya dados de baja en Chess (no están más en la deuda): se muestran con lo que debían
  incob.forEach(x => { const g = G[x.k] || {}; if (!x.sin || x.dec !== 'incob') return;
    if (g.cliente) x.n = String(g.cliente).trim(); if (g.vendedor) x.vend = vNom({ v: g.vendedor });
    if (g.baja) { x.st = x.sv = Number(g.baja.s) || 0; x.baja = g.baja.f; } });
  const listaF = lista.filter(x => !enIncob[x.k] || !esIncob(x.k));

  // datos que completan cada cliente de Mati
  listaF.forEach(x => {
    const r = cu[x.k];
    if (!x.vend || /^supervisor$/i.test(x.vend)) x.vend = (r && vNom(r)) || x.vend || '';
    x.m = Object.assign({}, M[x.k] || (x.orig && M[x.orig]) || {});
    const c = comDe(x.k, x.orig, x.cod && 'CL-' + x.cod); x.comViejo = c.com; x.comTs = c.cts;
    x.dijo = (dijo[x.k] || []).concat(x.orig ? dijo[x.orig] || [] : []).slice(0, 4);
    x.seguir = MG[x.k] && MG[x.k].dec === 'mati' ? MG[x.k].dts : '';
    x.ev = evalComp(x);
  });
  // ---- Más de 300 días: todos los que deben hace mucho y no están confirmados como incobrables ----
  const viejas = Object.values(cu).filter(r => Number(r.d) > DIAS_URG && !esIncob(r.id)).map(r => {
    const ya = listaF.find(x => x.k === r.id); if (ya) return ya;
    const x = Object.assign(base(r.id, r), { por: [], fuera: true, m: Object.assign({}, M[r.id] || {}), dijo: (dijo[r.id] || []).slice(0, 4) });
    const c = comDe(r.id); x.comViejo = c.com; x.comTs = c.cts; x.seguir = MG[r.id] && MG[r.id].dec === 'mati' ? MG[r.id].dts : ''; x.ev = evalComp(x); return x;
  }).sort((a, b) => b.st - a.st);
  incob.forEach(x => { x.dijo = (dijo[x.k] || []).slice(0, 4); const c = comDe(x.k, x.cod && 'CL-' + x.cod); x.comViejo = c.com; x.comTs = c.cts; });

  // ---- Ruta Sierras Chicas (los de Mati y los que tienen vencido) ----
  const marc = {}; listaF.forEach(x => marc[x.k] = x);
  const sierras = [];
  Object.values(cu).forEach(r => {
    const p = coord(r), zona = p ? zonaSierras(p) : zonaTexto(r.dir); if (!zona) return;
    const m = marc[r.id], b = base(r.id, r); if (!m && !(b.sv > 0)) return;
    sierras.push(Object.assign(b, { vend: (m && m.vend) || b.vend, zona, marc: !!m }));
  });

  // ---- historia para el análisis ----
  const idsMati = {}; listaF.forEach(x => { idsMati[x.k] = 1; if (x.orig) idsMati[x.orig] = 1; });
  Object.keys(M).forEach(k => idsMati[k] = 1);
  const cancM = canc.map(x => Object.assign({ fecha: x.fecha }, x.x)).filter(x => idsMati[x.id] || x.estado === 'ir_mati' || x.estado === 'es_mati');
  const fechaCorte = (C.FECHA_CORTE || '').split('/').reverse().join('-');
  let hist = json(C.MATI_HIST, []);
  const tot = { f: fechaCorte, n: listaF.filter(x => !x.sin).length, s: Math.round(listaF.reduce((a, x) => a + x.st, 0)), v: Math.round(listaF.reduce((a, x) => a + x.sv, 0)) };
  if (fechaCorte && (!hist.length || hist[hist.length - 1].f !== fechaCorte || hist[hist.length - 1].s !== tot.s)) {
    hist = hist.filter(h => h.f !== fechaCorte).concat([tot]).slice(-400);
    try { chk(await sb.from('cob_config').upsert({ clave: 'MATI_HIST', valor: JSON.stringify(hist) })); } catch (e) { console.warn('hist', e); }
  }
  return { fecha: fechaCorte, lista: listaF, viejas, incob, sierras, notas, cancM, hist, cu };
}

/* ---------------- guardar ---------------- */
async function guardarGestion(x, cambios){
  const cur = chk(await sb.from('cob_mati').select('m').eq('id', x.k).maybeSingle());
  const m = Object.assign({}, cur ? cur.m : {}, cambios);
  const antes = cur ? cur.m : {};
  m.cliente = x.n; m.vendedor = x.vend;
  // compromiso nuevo: guarda lo que debía ese día para después ver si cumplió
  if ((m.res === 'compromiso' || m.res === 'parcial') && m.fecha && (m.fecha !== antes.fecha || m.res !== antes.res)) { m.sComp = x.st; m.vComp = x.sv; m.fComp = hoy(); m.que = ''; m.queTs = ''; }
  if (m.res !== 'boleta') m.bolOk = m.bolOk || false;
  const h = Array.isArray(m.hist) ? m.hist.slice(-29) : [];
  const ult = h[h.length - 1];
  const reg = { ts: new Date().toISOString(), res: m.res || '', fecha: m.fecha || '', monto: m.monto || '', nota: m.nota || '', por: YO };
  if (ult && Date.now() - Date.parse(ult.ts) < 30 * 60e3 && ult.por === YO) h[h.length - 1] = reg; else h.push(reg);
  m.hist = h;
  chk(await sb.from('cob_mati').upsert({ id: x.k, ts: new Date().toISOString(), m }));
  x.m = m; x.ev = evalComp(x);
}
async function guardarExtra(x, cambios){
  const cur = chk(await sb.from('cob_mati').select('m').eq('id', x.k).maybeSingle());
  const m = Object.assign({ cliente: x.n, vendedor: x.vend }, cur ? cur.m : {}, cambios);
  chk(await sb.from('cob_mati').upsert({ id: x.k, ts: new Date().toISOString(), m }));
  x.m = m; x.ev = evalComp(x);
}
// decisión: 'incob' (confirmado incobrable), 'mati' (sigue con Mati) o '' (volver)
async function decidir(x, e){
  const cur = chk(await sb.from('mati_gest').select('*').eq('k', x.k).maybeSingle()) || { k: x.k };
  Object.assign(cur, { dec: e || null, dts: new Date().toISOString(), dpor: YO });
  chk(await sb.from('mati_gest').upsert(cur));
  if (!D.cu[x.k]) return;
  // que Cobranzas también lo muestre igual
  const g = chk(await sb.from('cob_gest').select('g').eq('id', x.k).maybeSingle());
  const gg = Object.assign({ estado: '', fecha: '', nota: '', incob: '' }, g ? g.g : {});
  const antes = gg.incob;
  if (e === 'incob') gg.incob = 'si';
  else if (e === 'mati') { if (gg.incob) gg.incob = 'no'; if (x.origen === 'cob') gg.estado = 'es_mati'; }
  else gg.incob = x.origen === 'cob' ? 'sug' : '';
  if (gg.incob !== antes || (e === 'mati' && x.origen === 'cob')) await (await conCOB()).saveGestion(x.k, gg);
}

/* ---------------- pantalla ---------------- */
const CSS = `
#mt{--mt:#5B3A8C}
#mt .mt-top{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:4px 0 10px}
#mt .mt-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
#mt .mt-tabs button{background:#fff;color:var(--texto);border:1px solid var(--borde);font-weight:600}
#mt .mt-tabs button.on{background:var(--marca);border-color:var(--marca);color:#fff}
#mt .mt-tabs button small{font-weight:400;opacity:.8;margin-left:4px}
#mt .mt-tot{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-bottom:12px}
#mt .mt-tot div{background:#fff;border:1px solid var(--borde);border-radius:10px;padding:10px 12px;font-size:12px;color:var(--suave)}
#mt .mt-tot b{display:block;font-size:18px;color:var(--texto)}
#mt .v{color:var(--rojo)} #mt .okc{color:var(--acento)}
#mt .mt-bar{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap}#mt .mt-bar input{flex:1;min-width:180px}#mt .mt-bar select{width:auto}
#mt .mt-seg{display:inline-flex;border:1px solid var(--borde);border-radius:8px;overflow:hidden}#mt .mt-seg button{border:0;border-radius:0;background:#fff;color:var(--texto);padding:6px 10px;font-size:13px}#mt .mt-seg button.on{background:var(--hl);font-weight:600}
#mt .mt-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:12px;align-items:start}
#mt .mt-c{margin:0;padding:12px 14px;display:grid;gap:7px;border-left:4px solid var(--mt)}
#mt .mt-c.sin{border-left-color:var(--acento)}#mt .mt-c.ok{opacity:.65}
#mt .mt-c h3{margin:0;font-size:15px}
#mt .chips{display:flex;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--suave);align-items:center}
#mt .chip{background:var(--hl);color:var(--marca);border-radius:999px;padding:2px 8px;font-weight:600}
#mt .chip.ok{background:#e7f4ec;color:var(--acento)}#mt .chip.mal{background:#fdecea;color:var(--rojo)}#mt .chip.med{background:#fff4e0;color:var(--naranja)}#mt .chip.azul{background:#e8eefc;color:var(--azul)}
#mt .mt-r{display:flex;justify-content:space-between;gap:8px;font-size:14px}
#mt .g{color:var(--acento);font-weight:600}
#mt .mt-box{padding:7px 9px;border-radius:8px;background:#f6f7fb;font-size:13px;line-height:1.4}
#mt .mt-box b{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--suave);margin-bottom:2px}
#mt .mt-box.por{background:#f1ecf8}
#mt .mt-form{display:grid;grid-template-columns:1fr 1fr;gap:6px}
#mt .mt-form label{font-size:11px;color:var(--suave);display:grid;gap:2px}
#mt .mt-form .full{grid-column:1/-1}
#mt .mt-form input,#mt .mt-form select,#mt .mt-form textarea{width:100%;font:inherit;font-size:14px}
#mt textarea{min-height:40px}
#mt .mt-gr{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#mt .mt-ok{font-size:12px;color:var(--suave)}
#mt h2 .n{font-size:13px;color:var(--suave);font-weight:400;margin-left:6px}
#mt pre.msg{margin:0;max-height:380px;overflow:auto;font-size:13px;line-height:1.5;white-space:pre-wrap;background:#f6f7fb;border-radius:8px;padding:10px}
#mt table{width:100%;border-collapse:collapse;font-size:13px}#mt th,#mt td{padding:6px 8px;border-bottom:1px solid #eef0f5;text-align:left;vertical-align:top}#mt th{font-size:11px;text-transform:uppercase;color:var(--suave);letter-spacing:.04em}#mt td.n,#mt th.n{text-align:right;white-space:nowrap}
#mt .bar{display:grid;grid-template-columns:150px 1fr 90px;gap:8px;align-items:center;font-size:13px;margin:4px 0}#mt .bar i{display:block;height:12px;border-radius:6px}#mt .bar span:last-child{text-align:right;color:var(--suave)}
#mt .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}#mt .kpis div{background:#fff;border:1px solid var(--borde);border-radius:10px;padding:10px 12px;font-size:12px;color:var(--suave)}#mt .kpis b{display:block;font-size:18px;color:var(--texto)}#mt .kpis small{display:block;margin-top:2px}
.pantalla:has(#mt){max-width:1280px}
#mt .mt-tab{border:1px solid var(--borde);border-radius:10px;overflow:hidden;background:#fff}
#mt .mt-row{display:grid;grid-template-columns:28px minmax(0,1fr) 110px 110px 330px;gap:6px 14px;align-items:start;padding:11px 14px;border-top:1px solid var(--borde)}
#mt .mt-row:first-child{border-top:0}#mt .mt-row:hover{background:#fafbfe}
#mt .mt-row.head{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--suave);background:#f6f7fb;padding-block:9px;align-items:center}
#mt .mt-row.head .num{text-align:right}
#mt .rk{color:var(--suave);font-size:13px;padding-top:2px}
#mt .cli{min-width:0;display:grid;gap:4px}#mt .nm{font-weight:700;font-size:15px}
#mt .ln{font-size:13px;line-height:1.4}#mt .ln b{color:var(--suave);font-weight:600}
#mt .num{text-align:right;font-variant-numeric:tabular-nums;font-size:14px;font-weight:600;padding-top:2px}#mt .num .lbl{display:none}
#mt .gest{display:grid;grid-template-columns:1fr 140px;gap:6px}#mt .gest .full{grid-column:1/-1}
#mt .gest select,#mt .gest input,#mt .gest textarea{width:100%;font:inherit;font-size:13px}
#mt .mt-row[data-r="compromiso"] select{background:#e8eefc;color:var(--azul);border-color:var(--azul)}
#mt .mt-row[data-r="cobro"] select,#mt .mt-row[data-r="parcial"] select{background:#e7f4ec;color:var(--acento);border-color:var(--acento)}
#mt .mt-row[data-r="boleta"] select{background:#fff4e0;color:var(--naranja);border-color:var(--naranja)}
#mt .mt-row[data-r="nopaga"] select{background:#fdecea;color:var(--rojo);border-color:var(--rojo)}
#mt .mt-row[data-r="cerro"],#mt .mt-row[data-r="cancelo"]{opacity:.7}
@media (max-width:900px){#mt .mt-row{grid-template-columns:24px minmax(0,1fr) auto}#mt .mt-row.head{display:none}#mt .mt-row .cli,#mt .mt-row .gest{grid-column:2/4}#mt .mt-row .num{grid-column:2/4;text-align:left;font-size:13px}#mt .num .lbl{display:inline;color:var(--suave);font-weight:400;margin-right:6px}}
.mt-toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:var(--texto);color:#fff;padding:8px 14px;border-radius:8px;font-size:14px;z-index:50}
@media (max-width:600px){#mt .mt-form{grid-template-columns:1fr}#mt .bar{grid-template-columns:110px 1fr 70px}}
`;
const montoR = x => x.sv > 0 ? x.sv : x.st;
const importante = x => x.marc || x.dd >= 60 || montoR(x) >= 1000000;
function textoSierras(){
  const f = String(D.fecha).split('-'), L = ['*RUTA MATI – SIERRAS CHICAS*', 'Datos al ' + f[2] + '/' + f[1], '🔴 = importante (60 días o más, más de $1.000.000 o pasó a Mati)', ''];
  ZONAS_SC.forEach(z => {
    const l = D.sierras.filter(x => x.zona === z); if (!l.length) return;
    l.sort((a, b) => (importante(b) - importante(a)) || (montoR(b) - montoR(a)));
    L.push('━━━━━━━━━━', '📍 *' + z.toUpperCase() + '* (' + l.length + ' clientes · ' + pesosW(l.reduce((s, x) => s + montoR(x), 0)) + ')', '');
    l.forEach(x => L.push((importante(x) ? '🔴 ' : '▫️ ') + '*' + x.n + '*' + (x.marc ? ' (pasó a Mati)' : ''), '   Vendedor: ' + (x.vend || '—'), '   Dirección: ' + (x.dir || 'sin dirección'), '   Plazo: ' + x.dd + ' días · Adeuda: ' + pesosW(montoR(x)), ''));
  });
  return L.join('\n');
}
const pendiente = x => !x.sin && !['cobro', 'cerro'].includes(x.m.res);
function rutaZonas(){
  const z = {}; D.lista.filter(pendiente).forEach(x => { const k = zonaRuta(x.p, x.dir); (z[k] = z[k] || []).push(x); });
  return Object.keys(z).map(k => ({ k, items: ordenCercania(z[k]), sv: z[k].reduce((a, x) => a + x.sv, 0), st: z[k].reduce((a, x) => a + x.st, 0) }))
    .sort((a, b) => (a.k.startsWith('Sin') ? 1 : 0) - (b.k.startsWith('Sin') ? 1 : 0) || b.sv - a.sv);
}
function textoRuta(z, i){
  return 'MATI — Día ' + (i + 1) + ': ' + z.k + '\n' + z.items.length + ' clientes · vencido ' + pesos(z.sv) + '\n\n' + z.items.map((x, j) =>
    (j + 1) + '. ' + x.n + '\n   ' + (x.dir || 'sin dirección') + '\n   Debe ' + pesos(x.st) + ' (vencido ' + pesos(x.sv) + ') · vend. ' + (x.vend || '—') +
    (x.m.res ? '\n   Última gestión: ' + RESL[x.m.res] + (x.m.fecha ? ' ' + fdia(x.m.fecha) : '') : '') + (x.por[0] ? '\n   Por qué: ' + x.por[0] : '') + '\n   Mapa: ' + mapa(x)).join('\n\n') +
    (linksRuta(z.items).length ? '\n\nRecorrido en Maps: ' + linksRuta(z.items).join(' | ') : '');
}
const boletas = () => D.lista.filter(x => x.m.res === 'boleta');
function textoBoletas(){
  const l = boletas().filter(x => !x.m.bolOk); if (!l.length) return 'No hay boletas para buscar.';
  const pv = {}; l.forEach(x => (pv[x.vend || 'Sin vendedor'] = pv[x.vend || 'Sin vendedor'] || []).push(x));
  return 'BOLETAS PARA BUSCAR (pedidas por Mati)\n' + Object.keys(pv).sort().map(v => '\n' + v + ':\n' + pv[v].map(x => '• ' + x.n + ' · debe ' + pesos(x.st) + ' · ' + x.nc + ' comprobantes' + (x.m.boleta ? '\n   Buscar: ' + x.m.boleta : '') + (x.m.nota ? '\n   Mati: ' + x.m.nota : '')).join('\n')).join('\n');
}

function deudaHTML(x){ return x.sin ? '<div class="mt-r"><span class="g">Sin deuda en el último Excel: canceló</span></div>'
  : `<div class="mt-r"><span>Saldo <b>${pesos(x.st)}</b></span><span>Vencido <b class="v">${pesos(x.sv)}</b></span></div><div class="mt-r fuente"><span>${x.nc || 0} comprobantes</span><span>Debe hace <b>${x.dd || 0} días</b></span></div>`; }
function dijoHTML(x){
  return x.dijo && x.dijo.length ? `<div class="mt-box"><b>Lo que dijo el vendedor</b>${x.dijo.map(d => (d.f ? fdia(d.f) + ': ' : '') + esc(d.t)).join('<br>')}</div>` : '<div class="mt-box fuente">El vendedor no dejó comentarios.</div>';
}
const ROWH = (c3, c5) => `<div class="mt-row head"><div>#</div><div>Cliente</div><div class="num">Vencido</div><div class="num">Total</div><div>${c5}</div></div>`;
function dijoTxt(x){ return x.dijo && x.dijo.length ? x.dijo.map(d => (d.f ? fdia(d.f) + ': ' : '') + esc(d.t)).join(' · ') : ''; }
function filaCobrar(x, i, urg){
  const m = x.m, ev = x.ev, ultimo = (m.hist || []).slice(-1)[0];
  return `<div class="mt-row" data-card="${esc(x.k)}" data-r="${esc(x.sin ? 'cancelo' : m.res || '')}">
    <div class="rk">${i + 1}</div>
    <div class="cli"><div class="nm">${esc(x.n)}</div>
      <div class="chips"><span class="chip">${esc(urg === true ? (x.fuera ? 'Lo tiene el vendedor' : 'Lo tiene Mati') : x.tipo || 'Mati')}</span><span>${esc(x.vend || '—')}</span>${x.sin ? '' : '<span>' + x.dd + ' días · ' + (x.nc || 0) + ' comp.</span>'}${x.desde ? '<span>pasó el ' + fdia(x.desde) + '</span>' : ''}${ev ? `<span class="chip ${ev.c}">${ev.t}</span>` : ''}${x.seguir ? `<span class="chip azul">${urg === true ? 'Cobrar, decidido el ' + fdia(x.seguir) : 'Sigue con Mati'}</span>` : ''}${x.sin ? '<span class="chip ok">Canceló: sin deuda</span>' : ''}</div>
      ${x.por.length ? `<div class="ln"><b>Por qué a Mati:</b> ${x.por.map(esc).join(' · ')}</div>` : ''}
      <div class="ln"><b>Vendedor:</b> ${dijoTxt(x) || '<span class="fuente">no dejó comentarios</span>'}</div>
      ${x.comViejo ? `<div class="ln"><b>Mati antes${x.comTs ? ' (' + fdia(x.comTs) + ')' : ''}:</b> ${esc(x.comViejo)}</div>` : ''}
      <div class="ln fuente">${x.dir || x.p ? `📍 <a href="${mapa(x)}" target="_blank" rel="noopener">${esc(x.dir || 'mapa')}</a>` : 'sin dirección'}</div></div>
    <div class="num ${x.sv > 0 ? 'v' : ''}"><span class="lbl">Vencido</span>${pesos(x.sv)}</div>
    <div class="num"><span class="lbl">Total</span>${pesos(x.st)}</div>
    <div class="gest">
      <select data-f="res" aria-label="Qué pasó">${RES.map(([k, l]) => `<option value="${k}" ${k === (m.res || '') ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input type="date" data-f="fecha" aria-label="Fecha de pago" title="Fecha de pago" value="${esc(m.fecha || '')}">
      ${['cobro', 'parcial'].includes(m.res) ? `<input class="full" type="text" inputmode="numeric" data-f="monto" value="${esc(m.monto || '')}" placeholder="$ cobrado">` : ''}
      ${m.res === 'boleta' ? `<input class="full" type="text" data-f="boleta" value="${esc(m.boleta || '')}" placeholder="Qué boletas hay que buscar">` : ''}
      <input class="full" type="text" data-f="nota" value="${esc(m.nota || '')}" placeholder="Comentario (si querés)">
      <div class="full mt-gr"><span class="mt-ok">${ultimo ? 'Guardado ' + fhora(ultimo.ts) + (ultimo.por ? ' · ' + esc(ultimo.por) : '') : ''}</span></div>
      ${urg === true ? (esJefa() ? `<div class="full mt-gr">${x.seguir ? `<button class="sec mini" data-dec="" data-k="${esc(x.k)}">Volver a decidir</button>` : `<button class="mini" data-dec="mati" data-u="1" data-k="${esc(x.k)}">Cobrar urgente</button>`}<button class="sec mini" data-dec="incob" data-u="1" data-k="${esc(x.k)}">Dar de baja</button></div>` : '') : esJefa() ? `<div class="full mt-gr"><button class="mini" data-dec="incob" data-k="${esc(x.k)}">Confirmado incobrable</button><button class="sec mini" data-dec="mati" data-k="${esc(x.k)}">Seguir</button>${x.tipo === 'De incobrables' ? `<button class="sec mini" data-dec="" data-k="${esc(x.k)}">Volver a sugeridos</button>` : ''}</div>` : ''}
    </div></div>`;
}
function filaInc(x, i, conf){
  const botones = !esJefa() ? '' : conf ? `<span class="g">✔ Confirmado${x.dts ? ' el ' + fdia(x.dts) : ''}</span>${x.baja ? '' : `<button class="sec mini" data-dec="" data-k="${esc(x.k)}">Volver</button>`}`
    : `<button class="mini" data-dec="incob" data-k="${esc(x.k)}">Confirmado incobrable</button><button class="sec mini" data-dec="mati" data-k="${esc(x.k)}">Seguir con Mati</button>`;
  return `<div class="mt-row" data-r="${conf ? 'cerro' : ''}"><div class="rk">${i + 1}</div>
    <div class="cli"><div class="nm">${esc(x.n)}</div><div class="chips"><span>Cód. ${esc(x.cod)}</span><span>${esc(x.vend || '—')}</span><span>${x.dd} días</span>${x.origen === 'cob' ? '<span class="chip">Propuesto en Cobranzas</span>' : ''}${x.baja ? '<span class="chip">Dado de baja en Chess el ' + fdia(x.baja) + '</span>' : x.sin ? '<span class="chip ok">Sin deuda</span>' : ''}</div>
      <div class="ln"><b>Por qué:</b> ${x.por.map(esc).join(' · ')}</div><div class="ln"><b>Vendedor:</b> ${dijoTxt(x) || '<span class="fuente">no dejó comentarios</span>'}</div>
      ${x.comViejo ? `<div class="ln"><b>Mati antes${x.comTs ? ' (' + fdia(x.comTs) + ')' : ''}:</b> ${esc(x.comViejo)}</div>` : ''}</div>
    <div class="num ${x.sv > 0 ? 'v' : ''}"><span class="lbl">Vencido</span>${pesos(x.sv)}</div><div class="num"><span class="lbl">Total</span>${pesos(x.st)}</div>
    <div class="gest"><div class="full mt-gr">${botones}</div></div></div>`;
}
function barras(items, max){ max = max || Math.max(1, ...items.map(i => i.v)); return items.map(i => `<div class="bar"><span>${esc(i.t)}</span><span><i style="width:${Math.max(2, i.v / max * 100)}%;background:${i.c || 'var(--marca)'}"></i></span><span>${esc(i.l != null ? i.l : i.v)}</span></div>`).join(''); }
function linea(h){
  if (h.length < 2) return '<p class="fuente">El avance se arma solo con cada Excel nuevo de deuda: desde hoy queda guardada la cartera de Mati en cada corte, así el gráfico va creciendo.</p>';
  const W = 600, H = 160, P = 30, xs = h.map((_, i) => P + i * (W - 2 * P) / (h.length - 1)), mx = Math.max(...h.map(p => p.s)) || 1;
  const y = v => H - P + 10 - (v / mx) * (H - P - 10);
  const pl = k => h.map((p, i) => xs[i].toFixed(1) + ',' + y(p[k]).toFixed(1)).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto"><polyline fill="none" stroke="#14306f" stroke-width="2.5" points="${pl('s')}"/><polyline fill="none" stroke="#b42318" stroke-width="2" stroke-dasharray="5 4" points="${pl('v')}"/>
    ${h.map((p, i) => `<text x="${xs[i]}" y="${H - 4}" font-size="11" text-anchor="middle" fill="#5b6780">${fdia(p.f)}</text>`).join('')}</svg><div class="fuente">Línea azul: deuda total a cargo de Mati · punteada roja: vencida.</div>`;
}
function analisisHTML(){
  const L = D.lista, act = L.filter(x => !x.sin), hoyS = hoy(), mes = hoyS.slice(0, 7);
  const st = act.reduce((a, x) => a + x.st, 0), sv = act.reduce((a, x) => a + x.sv, 0);
  const ant = st ? Math.round(act.reduce((a, x) => a + x.st * x.dd, 0) / st) : 0;
  const d90 = act.filter(x => x.dd >= 90).reduce((a, x) => a + x.st, 0);
  const conAnt = act.filter(x => x.sAnt != null); const mov = conAnt.reduce((a, x) => a + (x.st - x.sAnt), 0);
  const prevMes = D.hist.filter(h => h.f.slice(0, 7) < mes).slice(-1)[0] || D.hist[0];
  const vMes = prevMes && prevMes.f !== D.fecha ? st - prevMes.s : null;
  const evs = L.map(x => x.ev).filter(e => e && e.k !== 'plazo' && e.k !== 'nosabe'), cumplieron = evs.filter(e => e.k === 'pago' || e.k === 'parcial').length;
  const cumpl = evs.length ? Math.round(cumplieron / evs.length * 100) : null;
  const gestS = act.filter(x => x.m.res).reduce((a, x) => a + x.st, 0);
  const cobrado = {}; L.forEach(x => { const vistos = {}; (x.m.hist || []).forEach(h => { if ((h.res === 'cobro' || h.res === 'parcial') && num(h.monto) && !vistos[h.monto + h.res]) { vistos[h.monto + h.res] = 1; cobrado[mesDe(h.ts)] = (cobrado[mesDe(h.ts)] || 0) + num(h.monto); } }); });
  const cancMes = D.cancM.filter(c => mesDe(c.fecha) === mes);
  const res = {}; L.forEach(x => { const r = x.sin ? 'cancelo' : (x.m.res || ''); res[r] = (res[r] || 0) + 1; });
  const resItems = RES.map(([k, t]) => ({ t, v: res[k] || 0, c: RESC[k] })).concat([{ t: 'Canceló (sin deuda)', v: res.cancelo || 0, c: '#16803c' }]).filter(i => i.v);
  // incobrables cerrados por mes
  const conf = D.incob.filter(x => x.dec === 'incob'), porMes = {};
  conf.forEach(x => { const m = mesDe(x.dts) || 'sin fecha'; porMes[m] = porMes[m] || { n: 0, s: 0 }; porMes[m].n++; porMes[m].s += x.st; });
  const meses = []; for (let i = 11; i >= 0; i--) { const d = new Date(+mes.slice(0, 4), +mes.slice(5) - 1 - i, 1); meses.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); }
  const desdeIdx = meses.findIndex(m => porMes[m] || cobrado[m] || D.cancM.some(c => mesDe(c.fecha) === m)); const mm = desdeIdx < 0 ? meses.slice(-3) : meses.slice(Math.min(desdeIdx, 9));
  const cancPorMes = {}; D.cancM.forEach(c => { const m = mesDe(c.fecha); cancPorMes[m] = cancPorMes[m] || { n: 0, s: 0 }; cancPorMes[m].n++; cancPorMes[m].s += Number(c.s) || 0; });
  const porVend = {}; act.forEach(x => { const v = x.vend || 'Sin vendedor'; porVend[v] = porVend[v] || { n: 0, s: 0 }; porVend[v].n++; porVend[v].s += x.st; });
  const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '') + pesosM(Math.abs(n));
  return `<h2 style="margin-top:0">Indicadores de Mati</h2>
    <div class="kpis">
      <div>Clientes a cargo<b>${act.length}</b><small>${L.length - act.length} ya cancelaron</small></div>
      <div>Deuda a cargo<b>${pesosM(st)}</b><small>vencida <span class="v">${pesosM(sv)}</span></small></div>
      <div>Variación del mes<b class="${vMes == null ? '' : vMes > 0 ? 'v' : 'okc'}">${vMes == null ? '—' : sign(vMes)}</b><small>${vMes == null ? 'se ve desde el próximo mes' : 'contra el cierre de ' + mesNom(prevMes.f)}</small></div>
      <div>Contra el corte anterior<b class="${mov > 1 ? 'v' : mov < -1 ? 'okc' : ''}">${sign(mov)}</b><small>Excel anterior de deuda</small></div>
      <div>Cumplió compromisos<b class="${cumpl == null ? '' : cumpl >= 60 ? 'okc' : 'v'}">${cumpl == null ? '—' : cumpl + '%'}</b><small>${cumpl == null ? 'todavía no venció ninguno' : cumplieron + ' de ' + evs.length}</small></div>
      <div>Cobrado este mes<b class="okc">${pesosM(cobrado[mes] || 0)}</b><small>lo que anotó Mati</small></div>
      <div>Canceladas en el mes<b class="okc">${cancMes.length}</b><small>${pesosM(cancMes.reduce((a, c) => a + (Number(c.s) || 0), 0))}</small></div>
      <div>Deuda con gestión<b>${st ? Math.round(gestS / st * 100) : 0}%</b><small>tiene resultado cargado</small></div>
      <div>Antigüedad promedio<b>${ant} días</b><small>+90 días: ${pesosM(d90)}</small></div>
    </div>
    <h2>Avance de la cartera de Mati</h2><div class="tarjeta">${linea(D.hist)}</div>
    <h2>Resultado de las gestiones</h2><div class="tarjeta">${barras(resItems)}</div>
    <h2>Incobrables cerrados por mes</h2><div class="tarjeta">
      ${barras(mm.map(m => ({ t: mesNom(m), v: (porMes[m] || {}).n || 0, l: ((porMes[m] || {}).n || 0) + ' · ' + pesosM((porMes[m] || {}).s || 0), c: '#5b3a8c' })))}
      <p class="fuente">Cuenta los que confirmaste como incobrables, en el mes en que los autorizaste. Total confirmados: ${conf.length} · ${pesosM(conf.reduce((a, x) => a + x.st, 0))}.</p></div>
    <h2>Mes a mes</h2><div class="tarjeta"><table><thead><tr><th>Mes</th><th class="n">Cobrado por Mati</th><th class="n">Clientes que cancelaron</th><th class="n">Incobrables cerrados</th></tr></thead><tbody>
      ${mm.slice().reverse().map(m => `<tr><td>${mesNom(m)}</td><td class="n">${pesosM(cobrado[m] || 0)}</td><td class="n">${(cancPorMes[m] || {}).n || 0} · ${pesosM((cancPorMes[m] || {}).s || 0)}</td><td class="n">${(porMes[m] || {}).n || 0} · ${pesosM((porMes[m] || {}).s || 0)}</td></tr>`).join('')}</tbody></table></div>
    <h2>Deuda de Mati por vendedor de origen</h2><div class="tarjeta">${barras(Object.keys(porVend).sort((a, b) => porVend[b].s - porVend[a].s).map(v => ({ t: v, v: porVend[v].s, l: porVend[v].n + ' · ' + pesosM(porVend[v].s) })))}</div>`;
}
function compromisosHTML(){
  const l = D.lista.filter(x => x.ev).sort((a, b) => a.m.fecha < b.m.fecha ? -1 : 1);
  const hoyS = hoy(), venc = l.filter(x => x.m.fecha <= hoyS || x.ev.k === 'pago'), prox = l.filter(x => !venc.includes(x));
  const fila = (x, i) => `<div class="mt-row" data-card="${esc(x.k)}"><div class="rk">${i + 1}</div>
    <div class="cli"><div class="nm">${esc(x.n)}</div><div class="chips"><span>${esc(x.vend || '—')}</span><span>Pagaba el <b>${fdia(x.m.fecha)}</b>${x.m.fComp ? ' (anotado el ' + fdia(x.m.fComp) + ')' : ''}</span><span class="chip ${x.ev.c}">${x.ev.t}</span></div>
      <div class="ln"><b>Debía ese día:</b> ${Number(x.m.vComp) > 0 || Number(x.m.sComp) > 0 ? pesos(Number(x.m.vComp) > 0 ? x.m.vComp : x.m.sComp) : 'no se anotó'}</div>
      ${x.m.nota ? `<div class="ln"><b>Mati:</b> ${esc(x.m.nota)}</div>` : ''}</div>
    <div class="num ${x.sv > 0 ? 'v' : ''}"><span class="lbl">Vencido</span>${pesos(x.sv)}</div><div class="num"><span class="lbl">Total</span>${pesos(x.st)}</div>
    <div class="gest"><textarea class="full" data-f="que" placeholder="Qué pasó (respuesta en la reunión)">${esc(x.m.que || '')}</textarea><div class="full mt-gr"><span class="mt-ok">${x.m.queTs ? 'Guardado ' + fhora(x.m.queTs) : ''}</span></div></div></div>`;
  return `<p class="fuente" style="margin-top:0">Los clientes con fecha de pago. Para la reunión, arriba están los que ya vencieron: la app compara lo que debía cuando se comprometió con lo que debe hoy, y vos anotás qué pasó.</p>
    <h2>Para preguntar en la reunión<span class="n">${venc.length}</span></h2>${venc.length ? '<div class="mt-tab">' + ROWH(0, 'Qué pasó') + venc.map(fila).join('') + '</div>' : '<div class="tarjeta fuente">Ningún compromiso venció todavía.</div>'}
    <h2>Próximos<span class="n">${prox.length}</span></h2>${prox.length ? '<div class="mt-tab">' + ROWH(0, 'Qué pasó') + prox.map(fila).join('') + '</div>' : '<div class="tarjeta fuente">No hay compromisos por vencer.</div>'}`;
}
function boletasHTML(){
  const l = boletas(), pend = l.filter(x => !x.m.bolOk), listas = l.filter(x => x.m.bolOk);
  const fila = x => `<div class="fila" data-card="${esc(x.k)}"><input type="checkbox" data-bol="1" ${x.m.bolOk ? 'checked' : ''} aria-label="Ya la encontré"><span class="txt"><b>${esc(x.n)}</b> · ${esc(x.vend || '—')} · debe ${pesos(x.st)} · ${x.nc} comprobantes${x.m.boleta ? '<br>Buscar: ' + esc(x.m.boleta) : ''}${x.m.nota ? '<br><span class="fuente">Mati: ' + esc(x.m.nota) + '</span>' : ''}</span></div>`;
  return `<p class="fuente" style="margin-top:0">Los clientes donde Mati marcó "Buscar boleta". Tildá cuando la encuentres.</p>
    <div class="tarjeta"><div class="mt-gr" style="margin-bottom:8px"><button class="sec mini" data-copiar="bol">Copiar resumen</button><span class="fuente">${pend.length} para buscar</span></div>
    ${pend.map(fila).join('') || '<p class="fuente">No hay boletas para buscar.</p>'}</div>
    ${listas.length ? `<h2>Ya encontradas<span class="n">${listas.length}</span></h2><div class="tarjeta">${listas.map(fila).join('')}</div>` : ''}`;
}
function rutaHTML(){
  const zs = rutaZonas();
  let h = `<p class="fuente" style="margin-top:0">Recorrido sugerido para Mati con los clientes que le quedan por cobrar: un día por zona, empezando por donde hay más vencido, y dentro de cada zona del que más debe al más cercano.</p>`;
  if (!zs.length) h += '<div class="tarjeta fuente">No quedan clientes pendientes.</div>';
  zs.forEach((z, i) => {
    h += `<h2>Día ${i + 1} · ${esc(z.k)}<span class="n">${z.items.length} clientes · vencido ${pesosM(z.sv)}</span></h2><div class="tarjeta">
      <div class="mt-gr" style="margin-bottom:8px"><button class="sec mini" data-copiar="ruta" data-i="${i}">Copiar hoja de ruta</button><a href="https://wa.me/?text=${encodeURIComponent(textoRuta(z, i))}" target="_blank" rel="noopener"><button class="sec mini" type="button">Mandar por WhatsApp</button></a>${linksRuta(z.items).map((u, j, a) => `<a href="${u}" target="_blank" rel="noopener"><button class="mini" type="button">Recorrido en Maps${a.length > 1 ? ' ' + (j + 1) : ''}</button></a>`).join('')}</div>
      <table><tbody>${z.items.map((x, j) => `<tr><td>${j + 1}</td><td><b>${esc(x.n)}</b><br><span class="fuente">${esc(x.dir || 'sin dirección')} · <a href="${mapa(x)}" target="_blank" rel="noopener">mapa</a></span></td><td class="n">${pesos(x.sv)}<br><span class="fuente">${x.dd} días</span></td></tr>`).join('')}</tbody></table></div>`;
  });
  const txt = textoSierras();
  h += `<details class="tarjeta" style="margin-top:16px"><summary><b>Mensaje Sierras Chicas</b> <span class="fuente">(el que mandaba el script: los de Mati y todos los que tienen vencido en la zona)</span></summary>
    <div class="mt-gr" style="margin:8px 0"><a href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener"><button class="mini" type="button">Abrir en WhatsApp</button></a><button class="sec mini" data-copiar="sierras">Copiar mensaje</button></div><pre class="msg">${esc(txt)}</pre></details>`;
  return h;
}
function textoViejas(){
  const g = (t, l) => l.length ? '\n\n' + t + '\n' + l.map((x, i) => (i + 1) + '. ' + x.n + ' · debe ' + pesosW(x.st) + ' hace ' + x.dd + ' días · vend. ' + (x.vend || '—') + (x.dijo && x.dijo[0] ? '\n   Vendedor: ' + x.dijo[0].t : '') + (x.dir ? '\n   ' + x.dir : '')).join('\n') : '';
  return 'DEUDAS DE MÁS DE ' + DIAS_URG + ' DÍAS\n' + D.viejas.length + ' clientes · ' + pesosW(D.viejas.reduce((a, x) => a + x.st, 0)) + g('Cobrar con urgencia', D.viejas.filter(x => x.seguir)) + g('Falta decidir: cobrar o dar de baja', D.viejas.filter(x => !x.seguir));
}
function viejasHTML(){
  const V = D.viejas, falta = V.filter(x => !x.seguir), cob = V.filter(x => x.seguir), S = l => l.reduce((a, x) => a + x.st, 0);
  const tabla = l => '<div class="mt-tab">' + ROWH(0, 'Decisión') + l.map((x, i) => filaCobrar(x, i, true)).join('') + '</div>';
  return `<p class="fuente" style="margin-top:0">Todos los clientes que deben hace más de ${DIAS_URG} días. Se arma sola con cada Excel de deuda. "Cobrar urgente" lo pasa a Mati; "Dar de baja" lo pasa a Incobrables. Lo que dijo cada vendedor sale de su reunión en Cobranzas.</p>
    <div class="mt-tot"><div>Clientes<b>${V.length}</b></div><div>Deben en total<b class="v">${pesos(S(V))}</b></div><div>Falta decidir<b>${falta.length}</b></div><div>Para cobrar urgente<b>${cob.length}</b></div><div>Con comentario del vendedor<b>${V.filter(x => x.dijo && x.dijo.length).length}</b></div></div>
    ${V.length ? `<div class="mt-gr" style="margin-bottom:10px"><button class="sec mini" data-copiar="viejas">Copiar lista</button><a href="https://wa.me/?text=${encodeURIComponent(textoViejas())}" target="_blank" rel="noopener"><button class="sec mini" type="button">Mandar por WhatsApp</button></a></div>` : ''}
    <h2>Falta decidir<span class="n">${falta.length} · ${pesosM(S(falta))}</span></h2>${falta.length ? tabla(falta) : '<div class="tarjeta fuente">No queda ninguno por decidir.</div>'}
    ${cob.length ? `<h2>Cobrar con urgencia<span class="n">${cob.length} · ${pesosM(S(cob))}</span></h2>${tabla(cob)}` : ''}`;
}
function render(){
  if (!RAIZ || !D) return;
  if (tab === 'verano' && !esJefa()) tab = 'cobrar';
  const pv = tab === 'verano' && RAIZ.querySelector('#mtVerano'); // se conserva al redibujar, para no perder lo que se está escribiendo
  const sug = D.incob.filter(x => x.dec !== 'incob'), conf = D.incob.filter(x => x.dec === 'incob');
  const nComp = D.lista.filter(x => x.ev && (x.m.fecha <= hoy() || x.ev.k === 'pago')).length;
  const tabs = [['cobrar', 'A cobrar', D.lista.filter(pendiente).length], ['viejas', '+' + DIAS_URG + ' días', D.viejas.length], ['comp', 'Compromisos', nComp], ['bol', 'Boletas', boletas().filter(x => !x.m.bolOk).length], ['ruta', 'Ruta', rutaZonas().length + ' días'], ['sug', 'Sugeridos', sug.length], ['inc', 'Incobrables', conf.length], ['an', 'Análisis', ''], ['temas', 'Temas', D.notas.filter(n => n.estado !== 'cerrado').length]].concat(esJefa() ? [['verano', '☀️ Plan Verano', '']] : []);
  const dias = D.fecha ? diasEntre(D.fecha, hoy()) : 0;
  let h = `<div class="mt-top"><span class="fuente">Deuda al <b>${D.fecha ? D.fecha.split('-').reverse().join('/') : '—'}</b>${dias >= 3 ? ' · <b style="color:var(--rojo)">desactualizado</b>' : ''}</span><button class="sec mini" data-reload="1">Actualizar</button></div>
    <div class="mt-tabs">${tabs.map(([k, n, c]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${n}${c !== '' ? '<small>' + c + '</small>' : ''}</button>`).join('')}</div>`;
  if (tab === 'cobrar') {
    const qq = q.toLowerCase().trim();
    const l = D.lista.filter(x => (filtro === 'todos' || (filtro === 'pend' ? pendiente(x) : filtro === 'sin' ? !x.m.res && !x.sin : !pendiente(x))) && (!qq || (x.n + ' ' + x.vend).toLowerCase().includes(qq)))
      .sort((a, b) => orden === 'n' ? String(a.n).localeCompare(String(b.n)) : orden === 'a' ? b.dd - a.dd : orden === 'f' ? String(a.m.fecha || '9').localeCompare(String(b.m.fecha || '9')) : b.sv - a.sv);
    const act = D.lista.filter(x => !x.sin), st = act.reduce((s, x) => s + x.st, 0), sv = act.reduce((s, x) => s + x.sv, 0);
    h += `<div class="mt-tot"><div>Clientes<b>${act.length}</b></div><div>Saldo total<b>${pesos(st)}</b></div><div>Vencido<b class="v">${pesos(sv)}</b></div><div>Sin gestión<b>${act.filter(x => !x.m.res).length}</b></div></div>
      <div class="mt-bar"><input id="mtQ" type="search" placeholder="Buscar cliente o vendedor" value="${esc(q)}">
      <span class="mt-seg">${[['pend', 'Pendientes'], ['sin', 'Sin gestión'], ['res', 'Resueltos'], ['todos', 'Todos']].map(([k, t]) => `<button data-filtro="${k}" class="${filtro === k ? 'on' : ''}">${t}</button>`).join('')}</span>
      <select id="mtO"><option value="v" ${orden === 'v' ? 'selected' : ''}>Mayor vencido</option><option value="a" ${orden === 'a' ? 'selected' : ''}>Más antigua</option><option value="f" ${orden === 'f' ? 'selected' : ''}>Fecha de pago</option><option value="n" ${orden === 'n' ? 'selected' : ''}>Nombre</option></select></div>
      ${l.length ? '<div class="mt-tab">' + ROWH(0, 'Gestión de Mati') + l.map((x, i) => filaCobrar(x, i)).join('') + '</div>' : '<div class="tarjeta fuente">No hay clientes para mostrar.</div>'}`;
  } else if (tab === 'verano') h += '';
  else if (tab === 'comp') h += compromisosHTML();
  else if (tab === 'viejas') h += viejasHTML();
  else if (tab === 'bol') h += boletasHTML();
  else if (tab === 'ruta') h += rutaHTML();
  else if (tab === 'an') h += analisisHTML();
  else if (tab === 'sug') {
    h += `<p class="fuente" style="margin-top:0">Los que se sugiere pasar a incobrables: la lista del script y los que propusiste desde Cobranzas con el motivo del vendedor.</p>
      <div class="mt-tot"><div>Clientes<b>${sug.length}</b></div><div>Saldo total<b class="v">${pesos(sug.reduce((s, x) => s + x.st, 0))}</b></div></div>
      ${sug.length ? '<div class="mt-tab">' + ROWH(0, 'Decisión') + sug.sort((a, b) => b.dd - a.dd).map((x, i) => filaInc(x, i, false)).join('') + '</div>' : '<div class="tarjeta fuente">No quedan clientes sugeridos.</div>'}`;
  } else if (tab === 'inc') {
    h += `<div class="mt-tot"><div>Confirmados<b>${conf.length}</b></div><div>Saldo total<b class="v">${pesos(conf.reduce((s, x) => s + x.st, 0))}</b></div></div>
      ${conf.length ? '<div class="mt-tab">' + ROWH(0, 'Decisión') + conf.sort((a, b) => String(b.dts).localeCompare(String(a.dts))).map((x, i) => filaInc(x, i, true)).join('') + '</div>' : '<div class="tarjeta fuente">Todavía no confirmaste ningún incobrable.</div>'}`;
  } else {
    h += `<div class="tarjeta"><h2 style="margin-top:0">Temas para la reunión</h2><div class="form-linea"><input id="mtCli" placeholder="Cliente (opcional)"><input id="mtTema" placeholder="Tema para la reunión"><button data-tema="1">Agregar</button></div>
      ${D.notas.map(n => `<div class="fila ${n.estado === 'cerrado' ? 'hecha' : ''}"><input type="checkbox" data-nota="${n.id}" ${n.estado === 'cerrado' ? 'checked' : ''}><span class="txt">${esc((n.cliente ? n.cliente + ': ' : '') + n.tema)}</span><span class="fuente">${esc(String(n.fecha || '').split('-').reverse().join('/'))}</span></div>`).join('') || '<p class="fuente">Todavía no hay temas.</p>'}</div>`;
  }
  RAIZ.innerHTML = h;
  if (pv) RAIZ.append(pv);
  else if (tab === 'verano') { const n = el('div', { id: 'mtVerano' }); RAIZ.append(n); verVerano(n); }
}
function toast(m){ let t = document.getElementById('mtToast'); if (!t) { t = document.createElement('div'); t.id = 'mtToast'; t.className = 'mt-toast'; document.body.appendChild(t); } t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2200); }
const deCard = n => { const c = n.closest('[data-card]'); return c ? D.lista.find(x => x.k === c.dataset.card) || D.viejas.find(x => x.k === c.dataset.card) : null; };
async function copiar(t){ try { await navigator.clipboard.writeText(t); toast('Copiado'); } catch (_) { toast('No pude copiar'); } }
async function clic(e){
  const b = e.target.closest('[data-tab],[data-reload],[data-dec],[data-copiar],[data-tema],[data-filtro]'); if (!b) return;
  if (b.dataset.reload) return cargar();
  if (b.dataset.tab) { tab = b.dataset.tab; try { localStorage.setItem('mati_tab2', tab); } catch (_) {} return render(); }
  if (b.dataset.filtro) { filtro = b.dataset.filtro; return render(); }
  if (b.dataset.copiar) { const c = b.dataset.copiar; return copiar(c === 'viejas' ? textoViejas() : c === 'bol' ? textoBoletas() : c === 'sierras' ? textoSierras() : textoRuta(rutaZonas()[+b.dataset.i], +b.dataset.i)); }
  if (b.dataset.dec !== undefined && b.dataset.k) {
    if (!esJefa()) return;
    const k = b.dataset.k, x = D.incob.find(y => y.k === k) || D.lista.find(y => y.k === k) || D.viejas.find(y => y.k === k); if (!x) return;
    const e2 = b.dataset.dec;
    if (e2 === 'incob' && !confirm(b.dataset.u ? '¿Damos de baja a ' + x.n + '? Queda como incobrable confirmado.' : '¿Confirmás ' + x.n + ' como incobrable?')) return;
    b.disabled = true;
    try { await decidir(Object.assign({ origen: 'acobrar' }, x), e2); toast(b.dataset.u ? (e2 === 'incob' ? 'Pasó a Incobrables. Falta darlo de baja en Chess.' : 'Quedó para cobrar con urgencia') : e2 === 'incob' ? 'Confirmado como incobrable' : e2 === 'mati' ? 'Sigue con Mati' : 'Listo'); await cargar(true); }
    catch (err) { b.disabled = false; toast('No se pudo guardar: ' + err.message); }
    return;
  }
  if (b.dataset.tema) {
    const tema = RAIZ.querySelector('#mtTema').value.trim(), cli = RAIZ.querySelector('#mtCli').value.trim(); if (!tema) return;
    try { chk(await sb.from('mati_notas').insert({ cliente: cli || null, tema })); await cargar(true); } catch (err) { toast('No se pudo guardar: ' + err.message); }
  }
}
async function cambio(e){
  const t = e.target;
  if (t.id === 'mtO') { orden = t.value; return render(); }
  if (t.dataset && t.dataset.nota) { try { chk(await sb.from('mati_notas').update({ estado: t.checked ? 'cerrado' : 'abierto' }).eq('id', t.dataset.nota)); await cargar(true); } catch (err) { toast('No se pudo guardar: ' + err.message); } return; }
  const x = deCard(t); if (!x) return;
  const card = t.closest('[data-card]'), s = card.querySelector('.mt-ok');
  try {
    if (s) s.textContent = 'Guardando…';
    if (t.dataset.bol) { await guardarExtra(x, { bolOk: t.checked }); toast(t.checked ? 'Boleta encontrada' : 'Vuelve a la lista'); return render(); }
    if (t.dataset.f === 'que') { await guardarExtra(x, { que: t.value.trim(), queTs: new Date().toISOString(), queP: YO }); if (s) s.textContent = 'Guardado ' + fhora(x.m.queTs); return; }
    if (!t.dataset.f) return;
    const v = t.value.trim(), cambios = { [t.dataset.f]: v };
    if (t.dataset.f === 'fecha' && v && !x.m.res) cambios.res = 'compromiso';
    await guardarGestion(x, cambios);
    if (t.dataset.f === 'res' || cambios.res) { const top = card.getBoundingClientRect().top; render(); const n = RAIZ.querySelector(`[data-card="${CSS.escape(x.k)}"]`); if (n) window.scrollBy(0, n.getBoundingClientRect().top - top); }
    else if (s) s.textContent = 'Guardado ' + fhora(new Date().toISOString()) + ' por ' + YO;
  } catch (err) { if (s) s.textContent = 'No se pudo guardar: ' + err.message; }
}
function escribe(e){
  const t = e.target;
  if (t.id === 'mtQ') { q = t.value; const pos = t.selectionStart; render(); const n = RAIZ.querySelector('#mtQ'); n.focus(); n.setSelectionRange(pos, pos); }
}
async function cargar(callado){
  if (cargando) return; cargando = true;
  if (!callado && RAIZ) RAIZ.innerHTML = '<div class="tarjeta fuente">Cargando clientes de Mati…</div>';
  try { YO = (perfil && (perfil.nombre || perfil.usuario)) || ''; D = await getDatos(); render(); }
  catch (e) { if (RAIZ) RAIZ.innerHTML = `<div class="tarjeta"><b>No pude cargar los clientes de Mati.</b><br>${esc(e.message || e)}</div>`; }
  finally { cargando = false; }
}
window.verMatiApp = function(c){
  if (!document.getElementById('mtCss')) { const st = document.createElement('style'); st.id = 'mtCss'; st.textContent = CSS; document.head.appendChild(st); }
  RAIZ = el('div', { id: 'mt' });
  RAIZ.addEventListener('click', clic); RAIZ.addEventListener('change', cambio); RAIZ.addEventListener('input', escribe);
  c.append(RAIZ);
  if (D) render();
  cargar(!!D);
};
})();
