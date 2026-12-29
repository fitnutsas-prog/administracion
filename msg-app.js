// Mensajes de Cobranza como parte de la app (antes era un Apps Script).
// Arma los mensajes del día con la deuda de la app; los "Enviado" y los clientes que agregás se guardan en la base.
(function(){
const TZ = 'America/Argentina/Cordoba';
const DIAS_ENVIOS = 21;
const TELS_BASE = { Javier: '', Vir: '', 'Andrés': '', 'Germán': '', Brenda: '', Gabi: '', 'Tomás': '', Gonzalo: '', 'Matías': '' };
let D = null, CORTE = null, SENT = {}, CARDS = {}, VICO = [], EXTRA = {}, ORIG = {}, YO = '';
let sel = null, tab = 'vend', RAIZ = null, cargando = false;
try { const t = localStorage.getItem('msgcob_tab'); if (t) tab = t; } catch (_) {}
const DOW=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'], DOWL=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const VEND=['Javier','Vir','Andrés','Germán','Brenda','Gabi','Tomás'];
const fmt=n=>'$ '+Math.round(n).toLocaleString('es-AR');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ymd=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const parse=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const addDays=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const monday=d=>addDays(d,-((d.getDay()+6)%7));
const fmtD=d=>DOW[d.getDay()]+' '+d.getDate()+'/'+(d.getMonth()+1);
const mod=(a,n)=>((a%n)+n)%n;
const TODAY=(()=>{const t=new Date();return new Date(t.getFullYear(),t.getMonth(),t.getDate())})();
const cap=s=>String(s||'').toLowerCase().replace(/(^|[\s.\-\/(])(\p{L})/gu,(m,a,b)=>a+b.toUpperCase());

/* WhatsApp: número argentino a formato internacional (549 + área + número) */
function waNum(tel){
  const first=String(tel||'').split('/')[0]; let d=first.replace(/\D/g,'');
  if(!d) return '';
  if(d.startsWith('549') && d.length===13) return d;
  if(d.startsWith('54') && d.length===12) return '549'+d.slice(2);
  if(d.startsWith('0')) d=d.slice(1);
  if(d.length===10) return '549'+d;
  if(d.length===9 && d.startsWith('15')) return '549351'+d.slice(2); // celular de Córdoba capital anotado con 15
  return '';
}
// (sin template literal: HtmlService corta las barras dobles dentro de `...`)
function waLink(tel, text){ return 'https:' + '/' + '/wa.me/' + waNum(tel) + '?text=' + encodeURIComponent(text); }

/* visitas */
function weekIdx(d,ref){return Math.round((monday(d)-monday(parse(ref)))/(7*864e5))}
function visita(ruta,d){const r=D.rutas[ruta]; if(!r||!r.dias.length||!r.dias.includes(d.getDay())) return false; if(r.ciclo===1) return true;
  const ref=(r.ciclo===3||r.vend==='Javier')?D.cfg.refJavierNorte:D.cfg.refSemana1; return mod(weekIdx(d,ref),r.ciclo)===r.slot;}
const asig=c=>D.asig[c.k]||null;
const nombre=c=>{const f=c.pts.length===1?c.pts[0].fan:''; return f && f.toUpperCase()!==c.nom.toUpperCase()?`${c.nom} (${f})`:c.nom;};

/* ---- mensajes ---- */
function msgVendedor(v, items, d){
  const sigue=x=>{const a=asig(x.c); return !a || a.sigueVend;}; const propios=items.filter(sigue), adm=items.filter(x=>!sigue(x));
  const tot=items.reduce((s,x)=>s+x.c.venc,0);
  let t=`Hola ${v}! 👋 Hoy ${DOWL[d.getDay()]} ${d.getDate()}/${d.getMonth()+1} visitás estos clientes con deuda VENCIDA. Por favor cobrar:\n`;
  for(const {c,p} of propios) t+=`\n• ${c.nom}${c.t==='CJ'&&p.fan?' – suc. '+p.fan:''}: ${fmt(c.venc)} vencido (${c.ant} días)${c.saldo-c.venc>1?' · saldo total '+fmt(c.saldo):''}`;
  if(adm.length){ t+=`\n\nEstos los está hablando administración, pero si te entregan pago recibilo:`; for(const {c,p} of adm) t+=`\n• ${c.nom}${c.t==='CJ'&&p.fan?' – suc. '+p.fan:''}: ${fmt(c.venc)} vencido`; }
  t+=`\n\nTotal vencido de tu ruta hoy: ${fmt(tot)}.\nAvisame de cada uno: cuánto cobraste, fecha de compromiso o qué te dijo. ¡Gracias!`;
  return t;
}
function msgCliente(c, a){
  const ct=(a&&a.nota||'').match(/Contacto:\s*([^\s,.;]+)/i);
  const saludo = ct ? cap(ct[1]) : c.pts.length===1 && c.pts[0].fan ? cap(c.pts[0].fan) : cap(c.nom);
  let t=`Hola ${saludo}! Te escribimos de FitNut por la cuenta corriente${ct?' de '+cap(c.nom):''}.\nAl ${CORTE.getDate()}/${CORTE.getMonth()+1} el estado es:\n`;
  t+=`\n• Saldo total: ${fmt(c.saldo)}`;
  if(c.venc>0) t+=`\n• Vencido: ${fmt(c.venc)}${c.ant>0?' (la deuda más antigua tiene '+c.ant+' días)':''}`;
  else t+=`\n• No tenés deuda vencida 👍`;
  if(c.t==='CJ' && c.pts.length>1) t+=`\n(Incluye todas tus sucursales.)`;
  t+= c.venc>0 ? `\n\n¿Nos confirmás cuándo podés regularizar lo vencido? Si ya pagaste, mandanos el comprobante así lo imputamos. ¡Gracias!` : `\n\nTe lo pasamos como recordatorio para que no se venza. Si ya pagaste, mandanos el comprobante. ¡Gracias!`;
  return t;
}
function msgManual(a){
  const m=a.manual||{};
  return `Hola ${cap(a.nom)}! Te escribimos de FitNut.\nTenemos pendiente de pago ${m.detalle||'un comprobante'} por $ ${(m.monto||0).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}.\n\n¿Nos confirmás cuándo podés abonarlo? Si ya pagaste, mandanos el comprobante así lo imputamos. ¡Gracias!`;
}
function msgGrupo(nombreGrupo, items){
  const tot=items.reduce((s,c)=>s+c.saldo,0), venc=items.reduce((s,c)=>s+c.venc,0);
  let t=`Hola ${nombreGrupo}! Te paso el estado de las cuentas que manejás al ${CORTE.getDate()}/${CORTE.getMonth()+1}:\n`;
  for(const c of items) t+=`\n• ${cap(c.nom)}: saldo ${fmt(c.saldo)}${c.venc>0?' · vencido '+fmt(c.venc)+' ('+c.ant+' días)':' · sin vencido'}`;
  t+=`\n\nTotal: ${fmt(tot)}${venc>0?' · vencido '+fmt(venc):''}.\n¿Me confirmás cuándo se regulariza lo vencido? Si ya pagaron, pasame los comprobantes. ¡Gracias!`;
  return t;
}
function msgResp(r, items){
  const conV=items.filter(x=>x.c.venc>0), sinV=items.filter(x=>x.c.venc<=0);
  let t=`Hola ${r==='Gonzalo'?'Gonza':r==='Matías'?'Mati':r}! Te paso los clientes que te toca hablar por cuenta corriente (datos al ${CORTE.getDate()}/${CORTE.getMonth()+1}):\n`;
  for(const {c,a} of conV) t+=`\n• ${c.nom}: ${fmt(c.venc)} vencido (${c.ant} días) · saldo ${fmt(c.saldo)}${a.nota?' · '+a.nota:''}`;
  if(sinV.length){ t+=`\n\nCon saldo pero sin vencido (solo seguimiento):`; for(const {c} of sinV) t+=`\n• ${c.nom}: saldo ${fmt(c.saldo)}`; }
  t+=`\n\nTotal vencido: ${fmt(conV.reduce((s,x)=>s+x.c.venc,0))}.\nAvisame de cada uno: cobrado (monto), fecha de compromiso o qué te dijeron. ¡Gracias!`;
  return t;
}

/* ---- armado por solapa ---- */
function cardsVend(d){
  const by={};
  for(const c of D.clientes){ if(c.venc<=0) continue;
    for(const p of c.pts){ if(visita(p.ruta,d)){ const v=D.rutas[p.ruta].vend; if(!VEND.includes(v)) continue; (by[v] ||= new Map()); if(!by[v].has(c.k)) by[v].set(c.k,{c,p}); } } }
  return VEND.filter(v=>by[v]).map(v=>{ const items=[...by[v].values()].sort((a,b)=>b.c.venc*(1+b.c.ant/60)-a.c.venc*(1+a.c.ant/60));
    const tot=items.reduce((s,x)=>s+x.c.venc,0);
    return {id:`v_${ymd(d)}_${v}`, to:v, tel:D.tels[v]||'', sub:`${items.length} clientes con vencido en su ruta`, amt:tot, amtL:'vencido a cobrar', tags:items.some(x=>x.c.ant>90)?[['p-bad',items.filter(x=>x.c.ant>90).length+' con más de 90 días']]:[], text:msgVendedor(v,items,d)}; });
}
function clientesDe(r){
  return Object.entries(D.asig).filter(([k,a])=>a.resp===r||(a.tambien||[]).includes(r)).map(([k,a])=>({k,a,c:D.clientes.find(c=>c.k===k)}));
}
function cardsVictoria(){
  const all=clientesDe('Victoria'); const cards=[]; const sinDeuda=[];
  const grupos={};
  for(const x of all){ const m=(x.a.nota||'').match(/^Cuenta (?:propia )?de (.+)$/i); if(m){ (grupos[m[1]] ||= []).push(x); } }
  const enGrupo=new Set(Object.values(grupos).flat().map(x=>x.k));
  for(const [g,xs] of Object.entries(grupos)){
    const con=xs.filter(x=>x.c); const titular=xs.find(x=>/propia/i.test(x.a.nota||''));
    if(!con.length){ xs.forEach(x=>sinDeuda.push(x)); continue; }
    const items=con.map(x=>x.c), venc=items.reduce((s,c)=>s+c.venc,0);
    cards.push({id:'c_grupo_'+g, to:g, tel:titular?.a.tel||'', sub:`${items.length} cuentas con saldo de ${xs.length} que maneja`, amt:venc, amtL:'vencido', saldo:items.reduce((s,c)=>s+c.saldo,0), venc, tags:[['p-mut','Grupo: '+xs.length+' cuentas']], text:msgGrupo(g.split(' ')[0],items), semanal:true});
  }
  for(const x of all){ if(enGrupo.has(x.k)) continue;
    if(!x.c && x.a.manual){ const m=x.a.manual, tags=[['p-warn','Fuera de cta. cte.']]; if(x.a.accion) tags.push(['p-warn',x.a.accion]); if(x.a.nota) tags.push(['p-mut',x.a.nota]);
      cards.push({id:'c_'+x.k, to:x.a.nom, tel:x.a.tel||'', sub:m.detalle||'Deuda cargada a mano', amt:m.monto, amtL:'a cobrar', saldo:m.monto, venc:m.monto, tags, text:msgManual(x.a), semanal:true}); continue; }
    if(!x.c){ sinDeuda.push(x); continue; }
    const c=x.c; const tel=[...new Set(c.pts.map(p=>p.tel).filter(Boolean))].join(' / ');
    const tags=[]; if(x.a.accion) tags.push(['p-warn', x.a.accion]); if(x.a.sigueVend) tags.push(['p-mut', c.vend+' también lo cobra']); if(x.a.nota) tags.push([/IR/.test(x.a.nota)?'p-warn':'p-mut', x.a.nota]); if(c.ant>90&&c.venc>0) tags.push(['p-bad',c.ant+' días']);
    cards.push({id:'c_'+c.k, to:nombre(c), tel, sub:`${c.t} ${c.cod} · vendedor ${c.vend}`, amt:c.venc, amtL:'vencido', saldo:c.saldo, venc:c.venc, tags, text:msgCliente(c,x.a), semanal:true});
  }
  cards.sort((a,b)=>(b.venc>0)-(a.venc>0) || b.venc-a.venc || b.saldo-a.saldo);
  return {cards, sinDeuda};
}
function cardResp(r, d){
  const xs=clientesDe(r).filter(x=>x.c).sort((a,b)=>b.c.venc-a.c.venc);
  const sin=clientesDe(r).filter(x=>!x.c);
  if(!xs.length) return {cards:[], sinDeuda:sin};
  const venc=xs.reduce((s,x)=>s+x.c.venc,0);
  return {cards:[{id:`r_${ymd(d)}_${r}`, to:r, tel:D.tels[r]||'', sub:`${xs.length} clientes con saldo`, amt:venc, amtL:'vencido', tags:[], text:msgResp(r,xs)}], sinDeuda:sin};
}


/* ---------------- datos (de la base de la app) ---------------- */
function chk(res){ if (res.error) throw new Error(res.error.message); return res.data; }
async function todo(tabla){
  const out = []; const N = 1000;
  for (let i = 0; ; i += N) { const d = chk(await sb.from(tabla).select('*').range(i, i + N - 1)); out.push(...d); if (d.length < N) break; }
  return out;
}
const json = (t, d) => { try { return t ? JSON.parse(t) : d; } catch (e) { return d; } };
const isoDe = f => { const p = String(f || '').split('/'); return p.length === 3 ? p[2] + '-' + p[1] + '-' + p[0] : ''; };
function cargarScript(src){ return new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No pude cargar ' + src)); document.head.appendChild(s); }); }
async function autoImportar(){
  try {
    if (!window.XLSX) await cargarScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    if (!window.COB) await cargarScript('cob-datos.js?v=109');
    await window.COB.autoImportar();
  } catch (e) { console.warn('auto', e); }
}
async function envios(){
  const lim = new Date(Date.now() - DIAS_ENVIOS * 864e5).toLocaleDateString('en-CA', { timeZone: TZ });
  const filas = await todo('msg_env');
  const viejos = filas.filter(x => x.fecha < lim).map(x => x.id);
  if (viejos.length) { try { await sb.from('msg_env').delete().in('id', viejos); } catch (e) {} }
  const out = {}; filas.filter(x => x.fecha >= lim).forEach(x => out[x.id] = { fecha: x.fecha, ts: x.ts, por: x.por || '' });
  return out;
}
async function getDatos(){
  await autoImportar();
  const [deuda, maestro, vend, conf, gest] = await Promise.all([todo('cob_deuda'), todo('cob_maestro'), todo('cob_vend'), todo('cob_config'), todo('cob_gest')]);
  const C = {}; conf.forEach(x => C[x.clave] = x.valor);
  const rutas = json(C.RUTAS, null);
  if (!rutas) throw new Error('Todavía no están cargadas las rutas de venta. Se cargan solas con el próximo Excel de clientes de Drive.');
  const vn = {}; vend.forEach(v => vn[v.k] = v.n);
  const porCod = {}, porConj = {}, telCL = {};
  maestro.forEach(x => { const m = x.m; porCod[String(m.cod)] = m; telCL[String(m.cod)] = m.tel || ''; const k = String(m.conj || '0'); if (k !== '0') (porConj[k] = porConj[k] || []).push(m); });
  const punto = m => ({ cod: m.cod, ruta: parseInt(m.ruta, 10) || 0, fan: String(m.fa || '').trim(), tel: m.tel || '', anul: false });
  const clientes = deuda.map(x => x.r).filter(r => Number(r.s) > 0).map(r => {
    const pts = r.t === 'CL' ? (porCod[String(r.c)] ? [punto(porCod[String(r.c)])] : []) : (porConj[String(r.c)] || []).map(punto);
    const s = Number(r.s) || 0, ve = Number(r.ve) || 0;
    return { k: r.id, t: r.t, cod: r.c, nom: String(r.n || '').split(/\s+/).join(' ').trim(), saldo: s, venc: Math.round(Math.max(Math.min(ve, s), 0) * 100) / 100,
      ant: Number(r.d) || 0, vend: vn[r.v] || 'Supervisor', pts };
  });
  const A = json(C.MSG_ASIG, { asig: {}, config: {} });
  const asig = {};
  Object.keys(A.asig || {}).forEach(k => {
    const x = A.asig[k];
    const a = { resp: x.resp, nota: x.nota || '', nom: x.nom || '', vend: x.vend || '', tambien: x.tambien || [], sigueVend: !!x.sigueVend, accion: x.accion || '', manual: x.manual || null };
    if (k.indexOf('CL-') === 0) a.tel = telCL[k.slice(3)] || '';
    if (x.tel && !a.tel) a.tel = x.tel;
    asig[k] = a;
  });
  // Si un cliente asignado está dentro de un conjunto (según el maestro de clientes), su deuda viene en el conjunto: lo paso al conjunto
  const conDeuda = {}; clientes.forEach(c => conDeuda[c.k] = true);
  Object.keys(asig).forEach(k => {
    if (k.indexOf('CL-') !== 0 || conDeuda[k]) return;
    const m = porCod[k.slice(3)], cj = m && String(m.conj || '0');
    if (!cj || cj === '0') return;
    const kc = 'CJ-' + cj;
    if (!conDeuda[kc] || asig[kc]) return;
    asig[kc] = Object.assign({}, asig[k], { deCliente: k });
    delete asig[k];
  });
  // Cambios que hiciste desde la app: agregados (los de "Hablar Vico") y pases entre vos, Gonzalo, Matías y el vendedor
  ORIG = {}; Object.keys(asig).forEach(k => ORIG[k] = asig[k].resp);
  EXTRA = json(C.MSG_EXTRA, {});
  Object.keys(EXTRA).forEach(k => {
    const x = EXTRA[k];
    if (!x.resp) { // agregado viejo: lo sumo a vos sin sacárselo a nadie
      if (asig[k]) { if (asig[k].resp !== 'Victoria' && (asig[k].tambien || []).indexOf('Victoria') < 0) asig[k].tambien = (asig[k].tambien || []).concat('Victoria'); asig[k].app = true; return; }
      asig[k] = { resp: 'Victoria', nota: x.nota || '', nom: x.nom || '', vend: x.vend || '', tambien: [], sigueVend: true, accion: '', manual: null,
        tel: k.indexOf('CL-') === 0 ? (telCL[k.slice(3)] || '') : '', app: true };
      return;
    }
    if (x.resp === 'Vendedor') { delete asig[k]; return; }
    const base = asig[k] || { nota: x.nota || '', nom: x.nom || '', vend: x.vend || '', tambien: [], sigueVend: true, accion: '', manual: null,
      tel: k.indexOf('CL-') === 0 ? (telCL[k.slice(3)] || '') : '' };
    const tambien = (base.tambien || []).filter(t => t !== x.resp && (x.resp === 'Victoria' || t !== 'Victoria'));
    asig[k] = Object.assign({}, base, { resp: x.resp, tambien, app: true });
  });
  const porK = {}; clientes.forEach(c => porK[c.k] = c);
  // Los que el vendedor pasó con "Hablar Vico" / "Hablar Gon" en Cobranzas entran solos, con el motivo que se anotó
  gest.filter(x => x.g && (x.g.estado === 'vico' || x.g.estado === 'gon') && porK[x.id] && !EXTRA[x.id]).forEach(x => {
    const c = porK[x.id], quien = x.g.estado === 'vico' ? 'Victoria' : 'Gonzalo', nota = 'Lo pasó ' + c.vend + (x.g.nota ? ': ' + x.g.nota : '');
    const a = asig[x.id];
    if (a) { if (a.resp !== quien && (a.tambien || []).indexOf(quien) < 0) a.tambien = (a.tambien || []).concat(quien); a.app = true; if (!a.nota) a.nota = nota; return; }
    asig[x.id] = { resp: quien, nota, nom: c.nom, vend: c.vend, tambien: [], sigueVend: true, accion: '', manual: null, tel: x.id.indexOf('CL-') === 0 ? (telCL[x.id.slice(3)] || '') : '', app: true, auto: true };
  });
  VICO = gest.filter(x => x.g && x.g.estado === 'vico' && porK[x.id]).map(x => ({ k: x.id, c: porK[x.id], g: x.g, ts: x.ts }))
    .sort((a, b) => b.c.venc - a.c.venc);
  return {
    corte: isoDe(C.FECHA_CORTE) || new Date().toLocaleDateString('en-CA', { timeZone: TZ }), archivos: [C.ULTIMO_ARCHIVO || '—', C.ULTIMO_MAESTRO || '—'], rutas, clientes,
    cfg: { refSemana1: (A.config || {}).refSemana1 || '2026-10-05', refJavierNorte: (A.config || {}).refJavierNorte || '2026-10-12' },
    asig, asigAl: A.actualizado || '', tels: Object.assign({}, TELS_BASE, json(C.MSG_TELS, {})), envios: await envios(), yo: YO
  };
}
async function guardarExtra(nuevo){
  // relee antes de guardar, por si la otra persona cambió algo
  const cur = json((chk(await sb.from('cob_config').select('valor').eq('clave', 'MSG_EXTRA').maybeSingle()) || {}).valor, {});
  nuevo(cur);
  chk(await sb.from('cob_config').upsert({ clave: 'MSG_EXTRA', valor: JSON.stringify(cur) }));
}

/* ---------------- enviado (compartido) ---------------- */
function sentInfo(card){ const s=SENT[card.id]; if(!s) return null;
  if(card.semanal){ const dias=Math.round((TODAY-parse(s.fecha))/864e5); if(dias>=7) return null; } return s; }
async function toggleSent(id, card){
  const val = sentInfo(card) ? null : {fecha:ymd(TODAY)};
  if(val) SENT[id]={...val, por:YO}; else delete SENT[id]; render();
  try {
    if (val) chk(await sb.from('msg_env').upsert({ id, fecha: val.fecha, ts: new Date().toISOString(), por: YO }));
    else chk(await sb.from('msg_env').delete().eq('id', id));
    SENT = await envios(); render();
  } catch (err) { toast('No se pudo guardar: ' + err.message); }
}
function who(s){ if(!s.por) return ''; if(YO && s.por===YO) return ' por vos'; return ' por '+s.por; }

/* ---------------- pantalla ---------------- */
const CSS = `
#mc .mc-top{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:4px 0 10px}
#mc .mc-chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;margin-bottom:10px}
#mc .mc-chip{background:#fff;color:var(--texto);border:1px solid var(--borde);font-weight:600;font-size:13px;padding:6px 10px;min-width:64px;text-align:center;line-height:1.2}
#mc .mc-chip small{display:block;font-weight:400;color:var(--suave);font-size:11px}
#mc .mc-chip.hoy{border-color:var(--acento)}
#mc .mc-chip.on{background:var(--marca);border-color:var(--marca);color:#fff}
#mc .mc-chip.on small{color:#dbe4f7}
#mc .mc-seg{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin-bottom:14px}
#mc .mc-seg button{background:#fff;color:var(--texto);border:1px solid var(--borde);text-align:left;display:grid;gap:2px;font-weight:600}
#mc .mc-seg button span{font-size:12px;font-weight:400;color:var(--suave)}
#mc .mc-seg button.on{border-color:var(--marca);box-shadow:inset 0 0 0 1px var(--marca)}
#mc .mc-seg .barra{margin:4px 0 0}
#mc .mc-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,430px),1fr));gap:12px;align-items:start}
#mc .mc-card{margin:0;padding:12px 14px;display:grid;gap:8px}
#mc .mc-card.env{border-color:var(--acento)}
#mc .mc-hd{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
#mc .mc-hd h3{margin:0;font-size:15px}
#mc .mc-tel{font-family:ui-monospace,monospace;font-size:12px;color:var(--suave)}
#mc .mc-amt{text-align:right}
#mc .mc-amt b{font-size:17px;color:var(--marca)}
#mc pre.msg{margin:0;max-height:300px;overflow:auto;font-size:13px;line-height:1.5;overflow-wrap:anywhere}
#mc .mc-ft{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#mc .mc-ft a{text-decoration:none}
#mc button.wa{background:#e7f4ec;color:var(--acento);border:1px solid var(--acento)}
#mc button.ok{background:var(--acento)}
#mc .mc-tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
#mc .etq.mal{background:#fbe4e2;color:var(--rojo)}#mc .etq.ojo{background:#fbefe6;color:var(--naranja)}#mc .etq.gris{background:#eef1f6;color:var(--suave)}
#mc .mc-vico .fila{flex-wrap:wrap}
#mc select.mini{width:auto;padding:4px 6px;font-size:13px}
#mc .mc-vico .fila .txt small{display:block;color:var(--suave)}
#mc .mc-aviso{border-left:4px solid var(--naranja)}
#mc .mc-toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:var(--texto);color:#fff;padding:8px 14px;border-radius:8px;font-size:14px;z-index:50}
`;
const ETQ = { 'p-bad': 'mal', 'p-warn': 'ojo', 'p-mut': 'gris', 'p-wa': '' };
function renderCards(cards){
  return `<div class="mc-list">${cards.map(c=>{ const s=sentInfo(c);
    return `<article class="tarjeta mc-card ${s?'env':''}"><div class="mc-hd"><div><h3>${esc(c.to)}</h3>${c.tel?`<div class="mc-tel">${esc(c.tel)}</div>`:''}<div class="fuente">${esc(c.sub)}</div>
      ${c.tags.length?`<div class="mc-tags">${c.tags.map(t=>`<span class="etq ${ETQ[t[0]]||''}">${esc(t[1])}</span>`).join('')}</div>`:''}</div>
      <div class="mc-amt"><b>${fmt(c.amt)}</b><div class="fuente">${c.amtL}${c.saldo!=null&&c.saldo!==c.amt?' · saldo '+fmt(c.saldo):''}</div></div></div>
      <pre class="msg">${esc(c.text)}</pre>
      <div class="mc-ft"><a href="${esc(waLink(c.tel,c.text))}" target="_blank" rel="noopener" title="${waNum(c.tel)?'Abre el chat con el mensaje escrito':'Sin celular cargado: WhatsApp te deja elegir el contacto'}"><button class="wa" type="button">Abrir en WhatsApp</button></a>
      <button class="sec" data-copy="${esc(c.id)}">Copiar mensaje</button>
      <button class="${s?'ok':'sec'}" data-sent="${esc(c.id)}">${s?'✓ Enviado':'Marcar enviado'}</button>
      ${s?`<span class="fuente">${fmtD(parse(s.fecha))}${who(s)}</span>`:''}
      ${c.k && esJefa() ? pasarHTML(c.k, 'Victoria') : ''}</div></article>`; }).join('')}</div>`;
}
const PERS = { Victoria: 'mí', 'Gonzalo': 'Gonzalo', 'Matías': 'Matías' };
function quienEra(k){ const o = ORIG[k]; return o ? (o === 'Victoria' ? 'vos' : o) : 'el vendedor'; }
function pasarHTML(k, actual){
  const a = D.asig[k], c = D.clientes.find(x => x.k === k);
  const vend = (c && c.vend) || (a && a.vend) || 'el vendedor';
  const ops = ['Victoria', 'Gonzalo', 'Matías'].filter(r => r !== actual).map(r => `<option value="${r}">${r === 'Victoria' ? 'Pasármelo a mí' : 'Pasar a ' + r}</option>`).join('')
    + `<option value="Vendedor">Dejárselo a ${esc(vend)}</option>`;
  return `<select class="mini" data-pasar="${esc(k)}" data-de="${esc(actual)}" title="Cambiar quién habla a este cliente"><option value="">Pasar a…</option>${ops}</select>`
    + (EXTRA[k] ? `<button class="sec mini" data-quitar="${esc(k)}">Volver a ${esc(quienEra(k))}</button>` : '');
}
function asignadosHTML(r){
  if (!esJefa()) return '';
  const xs = clientesDe(r).filter(x => x.a.resp === r && !x.a.manual).sort((a, b) => ((b.c && b.c.venc) || 0) - ((a.c && a.c.venc) || 0));
  if (!xs.length) return '';
  return `<details class="tarjeta mc-vico" open style="margin-top:12px"><summary><b>Clientes de ${esc(r)}</b> (${xs.length}) · podés pasártelos a vos o a otro</summary>
    ${xs.map(x => `<div class="fila"><span class="txt"><b>${esc(x.c ? nombre(x.c) : x.a.nom)}</b>${x.c ? ' · ' + esc(x.c.vend) : ''}<small>${x.c ? fmt(x.c.venc) + ' vencido · saldo ' + fmt(x.c.saldo) : 'Sin deuda en este corte'}${x.a.nota ? ' · ' + esc(x.a.nota) : ''}</small></span>
      <span>${pasarHTML(x.k, r)}</span></div>`).join('')}</details>`;
}
function cambiosHTML(){
  if (!esJefa()) return '';
  const ks = Object.keys(EXTRA).filter(k => EXTRA[k].resp && EXTRA[k].resp !== 'Victoria');
  if (!ks.length) return '';
  return `<details class="tarjeta mc-vico" style="margin-top:12px"><summary><b>Los que pasaste a otros</b> (${ks.length})</summary>
    ${ks.map(k => { const x = EXTRA[k], c = D.clientes.find(y => y.k === k); const a = x.resp === 'Vendedor' ? (x.vend || (c && c.vend) || 'el vendedor') : x.resp;
      return `<div class="fila"><span class="txt"><b>${esc(c ? nombre(c) : x.nom || k)}</b> → ${esc(a)}<small>${x.desde ? 'desde ' + fmtD(parse(x.desde)) : ''}${c ? ' · ' + fmt(c.venc) + ' vencido' : ''}</small></span>
      <button class="sec mini" data-quitar="${esc(k)}">Volver a ${esc(quienEra(k))}</button></div>`; }).join('')}</details>`;
}
function vicoHTML(){
  const mios = k => { const a = D.asig[k]; return a && (a.resp === 'Victoria' || (a.tambien || []).indexOf('Victoria') >= 0); };
  const pend = VICO.filter(x => !mios(x.k));
  if (!pend.length) return '';
  return `<div class="tarjeta mc-vico"><h2 style="margin-top:0">Los vendedores te pasaron estos clientes</h2>
    <p class="fuente" style="margin-top:0">Tienen el comentario “Hablar Vico” en Cobranzas. ${esJefa() ? 'Agregalos a tus clientes para mandarles el mensaje.' : ''}</p>
    ${pend.map(x => `<div class="fila"><span class="txt"><b>${esc(nombre(x.c))}</b> · ${esc(x.c.vend)}<small>${fmt(x.c.venc)} vencido${x.c.ant ? ' (' + x.c.ant + ' días)' : ''} · saldo ${fmt(x.c.saldo)}${x.g.nota ? ' · ' + esc(x.g.nota) : ''}</small></span>
      ${esJefa() ? `<button class="mini" data-agregar="${esc(x.k)}">Agregar a mis clientes</button>` : ''}</div>`).join('')}</div>`;
}
function render(){
  if (!RAIZ || !D) return;
  let h=''; const m=monday(TODAY);
  for(let i=0;i<14;i++){ const x=addDays(m,i); if(x.getDay()===0) continue; const on=ymd(x)===ymd(sel);
    h+=`<button class="mc-chip ${ymd(x)===ymd(TODAY)?'hoy':''} ${on?'on':''}" data-day="${ymd(x)}">${DOW[x.getDay()]}<small>${x.getDate()}/${x.getMonth()+1}${ymd(x)===ymd(TODAY)?' · hoy':''}</small></button>`; }
  const V=cardsVend(sel), Vi=cardsVictoria(), G=cardResp('Gonzalo',sel), M=cardResp('Matías',sel);
  Vi.cards.forEach(c => { const k = c.id.slice(2); if (D.asig[k] && !/^grupo_/.test(k)) c.k = k; });
  const sets={vend:V, vic:Vi.cards, gon:G.cards, mat:M.cards};
  CARDS={}; Object.values(sets).flat().forEach(c=>CARDS[c.id]=c);
  const cnt=k=>{ const cs=sets[k]; const n=cs.filter(c=>sentInfo(c)).length; return {n, t:cs.length}; };
  const nVico = VICO.filter(x => { const a = D.asig[x.k]; return !(a && (a.resp === 'Victoria' || (a.tambien || []).indexOf('Victoria') >= 0)); }).length;
  const segs=[['vend','Vendedores','ruta del día'],['vic','Mis clientes', nVico ? nVico + ' para agregar' : 'para mandar yo'],['gon','Gonzalo',''],['mat','Matías','']];
  let html=`<div class="mc-top"><span class="fuente">Deuda al <b>${fmtD(CORTE)}</b>${D.asigAl?' · asignaciones al '+fmtD(parse(D.asigAl)):''}</span><button class="sec mini" data-reload="1">Actualizar</button></div>
    <div class="mc-chips">${h}</div>
    <div class="mc-seg">${segs.map(([k,l,s])=>{ const c=cnt(k); return `<button data-tab="${k}" class="${tab===k?'on':''}">${l}<span>${c.n} de ${c.t} enviados${s?' · '+s:''}</span><div class="barra"><div style="width:${c.t?100*c.n/c.t:0}%"></div></div></button>`; }).join('')}</div>`;
  const viejo = Math.round((TODAY-CORTE)/864e5);
  if(viejo>=2) html+=`<div class="tarjeta mc-aviso"><b>Ojo:</b> la deuda es del ${fmtD(CORTE)} (hace ${viejo} días). Todavía no llegó el Excel por prioridad de hoy a la carpeta de Drive.</div>`;
  if(tab==='vend'){
    html+=`<h2>Mensajes a vendedores · ${DOWL[sel.getDay()]} ${sel.getDate()}/${sel.getMonth()+1}</h2><p class="fuente" style="margin-top:-4px">Clientes con deuda vencida que visita cada vendedor ese día</p>`+(V.length?renderCards(V):`<div class="tarjeta fuente">Ningún vendedor visita clientes con deuda vencida este día.</div>`);
  } else if(tab==='vic'){
    const pend=Vi.cards.filter(c=>!sentInfo(c));
    html+=vicoHTML()+`<h2>Clientes que hablo yo</h2><p class="fuente" style="margin-top:-4px">${Vi.cards.length} mensajes · ${pend.length} pendientes esta semana. Cada mensaje va directo al cliente. Al marcarlo enviado queda tildado por 7 días; después vuelve a aparecer como pendiente. Las cuentas de Pablo del Río van en un solo mensaje para él.</p>`
      +renderCards(Vi.cards)
      +(Vi.sinDeuda.length?`<details class="tarjeta" style="margin-top:12px"><summary>${Vi.sinDeuda.length} clientes de la lista sin deuda en este corte</summary>${esJefa()?Vi.sinDeuda.map(x=>`<div class="fila"><span class="txt">${esc(x.a.nom)}</span><span>${pasarHTML(x.k,'Victoria')}</span></div>`).join(''):`<p class="fuente">${Vi.sinDeuda.map(x=>esc(x.a.nom)).join(' · ')}</p>`}</details>`:'')+cambiosHTML();
  } else {
    const R = tab==='gon'?G:M, nm = tab==='gon'?'Gonzalo':'Matías';
    html+=`<h2>Mensaje para ${nm}</h2><p class="fuente" style="margin-top:-4px">Lista de clientes que tiene que hablar, con vencido y notas</p>`
      +(R.cards.length?renderCards(R.cards):`<div class="tarjeta fuente">${nm} no tiene clientes con saldo en este corte.</div>`)
      +(R.sinDeuda.length&&!esJefa()?`<details class="tarjeta" open style="margin-top:12px"><summary>${R.sinDeuda.length} clientes asignados sin deuda en este corte</summary><p class="fuente">${R.sinDeuda.map(x=>esc(x.a.nom)+(x.a.nota?' ('+esc(x.a.nota)+')':'')).join(' · ')}</p></details>`:'')+asignadosHTML(nm);
  }
  html+=`<p class="fuente" style="margin-top:20px">Archivos: ${D.archivos.map(esc).join(' · ')}</p>`;
  RAIZ.innerHTML=html;
}
function toast(m){ let t=document.getElementById('mcToast'); if(!t){ t=document.createElement('div'); t.id='mcToast'; t.className='mc-toast'; document.body.appendChild(t); } t.textContent=m; t.hidden=false; clearTimeout(toast.t); toast.t=setTimeout(()=>t.hidden=true,2200); }
async function clic(e){
  const b=e.target.closest('[data-day],[data-tab],[data-copy],[data-sent],[data-reload],[data-agregar],[data-quitar]'); if(!b) return;
  if(b.dataset.reload){ cargar(); return; }
  if(b.dataset.day){ sel=parse(b.dataset.day); render(); }
  else if(b.dataset.tab){ tab=b.dataset.tab; try{localStorage.setItem('msgcob_tab',tab)}catch(_){} render(); }
  else if(b.dataset.copy){ const c=CARDS[b.dataset.copy];
    try{ await navigator.clipboard.writeText(c.text); toast('Mensaje copiado'); }
    catch(_){ const p=b.closest('.mc-card').querySelector('pre'); const r=document.createRange(); r.selectNodeContents(p); const s=getSelection(); s.removeAllRanges(); s.addRange(r); toast('Texto seleccionado: Ctrl+C para copiar'); } }
  else if(b.dataset.sent){ toggleSent(b.dataset.sent, CARDS[b.dataset.sent]); }
  else if(b.dataset.agregar && esJefa()){
    const x = VICO.find(v => v.k === b.dataset.agregar); if (!x) return;
    b.disabled = true;
    try {
      await guardarExtra(cur => { cur[x.k] = { nom: x.c.nom, vend: x.c.vend, nota: 'Lo pasó ' + x.c.vend + (x.g.nota ? ': ' + x.g.nota : ''), desde: ymd(TODAY), por: YO }; });
      toast('Agregado a tus clientes'); await cargar(true);
    } catch (err) { b.disabled = false; toast('No se pudo guardar: ' + err.message); }
  }
  else if(b.dataset.quitar && esJefa()){
    b.disabled = true;
    try { await guardarExtra(cur => { delete cur[b.dataset.quitar]; }); toast('Listo, quedó como estaba'); await cargar(true); }
    catch (err) { b.disabled = false; toast('No se pudo guardar: ' + err.message); }
  }
}
async function cambio(e){
  const s = e.target.closest('select[data-pasar]'); if (!s || !s.value || !esJefa()) return;
  const k = s.dataset.pasar, a = s.value, c = D.clientes.find(x => x.k === k), base = D.asig[k] || {};
  const destino = a === 'Vendedor' ? 'a ' + ((c && c.vend) || base.vend || 'el vendedor') : a === 'Victoria' ? 'a vos' : 'a ' + a;
  s.disabled = true;
  try {
    await guardarExtra(cur => {
      const vuelve = (a === 'Vendedor' && !ORIG[k]) || ORIG[k] === a;
      if (vuelve) delete cur[k];
      else cur[k] = { resp: a, nom: (c && c.nom) || base.nom || '', vend: (c && c.vend) || base.vend || '', nota: base.nota || '', desde: ymd(TODAY), por: YO };
    });
    toast('Pasado ' + destino); await cargar(true);
  } catch (err) { s.disabled = false; toast('No se pudo guardar: ' + err.message); }
}
async function cargar(callado){
  if (cargando) return; cargando = true;
  if (!callado && RAIZ) RAIZ.innerHTML = '<div class="tarjeta fuente">Armando los mensajes del día…</div>';
  try {
    YO = (perfil && (perfil.nombre || perfil.usuario)) || '';
    const d = await getDatos();
    D = d; CORTE = parse(d.corte); SENT = d.envios || {};
    render();
  } catch (e) { if (RAIZ) RAIZ.innerHTML = `<div class="tarjeta"><b>No pude armar los mensajes.</b><br>${esc(e.message || e)}</div>`; }
  finally { cargando = false; }
}
window.verMensajesApp = function(c){
  if (!document.getElementById('mcCss')) { const st = document.createElement('style'); st.id = 'mcCss'; st.textContent = CSS; document.head.appendChild(st); }
  if (!sel) sel = TODAY.getDay()===0?addDays(TODAY,1):TODAY;
  RAIZ = el('div', { id: 'mc' }); RAIZ.addEventListener('click', clic); RAIZ.addEventListener('change', cambio);
  c.append(RAIZ);
  if (D) render();
  cargar(!!D);
};
})();
