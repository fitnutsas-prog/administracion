// Calendario de Victoria: rutina diaria, semanal y de cierre de mes, con notas y tareas propias.
// Los datos (tildes, notas, tareas agregadas) se guardan en Supabase, tabla vic_datos (solo la jefa).
(function(){
const DIAS=["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"];
const DCORTO=["dom","lun","mar","mié","jue","vie","sáb"];
const MESES=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const RUTINA=[{id:"msj",h:"09:00",t:"Mensajes de cobranza del día",d:"Lo hace Juan · hacerlo yo solo si Juan no está"}];
const FLUJO={id:"flujo",h:"",t:"Actualizar flujo de caja",d:"Día por medio (lunes, miércoles y viernes)",s:"Flujo de caja"};
const CONC={id:"conc",h:"",t:"Hacer la conciliación",d:"Miércoles y viernes",s:"Conciliación"};
const EXTRA={
 1:[{id:"gon",h:"",t:"Mensaje semanal a Gonzalo",d:"Caja, transferencias y cta. cte. de la semana pasada + pagos de esta semana, pendientes y próxima",s:"Mensaje a Gonzalo"},
    {id:"proy",h:"",t:"Proyección de cierre",d:"Actualizar dashboard y guardar snapshot de la semana",s:"Proyección de cierre"},
    {id:"portal",h:"",t:"Actualizar Portal de Cuentas Corrientes",d:"",s:"Portal cta. cte."},
    {id:"caja",h:"",t:"Hacer caja física en el sistema",d:"",s:"Caja física"},
    {id:"rgon",h:"15:00",t:"Reunión con Gon",d:"15 a 16 hs",s:"Reunión Gon 15–16"},FLUJO],
 2:[{id:"wb",h:"",t:"Rearmar “Estado de las cuentas”",d:"Workbook de cobranzas desde export nuevo de ChessERP",s:"Estado de las cuentas"},
    {id:"ctasv",h:"",t:"Mandar cuentas corrientes a vendedores",d:"",s:"Ctas. ctes. a vendedores"},
    {id:"rmati",h:"15:00",t:"Reunión con Mati",d:"Crearle herramienta y ruta",s:"Reunión Mati 15:00"}],
 3:[FLUJO,CONC],
 4:[],
 5:[{id:"rutas",h:"15:00",t:"Actualizar Portal de Rutas de Venta y Cobranza",d:"",s:"Portal de rutas 15:00"},
    {id:"rjuan",h:"",t:"Reunión con Juan",d:"",s:"Reunión Juan"},FLUJO,CONC]
};
const MENSUAL=[
 {id:"eerr",t:"Realizar y controlar estado de resultados",when:"Días 1 al 14",win:[[1,14]]},
 {id:"alq",t:"Pagar alquiler",when:"Primera semana",win:[[1,7]]},
 {id:"nico",t:"Pagar a Nico Aliaga",when:"Primera semana",win:[[1,7]]},
 {id:"natileo",t:"Pagar a Nati y Leo",when:"Primer día hábil",at:(y,m)=>nextBiz(new Date(y,m,1)),s:"Pago Nati y Leo"},
 {id:"natileo15",t:"Pagar a Nati y Leo",when:"Día 15",at:(y,m)=>nextBiz(new Date(y,m,15)),s:"Pago Nati y Leo"},
 {id:"viat15",t:"Pagar viáticos",when:"Día 15",at:(y,m)=>nextBiz(new Date(y,m,15)),s:"Viáticos"},
 {id:"marcos",t:"Pagar a Marcos Logística",when:"Primer día hábil",at:(y,m)=>nextBiz(new Date(y,m,1)),s:"Pago Marcos Log."},
 {id:"marcos15",t:"Pagar a Marcos Logística",when:"Día 15",at:(y,m)=>nextBiz(new Date(y,m,15)),s:"Pago Marcos Log."},
 {id:"lista",t:"Cambio de lista + agregar acciones comerciales",when:"Principio o mitad de mes",win:[[1,7],[13,17]],noLate:true},
 {id:"sueldos",t:"Pagar sueldos",when:"Primer jueves",at:(y,m)=>firstDow(y,m,4),s:"Sueldos"}
];
const FERIADOS=new Set(["2026-11-23","2026-12-08","2026-12-25","2027-01-01","2027-02-08","2027-02-09","2027-03-24","2027-03-25","2027-03-26","2027-04-02","2027-05-01","2027-05-25","2027-06-20","2027-07-09","2027-12-08","2027-12-25"]);
const pad=n=>String(n).padStart(2,"0");
const key=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const mkey=d=>"M-"+d.getFullYear()+"-"+pad(d.getMonth()+1);
const parse=s=>{const [y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d)};
const isWE=d=>d.getDay()===0||d.getDay()===6;
const isHol=d=>FERIADOS.has(key(d));
const isBiz=d=>!isWE(d)&&!isHol(d);
function prevBiz(d){d=new Date(d);while(!isBiz(d))d.setDate(d.getDate()-1);return d}
function nextBiz(d){d=new Date(d);while(!isBiz(d))d.setDate(d.getDate()+1);return d}
function semanales(d){
 if(!isBiz(d))return[];
 let list=[...EXTRA[d.getDay()]];const p=new Date(d);p.setDate(p.getDate()-1);
 while(!isWE(p)&&isHol(p)){list=EXTRA[p.getDay()].concat(list);p.setDate(p.getDate()-1)}
 const seen=new Set();return list.filter(x=>!seen.has(x.id)&&seen.add(x.id));
}
function firstDow(y,m,dow){const d=new Date(y,m,1);while(d.getDay()!==dow)d.setDate(d.getDate()+1);return d}
const lastDay=(y,m)=>new Date(y,m+1,0).getDate();
const fmtCorto=d=>DCORTO[d.getDay()]+" "+d.getDate()+"/"+(d.getMonth()+1);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const recTxt=r=>({"0":"el mismo día","1":"1 día antes","3":"3 días antes","7":"1 semana antes"})[String(r)]||"";
const sortH=a=>a.slice().sort((x,y)=>(x.h||"99")<(y.h||"99")?-1:(x.h||"99")>(y.h||"99")?1:0);
const MEETING=new Set(["rgon","rmati","rjuan"]);
const isMeet=(id,title)=>MEETING.has(id)||/reuni/i.test(title||"");
const nid=(k,id)=>k+"__"+id;
const kLabel=k=>String(k).startsWith("M-")?MESES[Number(k.slice(7))-1]+" "+k.slice(2,6):fmtCorto(parse(k));
function nextBizAfter(d){const x=new Date(d);x.setDate(x.getDate()+1);return nextBiz(x)}

const HTML=`
<header class="vc-head"><div><div class="vc-eyebrow">FitNut SAS · Administración</div><h1 class="vc-hi">¡Hola Vico! ☀️</h1><p class="vc-sub">Tu día, tu semana y tu mes, todo en un solo lugar.</p></div>
<div class="vc-legend"><span class="vc-chip c-rut">Todos los días</span><span class="vc-chip c-ext">Semanal</span><span class="vc-chip c-mes">Mensual</span><span class="vc-chip c-mia">Agregada por mí</span></div></header>
<section class="vc-card"><div class="vc-row"><div><div class="vc-eyebrow" id="vcEyebrow">Hoy</div><h2 id="vcTitle">—</h2></div>
<div class="vc-nav"><button class="vc-btn" id="vcPrev">←</button><button class="vc-btn" id="vcHoy">Hoy</button><button class="vc-btn" id="vcNext">→</button><button class="vc-btn pri" id="vcOpenAdd">+ Agregar tarea</button></div></div>
<div class="vc-rems" id="vcRems"></div><div class="vc-prog"><div id="vcBar" style="width:0"></div></div><div id="vcList"></div>
<form class="vc-add" id="vcForm" hidden>
<label class="wide">Tarea<input id="vcfTitulo" required maxlength="140" placeholder="Ej.: Llamar al contador por Ganancias"></label>
<label>Fecha<input type="date" id="vcfFecha" required></label><label>Hora (opcional)<input type="time" id="vcfHora"></label>
<label>Se repite<select id="vcfRep"><option value="no">Solo este día</option><option value="mensual">Todos los meses</option></select></label>
<label>Recordatorio<select id="vcfRec"><option value="">Sin recordatorio</option><option value="0">El mismo día</option><option value="1">1 día antes</option><option value="3">3 días antes</option><option value="7">1 semana antes</option></select></label>
<div class="vc-acts wide"><button class="vc-btn pri" type="submit">Guardar</button><button class="vc-btn" type="button" id="vcCancelAdd">Cancelar</button><span class="vc-status" id="vcfStatus"></span></div></form></section>
<section class="vc-card vc-bloc"><div class="vc-row"><div><h2>📝 Mi bloc de notas</h2><p class="vc-sub">Reuniones, cosas por hacer y apuntes sueltos. Lo que tiene fecha aparece también en el día.</p></div>
<div class="vc-seg" id="vcBTabs"><button data-f="todo" class="on">Todo</button><button data-f="hacer">Por hacer</button><button data-f="sinfecha">Sin fecha</button><button data-f="reunion">Reuniones</button><button data-f="nota">Notas</button></div></div>
<form class="vc-add vc-badd" id="vcBForm"><label>Tipo<select id="vcbTipo"><option value="hacer">✅ Para hacer / recordatorio (puede no tener fecha)</option><option value="reunion">🤝 Reunión</option><option value="nota">📝 Nota</option></select></label>
<label class="wide">Título<input id="vcbTitulo" required maxlength="140" placeholder="Ej.: Reunión con el contador / Llamar a Nestlé"></label>
<label>Fecha (dejala vacía si no tiene)<input type="date" id="vcbFecha"></label><label>Hora (opcional)<input type="time" id="vcbHora"></label>
<label class="wide">Detalle<textarea id="vcbTexto" placeholder="Qué se habló, qué hay que hacer, con quién…"></textarea></label>
<div class="vc-acts wide"><button class="vc-btn pri" type="submit">Guardar en el bloc</button><span class="vc-status" id="vcbStatus"></span></div></form>
<div id="vcBList"></div></section>
<section class="vc-card"><div class="vc-row"><div><h2>⚡ Cuando pase</h2><p class="vc-sub">Avisos sin fecha fija: un toque y se agrega a hoy.</p></div><div class="vc-nav"><button class="vc-btn mia" id="vcNuevoProd">Llegó un producto nuevo</button></div></div>
<p class="vc-note">Agrega: “Producto nuevo: cargar en lista de compra y de venta + agregar acciones comerciales”.</p></section>
<section style="display:grid;gap:12px"><div><h2>📆 Semana tipo</h2><p class="vc-sub">En gris lo de todos los días; en azul lo propio de cada día.</p></div><div class="vc-semana" id="vcSemana"></div></section>
<section style="display:grid;gap:12px"><div class="vc-row"><h2 id="vcMesTitle">—</h2><div class="vc-nav"><button class="vc-btn" id="vcPrevM">←</button><button class="vc-btn" id="vcThisM">Este mes</button><button class="vc-btn" id="vcNextM">→</button></div></div>
<div class="vc-mesitems" id="vcMesItems"></div><div class="vc-calscroll"><div class="vc-cal" id="vcCal"></div></div>
<p class="vc-note">Tocá un día para verlo arriba y agregarle tareas. “Primera semana” = días 1 al 7. Lo mensual que no se tilda en su fecha sigue apareciendo como atrasado. Pagos a Nati y Leo, a Marcos Logística y viáticos: si cae feriado o fin de semana, pasan al día hábil siguiente. Si un día es feriado, sus tareas semanales pasan al día hábil siguiente. Las tareas que agregás, si caen fin de semana, pasan al viernes anterior.</p></section>
<section class="vc-card"><div class="vc-row"><div><h2>🗒️ Notas y reuniones</h2><p class="vc-sub">Todo lo que anotaste en las tareas, lo más nuevo primero.</p></div>
<select class="vc-filtro" id="vcFiltro"><option value="todas">Todas</option><option value="reu">Solo reuniones</option><option value="pend">Con algo para hacer pendiente</option></select></div><ul class="vc-notas" id="vcNotas"></ul></section>
<section class="vc-card"><h2>⭐ Mis tareas agregadas</h2><ul class="vc-mias" id="vcMias"></ul></section>`;

// Qué tareas del mes tocan (o quedaron atrasadas) ese día
function mensualesCon(CHECKS,d){
 const y=d.getFullYear(),m=d.getMonth(),day=d.getDate(),done=CHECKS[mkey(d)]||{};const out=[];
 for(const it of MENSUAL){
  let show=false,late=false,when=it.when;
  if(it.at){const f=it.at(y,m);if(+f===+d)show=true;else if(d>f&&!done[it.id]){show=true;late=true}when=it.when+" · "+fmtCorto(f)}
  else{const inWin=it.win.some(([a,b])=>day>=a&&day<=b);if(inWin)show=true;else if(!it.noLate&&day>it.win[it.win.length-1][1]&&!done[it.id]){show=true;late=true}}
  if(show)out.push({...it,late,when});
 }
 return out;
}
function ocurre(t,y,m){
 if(t.repetir==="mensual"){const desde=parse(t.fecha);if(y*12+m<desde.getFullYear()*12+desde.getMonth())return null;return prevBiz(new Date(y,m,Math.min(t.dia,lastDay(y,m))))}
 const f=prevBiz(parse(t.fecha));return(f.getFullYear()===y&&f.getMonth()===m)?f:null;
}
// Reuniones y tareas de un día, para "Tu día en un vistazo" del Inicio (mismas reglas que Mi calendario)
window.vicDelDia=async function(){
 const d=new Date();d.setHours(0,0,0,0);
 const r=await sb.from('vic_datos').select('coleccion,id,data');if(r.error)throw r.error;
 const C={},N=[],B=[],T=[];
 for(const x of r.data||[]){const v=x.data||{};if(x.coleccion==='checks')C[x.id]=v.v||{};else if(x.coleccion==='notas')N.push(v);else if(x.coleccion==='bloc')B.push(v);else if(x.coleccion==='tareas')T.push({...v,id:x.id})}
 const k=key(d),st=C[k]||{},ms=C[mkey(d)]||{},out=[],add=(t,h,hecho,reu,late)=>out.push({t,h:h||'',hecho:!!hecho,reunion:!!reu,atrasada:!!late});
 B.filter(b=>b.fecha&&b.tipo!=='nota'&&(b.fecha===k||(b.tipo==='hacer'&&b.fecha<k&&!b.hecho))).forEach(b=>add(b.titulo,b.hora,b.hecho,b.tipo==='reunion',b.fecha<k));
 N.filter(n=>n.pendiente&&n.recordar&&(n.recordar===k||(n.recordar<k&&!n.hecho))).forEach(n=>add(n.pendiente,'',n.hecho,false,n.recordar<k));
 if(isBiz(d)){
  RUTINA.concat(semanales(d)).forEach(x=>add(x.t,x.h,st[x.id],isMeet(x.id,x.t)));
  mensualesCon(C,d).forEach(x=>add(x.t,'',ms[x.id],false,x.late));
  T.filter(t=>{const o=ocurre(t,d.getFullYear(),d.getMonth());return o&&+o===+d}).forEach(t=>add(t.titulo,t.hora,st['c-'+t.id],/reuni/i.test(t.titulo)));
 }
 return out.sort((a,b)=>(a.h||'99')<(b.h||'99')?-1:(a.h||'99')>(b.h||'99')?1:b.atrasada-a.atrasada);
};

window.verVictoria = async function(c){
 const R=document.createElement('div');R.className='vc';R.innerHTML=HTML;
 c.replaceChildren(R);
 document.getElementById('app')?.classList.add('ancho');
 const $=id=>R.querySelector('#'+id);
 const today=new Date();today.setHours(0,0,0,0);
 let cur=isWE(today)?nextBiz(today):new Date(today);
 let mView=new Date(today.getFullYear(),today.getMonth(),1);
 let CHECKS={},TAREAS=[],NOTAS={},BLOC={},editing=null,bFiltro='todo';
 const live=()=>R.isConnected;

 // ── guardado en Supabase (tabla vic_datos: coleccion, id, data) ──
 const colas={};
 const enCola=(clave,fn)=>colas[clave]=(colas[clave]||Promise.resolve()).catch(()=>{}).then(fn);
 const guardar=(col,id,data)=>enCola(col+id,async()=>{const r=await sb.from('vic_datos').upsert({coleccion:col,id,data,actualizado:new Date().toISOString()});if(r.error){console.warn('vic',r.error);throw r.error}});
 const borrar=(col,id)=>enCola(col+id,async()=>{const r=await sb.from('vic_datos').delete().eq('coleccion',col).eq('id',id);if(r.error)throw r.error});
 function setCheck(k,id,val){CHECKS[k]={...(CHECKS[k]||{}),[id]:val};renderAll();guardar('checks',k,{v:{...CHECKS[k]}}).catch(()=>{})}
 const saveNota=(docId,body)=>{NOTAS={...NOTAS,[docId]:body};renderAll();return guardar('notas',docId,body)};
 const delNota=docId=>{const x={...NOTAS};delete x[docId];NOTAS=x;return borrar('notas',docId)};
 async function addTarea(t){const id='t'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);TAREAS.push({...t,id});renderAll();await guardar('tareas',id,t)}
 async function delTarea(id){TAREAS=TAREAS.filter(t=>t.id!==id);renderAll();await borrar('tareas',id)}

const saveBloc=(id,b)=>{BLOC={...BLOC,[id]:b};renderAll();return guardar('bloc',id,b)};
 const delBloc=id=>{const x={...BLOC};delete x[id];BLOC=x;renderAll();return borrar('bloc',id)};
 // ── qué toca cada día ──
 const occurrence=ocurre;
 const misTareas=d=>TAREAS.filter(t=>{const o=occurrence(t,d.getFullYear(),d.getMonth());return o&&+o===+d}).sort((a,b)=>(a.hora||"99")<(b.hora||"99")?-1:1);
 const mensualesDe=d=>mensualesCon(CHECKS,d);
 function lastNote(id,k){return Object.values(NOTAS).filter(n=>n.id===id&&n.k<k&&!String(n.k).startsWith("M-")&&n.texto).sort((a,b)=>a.k<b.k?1:-1)[0]}
 function notaHtml(n,meet){
  let h='<div class="nota">';
  if(n.texto)h+='<b>'+(meet?"Conclusiones":"Comentario")+'</b><span>'+esc(n.texto)+'</span>';
  if(n.pendiente)h+='<b>Para hacer'+(n.recordar?' · te lo recuerdo el '+fmtCorto(parse(n.recordar)):'')+(n.hecho?' · hecho ✓':'')+'</b><span>'+esc(n.pendiente)+'</span>';
  return h+'</div>';
 }
 function editorHtml(n,meet,k){
  const def=n&&n.recordar?n.recordar:(String(k).startsWith("M-")?key(nextBizAfter(today)):key(nextBizAfter(parse(k))));
  return '<div class="editor"><label class="wide">'+(meet?"Conclusiones de la reunión":"Comentario")+'<textarea id="vceTexto" placeholder="'+(meet?"Qué se habló, qué se decidió…":"Lo que quieras dejar anotado…")+'">'+esc(n?n.texto:"")+'</textarea></label>'+
   '<label>Qué tengo que hacer (opcional)<input id="vcePend" value="'+esc(n?n.pendiente:"")+'" placeholder="Ej.: mandarle la lista a Mati"></label>'+
   '<label>Recordármelo el<input type="date" id="vceRec" value="'+def+'"></label>'+
   '<div class="vc-acts wide"><button class="vc-btn pri" data-act="save">Guardar</button><button class="vc-btn" data-act="cancel">Cancelar</button>'+(n?'<button class="vc-btn" data-act="del">Borrar nota</button>':'')+'<span class="vc-status" id="vceStatus"></span></div></div>';
 }
 function item(id,checked,title,desc,right,scopeKey){
  const n=NOTAS[nid(scopeKey,id)],meet=isMeet(id,title);
  let h='<li class="'+(checked?"done":"")+'"><div class="line"><label><input type="checkbox" data-k="'+scopeKey+'" data-id="'+esc(id)+'"'+(checked?" checked":"")+'><span class="txt">'+esc(title)+(desc?'<small>'+esc(desc)+'</small>':'')+'</span>'+(right||'<span></span>')+'</label>'+
   '<button class="nb'+(n?" has":"")+'" data-k="'+scopeKey+'" data-id="'+esc(id)+'" data-t="'+esc(title)+'">'+(n?"✎ Nota":(meet?"+ Conclusiones":"+ Nota"))+'</button></div>';
  if(meet&&!String(scopeKey).startsWith("M-")){const p=lastNote(id,scopeKey);
   if(p)h+='<div class="nota prev"><b>Última reunión · '+fmtCorto(parse(p.k))+'</b><span>'+esc(p.texto)+'</span>'+(p.pendiente?'<b>Quedó para hacer'+(p.hecho?' · hecho ✓':'')+'</b><span>'+esc(p.pendiente)+'</span>':'')+'</div>'}
  if(editing&&editing.k===scopeKey&&editing.id===id)h+=editorHtml(n,meet,scopeKey);else if(n)h+=notaHtml(n,meet);
  return h+'</li>';
 }
 const pendientesDe=d=>{const k=key(d),isT=+d===+today;return Object.entries(NOTAS).filter(([,n])=>n.pendiente&&n.recordar&&(n.recordar===k?true:(isT&&n.recordar<k&&!n.hecho))).sort((a,b)=>a[1].recordar<b[1].recordar?-1:1)};

 function renderHoy(force){
  if(editing&&!force)return;
  $('vcEyebrow').textContent=+cur===+today?"✨ Hoy":"📅 Día seleccionado";
  $('vcTitle').textContent=DIAS[cur.getDay()]+" "+cur.getDate()+" de "+MESES[cur.getMonth()];
  const box=$('vcList'),bar=$('vcBar');
  if(isWE(cur)){box.innerHTML='<p class="vc-note">Fin de semana: no hay tareas.</p>';bar.style.width="0";return}
  if(isHol(cur)){box.innerHTML='<p class="vc-note">Feriado: lo semanal pasa al próximo día hábil.</p>';bar.style.width="0";return}
  const k=key(cur),mk=mkey(cur),st=CHECKS[k]||{},ms=CHECKS[mk]||{};let html="",total=0,done=0;
  const count=v=>{total++;if(v)done++};const tm=h=>h?'<span class="time">'+h+'</span>':'';
  const pend=pendientesDe(cur);
  if(pend.length){html+='<div class="glabel">Para hacer · de tus notas</div><ol class="check">';
   for(const [docId,n] of pend){count(n.hecho);const late=n.recordar<k;
    html+='<li class="'+(n.hecho?"done":"")+'"><div class="line"><label><input type="checkbox" data-nota="'+esc(docId)+'"'+(n.hecho?" checked":"")+'><span class="txt">'+esc(n.pendiente)+'<small>De: '+esc(n.titulo)+' · '+kLabel(n.k)+'</small></span>'+(late&&!n.hecho?'<span class="badge b-late">Atrasado</span>':'<span class="badge b-mia">Nota</span>')+'</label></div></li>'}
   html+='</ol>'}
  const bl=Object.entries(BLOC).filter(([,b])=>b.fecha&&(b.fecha===k||(+cur===+today&&b.tipo==='hacer'&&b.fecha<k&&!b.hecho))&&b.tipo!=='nota').sort((a,b)=>((a[1].hora||'99')<(b[1].hora||'99')?-1:1));
  if(bl.length){html+='<div class="glabel">Del bloc de notas</div><ol class="check">';
   for(const [bid,b] of bl){const esH=b.tipo==='hacer';if(esH)count(b.hecho);const late=esH&&b.fecha<k&&!b.hecho;
    html+='<li class="'+(b.hecho?"done":"")+'"><div class="line"><label>'+(esH?'<input type="checkbox" data-bloc="'+esc(bid)+'"'+(b.hecho?" checked":"")+'>':'<span>🤝</span>')+'<span class="txt">'+esc(b.titulo)+(b.texto?'<small>'+esc(b.texto)+'</small>':'')+'</span>'+(late?'<span class="badge b-late">Atrasado</span>':b.hora?'<span class="time">'+esc(b.hora)+'</span>':'<span class="badge b-mia">'+(esH?'Para hacer':'Reunión')+'</span>')+'</label></div></li>'}
   html+='</ol>'}
  if(+cur===+today){const sf=Object.entries(BLOC).filter(([,b])=>b.tipo==='hacer'&&!b.fecha&&!b.hecho);
   if(sf.length){html+='<div class="glabel">Pendientes sin fecha</div><ol class="check">';
    for(const [bid,b] of sf){html+='<li><div class="line"><label><input type="checkbox" data-bloc="'+esc(bid)+'"><span class="txt">'+esc(b.titulo)+(b.texto?'<small>'+esc(b.texto)+'</small>':'')+'</span><span class="badge b-mia">Sin fecha</span></label></div></li>'}
    html+='</ol>'}}
  html+='<div class="glabel">Todos los días</div><ol class="check">';
  for(const it of RUTINA){count(st[it.id]);html+=item(it.id,st[it.id],it.t,it.d,tm(it.h),k)}html+='</ol>';
  const ex=sortH(semanales(cur));
  if(ex.length){html+='<div class="glabel">Tareas de hoy</div><ol class="check">';for(const it of ex){count(st[it.id]);html+=item(it.id,st[it.id],it.t,it.d,tm(it.h),k)}html+='</ol>'}
  const men=mensualesDe(cur);
  if(men.length){html+='<div class="glabel">Del mes</div><ol class="check">';for(const it of men){count(ms[it.id]);html+=item(it.id,ms[it.id],it.t,it.when,it.late&&!ms[it.id]?'<span class="badge b-late">Atrasado</span>':'<span class="badge b-mes">Mensual</span>',mk)}html+='</ol>'}
  const mias=misTareas(cur);
  if(mias.length){html+='<div class="glabel">Agregadas por mí</div><ol class="check">';
   for(const t of mias){const id="c-"+t.id;count(st[id]);const desc=(t.repetir==="mensual"?"Todos los meses":"Solo este día")+(t.rec!==""&&t.rec!=null?" · recordatorio "+recTxt(t.rec):"");
    html+=item(id,st[id],t.titulo,desc,(t.hora?tm(t.hora):'<span class="badge b-mia">Mía</span>'),k)}html+='</ol>'}
  box.innerHTML=html;bar.style.width=(total?done/total*100:0)+"%";
  box.querySelectorAll("input[type=checkbox]").forEach(i=>i.addEventListener("change",()=>{
   if(i.dataset.bloc){const b=BLOC[i.dataset.bloc];if(b)saveBloc(i.dataset.bloc,{...b,hecho:i.checked})}else if(i.dataset.nota){const n=NOTAS[i.dataset.nota];if(n)saveNota(i.dataset.nota,{...n,hecho:i.checked})}else setCheck(i.dataset.k,i.dataset.id,i.checked)}));
  box.querySelectorAll(".nb").forEach(b=>b.addEventListener("click",()=>{editing={k:b.dataset.k,id:b.dataset.id,t:b.dataset.t};renderHoy(true);const ta=$('vceTexto');if(ta)ta.focus()}));
  const ed=box.querySelector(".editor");
  if(ed)ed.addEventListener("click",async e=>{
   const act=e.target.dataset&&e.target.dataset.act;if(!act)return;const docId=nid(editing.k,editing.id);
   try{
    if(act==="cancel"){editing=null;renderAll();return}
    if(act==="del"){editing=null;await delNota(docId);renderAll();return}
    const texto=$('vceTexto').value.trim(),pendiente=$('vcePend').value.trim(),recordar=$('vceRec').value;
    if(!texto&&!pendiente){if(NOTAS[docId])await delNota(docId);editing=null;renderAll();return}
    const prev=NOTAS[docId];
    const body={k:editing.k,id:editing.id,titulo:editing.t,texto,pendiente,recordar:pendiente?recordar:"",hecho:prev&&prev.pendiente===pendiente?!!prev.hecho:false,reunion:isMeet(editing.id,editing.t),ts:new Date().toISOString()};
    $('vceStatus').textContent="Guardando…";await saveNota(docId,body);editing=null;renderAll();
   }catch(err){const s=$('vceStatus');if(s)s.textContent="No se pudo guardar. Probá de nuevo."}
  });
 }
 function renderNotas(){
  const f=$('vcFiltro').value;let list=Object.values(NOTAS);
  if(f==="reu")list=list.filter(n=>n.reunion);if(f==="pend")list=list.filter(n=>n.pendiente&&!n.hecho);
  list.sort((a,b)=>a.k<b.k?1:a.k>b.k?-1:(a.ts<b.ts?1:-1));
  const ul=$('vcNotas');
  if(!list.length){ul.innerHTML='<p class="vc-note">'+(f==="todas"?"Todavía no hay notas. Tocá “+ Nota” o “+ Conclusiones” en cualquier tarea.":"No hay notas con este filtro.")+'</p>';return}
  ul.innerHTML=list.slice(0,60).map(n=>'<li><span class="meta">'+kLabel(n.k)+' · '+esc(n.titulo)+'</span>'+(n.texto?'<span class="tx">'+esc(n.texto)+'</span>':'')+(n.pendiente?'<span class="pd'+(n.hecho?" ok":"")+'">→ '+esc(n.pendiente)+(n.recordar?' ('+fmtCorto(parse(n.recordar))+')':'')+'</span>':'')+'</li>').join("");
 }
 const TI={hacer:['✅','Para hacer'],reunion:['🤝','Reunión'],nota:['📝','Nota']};
 function renderBloc(){
  R.querySelectorAll('#vcBTabs button').forEach(b=>b.classList.toggle('on',b.dataset.f===bFiltro));
  let l=Object.entries(BLOC).filter(([,b])=>bFiltro==='todo'||(bFiltro==='sinfecha'?(!b.fecha&&b.tipo==='hacer'):b.tipo===bFiltro));
  const rank=b=>b.tipo==='hacer'&&!b.hecho?0:b.tipo==='reunion'?1:b.tipo==='nota'?2:3;
  l.sort((a,b)=>{const x=a[1],y=b[1];if(rank(x)!==rank(y))return rank(x)-rank(y);return(x.fecha||'9999')<(y.fecha||'9999')?-1:(x.fecha||'9999')>(y.fecha||'9999')?1:(x[1]&&0)||((y.creada||'')>(x.creada||'')?1:-1)});
  const box=$('vcBList');
  if(!l.length){box.innerHTML='<p class="vc-note">Todavía no hay nada acá. Elegí el tipo, escribí el título y guardá.</p>';return}
  box.innerHTML='<ul class="vc-bl">'+l.map(([id,b])=>{const t=TI[b.tipo]||TI.nota,f=b.fecha?fmtCorto(parse(b.fecha)):'';
   return '<li class="bl-'+b.tipo+(b.hecho?' done':'')+'"><span class="bl-i">'+t[0]+'</span><div class="bl-c"><div class="bl-t">'+(b.tipo==='hacer'?'<input type="checkbox" data-bid="'+esc(id)+'"'+(b.hecho?' checked':'')+'> ':'')+'<b>'+esc(b.titulo)+'</b></div>'+(b.texto?'<div class="bl-x">'+esc(b.texto)+'</div>':'')+'<div class="bl-m"><span class="badge b-mia">'+t[1]+'</span>'+(f?'<span class="badge b-mes">'+f+(b.hora?' · '+esc(b.hora):'')+'</span>':'')+'</div></div><button class="del" data-bdel="'+esc(id)+'">×</button></li>'}).join('')+'</ul>';
  box.querySelectorAll('input[data-bid]').forEach(i=>i.addEventListener('change',()=>{const b=BLOC[i.dataset.bid];if(b)saveBloc(i.dataset.bid,{...b,hecho:i.checked})}));
  box.querySelectorAll('[data-bdel]').forEach(b=>b.addEventListener('click',()=>{if(confirmDel(b))delBloc(b.dataset.bdel)}));
 }
 function renderReminders(){
  const out=[];
  for(const t of TAREAS){if(t.rec===""||t.rec==null)continue;
   for(let i=0;i<2;i++){const ref=new Date(today.getFullYear(),today.getMonth()+i,1);const o=occurrence(t,ref.getFullYear(),ref.getMonth());if(!o||o<today)continue;
    const r=new Date(o);r.setDate(r.getDate()-Number(t.rec));const doneIt=(CHECKS[key(o)]||{})["c-"+t.id];if(today>=r&&!doneIt){out.push({t,o});break}}}
  out.sort((a,b)=>a.o-b.o);
  $('vcRems').innerHTML=out.map(({t,o})=>'<div class="rem">⏰ '+esc(t.titulo)+' <span>— '+(+o===+today?"hoy":fmtCorto(o))+(t.hora?" "+esc(t.hora):"")+'</span></div>').join("");
 }
 function renderSemana(){
  let h="";for(let d=1;d<=5;d++){const all=sortH(RUTINA.map(r=>({...r,c:"r"})).concat(EXTRA[d].map(x=>({...x,c:"x"}))));
   h+='<div class="col"><h3>'+DIAS[d]+'</h3><ul>';all.forEach(x=>h+='<li class="'+x.c+'">'+(x.h?'<span class="time">'+x.h+'</span>':'')+esc(x.t)+'</li>');h+='</ul></div>'}
  $('vcSemana').innerHTML=h;
 }
 function renderMes(){
  const y=mView.getFullYear(),m=mView.getMonth(),mk="M-"+y+"-"+pad(m+1),ms=CHECKS[mk]||{};
  $('vcMesTitle').textContent=MESES[m][0].toUpperCase()+MESES[m].slice(1)+" "+y;
  $('vcMesItems').innerHTML=MENSUAL.map(it=>{const when=it.at?it.when+" · "+fmtCorto(it.at(y,m)):it.when;const on=!!ms[it.id];
   return '<label class="mi'+(on?" done":"")+'"><input type="checkbox" data-k="'+mk+'" data-id="'+it.id+'"'+(on?" checked":"")+'><span><span class="t">'+esc(it.t)+'</span><small>'+esc(when)+'</small></span></label>'}).join("");
  R.querySelectorAll("#vcMesItems input").forEach(i=>i.addEventListener("change",()=>setCheck(i.dataset.k,i.dataset.id,i.checked)));
  let h="";for(let d=1;d<=5;d++)h+='<div class="dow">'+DIAS[d]+'</div>';
  const first=new Date(y,m,1),start=new Date(first);start.setDate(1-(first.getDay()+6)%7);const last=new Date(y,m+1,0);
  for(let d=new Date(start);d<=last||d.getDay()!==1;d.setDate(d.getDate()+1)){
   if(isWE(d))continue;const inM=d.getMonth()===m;let body="";
   if(inM){if(isHol(d))body+='<span class="tag rut">Feriado</span>';
    sortH(semanales(d)).forEach(x=>body+='<span class="tag ext">'+esc(x.s)+'</span>');
    MENSUAL.filter(it=>it.at&&+it.at(y,m)===+d).forEach(it=>body+='<span class="tag mes">'+esc(it.s)+'</span>');
    misTareas(d).forEach(t=>body+='<span class="tag mia">'+(t.hora?esc(t.hora)+" ":"")+esc(t.titulo)+'</span>')}
   h+='<button type="button" class="cell'+(inM?"":" out")+(+d===+today?" today":"")+(+d===+cur?" sel":"")+'" data-d="'+key(d)+'"><span class="dnum">'+d.getDate()+'</span>'+body+'</button>';
  }
  const cal=$('vcCal');cal.innerHTML=h;
  cal.querySelectorAll(".cell").forEach(b=>b.addEventListener("click",()=>{editing=null;cur=parse(b.dataset.d);renderAll();$('vcTitle').scrollIntoView({behavior:"smooth",block:"center"})}));
 }
 function confirmDel(b){if(b.dataset.armed)return true;b.dataset.armed="1";b.textContent="¿Eliminar?";b.style.fontSize="13px";setTimeout(()=>{if(b.isConnected){delete b.dataset.armed;b.textContent="×";b.style.fontSize=""}},3000);return false}
 function renderMias(){
  const ul=$('vcMias');if(!TAREAS.length){ul.innerHTML='<p class="vc-note">Todavía no agregaste tareas. Usá “+ Agregar tarea”.</p>';return}
  ul.innerHTML=TAREAS.slice().sort((a,b)=>a.fecha<b.fecha?-1:1).map(t=>{const f=parse(t.fecha);
   const cuando=t.repetir==="mensual"?"Todos los meses, día "+t.dia+" (desde "+MESES[f.getMonth()]+")":"Solo el "+fmtCorto(f);
   return '<li><span><b>'+esc(t.titulo)+'</b><small>'+esc(cuando)+(t.hora?" · "+esc(t.hora):"")+(t.rec!==""&&t.rec!=null?" · recordatorio "+recTxt(t.rec):"")+'</small></span><button class="del" data-id="'+esc(t.id)+'">×</button></li>'}).join("");
  ul.querySelectorAll(".del").forEach(b=>b.addEventListener("click",()=>{if(confirmDel(b))delTarea(b.dataset.id)}));
 }
 function renderAll(){if(!live())return;renderHoy();renderBloc();renderReminders();renderMes();renderMias();renderNotas()}

 // ── controles ──
 function step(n){editing=null;do{cur.setDate(cur.getDate()+n)}while(isWE(cur));if(cur.getMonth()!==mView.getMonth()||cur.getFullYear()!==mView.getFullYear())mView=new Date(cur.getFullYear(),cur.getMonth(),1);renderAll()}
 $('vcPrev').onclick=()=>step(-1);$('vcNext').onclick=()=>step(1);
 $('vcHoy').onclick=()=>{editing=null;cur=new Date(today);if(isWE(cur))step(1);else{mView=new Date(today.getFullYear(),today.getMonth(),1);renderAll()}};
 $('vcPrevM').onclick=()=>{mView.setMonth(mView.getMonth()-1);renderMes()};
 $('vcNextM').onclick=()=>{mView.setMonth(mView.getMonth()+1);renderMes()};
 $('vcThisM').onclick=()=>{mView=new Date(today.getFullYear(),today.getMonth(),1);renderMes()};
 $('vcFiltro').addEventListener('change',renderNotas);
 const form=$('vcForm');
 $('vcOpenAdd').onclick=()=>{form.hidden=false;$('vcfFecha').value=key(cur);$('vcfTitulo').focus()};
 $('vcCancelAdd').onclick=()=>{form.hidden=true;form.reset()};
 form.addEventListener('submit',async e=>{e.preventDefault();
  const titulo=$('vcfTitulo').value.trim(),fecha=$('vcfFecha').value;if(!titulo||!fecha)return;
  const t={titulo,fecha,dia:parse(fecha).getDate(),hora:$('vcfHora').value||"",repetir:$('vcfRep').value,rec:$('vcfRec').value,creada:new Date().toISOString()};
  const st=$('vcfStatus');st.textContent="Guardando…";
  try{await addTarea(t);st.textContent="";form.reset();form.hidden=true;cur=prevBiz(parse(fecha));mView=new Date(cur.getFullYear(),cur.getMonth(),1);renderAll()}
  catch(err){st.textContent="No se pudo guardar. Probá de nuevo."}
 });
 $('vcNuevoProd').onclick=async e=>{const b=e.currentTarget;b.disabled=true;
  try{await addTarea({titulo:"Producto nuevo: cargar en lista de compra y de venta + agregar acciones comerciales",fecha:key(isWE(today)?prevBiz(today):today),dia:today.getDate(),hora:"",repetir:"no",rec:"0",creada:new Date().toISOString()});
   cur=isWE(today)?prevBiz(today):new Date(today);mView=new Date(cur.getFullYear(),cur.getMonth(),1);renderAll();b.textContent="Agregado a hoy ✓"}
  catch(err){b.textContent="No se pudo agregar"}
  setTimeout(()=>{b.disabled=false;b.textContent="Llegó un producto nuevo"},2500)};

 R.querySelectorAll('#vcBTabs button').forEach(b=>b.onclick=()=>{bFiltro=b.dataset.f;renderBloc()});
 $('vcBForm').addEventListener('submit',async e=>{e.preventDefault();const titulo=$('vcbTitulo').value.trim();if(!titulo)return;
  const id='b'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  const b={tipo:$('vcbTipo').value,titulo,texto:$('vcbTexto').value.trim(),fecha:$('vcbFecha').value||'',hora:$('vcbHora').value||'',hecho:false,creada:new Date().toISOString()};
  const st=$('vcbStatus');st.textContent='Guardando…';
  try{await saveBloc(id,b);st.textContent='Guardado ✓';$('vcBForm').reset();setTimeout(()=>{if(st.isConnected)st.textContent=''},2000)}catch(err){st.textContent='No se pudo guardar. Probá de nuevo.'}});
 renderSemana();renderAll();
 const r=await sb.from('vic_datos').select('coleccion,id,data');
 if(!live())return;
 if(r.error){$('vcList').innerHTML='<p class="vc-note" style="color:#a3331f">No pude leer tus datos ('+esc(r.error.message)+'). Falta correr el SQL de vic_datos en Supabase.</p>';return}
 for(const x of r.data||[]){
  if(x.coleccion==='checks')CHECKS[x.id]=(x.data||{}).v||{};
  else if(x.coleccion==='notas')NOTAS[x.id]=x.data||{};
  else if(x.coleccion==='bloc')BLOC[x.id]=x.data||{};
  else if(x.coleccion==='tareas')TAREAS.push({...x.data,id:x.id});
 }
 renderAll();
};
})();
