
// Misma lógica que el script Cobranzas por Vendedor; ahora guarda en la base de la app (cob-datos.js)
const VISTA = '', TAB_INICIAL = '';
let DATA = BOOT.data, G = BOOT.G, R = BOOT.R, M = BOOT.M, VERSION = BOOT.version;
const USER = BOOT.user, ROLE = USER.rol, ADMIN = ROLE === 'admin';
const VC = {}; BOOT.vend.forEach(v => VC[v.k] = v.c);
VC.MATI = ['#5B3A8C','#E7DFF2']; VC.RESP = ['#16233D','#DFE3EA']; VC.INCOB = ['#7A2E22','#F3E0DA']; VC.SEG = ['#2F7A6D','#DCEEE9']; VC.REP = ['#16233D','#DFE3EA'];
if (!VC.SUPERVISOR) VC.SUPERVISOR = ['#3B4A63','#DFE3EA'];
const VEND = BOOT.vend.map(v => ({k: v.k, n: v.n}));
const EST = [
  ['', 'Comentario…'],['gestionar','Gestionar (vendedor)'],['ir_mati','Ir Mati'],['es_mati','Es de Mati'],
  ['vico','Hablar Vico'],['gon','Hablar Gon'],['boleta','Buscar boleta'],['cerro','Cerró'],['pago','Ya pagó']];
const ESTL = Object.fromEntries(EST);
let byId = Object.fromEntries(DATA.map(r=>[r.id,r]));
const vName = k => (VEND.find(v=>v.k===k)||{n:k}).n;
const vc = k => VC[k] || VC.SUPERVISOR;
const TODAY = BOOT.hoy;
const fmt = n => '$ ' + Math.round(n).toLocaleString('es-AR');
const DIAS = ['dom','lun','mar','mié','jue','vie','sáb'];
const fdate = s => { if(!s) return 'sin fecha'; const [y,m,d]=s.split('-').map(Number); const dt=new Date(y,m-1,d); return `${DIAS[dt.getDay()]} ${String(d).padStart(2,'0')}/${String(m).padStart(2,'0')}`; };
const fshort = s => { if(!s) return '—'; const [y,m,d]=s.split('-'); return `${d}/${m}/${y.slice(2)}`; };
const isLate = g => g && g.fecha && g.fecha < TODAY && g.estado!=='pago' && g.estado!=='cerro';
const esc = s => String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));


let mFilt = 'pend';
const MRES = [['','Pendiente'],['cobro','Cobró todo'],['parcial','Cobró una parte'],['compromiso','Compromiso de pago'],['noestaba','No estaba / cerrado'],['nopaga','No quiere pagar'],['cerro','Cerró el negocio'],['boleta','Falta boleta']];
const MRESL = Object.fromEntries(MRES);


const V = {open:false, text:'', items:null, busy:false, err:''};
let rFilt = 'pend', rVend = '';
const canWrite = ROLE === 'admin' || ROLE === 'vendedor';      // comentarios / fechas / notas
const canMati = ROLE === 'admin' || ROLE === 'mati';           // resultados de visitas
let tab = 'ANDRES', sortBy = 'total', q = '', vFilt = 'todos', sVend = '';
let CANC = BOOT.canc || [];
const TABS = ADMIN ? [{k:'SEG',n:'Seguimiento'},{k:'REP',n:'Reporte'}].concat(VEND, [{k:'MATI',n:'Matías'},{k:'INCOB',n:'Incobrables'},{k:'RESP',n:'Respuestas'}]) : ROLE==='vendedor' ? VEND.filter(v=>v.k===USER.vendedor) : [{k:'MATI',n:'Matías'}];
const INC_DAYS = BOOT.incDays, RISK_DAYS = BOOT.riskDays, VIEJA_DAYS = BOOT.viejaDays, NUEVA_DAYS = BOOT.nuevaDays;
const isIncob = r => { const g = G[r.id]||{}; return g.incob==='si' || (g.incob!=='no' && r.d>=INC_DAYS); };
const isRisk = r => !isIncob(r) && r.d>=RISK_DAYS;


// ---------- Novedades y seguimiento de compromisos ----------
const diasEntre = (a,b) => Math.round((Date.parse(b) - Date.parse(a))/864e5);
const isNueva = r => !!r.alta && diasEntre(r.alta, TODAY) < NUEVA_DAYS;          // apareció con deuda en los últimos días
const delta = r => r.sAnt==null || isNueva(r) && r.sAnt===0 ? 0 : r.s - r.sAnt;  // cambio de saldo contra el corte anterior
const subio = r => delta(r) > 1;
const isVieja = r => r.d >= VIEJA_DAYS;
const comprometida = r => (G[r.id]||{}).estado==='gestionar';
const viejaComp = r => isVieja(r) && comprometida(r);
// evalúa el compromiso del vendedor comparando lo que debía cuando se comprometió con lo que debe hoy
function evalComp(r){
  const g = G[r.id]||{}; if (g.estado!=='gestionar') return null;
  const base = g.vComp>0 ? g.vComp : g.sComp, ahora = g.vComp>0 ? r.ve : r.s;
  const pagado = base>0 ? Math.max(0, base-ahora) : 0, pct = base>0 ? pagado/base : 0;
  const tarde = g.fecha && g.fecha < TODAY;
  if (base>0 && pct>=0.9) return {k:'pago', t:'Pagó', q:'Pagó lo comprometido: pasarlo a "Ya pagó" y verificar que esté conciliado.', pagado};
  if (pct>=0.1) return {k:'parcial', t:`Pagó ${Math.round(pct*100)}%`, q: tarde ? 'Pagó una parte y ya pasó la fecha: pedir fecha para el resto.' : 'Pagó una parte: confirmar cuándo paga el resto.', pagado};
  if (!g.fecha) return {k:'sinfecha', t:'Sin fecha', q:'Comprometido sin fecha: pedirle al vendedor una fecha de pago concreta.', pagado};
  if (tarde){ const n=(g.incumple||0)+1; return {k:'nocumplio', t: n>1?`No cumplió (${n}ª vez)`:'No cumplió', q: n>1 ? 'Ya falló más de una vez: mandar a Mati o hablar con Gon.' : 'Pasó la fecha y no pagó: reclamar al vendedor y pedir nueva fecha. Si vuelve a fallar, Mati.', pagado}; }
  const dd = diasEntre(TODAY, g.fecha);
  return {k:'plazo', t: dd===0 ? 'Vence hoy' : `Vence en ${dd} día${dd===1?'':'s'}`, q:'En plazo: controlar el día de la fecha.', pagado};
}
const EVAL_ORDEN = [
  {k:'nocumplio', t:'No cumplieron', c:'var(--red)'}, {k:'sinfecha', t:'Comprometidos sin fecha', c:'var(--bol)'},
  {k:'parcial', t:'Pagaron una parte', c:'var(--sup)'}, {k:'plazo', t:'En plazo', c:'var(--gest)'}, {k:'pago', t:'Cumplieron (pagaron)', c:'var(--ok)'}];
const FILTROS = [
  {k:'todos', t:'Todos', f:()=>true},
  {k:'nuevas', t:'Deuda nueva', f:isNueva},
  {k:'subio', t:'Subió la deuda', f:r=>subio(r) && !isNueva(r)},
  {k:'viejas', t:'Viejas comprometidas', f:viejaComp},
  {k:'evaluar', t:'Para evaluar', f:r=>{ const e=evalComp(r); return e && e.k!=='plazo'; }}];


// pestaña inicial: ?vendedor=X, la última usada, o la primera
try { const t = localStorage.getItem('cob_tab'); if (t && TABS.some(v=>v.k===t)) tab = t; } catch(e){}
if (TAB_INICIAL && TABS.some(v=>v.k===TAB_INICIAL)) tab = TAB_INICIAL;
if (!TABS.some(v=>v.k===tab)) tab = TABS[0].k;


const MATI_MODE = VISTA === 'mati' || ROLE === 'mati';
const VENDOR_MODE = ROLE === 'vendedor';
if (MATI_MODE) {
  tab = 'MATI';
  document.documentElement.classList.add('mati-mode');
  document.querySelector('header.top h1').textContent = 'Cobranza de Matías';
}
if (VENDOR_MODE) {
  document.documentElement.classList.add('vendor-mode');
  document.querySelector('header.top h1').textContent = 'Cobranzas · ' + vName(USER.vendedor);
}
document.getElementById('fechaCorte').textContent = BOOT.fecha || 'sin importar';
if (MATI_MODE) { const mt = document.querySelector('header.top .meta'); mt.innerHTML = mt.innerHTML.replace(/·\s*ordenado de mayor a menor deuda/, '· tus clientes para visitar'); }
function headerInfo(){
  document.getElementById('whoAmI').innerHTML = (ADMIN ? `<button class="btn ghost" id="btnMaestro" title="Elegí el Excel del maestro de clientes (plantillaClientesAR): direcciones, teléfonos y vendedor de los conjuntos">Cargar maestro</button><button class="btn upd" id="btnImport" title="Elegí el Excel por_prioridad más nuevo y se actualiza la deuda">↻ Importar Excel de deuda</button><input type="file" id="fileDeuda" accept=".xlsx,.xls" hidden><input type="file" id="fileMaestro" accept=".xlsx,.xls" hidden>` : '') +
    `<span class="upd-info">${esc(USER.nombre || USER.email || '')}${BOOT.importado ? ' · actualizado ' + esc(BOOT.importado) : ''}${ADMIN && BOOT.archivo ? '<br>' + esc(BOOT.archivo) : ''}</span>`;
}
headerInfo();


const tabsEl = document.getElementById('tabs'), view = document.getElementById('view'), saveEl = document.getElementById('saveState');
function setSave(t, err){ saveEl.textContent = t; saveEl.classList.toggle('err', !!err); }
function toast(t){ const el=document.getElementById('toast'); el.textContent=t; el.hidden=false; clearTimeout(toast._t); toast._t=setTimeout(()=>{el.hidden=true},4000); }


// google.script.run como promesa
function api(fn, ...args){ return COB[fn](...args); }


function renderTabs(){
  if (MATI_MODE || VENDOR_MODE) { tabsEl.hidden = true; return; }
  tabsEl.innerHTML = TABS.map(v=>{
    const n = v.k==='REP' ? VEND.length : v.k==='SEG' ? DATA.filter(r=>!isIncob(r) && (evalComp(r)||{}).k==='nocumplio').length : v.k==='MATI' ? matiClients().filter(x=>!['cobro','cerro'].includes((M[x.r.id]||{}).res)).length : v.k==='RESP' ? R.filter(x=>!x.gestionada).length : v.k==='INCOB' ? DATA.filter(isIncob).length : DATA.filter(r=>r.v===v.k && !isIncob(r)).length;
    return `<button role="tab" aria-selected="${v.k===tab}" data-t="${v.k}" style="background:${vc(v.k)[0]}">${v.n}<small>${n}</small></button>`;
  }).join('');
}
tabsEl.addEventListener('click', e=>{
  const b = e.target.closest('button[data-t]'); if(!b) return;
  tab = b.dataset.t; Object.assign(V,{open:false,text:'',items:null,err:''}); try{localStorage.setItem('cob_tab',tab)}catch(e){}
  renderTabs(); render(); window.scrollTo({top:0});
});


const tabClients = () => tab==='INCOB' ? DATA.filter(isIncob) : DATA.filter(r=>r.v===tab && !isIncob(r));
function clients(){
  let rs = tabClients();
  const f = tab!=='INCOB' && FILTROS.find(x=>x.k===vFilt);
  if (f) rs = rs.filter(f.f);
  if (q) { const s=q.toLowerCase(); rs = rs.filter(r=>r.n.toLowerCase().includes(s) || String(r.c).includes(s)); }
  if (vFilt==='viejas' && tab!=='INCOB') return rs.sort((a,b)=>b.d-a.d);          // las más viejas primero
  if (vFilt==='subio' && tab!=='INCOB') return rs.sort((a,b)=>delta(b)-delta(a));
  return rs.sort((a,b)=> sortBy==='total' ? b.s-a.s : b.ve-a.ve);
}
// marcas de novedad / antigüedad que van debajo del nombre
function novTags(r){
  let h = '';
  if (isNueva(r)) h += `<span class="tag nueva" title="Apareció con deuda el ${fshort(r.alta)}">NUEVA ${fshort(r.alta).slice(0,5)}</span>`;
  else { const dl = delta(r);
    if (dl > 1) h += `<span class="tag subio" title="Saldo al ${fshort(r.fAnt)}: ${fmt(r.sAnt)}">+${fmt(dl)} desde ${fshort(r.fAnt).slice(0,5)}</span>`;
    else if (dl < -1) h += `<span class="tag bajo" title="Saldo al ${fshort(r.fAnt)}: ${fmt(r.sAnt)}">−${fmt(-dl)} cobrado</span>`; }
  if (isVieja(r)) h += `<span class="tag vieja" title="Deuda de ${r.d} días">${comprometida(r) ? 'VIEJA · COMPROMETIDA' : 'VIEJA'}</span>`;
  return h;
}
function evalLine(r){
  const e = evalComp(r);
  if (e) return `<div class="ev ev-${e.k}"><b>${e.t}</b>${e.pagado>1?` · pagó ${fmt(e.pagado)}`:''} — ${e.q}</div>`;
  if (isVieja(r) && !(G[r.id]||{}).estado) return `<div class="ev ev-sinfecha"><b>Vieja sin definir</b> — Definir: gestionar con fecha, mandar a Mati o pasar a incobrables.</div>`;
  return '';
}


function lastResp(id){
  const x = R.filter(y=>y.clienteId===id).sort((a,b)=>b.ts.localeCompare(a.ts))[0];
  if (!x) return '';
  return `<div class="lr"><b>Respuesta ${fshort(x.ts.slice(0,10))}:</b> ${esc(x.resumen||'')}${x.gestionada?'':' <span class="pend">pendiente</span>'}</div>`;
}
function rowHTML(r,i){
  const g = G[r.id]||{};
  const incBtn = ADMIN ? (tab==='INCOB'?`<button class="mini" data-inc="no" data-id="${r.id}">Devolver a ${vName(r.v)}</button>`:`<button class="mini" data-inc="si" data-id="${r.id}">Pasar a incobrables</button>`) : '';
  return `<div class="row" data-id="${r.id}" data-e="${g.estado||''}">
    <div class="rk">${i+1}</div>
    <div class="cli"><div class="nm">${esc(r.n)}</div>
      <div class="sub">${novTags(r)}${r.t==='CJ'?'<span class="tag">CONJUNTO</span>':''}${tab==='INCOB'?`<span class="vchip" style="background:${vc(r.v)[0]}">${vName(r.v)}</span>`:''}${isRisk(r)?'<span class="tag risk">RIESGO</span>':''}<span>cód ${r.c}</span><span>${r.k} comp.</span><span>${r.d} días</span><span>últ. gestión ${fshort(r.ug)}</span>${r.pc>0?`<span>pend. conciliar ${fmt(r.pc)}</span>`:''}${r.sc&&tab==='INCOB'?`<span>${esc(r.sc.toLowerCase())}</span>`:''}${incBtn}</div>${tab==='INCOB'?'':evalLine(r)}${lastResp(r.id)}</div>
    <div class="num ${r.ve>0?'due':'zero'}"><span class="lbl">Vencido</span>${fmt(r.ve)}</div>
    <div class="num tot"><span class="lbl">Total</span>${fmt(r.s)}</div>
    <div class="gest">
      <select id="e-${r.id}" aria-label="Comentario ${esc(r.n)}" ${canWrite?'':'disabled'}>${EST.map(([k,l])=>`<option value="${k}" ${k===(g.estado||'')?'selected':''}>${l}</option>`).join('')}</select>
      <input type="date" id="f-${r.id}" aria-label="Fecha de compromiso" value="${g.fecha||''}" class="${isLate(g)?'late':''}" ${canWrite?'':'disabled'}>
      <input type="text" class="nota" id="n-${r.id}" placeholder="Nota (opcional)" value="${esc(g.nota||'')}" ${canWrite?'':'disabled'}>
    </div></div>`;
}


function summaryHTML(){
  const all = tab==='INCOB' ? DATA.filter(isIncob) : DATA.filter(r=>r.v===tab && !isIncob(r));
  const tot = all.reduce((a,r)=>a+r.s,0), ven = all.reduce((a,r)=>a+r.ve,0);
  const com = all.filter(r=>(G[r.id]||{}).estado).length;
  const gest = all.filter(r=>(G[r.id]||{}).estado==='gestionar');
  return `<div class="summary">
    <div><span class="k">Clientes</span><span class="v">${all.length}</span></div>
    <div><span class="k">Deuda total</span><span class="v">${fmt(tot)}</span></div>
    <div><span class="k">Deuda vencida</span><span class="v due">${fmt(ven)}</span></div>
    <div><span class="k">Con comentario</span><span class="v">${com}/${all.length}</span></div>
    <div><span class="k">A gestionar</span><span class="v">${gest.length} · ${fmt(gest.reduce((a,r)=>a+r.ve,0))}</span></div>
    ${tab==='INCOB'?'':`<div><span class="k">Deuda nueva</span><span class="v">${all.filter(isNueva).length} · ${fmt(all.filter(isNueva).reduce((a,r)=>a+r.s,0))}</span></div>
    <div><span class="k">Viejas comprometidas</span><span class="v">${all.filter(viejaComp).length} · ${fmt(all.filter(viejaComp).reduce((a,r)=>a+r.ve,0))}</span></div>
    <div><span class="k">No cumplieron</span><span class="v due">${all.filter(r=>(evalComp(r)||{}).k==='nocumplio').length}</span></div>`}
  </div>`;
}


function filtrosHTML(){
  if (tab==='INCOB') return '';
  const base = tabClients();
  return `<div class="tools"><span class="seg wrap" role="group" aria-label="Mostrar">${FILTROS.map(f=>`<button data-vf="${f.k}" aria-pressed="${vFilt===f.k}">${f.t} <small>${base.filter(f.f).length}</small></button>`).join('')}</span></div>`;
}


function listHTML(){
  const rs = clients();
  return filtrosHTML() + `<div class="tools">
      <input type="search" id="q" placeholder="Buscar cliente o código…" value="${esc(q)}">
      <span class="seg" role="group" aria-label="Ordenar"><button data-sort="total" aria-pressed="${sortBy==='total'}">Ordenar por total</button><button data-sort="venc" aria-pressed="${sortBy==='venc'}">por vencido</button></span>
    </div>
    ${vFilt==='viejas'&&tab!=='INCOB'?'<p class="vhint" style="margin:-4px 0 10px">Deudas de más de '+VIEJA_DAYS+' días que el vendedor se comprometió a gestionar, de la más vieja a la más nueva.</p>':''}
    ${vFilt==='nuevas'&&tab!=='INCOB'?'<p class="vhint" style="margin:-4px 0 10px">Clientes que aparecieron con deuda en los últimos '+NUEVA_DAYS+' días.</p>':''}
    ${vFilt==='subio'&&tab!=='INCOB'?'<p class="vhint" style="margin:-4px 0 10px">Clientes que deben más que en el corte anterior, ordenados por cuánto subió.</p>':''}
    <div class="list"><div class="row head"><div>#</div><div>Cliente</div><div class="num">Vencido</div><div class="num">Total</div><div>Comentario · fecha compromiso</div></div>
    ${rs.map(rowHTML).join('') || '<div class="row"><div></div><div class="empty">Sin clientes que coincidan.</div></div>'}</div>`;
}


function vendorMsg(){
  const v = tab==='SUPERVISOR' ? null : vName(tab);
  const rs = DATA.filter(r=>r.v===tab && !isIncob(r) && (G[r.id]||{}).estado==='gestionar')
    .sort((a,b)=>((G[a.id].fecha||'9')>(G[b.id].fecha||'9'))?1:((G[a.id].fecha||'9')<(G[b.id].fecha||'9'))?-1:b.ve-a.ve);
  if (!rs.length) return {txt:'', n:0};
  const lines = rs.map(r=>{ const g=G[r.id];
    return `• ${r.n} (cód ${r.c})\n   Vencido ${fmt(r.ve)} · Total ${fmt(r.s)}\n   Compromiso: ${g.fecha?fdate(g.fecha)+' '+g.fecha.slice(0,4):'SIN FECHA'}${g.nota?`\n   Nota: ${g.nota}`:''}`; });
  const tv = rs.reduce((a,r)=>a+r.ve,0), tt = rs.reduce((a,r)=>a+r.s,0);
  const txt = `Hola ${v||''}! Te paso los clientes para gestionar la cobranza, con la fecha en que se comprometieron a pagar:\n\n${lines.join('\n\n')}\n\nTotal vencido a gestionar: ${fmt(tv)}\nDeuda total de estos clientes: ${fmt(tt)}\n\nPor favor avisame cuando cobres o si cambia alguna fecha. Gracias!`;
  return {txt, n:rs.length};
}


function msgHTML(){
  const m = vendorMsg();
  return `<h2>${VENDOR_MODE?'Tus clientes a gestionar':'Mensaje para '+(tab==='SUPERVISOR'?'gestionar':vName(tab))}</h2>
  <div class="msg"><p class="hint">Se arma solo con los clientes marcados <b>Gestionar (vendedor)</b>, con fecha de compromiso y montos.${m.n?'':' Todavía no hay ninguno marcado.'}</p>
  <textarea id="msgTxt" readonly aria-label="Mensaje">${esc(m.txt)}</textarea>
  <div class="msgbar"><button class="btn" id="copyMsg" ${m.n?'':'disabled'}>Copiar mensaje</button><span class="ok" id="copied" hidden>Copiado</span></div></div>`;
}


function supGroupsHTML(){
  const defs = [
    {k:'Gon', c:'var(--sup)', t:'Hablar Gon', f:g=>g.estado==='gon'},
    {k:'Vico', c:'var(--navy)', t:'Hablar Vico', f:g=>g.estado==='vico'},
    {k:'Mati', c:'var(--mati)', t:'Ir Mati · Es de Mati', f:g=>g.estado==='ir_mati'||g.estado==='es_mati'}];
  return `<h2>Gon, Vico y Mati · fechas de compromiso</h2><div class="groups">${defs.map(d=>{
    const rs = DATA.filter(r=>G[r.id]&&d.f(G[r.id])).sort((a,b)=>(G[a.id].fecha||'9').localeCompare(G[b.id].fecha||'9')||b.ve-a.ve);
    const tv = rs.reduce((a,r)=>a+r.ve,0);
    return `<section class="grp" style="--g:${d.c}"><h3>${d.k}<span>${rs.length} · ${fmt(tv)} venc.</span></h3><div class="who">${d.t} — de todos los vendedores</div>
      ${rs.map(r=>{const g=G[r.id];return `<div class="it"><div><div class="a">${esc(r.n)}</div><div class="b">${vName(r.v)} · ${ESTL[g.estado]} · venc. ${fmt(r.ve)} / total ${fmt(r.s)}${g.nota?' · '+esc(g.nota):''}</div></div><div class="d ${isLate(g)?'late':''}">${fdate(g.fecha)}</div></div>`}).join('') || '<div class="empty">Nada asignado todavía.</div>'}
    </section>`}).join('')}</div>`;
}


function render(){
  const ae = document.activeElement && document.activeElement.id;
  let h;
  view.style.setProperty('--v', vc(tab)[0]); view.style.setProperty('--vbg', vc(tab)[1]);
  if (!DATA.length && tab!=='RESP') { view.innerHTML = `<div class="list"><div class="empty" style="padding:24px 16px">Todavía no hay deuda cargada.${ADMIN?' Tocá <b>↻ Importar Excel de deuda</b> y elegí el por_prioridad más nuevo.':''}</div></div>`; return; }
  if (tab==='MATI') { view.innerHTML = matiHTML(); restoreFocus(ae); return; }
  if (tab==='INCOB') { view.innerHTML = incobHTML(); restoreFocus(ae); return; }
  if (tab==='RESP') { view.innerHTML = respHTML(); restoreFocus(ae); return; }
  if (tab==='SEG') { view.innerHTML = segHTML(); restoreFocus(ae); return; }
  if (tab==='REP') { view.innerHTML = repHTML(); restoreFocus(ae); return; }
  h = summaryHTML() + (ADMIN ? volcarHTML() : '');
  if (tab==='SUPERVISOR') h += supGroupsHTML() + `<h2>Clientes sin vendedor asignado</h2>`;
  h += listHTML() + compGroupsHTML(tabClients(), false) + msgHTML();
  view.innerHTML = h;
  restoreFocus(ae);
}
function restoreFocus(ae){ if (ae) { const el = document.getElementById(ae); if (el) { el.focus(); if (el.id==='q') el.setSelectionRange(q.length,q.length); } } }


// cuando llegan datos nuevos, no interrumpir a quien está escribiendo
let pending = false;
function refreshFromStore(){
  const ae = document.activeElement;
  if (ae && view.contains(ae) && ae.matches('textarea, input[type=text], input[type=search]')) { pending = true; return; }
  if (V.open) { pending = true; return; }
  renderTabs(); render();
}
view.addEventListener('focusout', ()=>{ if (pending && !V.open) { pending=false; setTimeout(()=>{renderTabs();render();},0); } });


view.addEventListener('input', e=>{ if (e.target.id==='q'){ q=e.target.value; render(); } });
view.addEventListener('click', async e=>{
  const s = e.target.closest('[data-sort]'); if (s){ sortBy=s.dataset.sort; render(); return; }
  const cg = e.target.closest('[data-copyg]'); if (cg){ const t = groupText(cg.dataset.copyg, currentResp()); await copy(t); const o=document.getElementById('cg-'+cg.dataset.copyg); if(o){o.hidden=false; setTimeout(()=>{o.hidden=true},1600);} return; }
  const mf = e.target.closest('[data-mf]'); if (mf){ mFilt=mf.dataset.mf; render(); return; }
  const mc = e.target.closest('[data-mcopy]'); if (mc){ const zi=+mc.dataset.mcopy; const z=matiZones()[zi]; if(z){ await copy(matiText(zi,z)); const o=document.getElementById('mc-'+zi); if(o){o.hidden=false; setTimeout(()=>{o.hidden=true},1600);} } return; }
  const ib = e.target.closest('[data-inc]'); if (ib){ const id=ib.dataset.id; const cur=Object.assign({estado:'',fecha:'',nota:'',incob:''}, G[id]||{}); cur.incob=ib.dataset.inc; G[id]=cur; save(id,cur); renderTabs(); render(); return; }
  const rf = e.target.closest('[data-rf]'); if (rf){ rFilt=rf.dataset.rf; render(); return; }
  const vf = e.target.closest('[data-vf]'); if (vf){ vFilt=vf.dataset.vf; render(); return; }
  if (e.target.id==='copyRep'){ await copy(repTexto()); const o=document.getElementById('repOk'); if(o){o.hidden=false; setTimeout(()=>{o.hidden=true},1600);} return; }
  const rv = e.target.closest('[data-repv]'); if (rv){ tab=rv.dataset.repv; try{localStorage.setItem('cob_tab',tab)}catch(err){} renderTabs(); render(); window.scrollTo({top:0}); return; }
  const cc = e.target.closest('[data-copyc]'); if (cc){ const conV = cc.dataset.cv==='1'; await copy(compText(cc.dataset.copyc, conV ? segClients() : tabClients(), conV)); const o=document.getElementById('cc-'+cc.dataset.copyc); if(o){o.hidden=false; setTimeout(()=>{o.hidden=true},1600);} return; }
  const id = e.target.id;
  if (id==='vOpen'){ V.open=!V.open; render(); if(V.open){const t=document.getElementById('vText'); t&&t.focus();} else if (pending){ pending=false; renderTabs(); render(); } return; }
  if (id==='vProc'){ procesar(); return; }
  if (id==='vManual'){ V.items = V.items||[]; V.items.push({id:null, dijo:'', resumen:'', estado:'', fecha:'', monto:'', nota:'', ok:true}); render(); return; }
  if (id==='vClear'){ Object.assign(V,{text:'',items:null,err:''}); render(); return; }
  if (id==='vApply'){ aplicar(); return; }
  if (id==='copyMsg'){
    const ta = document.getElementById('msgTxt');
    if (!(await copy(ta.value))) { ta.focus(); ta.select(); }
    const c=document.getElementById('copied'); c.hidden=false; setTimeout(()=>{c.hidden=true},1800);
  }
});
async function copy(t){ try { await navigator.clipboard.writeText(t); return true; } catch(err){ return false; } }
view.addEventListener('input', e=>{ if (e.target.id==='vText') V.text = e.target.value; });
view.addEventListener('change', e=>{
  const t = e.target;
  if (t.dataset && t.dataset.mr){ const id=t.dataset.mr, f=t.dataset.f; M[id]=Object.assign({}, M[id]||{}); M[id][f]=t.value.trim(); saveMati(id); renderTabs(); render(); return; }
  if (t.dataset.vi!=null){ const it = V.items[+t.dataset.vi]; const f=t.dataset.f; it[f] = t.type==='checkbox' ? t.checked : t.value; if(f==='id'){ it.id=t.value||null; } render(); return; }
  if (t.dataset.ri!=null){ const x = R.find(y=>y._id===t.dataset.ri); if(!x) return; const f=t.dataset.f; const val = t.type==='checkbox'?t.checked:t.value.trim(); x[f]=val; saveResp(x._id,{[f]:val}); render(); return; }
  if (t.id==='rVend'){ rVend=t.value; render(); return; }
  if (t.id==='sVend'){ sVend=t.value; render(); return; }


  const m = /^([efn])-(.+)$/.exec(t.id||''); if(!m) return;
  const id = m[2]; const cur = Object.assign({estado:'',fecha:'',nota:'',incob:''}, G[id]||{});
  if (m[1]==='e') cur.estado = t.value; if (m[1]==='f') cur.fecha = t.value; if (m[1]==='n') cur.nota = t.value.trim();
  G[id] = cur; save(id, cur); renderTabs(); render();
});
document.getElementById('whoAmI').addEventListener('click', async e=>{
  if (e.target.closest('#btnImport')) { document.getElementById('fileDeuda').click(); return; }
  if (e.target.closest('#btnMaestro')) { document.getElementById('fileMaestro').click(); return; }
});
document.getElementById('whoAmI').addEventListener('change', async e=>{
  const t = e.target; if (!t.files || !t.files[0]) return;
  const f = t.files[0], esMaestro = t.id==='fileMaestro';
  setSave(esMaestro ? 'Cargando maestro…' : 'Importando deuda…'); saving++;
  try { const msg = await api(esMaestro ? 'importarMaestro' : 'importarDeuda', f); toast(msg); saving--; await recargar(true); }
  catch(err){ saving--; setSave('Error al importar', true); toast(err.message||String(err)); headerInfo(); }
});


// ---------- Guardado ----------
const queue = {}; const busy = {};
let saving = 0;
async function save(id, val){
  queue[id] = val; if (busy[id]) return;
  busy[id] = true; saving++; setSave('Guardando…');
  try {
    while (queue[id]) { const v = queue[id]; delete queue[id]; const res = await api('saveGestion', id, v); if (res && !queue[id]) G[id] = Object.assign({}, G[id]||{}, res); }
    setSave('Guardado · compartido con todos');
    refreshFromStore();                      // para que la evaluación del compromiso se vea al instante
  } catch(err){
    setSave('No se pudo guardar: ' + (err.message||'revisá la conexión'), true);
  } finally { busy[id]=false; saving--; }
}
async function saveMati(id){
  saving++; setSave('Guardando…');
  try { await api('saveMati', id, M[id]); setSave('Guardado · compartido con todos'); }
  catch(err){ setSave('No se pudo guardar el resultado de Mati', true); }
  finally { saving--; }
}
async function saveResp(id, patch){
  saving++;
  try { await api('saveResp', id, patch); setSave('Guardado · compartido con todos'); }
  catch(err){ setSave('No se pudo guardar la respuesta', true); }
  finally { saving--; }
}


// ---------- Actualización automática ----------
function aplicarDatos(d){
  DATA = d.data; G = d.G; R = d.R; M = d.M; VERSION = d.version; CANC = d.canc || [];
  byId = Object.fromEntries(DATA.map(r=>[r.id,r]));
  document.getElementById('fechaCorte').textContent = d.fecha || 'sin importar';
  BOOT.importado = d.importado; BOOT.archivo = d.archivo; headerInfo();
}
async function recargar(forzar){
  try {
    const d = await api('getData');
    if (saving && !forzar) return;      // no pisar lo que se está guardando
    aplicarDatos(d); setSave('Guardado compartido · al día'); refreshFromStore();
  } catch(err){ setSave('Se perdió la conexión. Recargá la página.', true); }
}
async function chequear(){
  if (document.hidden || saving) return;
  try { const v = await api('getVersion'); if (v !== VERSION) await recargar(); }
  catch(err){ setSave('Se perdió la conexión. Recargá la página.', true); }
}
setInterval(chequear, 20000);
document.addEventListener('visibilitychange', ()=>{ if (!document.hidden) chequear(); });


// ---------- Volcar respuestas ----------
function myClients(){ return DATA.filter(r=>r.v===tab).sort((a,b)=>a.n.localeCompare(b.n)); }
function volcarHTML(){
  const who = tab==='SUPERVISOR' ? 'el supervisor' : vName(tab);
  let h = `<div class="volcar"><button class="btn" id="vOpen" aria-expanded="${V.open}">${V.open?'Cerrar':'Volcar respuestas'}</button>
    <span class="vhint">Pegá lo que te respondió ${esc(who)} y se actualizan los comentarios y las fechas.</span></div>`;
  if (!V.open) return h;
  h += `<div class="vpanel">
    <label for="vText" class="vlab">Respuesta de ${esc(who)} (WhatsApp, mail, lo que sea)</label>
    <textarea id="vText" placeholder="Ej: Zhang Meimei paga el viernes 300 mil. Sembra ya pagó con transferencia. Afso cerró el local.">${esc(V.text)}</textarea>
    <div class="msgbar">
      ${BOOT.ia?`<button class="btn" id="vProc" ${V.busy?'disabled':''}>${V.busy?'Leyendo…':'Procesar con Claude'}</button>`:''}
      <button class="btn ghost" id="vManual">+ Cargar a mano</button>
      ${V.items||V.text?'<button class="btn ghost" id="vClear">Limpiar</button>':''}
      ${!BOOT.ia?'<span class="vhint">Por ahora cargalas a mano.</span>':''}
      ${V.err?`<span class="verr">${esc(V.err)}</span>`:''}
    </div>`;
  if (V.items){
    const cl = myClients();
    h += `<div class="vitems">${V.items.length?'':'<div class="empty">No encontré clientes en el texto. Podés cargarlas a mano.</div>'}${V.items.map((it,i)=>{
      const r = it.id && byId[it.id];
      return `<div class="vit ${it.ok?'':'off'} ${it.id?'':'nomatch'}">
        <label class="chk"><input type="checkbox" id="vi-ok-${i}" data-vi="${i}" data-f="ok" ${it.ok?'checked':''}> Volcar</label>
        <div class="vf"><span class="k">Cliente</span><select id="vi-id-${i}" data-vi="${i}" data-f="id"><option value="">— Elegí el cliente —</option>${cl.map(c=>`<option value="${c.id}" ${c.id===it.id?'selected':''}>${esc(c.n)} (${c.c})</option>`).join('')}</select>
          ${it.dijo?`<div class="said">“${esc(it.dijo)}”</div>`:''}${r?`<div class="said">Vencido ${fmt(r.ve)} · Total ${fmt(r.s)} · hoy: ${(G[r.id]||{}).estado?ESTL[G[r.id].estado]:'sin comentario'}${(G[r.id]||{}).fecha?' '+fdate(G[r.id].fecha):''}</div>`:''}</div>
        <div class="vf"><span class="k">Qué dijo (resumen)</span><input type="text" id="vi-res-${i}" data-vi="${i}" data-f="resumen" value="${esc(it.resumen)}"></div>
        <div class="vf sm"><span class="k">Comentario</span><select id="vi-e-${i}" data-vi="${i}" data-f="estado"><option value="">(sin cambio)</option>${EST.slice(1).map(([k,l])=>`<option value="${k}" ${k===it.estado?'selected':''}>${l}</option>`).join('')}</select></div>
        <div class="vf sm"><span class="k">Fecha compromiso</span><input type="date" id="vi-f-${i}" data-vi="${i}" data-f="fecha" value="${it.fecha||''}"></div>
        <div class="vf sm"><span class="k">Monto ($)</span><input type="text" inputmode="numeric" id="vi-m-${i}" data-vi="${i}" data-f="monto" value="${esc(it.monto??'')}"></div>
      </div>`;}).join('')}</div>`;
    const n = V.items.filter(it=>it.ok && it.id).length;
    h += `<div class="msgbar"><button class="btn" id="vApply" ${n?'':'disabled'}>Volcar ${n} respuesta${n===1?'':'s'}</button><span class="vhint">Se actualizan los clientes y quedan en la solapa Respuestas para que las gestiones.</span></div>`;
  }
  return h + `</div>`;
}


async function procesar(){
  if (!V.text.trim()) { V.err = 'Pegá primero la respuesta.'; render(); return; }
  V.busy = true; V.err=''; render();
  try { V.items = await api('procesarIA', tab, V.text); }
  catch(err){ V.err = (err && err.message) || 'No pude leer la respuesta. Probá de nuevo o cargala a mano.'; }
  finally { V.busy=false; render(); }
}


async function aplicar(){
  const its = V.items.filter(it=>it.ok && it.id);
  setSave('Volcando…'); saving++;
  try {
    const n = await api('aplicarRespuestas', its);
    Object.assign(V,{open:false,text:'',items:null,err:''});
    setSave(`Volcadas ${n} respuestas`);
    saving--; await recargar(true); return;
  } catch(err){ V.err = (err && err.message) || 'No se pudo volcar. Revisá la solapa Respuestas y volvé a probar.'; setSave('Error al volcar', true); }
  saving--; render();
}


// ---------- Respuestas (lista para gestionar) ----------
function respHTML(){
  let rs = R.slice().sort((a,b)=>b.ts.localeCompare(a.ts));
  const pend = rs.filter(x=>!x.gestionada).length;
  if (rFilt==='pend') rs = rs.filter(x=>!x.gestionada); else if (rFilt==='done') rs = rs.filter(x=>x.gestionada);
  if (rVend) rs = rs.filter(x=>x.vendedor===rVend);
  const late = R.filter(x=>!x.gestionada && x.fecha && x.fecha<TODAY).length;
  let h = `<div class="summary">
    <div><span class="k">Respuestas</span><span class="v">${R.length}</span></div>
    <div><span class="k">Pendientes de gestionar</span><span class="v due">${pend}</span></div>
    <div><span class="k">Con fecha ya pasada</span><span class="v">${late}</span></div>
    <div><span class="k">Monto comprometido (pend.)</span><span class="v">${fmt(R.filter(x=>!x.gestionada).reduce((a,x)=>a+(x.monto||0),0))}</span></div></div>
  <div class="tools"><span class="seg" role="group" aria-label="Filtrar">
    <button data-rf="pend" aria-pressed="${rFilt==='pend'}">Pendientes</button><button data-rf="done" aria-pressed="${rFilt==='done'}">Gestionadas</button><button data-rf="all" aria-pressed="${rFilt==='all'}">Todas</button></span>
    <select id="rVend" class="rsel" aria-label="Vendedor"><option value="">Todos los vendedores</option>${VEND.map(v=>`<option value="${v.k}" ${v.k===rVend?'selected':''}>${v.n}</option>`).join('')}</select></div>`;
  if (!rs.length) return h + `<div class="list"><div class="empty" style="padding:24px 16px">${R.length?'No hay respuestas con este filtro.':'Todavía no hay respuestas. Entrá a la solapa de un vendedor, tocá <b>Volcar respuestas</b> y pegá lo que te contestó.'}</div></div>`;
  h += `<div class="list">${rs.map(x=>{
    const c = vc(x.vendedor);
    const cambio = [x.estado?`${x.estadoAntes?ESTL[x.estadoAntes]:'sin comentario'} → <b>${ESTL[x.estado]}</b>`:'', x.fecha?`fecha <b>${fdate(x.fecha)}</b>`:'', x.monto?`monto <b>${fmt(x.monto)}</b>`:''].filter(Boolean).join(' · ');
    return `<div class="rrow ${x.gestionada?'done':''}">
      <label class="chk"><input type="checkbox" id="rg-${x._id}" data-ri="${x._id}" data-f="gestionada" ${x.gestionada?'checked':''}> Gestionada</label>
      <div class="rmain"><div class="rtop"><span class="vchip" style="background:${c[0]}">${vName(x.vendedor)}</span><span class="nm">${esc(x.cliente)}</span><span class="rdate">${fshort(x.ts.slice(0,10))}</span></div>
        <div class="rsum">${esc(x.resumen||'')}</div>
        ${x.dijo?`<div class="said">“${esc(x.dijo)}”</div>`:''}
        ${cambio?`<div class="rchg">${cambio}</div>`:''}
        <div class="said">Deuda al cargar: vencido ${fmt(x.vencido||0)} · total ${fmt(x.total||0)}</div></div>
      <div class="rnote"><input type="text" id="rn-${x._id}" data-ri="${x._id}" data-f="miNota" value="${esc(x.miNota||'')}" placeholder="Qué hice / próximo paso"></div>
    </div>`;}).join('')}</div>`;
  return h + respSummaryHTML(rs);
}
const RGROUPS = [
  {k:'boleta', t:'Buscar boleta', f:x=>x.estado==='boleta', c:'var(--bol)'},
  {k:'pago', t:'Ya pagó', f:x=>x.estado==='pago', c:'var(--ok)'},
  {k:'gestionar', t:'Gestiona el vendedor', f:x=>x.estado==='gestionar', c:'var(--gest)'},
  {k:'gon', t:'Hablar Gon', f:x=>x.estado==='gon', c:'var(--sup)'},
  {k:'vico', t:'Hablar Vico', f:x=>x.estado==='vico', c:'var(--navy)'},
  {k:'mati', t:'Mati (ir / es de Mati)', f:x=>x.estado==='ir_mati'||x.estado==='es_mati', c:'var(--mati)'},
  {k:'cerro', t:'Cerró', f:x=>x.estado==='cerro', c:'var(--off)'},
  {k:'otro', t:'Sin cambio de comentario', f:x=>!x.estado, c:'var(--ink-soft)'}];
function respSummaryHTML(rs){
  const scope = rFilt==='pend'?'pendientes':rFilt==='done'?'gestionadas':'todas';
  const gs = RGROUPS.map(g=>({g, items: rs.filter(g.f).sort((a,b)=>(a.fecha||'9').localeCompare(b.fecha||'9')||(b.vencido||0)-(a.vencido||0))})).filter(x=>x.items.length);
  let h = `<h2>Resumen por tipo de respuesta</h2><p class="vhint" style="margin:-4px 0 12px">Respuestas ${scope}${rVend?' de '+vName(rVend):''}, agrupadas según lo que contestaron.</p>`;
  if (!gs.length) return h + '<div class="empty">No hay respuestas para resumir.</div>';
  h += `<div class="groups">${gs.map(({g,items})=>{
    const tv = items.reduce((a,x)=>a+(x.vencido||0),0), tm = items.reduce((a,x)=>a+(x.monto||0),0);
    return `<section class="grp" style="--g:${g.c}"><h3>${g.t}<span>${items.length} · ${fmt(tv)} venc.</span></h3>
      ${tm?`<div class="who">Monto comprometido: ${fmt(tm)}</div>`:'<div class="who">&nbsp;</div>'}
      ${items.map(x=>`<div class="it"><div><div class="a">${esc(x.cliente)}${x.gestionada?' <span class="said">(gestionada)</span>':''}</div><div class="b">${vName(x.vendedor)} · ${esc(x.resumen||'')}${x.monto?' · '+fmt(x.monto):''}${x.miNota?' · <i>'+esc(x.miNota)+'</i>':''}</div></div><div class="d ${x.fecha&&x.fecha<TODAY&&!x.gestionada?'late':''}">${x.fecha?fdate(x.fecha):fshort(x.ts.slice(0,10))}</div></div>`).join('')}
      <div class="msgbar"><button class="btn ghost" data-copyg="${g.k}">Copiar lista</button><span class="ok" id="cg-${g.k}" hidden>Copiada</span></div>
    </section>`;}).join('')}</div>`;
  return h;
}
function groupText(k, rs){
  const g = RGROUPS.find(x=>x.k===k); const items = rs.filter(g.f);
  return `${g.t.toUpperCase()} (${items.length})\n` + items.map(x=>`• ${x.cliente} (${vName(x.vendedor)}) — ${x.resumen||''}${x.fecha?' — '+fdate(x.fecha):''}${x.monto?' — '+fmt(x.monto):''} — venc. ${fmt(x.vencido||0)}`).join('\n');
}
function currentResp(){ let rs = R.slice(); if (rFilt==='pend') rs = rs.filter(x=>!x.gestionada); else if (rFilt==='done') rs = rs.filter(x=>x.gestionada); if (rVend) rs = rs.filter(x=>x.vendedor===rVend); return rs; }


// ---------- Incobrables ----------
function bars(title, groups, total, colorOf){
  return `<section class="grp" style="--g:var(--v)"><h3>${title}</h3><div class="bars">${groups.map(g=>{
    const p = total? g.s/total*100 : 0;
    return `<div class="bar"><div class="bl"><span>${esc(g.k)}</span><span class="bn">${g.n} · ${fmt(g.s)} · ${p.toFixed(0)}%</span></div><div class="bt"><div class="bf" style="width:${Math.max(p,1).toFixed(1)}%;background:${colorOf(g.k)}"></div></div></div>`;}).join('')}</div></section>`;
}
function groupBy(rs, keyf){
  const m = {}; rs.forEach(r=>{ const k=keyf(r); (m[k]=m[k]||{k,n:0,s:0}); m[k].n++; m[k].s+=r.s; });
  return Object.values(m).sort((a,b)=>b.s-a.s);
}
function incobHTML(){
  const inc = DATA.filter(isIncob);
  const tot = inc.reduce((a,r)=>a+r.s,0), ven = inc.reduce((a,r)=>a+r.ve,0);
  const allVen = DATA.reduce((a,r)=>a+r.ve,0);
  const byV = groupBy(inc, r=>vName(r.v));
  const byT = groupBy(inc, r=> r.sc ? r.sc.charAt(0)+r.sc.slice(1).toLowerCase() : 'Sin dato');
  const byA = groupBy(inc, r=> r.d>=730 ? 'Más de 2 años' : r.d>=INC_DAYS ? '1 a 2 años' : 'Marcados a mano (menos de 1 año)');
  const top = inc.slice().sort((a,b)=>b.s-a.s); const top5 = top.slice(0,5).reduce((a,r)=>a+r.s,0);
  const vk = Object.fromEntries(VEND.map(v=>[v.n, vc(v.k)[0]]));
  const small = inc.filter(r=>r.s<100000).length;
  let h = `<div class="summary">
    <div><span class="k">Clientes incobrables</span><span class="v">${inc.length}</span></div>
    <div><span class="k">Deuda total</span><span class="v">${fmt(tot)}</span></div>
    <div><span class="k">Deuda vencida</span><span class="v due">${fmt(ven)}</span></div>
    <div><span class="k">% del vencido de la empresa</span><span class="v">${allVen?(ven/allVen*100).toFixed(1):0}%</span></div></div>
  <p class="vhint" style="margin:-2px 0 14px">Entran solos los clientes con deuda de más de ${INC_DAYS} días. Podés pasar cualquier cliente desde la solapa del vendedor o devolverlo desde acá. Los que tienen entre ${RISK_DAYS} y ${INC_DAYS - 1} días quedan con el vendedor, marcados como <b>riesgo</b>, y los ves abajo.</p>`;
  if (inc.length){
    h += `<h2>¿Quiénes son?</h2>
    <div class="insight">${byV[0]?`<b>${esc(byV[0].k)}</b> concentra el ${(byV[0].s/tot*100).toFixed(0)}% de la deuda incobrable (${byV[0].n} clientes).`:''}${byT[0]?` Por tipo de negocio, la mayoría son <b>${esc(byT[0].k.toLowerCase())}</b> (${byT[0].n} de ${inc.length}).`:''} ${small} de ${inc.length} deben menos de $ 100.000.${top.length>5?` Los 5 más grandes suman el ${(top5/tot*100).toFixed(0)}% del total: ${top.slice(0,5).map(r=>esc(r.n)).join(', ')}.`:''}</div>
    <div class="groups">${bars('Por vendedor', byV, tot, k=>vk[k]||'var(--v)')}${bars('Por tipo de negocio', byT, tot, ()=>'var(--v)')}${bars('Por antigüedad', byA, tot, ()=>'var(--v)')}</div>
    <h2>Clientes incobrables</h2>`;
  }
  h += listHTML();
  const risk = DATA.filter(isRisk).sort((a,b)=>b.s-a.s);
  h += `<h2>En riesgo · ${RISK_DAYS} a ${INC_DAYS - 1} días <span class="h2n">${risk.length} · ${fmt(risk.reduce((a,r)=>a+r.s,0))}</span></h2>
  <div class="list">${risk.map(r=>`<div class="rkrow"><div class="cli"><div class="nm">${esc(r.n)}</div><div class="sub"><span class="vchip" style="background:${vc(r.v)[0]}">${vName(r.v)}</span><span>${r.d} días</span><span>últ. gestión ${fshort(r.ug)}</span>${(G[r.id]||{}).estado?`<span>${ESTL[G[r.id].estado]}</span>`:''}</div></div>
    <div class="num">${fmt(r.s)}</div>${ADMIN?`<button class="mini" data-inc="si" data-id="${r.id}">Pasar a incobrables</button>`:''}</div>`).join('') || '<div class="empty" style="padding:14px">No hay clientes en riesgo.</div>'}</div>`;
  return h;
}


// ---------- Matías (cobranza en calle) ----------
function isMatiEst(e){ return e==='ir_mati' || e==='es_mati'; }
function matiClients(){
  const out = [];
  DATA.forEach(r=>{
    const g = G[r.id]||{};
    const rs = R.filter(x=>x.clienteId===r.id && isMatiEst(x.estado) && !x.gestionada);
    if (isMatiEst(g.estado) || rs.length){
      const est = isMatiEst(g.estado) ? g.estado : rs[0].estado;
      const nota = [g.nota, ...rs.map(x=>x.miNota||'')].filter(Boolean).join(' · ');
      out.push({r, est, nota});
    }
  });
  return out;
}
function zoneOf(r){
  if (r.lat==null || r.lon==null) return 'Sin ubicación cargada';
  if (r.lon < -64.40) return 'Punilla y Carlos Paz';
  if (r.lat > -31.10) return 'Jesús María y Colonia Caroya';
  if (r.lat > -31.25) return 'Sierras Chicas (Río Ceballos, Salsipuedes)';
  if (r.lon < -64.205) return 'Córdoba Oeste';
  return 'Córdoba Centro, Norte y Este';
}
function queHacer(x){
  const n = (x.nota||'').toLowerCase();
  if (/firma|reconoce|ya pag|pedido mal|boleta/.test(n)) return {k:'boleta', t:'Llevar boleta / comprobante firmado'};
  if (/cerr|incobrable|vieja|viejo/.test(n)) return {k:'cerro', t:'Verificar si cerró y qué se puede cobrar'};
  if (/respond|contest/.test(n)) return {k:'noresp', t:'No contesta: ir sin avisar'};
  if (/plata|problema|no paga|compromiso|efectivo/.test(n)) return {k:'plata', t:'Negociar pago o plan en cuotas'};
  return {k:'cobrar', t: x.est==='es_mati' ? 'Cliente de Mati: cobrar' : 'Cobrar'};
}
function dist(a,b){ return Math.hypot((a.lat-b.lat), (a.lon-b.lon)*0.85); }
function routeOrder(items){
  const withC = items.filter(x=>x.r.lat!=null), noC = items.filter(x=>x.r.lat==null);
  if (!withC.length) return items;
  // arranca por el que más debe y sigue por el más cercano
  const rest = withC.slice().sort((a,b)=>b.r.ve-a.r.ve); const out=[rest.shift()];
  while (rest.length){ const last=out[out.length-1].r; let bi=0; rest.forEach((x,i)=>{ if (dist(x.r,last)<dist(rest[bi].r,last)) bi=i; }); out.push(rest.splice(bi,1)[0]); }
  return out.concat(noC);
}
// Apps Script corta las líneas con dos barras seguidas dentro del código, por eso la URL se arma así
const GMAPS = 'https:' + '\/\/' + 'www.google.com/maps/';
function mapLink(r){ return r.lat!=null ? `${GMAPS}search/?api=1&query=${r.lat},${r.lon}` : `${GMAPS}search/?api=1&query=${encodeURIComponent((r.dir||r.n)+', Córdoba')}`; }
function routeLinks(items){
  const pts = items.filter(x=>x.r.lat!=null).map(x=>`${x.r.lat},${x.r.lon}`); const out=[];
  for (let i=0;i<pts.length;i+=9) out.push(GMAPS + 'dir/' + pts.slice(i,i+10).join('/'));
  return out;
}
function matiZones(){
  let items = matiClients();
  if (mFilt==='pend') items = items.filter(x=>{ const m=M[x.r.id]||{}; return !['cobro','cerro'].includes(m.res); });
  const z = {}; items.forEach(x=>{ const k=zoneOf(x.r); (z[k]=z[k]||[]).push(x); });
  return Object.entries(z).map(([k,v])=>({k, items:routeOrder(v), ve:v.reduce((a,x)=>a+x.r.ve,0), s:v.reduce((a,x)=>a+x.r.s,0)}))
    .sort((a,b)=> (a.k.startsWith('Sin')?1:0)-(b.k.startsWith('Sin')?1:0) || b.ve-a.ve);
}
function matiText(zi, z){
  return `MATI — Día ${zi+1}: ${z.k}\n${z.items.length} clientes · vencido ${fmt(z.ve)} · total ${fmt(z.s)}\n\n` + z.items.map((x,i)=>{ const r=x.r, q=queHacer(x);
    return `${i+1}. ${r.n}${r.fa&&r.fa.toUpperCase()!==r.n.toUpperCase()?` (${r.fa})`:''}${x.est==='es_mati'?' [ES DE MATI]':''}\n   ${r.dir||'sin dirección'}${r.tel?' · tel '+r.tel:''}\n   Debe ${fmt(r.s)} (vencido ${fmt(r.ve)}) · vend. ${vName(r.v)}\n   Qué hacer: ${q.t}${x.nota?`\n   Nota: ${x.nota}`:''}\n   Mapa: ${mapLink(r)}`; }).join('\n\n') + `\n\nRuta en Maps: ${routeLinks(z.items).join(' | ')}`;
}
function matiHTML(){
  const all = matiClients();
  const tot = all.reduce((a,x)=>a+x.r.s,0), ven = all.reduce((a,x)=>a+x.r.ve,0);
  const cob = Object.values(M).reduce((a,m)=>a+(['cobro','parcial'].includes(m.res)?(+m.monto||0):0),0);
  const done = all.filter(x=>['cobro','cerro'].includes((M[x.r.id]||{}).res)).length;
  const zs = matiZones();
  let h = `<div class="summary">
    <div><span class="k">${MATI_MODE?'Tus clientes':'Clientes para Mati'}</span><span class="v">${all.length}</span></div>
    <div><span class="k">Deuda total</span><span class="v">${fmt(tot)}</span></div>
    <div><span class="k">Deuda vencida</span><span class="v due">${fmt(ven)}</span></div>
    <div><span class="k">${MATI_MODE?'Cobrado':'Cobrado por Mati'}</span><span class="v">${fmt(cob)}</span></div>
    <div><span class="k">Resueltos</span><span class="v">${done}/${all.length}</span></div></div>
  ${MATI_MODE ? `<p class="vhint" style="margin:-2px 0 14px">Tus clientes para cobrar, agrupados por zona (un día por zona) y en orden de recorrido. Después de cada visita elegí qué pasó, anotá cuánto cobraste o la fecha que se comprometió a pagar: se guarda solo y lo ve Victoria al instante.</p>` : `<p class="vhint" style="margin:-2px 0 14px">Entran solos todos los clientes marcados <b>Ir Mati</b> o <b>Es de Mati</b> en cualquier solapa o en Respuestas. Están agrupados por zona, una zona por día empezando por donde hay más plata, y ordenados para que el recorrido sea corto.</p>`}
  <div class="tools"><span class="seg" role="group" aria-label="Filtrar"><button data-mf="pend" aria-pressed="${mFilt==='pend'}">Pendientes</button><button data-mf="all" aria-pressed="${mFilt==='all'}">Todos</button></span></div>`;
  if (!zs.length) return h + `<div class="list"><div class="empty" style="padding:24px 16px">${all.length?'No quedan pendientes. Tocá "Todos" para ver lo resuelto.':'No hay clientes marcados para Mati.'}</div></div>`;
  h += `<h2>Plan de la semana</h2><div class="groups">${zs.map((z,i)=>{
    const tipos = {}; z.items.forEach(x=>{ const q=queHacer(x).t; tipos[q]=(tipos[q]||0)+1; });
    return `<section class="grp" style="--g:var(--v)"><h3>Día ${i+1}<span>${z.items.length} clientes</span></h3><div class="who">${esc(z.k)}</div>
      <div class="it"><div><div class="a">Vencido ${fmt(z.ve)}</div><div class="b">Total ${fmt(z.s)}</div></div><div class="d"><a href="#mz-${i}" target="_self">Ver lista</a></div></div>
      ${Object.entries(tipos).sort((a,b)=>b[1]-a[1]).map(([t,n])=>`<div class="b" style="font-size:12px;color:var(--ink-soft)">${n} · ${esc(t)}</div>`).join('')}</section>`;}).join('')}</div>`;
  zs.forEach((z,zi)=>{
    h += `<h2 id="mz-${zi}">Día ${zi+1} · ${esc(z.k)} <span class="h2n">${z.items.length} · ${fmt(z.ve)} venc.</span></h2>
    <div class="msgbar" style="margin:-4px 0 10px"><button class="btn ghost" data-mcopy="${zi}">Copiar hoja de ruta para Mati</button>${routeLinks(z.items).map((u,i,a)=>`<a class="mini" href="${u}" target="_blank" rel="noopener">Ruta en Google Maps${a.length>1?' '+(i+1):''}</a>`).join('')}<span class="ok" id="mc-${zi}" hidden>Copiada</span></div>
    <div class="list">${z.items.map((x,i)=>{ const r=x.r, q=queHacer(x), m=M[r.id]||{};
      return `<div class="mrow" data-r="${m.res||''}">
        <div class="rk">${i+1}</div>
        <div class="cli"><div class="nm">${esc(r.n)}${r.fa&&r.fa.toUpperCase()!==r.n.toUpperCase()?` <span class="said">(${esc(r.fa)})</span>`:''}</div>
          <div class="sub"><span class="vchip" style="background:${vc(r.v)[0]}">${vName(r.v)}</span>${x.est==='es_mati'?'<span class="tag">ES DE MATI</span>':''}<span class="tag q-${q.k}">${esc(q.t)}</span><span>${r.d} días</span></div>
          ${x.nota?`<div class="lr"><b>Nota:</b> ${esc(x.nota)}</div>`:''}
          <div class="addr">${esc(r.dir||'Sin dirección')} · <a href="${mapLink(r)}" target="_blank" rel="noopener">mapa</a>${r.tel?` · tel <span class="tel">${esc(r.tel)}</span>`:''}</div></div>
        <div class="num ${r.ve>0?'due':'zero'}"><span class="lbl">Vencido</span>${fmt(r.ve)}</div>
        <div class="num tot"><span class="lbl">Total</span>${fmt(r.s)}</div>
        <div class="gest">
          <select id="mr-${r.id}" data-mr="${r.id}" data-f="res" aria-label="Resultado de la visita" ${canMati?'':'disabled'}>${MRES.map(([k,l])=>`<option value="${k}" ${k===(m.res||'')?'selected':''}>${l}</option>`).join('')}</select>
          <input type="text" inputmode="numeric" id="mm-${r.id}" data-mr="${r.id}" data-f="monto" placeholder="$ cobrado" value="${esc(m.monto??'')}" ${canMati?'':'disabled'}>
          <input type="date" id="mf-${r.id}" data-mr="${r.id}" data-f="fecha" aria-label="Fecha de compromiso" value="${m.fecha||''}" ${canMati?'':'disabled'}>
          <input type="text" class="nota" id="mn-${r.id}" data-mr="${r.id}" data-f="nota" placeholder="Qué pasó en la visita" value="${esc(m.nota||'')}" ${canMati?'':'disabled'}>
        </div></div>`;}).join('')}</div>`;
  });
  return h;
}


// ---------- Seguimiento: evaluación de compromisos y novedades ----------
function compGrupos(rs){
  return EVAL_ORDEN.map(g=>({g, items: rs.map(r=>({r, e:evalComp(r)})).filter(x=>x.e && x.e.k===g.k)
    .sort((a,b)=>(G[a.r.id].fecha||'9').localeCompare(G[b.r.id].fecha||'9') || b.r.ve-a.r.ve)}));
}
function compGroupsHTML(rs, conVend){
  const gs = compGrupos(rs).filter(x=>x.items.length);
  const sinDef = rs.filter(r=>isVieja(r) && !(G[r.id]||{}).estado).sort((a,b)=>b.d-a.d);
  let h = `<h2>Seguimiento de compromisos</h2><p class="vhint" style="margin:-4px 0 12px">Para cada cliente marcado <b>Gestionar</b> se compara lo que debía el día que se comprometió con lo que debe hoy, y según la fecha se sugiere qué hacer.</p>`;
  if (!gs.length && !sinDef.length) return h + '<div class="empty">Todavía no hay compromisos para evaluar.</div>';
  h += `<div class="groups">${gs.map(({g,items})=>{
    const tv = items.reduce((a,x)=>a+x.r.ve,0);
    return `<section class="grp" style="--g:${g.c}"><h3>${g.t}<span>${items.length} · ${fmt(tv)} venc.</span></h3>
      <div class="who">${esc(items[0].e.q.split(':')[0])}</div>
      ${items.map(({r,e})=>{ const gg=G[r.id]; return `<div class="it"><div><div class="a">${esc(r.n)}</div><div class="b">${conVend?vName(r.v)+' · ':''}venc. ${fmt(r.ve)}${gg.vComp!=null?` (al comprometerse ${fmt(gg.vComp>0?gg.vComp:gg.sComp)})`:''} · ${r.d} días${gg.nota?' · '+esc(gg.nota):''}</div></div><div class="d ${e.k==='nocumplio'?'late':''}">${fdate(gg.fecha)}</div></div>`; }).join('')}
      <div class="msgbar"><button class="btn ghost" data-copyc="${g.k}" data-cv="${conVend?1:0}">Copiar lista</button><span class="ok" id="cc-${g.k}" hidden>Copiada</span></div>
    </section>`;}).join('')}
    ${sinDef.length?`<section class="grp" style="--g:var(--off)"><h3>Viejas sin definir<span>${sinDef.length} · ${fmt(sinDef.reduce((a,r)=>a+r.ve,0))} venc.</span></h3>
      <div class="who">Más de ${VIEJA_DAYS} días y sin comentario: definir gestionar, Mati o incobrable</div>
      ${sinDef.slice(0,15).map(r=>`<div class="it"><div><div class="a">${esc(r.n)}</div><div class="b">${conVend?vName(r.v)+' · ':''}venc. ${fmt(r.ve)} · total ${fmt(r.s)}</div></div><div class="d">${r.d} días</div></div>`).join('')}
      ${sinDef.length>15?`<div class="b" style="font-size:12px;color:var(--ink-soft);padding-top:6px">y ${sinDef.length-15} más…</div>`:''}
    </section>`:''}</div>`;
  return h;
}
function compText(k, rs, conVend){
  const x = compGrupos(rs).find(y=>y.g.k===k); if (!x) return '';
  return `${x.g.t.toUpperCase()} (${x.items.length})\n` + x.items.map(({r,e})=>{ const g=G[r.id];
    return `• ${r.n}${conVend?' ('+vName(r.v)+')':''} — venc. ${fmt(r.ve)} — compromiso ${g.fecha?fdate(g.fecha):'sin fecha'} — ${e.t}${g.nota?' — '+g.nota:''}\n   Qué hacer: ${e.q}`; }).join('\n');
}
function segClients(){ return DATA.filter(r=>!isIncob(r) && (!sVend || r.v===sVend)); }
function segHTML(){
  const rs = segClients();
  const nuevas = rs.filter(isNueva).sort((a,b)=>b.alta.localeCompare(a.alta) || b.s-a.s);
  const suben = rs.filter(r=>subio(r) && !isNueva(r)).sort((a,b)=>delta(b)-delta(a));
  const bajan = rs.filter(r=>delta(r) < -1).sort((a,b)=>delta(a)-delta(b));
  const canc = CANC.filter(x=>!sVend || x.v===sVend).sort((a,b)=>b.fecha.localeCompare(a.fecha) || b.s-a.s);
  const ev = rs.map(evalComp).filter(Boolean);
  const cnt = k => ev.filter(e=>e.k===k).length;
  const fAnt = (DATA.find(r=>r.fAnt)||{}).fAnt;
  let h = `<div class="summary">
    <div><span class="k">Deuda nueva (${NUEVA_DAYS} días)</span><span class="v">${nuevas.length} · ${fmt(nuevas.reduce((a,r)=>a+r.s,0))}</span></div>
    <div><span class="k">Subió desde ${fAnt?fshort(fAnt).slice(0,5):'el corte anterior'}</span><span class="v due">${suben.length} · +${fmt(suben.reduce((a,r)=>a+delta(r),0))}</span></div>
    <div><span class="k">Pagaron algo desde ${fAnt?fshort(fAnt).slice(0,5):'el corte anterior'}</span><span class="v">${bajan.length} · ${fmt(-bajan.reduce((a,r)=>a+delta(r),0))}</span></div>
    <div><span class="k">Cancelaron todo (2 sem.)</span><span class="v">${canc.length} · ${fmt(canc.reduce((a,x)=>a+x.s,0))}</span></div>
    <div><span class="k">Compromisos</span><span class="v">${ev.length}</span></div>
    <div><span class="k">No cumplieron</span><span class="v due">${cnt('nocumplio')}</span></div>
    <div><span class="k">Cumplieron</span><span class="v">${cnt('pago')+cnt('parcial')}</span></div></div>
  <div class="tools"><select id="sVend" class="rsel" aria-label="Vendedor"><option value="">Todos los vendedores</option>${VEND.map(v=>`<option value="${v.k}" ${v.k===sVend?'selected':''}>${v.n}</option>`).join('')}</select>
    <span class="vhint">Novedades contra el Excel anterior${fAnt?' ('+fshort(fAnt)+')':''} y evaluación de lo que se comprometieron a gestionar.</span></div>`;
  h += compGroupsHTML(rs, true);
  const it = (r, der, extra) => `<div class="it"><div><div class="a">${esc(r.n)}</div><div class="b">${vName(r.v)} · venc. ${fmt(r.ve)} · total ${fmt(r.s)}${extra||''}</div></div><div class="d">${der}</div></div>`;
  const caja = (t, c, items, html, vacio) => `<section class="grp" style="--g:${c}"><h3>${t}<span>${items.length}</span></h3>${items.length ? items.slice(0,25).map(html).join('') + (items.length>25?`<div class="b" style="font-size:12px;color:var(--ink-soft);padding-top:6px">y ${items.length-25} más… (filtrá por vendedor)</div>`:'') : `<div class="empty">${vacio}</div>`}</section>`;
  h += `<h2>Novedades día a día</h2><div class="groups">
    ${caja('Deuda nueva', 'var(--navy)', nuevas, r=>it(r, fshort(r.alta).slice(0,5), (G[r.id]||{}).estado?' · '+ESTL[G[r.id].estado]:' · sin comentario'), 'No apareció deuda nueva en los últimos días.')}
    ${caja('Subió la deuda', 'var(--red)', suben, r=>it(r, '+'+fmt(delta(r)), ''), 'Nadie debe más que en el corte anterior.')}
    ${caja('Pagaron algo', 'var(--ok)', bajan, r=>it(r, '−'+fmt(-delta(r)), ''), 'Sin cobros desde el corte anterior.')}
    ${caja('Cancelaron toda la deuda', 'var(--ok)', canc, x=>`<div class="it"><div><div class="a">${esc(x.n)}</div><div class="b">${vName(x.v)} · debía ${fmt(x.s)}${x.estado?' · estaba en '+ESTL[x.estado]:''}</div></div><div class="d">${fshort(x.fecha).slice(0,5)}</div></div>`, 'Nadie canceló toda la deuda en las últimas 2 semanas.')}
  </div>`;
  return h;
}


setSave('Guardado compartido · al día');
renderTabs(); render();


// ---------- Reporte por vendedor (nuevo en la app) ----------
function repFilas(){
  return VEND.map(v=>{
    const rs = DATA.filter(r=>r.v===v.k && !isIncob(r));
    const sum = (a,f)=>a.reduce((x,r)=>x+f(r),0);
    const ev = rs.map(evalComp).filter(Boolean);
    const conAnt = rs.filter(r=>r.sAnt!=null && !isNueva(r));
    return { k:v.k, n:v.n, cli:rs.length, tot:sum(rs,r=>r.s), ven:sum(rs,r=>r.ve),
      inc: DATA.filter(r=>r.v===v.k && isIncob(r)).reduce((x,r)=>x+r.s,0),
      gest: rs.filter(comprometida).length, nocumplio: ev.filter(e=>e.k==='nocumplio').length, pagaron: ev.filter(e=>e.k==='pago'||e.k==='parcial').length,
      nuevas: rs.filter(isNueva).length, nuevasM: sum(rs.filter(isNueva),r=>r.s),
      cambio: sum(conAnt,r=>r.s-r.sAnt), viejas: rs.filter(r=>isVieja(r) && !(G[r.id]||{}).estado).length,
      canc: CANC.filter(x=>x.v===v.k).reduce((x,c)=>x+c.s,0) };
  }).filter(f=>f.cli || f.inc);
}
function repBarras(fs){
  const max = Math.max(1, ...fs.map(f=>f.tot));
  return `<div class="rep-graf">${fs.map(f=>{ const c=vc(f.k);
    return `<button class="rep-fila" data-repv="${f.k}" title="Ver la solapa de ${esc(f.n)}">
      <span class="rep-n">${esc(f.n)}</span>
      <span class="rep-bar"><span class="rep-tot" style="width:${f.tot/max*100}%;background:${c[1]};border-color:${c[0]}"><span class="rep-ven" style="width:${f.tot?f.ven/f.tot*100:0}%;background:${c[0]}"></span></span></span>
      <span class="rep-v">${fmt(f.tot)}<small>venc. ${fmt(f.ven)}</small></span></button>`; }).join('')}
    <div class="rep-ley"><span><i style="background:var(--ink)"></i>Vencido</span><span><i style="background:var(--line)"></i>Resto de la deuda</span></div></div>`;
}
function repTexto(){
  const fs = repFilas();
  const T = fs.reduce((a,f)=>({tot:a.tot+f.tot, ven:a.ven+f.ven}),{tot:0,ven:0});
  return `Reporte de cobranzas · deuda al ${BOOT.fecha||TODAY}\nDeuda total ${fmt(T.tot)} · vencida ${fmt(T.ven)}\n\n` + fs.map(f=>
    `${f.n}: ${f.cli} clientes · total ${fmt(f.tot)} · vencido ${fmt(f.ven)} (${f.tot?Math.round(f.ven/f.tot*100):0}%)\n   A gestionar ${f.gest} · no cumplieron ${f.nocumplio} · pagaron ${f.pagaron} · deuda nueva ${f.nuevas} (${fmt(f.nuevasM)})` +
    `${Math.abs(f.cambio)>1?`\n   ${f.cambio>0?'Subió':'Bajó'} ${fmt(Math.abs(f.cambio))} contra el corte anterior`:''}${f.canc?` · cancelaron ${fmt(f.canc)}`:''}${f.inc?` · incobrables ${fmt(f.inc)}`:''}`).join('\n\n');
}
function repHTML(){
  const fs = repFilas();
  const T = fs.reduce((a,f)=>{ Object.keys(f).forEach(k=>{ if(typeof f[k]==='number') a[k]=(a[k]||0)+f[k]; }); return a; },{});
  const td = (v,cls)=>`<td class="${cls||''}">${v}</td>`;
  return `<div class="summary">
      <div><span class="k">Deuda total</span><span class="v">${fmt(T.tot||0)}</span></div>
      <div><span class="k">Deuda vencida</span><span class="v due">${fmt(T.ven||0)}</span></div>
      <div><span class="k">% vencido</span><span class="v">${T.tot?Math.round(T.ven/T.tot*100):0}%</span></div>
      <div><span class="k">Contra el corte anterior</span><span class="v ${T.cambio>1?'due':''}">${T.cambio>1?'+':T.cambio<-1?'−':''}${fmt(Math.abs(T.cambio||0))}</span></div>
      <div><span class="k">Incobrables</span><span class="v">${fmt(T.inc||0)}</span></div>
    </div>
    <h2>Deuda por vendedor</h2>${repBarras(fs)}
    <h2>Para la reunión</h2>
    <div class="list rep-tab"><table><thead><tr><th>Vendedor</th><th>Clientes</th><th>Total</th><th>Vencido</th><th>% venc.</th><th>Contra corte ant.</th><th>A gestionar</th><th>No cumplieron</th><th>Pagaron</th><th>Deuda nueva</th><th>Viejas sin definir</th></tr></thead><tbody>
    ${fs.map(f=>`<tr data-repv="${f.k}"><td><span class="vchip" style="background:${vc(f.k)[0]}">${esc(f.n)}</span></td>${td(f.cli)}${td(fmt(f.tot))}${td(fmt(f.ven),'due')}${td((f.tot?Math.round(f.ven/f.tot*100):0)+'%')}${td((f.cambio>1?'+':f.cambio<-1?'−':'')+fmt(Math.abs(f.cambio)), f.cambio>1?'due':f.cambio<-1?'ok':'')}${td(f.gest)}${td(f.nocumplio, f.nocumplio?'due':'')}${td(f.pagaron, f.pagaron?'ok':'')}${td(f.nuevas+(f.nuevas?' · '+fmt(f.nuevasM):''))}${td(f.viejas, f.viejas?'due':'')}</tr>`).join('')}
    </tbody></table></div>
    <div class="msgbar" style="margin-top:12px"><button class="btn" id="copyRep">Copiar reporte</button><span class="ok" id="repOk" hidden>Copiado</span><span class="vhint">Tocá un vendedor para ver sus clientes y su mensaje.</span></div>`;
}
(function(){ const st=document.createElement('style'); st.textContent=`
.rep-graf{background:var(--paper-raised);border:1px solid var(--line);border-radius:8px;padding:12px 14px;display:grid;gap:8px}
.rep-fila{display:grid;grid-template-columns:110px 1fr 170px;gap:12px;align-items:center;background:none;border:0;padding:4px 0;cursor:pointer;text-align:left;font:inherit;color:var(--ink)}
.rep-fila:hover .rep-n{text-decoration:underline}
.rep-n{font-weight:600}
.rep-bar{height:22px;display:block}
.rep-tot{display:block;height:100%;border:1.5px solid;border-radius:4px;overflow:hidden}
.rep-ven{display:block;height:100%}
.rep-v{font-family:var(--f-num);font-size:13px;text-align:right}
.rep-v small{display:block;color:var(--red);font-size:11px}
.rep-ley{display:flex;gap:16px;font-size:12px;color:var(--ink-soft);margin-top:4px}
.rep-ley i{display:inline-block;width:12px;height:12px;border-radius:2px;margin-right:6px;vertical-align:-2px}
.rep-tab{overflow-x:auto}
.rep-tab table{width:100%;border-collapse:collapse;font-size:13.5px}
.rep-tab th{text-align:right;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:var(--ink-soft);padding:10px 12px;border-bottom:1px solid var(--line);white-space:nowrap}
.rep-tab th:first-child,.rep-tab td:first-child{text-align:left}
.rep-tab td{text-align:right;padding:10px 12px;border-top:1px solid var(--line);font-family:var(--f-num);white-space:nowrap}
.rep-tab tr[data-repv]{cursor:pointer}
.rep-tab tr[data-repv]:hover{background:var(--vbg)}
.rep-tab td.due{color:var(--red);font-weight:600}
.rep-tab td.ok{color:var(--ok);font-weight:600}
@media (max-width:640px){.rep-fila{grid-template-columns:80px 1fr 120px}}`; document.head.appendChild(st); })();
